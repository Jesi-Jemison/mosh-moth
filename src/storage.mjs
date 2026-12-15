import {supportsAssetType,MAX_ASSET_BYTES,MAX_BACKUP_BYTES,mediaChecksum} from './media.mjs';
import { emptyState, ticketFileError } from './data.mjs';
let connection;
export function db() {
  return connection ||= new Promise((resolve,reject)=>{
    const r=indexedDB.open('mosh-moth',2);
    r.onupgradeneeded=()=>{for(const name of ['state','accounts','metadata'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name);if(!r.result.objectStoreNames.contains('tickets'))r.result.createObjectStore('tickets',{keyPath:'id'});};
    r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();connection=undefined;};resolve(r.result);};
    r.onerror=()=>reject(new Error('Browser storage is unavailable. Allow site storage and reload.'));
    r.onblocked=()=>reject(new Error('Close other Mosh Moth tabs and reload to update storage.'));
  });
}
async function transaction(stores,mode,action){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const t=database.transaction(stores,mode); let result;
    t.oncomplete=()=>resolve(result); t.onerror=()=>reject(t.error || new Error('Could not save. Storage may be full.')); t.onabort=()=>reject(t.error || new Error('Save cancelled; your existing data is unchanged.'));
    try { result=action(t); } catch(e) {t.abort();reject(e);}
  });
}
export async function load(){
  const database=await db();
  return new Promise((resolve,reject)=>{const t=database.transaction(['state','tickets']);const a=t.objectStore('state').get('app'),b=t.objectStore('tickets').getAll();t.oncomplete=()=>resolve({state:a.result||emptyState(),tickets:b.result||[]});t.onerror=()=>reject(t.error);});
}
export async function save(state,putTickets=[],removeTickets=[]){
  await transaction(['state','tickets'],'readwrite',t=>{t.objectStore('state').put(state,'app');for(const x of putTickets)t.objectStore('tickets').put(x);for(const id of removeTickets)t.objectStore('tickets').delete(id);});
}
export const fileToDataUrl=file=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Could not read ticket file.'));r.readAsDataURL(file);});
export async function fullBackup(state,tickets){
  const inventory=new Set(tickets.map(file=>file.id));
  if(inventory.size!==tickets.length||(state.assets||[]).some(file=>!inventory.has(file.id)))throw Error('A vault attachment is missing or duplicated. Open the file before backing up.');
  if(tickets.reduce((bytes,file)=>bytes+file.blob.size,0)>MAX_BACKUP_BYTES)throw Error('This vault exceeds the 100 MB attachment restore limit.');
  const files=[], entries=[];
  for(const t of tickets){
    const file={id:t.id,gigId:t.gigId,name:t.name,type:t.blob.type,addedAt:t.addedAt,kind:t.kind||'ticket'};
    files.push({...file,data:await fileToDataUrl(t.blob)});
    entries.push({...file,bytes:t.blob.size,sha256:await mediaChecksum(t.blob)});
  }
  return {...state,app:'Mosh Moth',version:3,exportedAt:new Date().toISOString(),tickets:files,attachmentManifest:{version:1,entries}};
}

export async function verifyBackupAttachments(input,idMap){
  const restored=restoreTickets(input,idMap);
  if(new Set(restored.map(file=>file.id)).size!==restored.length)throw Error('The backup has repeated attachment IDs.');
  const manifest=input.attachmentManifest;
  if(manifest===undefined)return {files:restored,verified:false};
  if(manifest?.version!==1||!Array.isArray(manifest.entries)||manifest.entries.length!==restored.length)throw Error('The attachment manifest is incomplete or unsupported.');
  const entries=new Map(manifest.entries.map(file=>[file?.id,file]));
  if(entries.size!==restored.length)throw Error('The attachment manifest repeats a file.');
  for(const [index,file] of restored.entries()){
    const actual=input.tickets[index], expected=entries.get(file.id);
    if(!expected||['gigId','name','type','addedAt','kind'].some(key=>expected[key]!==actual[key])||
       expected.type!==file.blob.type||expected.bytes!==file.blob.size||
       expected.sha256!==await mediaChecksum(file.blob))throw Error('A backup attachment failed its checksum or metadata check.');
  }
  return {files:restored,verified:true};
}

export function restoreTickets(input,idMap){
  if(input.tickets === undefined)return [];
  if(!Array.isArray(input.tickets))throw new Error('Ticket files must be an array.');
  let total=0;
  return input.tickets.map(t=>{
    if(!t || typeof t.data!=='string' || !idMap.has(t.gigId))throw new Error('A ticket file has no matching show.');
    if(typeof t.id!=='string' || !t.id || typeof t.name!=='string')throw new Error('A ticket file needs an ID and name.');
    const kind=['poster','view','media'].includes(t.kind)?t.kind:'ticket';
    const match=t.data.match(/^data:([a-z]+\/[a-z0-9]+);base64,([A-Za-z0-9+/]*={0,2})$/);
    if(!match||!supportsAssetType(kind,match[1]))throw new Error('The backup contains an unsupported file.');
    const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));total+=bytes.length;
    if(total>MAX_BACKUP_BYTES)throw new Error('This backup exceeds the 100 MB attachment import limit.');
    const blob=new Blob([bytes],{type:match[1]});
    if(kind==='media'&&(!blob.size||blob.size>MAX_ASSET_BYTES))throw Error('Media files must be between 1 byte and 15 MB.');
    if(kind!=='media'){const error=ticketFileError(blob);if(error)throw new Error(error);}
    return {id:t.id,gigId:idMap.get(t.gigId),name:t.name.slice(0,255),addedAt:t.addedAt||new Date().toISOString(),kind,blob};
  });
}


// Account workspaces never replace the legacy device vault. Version checks run
// inside the IDB transaction, catching other tabs before any write is committed.
export async function loadScope(scope='device') {
 const database=await db();
 return new Promise((resolve,reject)=>{
  const t=database.transaction(['state','tickets','accounts','metadata']);
  const a=scope==='device'?t.objectStore('state').get('app'):t.objectStore('accounts').get(scope);
  const files=scope==='device'?t.objectStore('tickets').getAll():null;
  const meta=t.objectStore('metadata').get(scope);
  t.oncomplete=()=>resolve(scope==='device'?{state:a.result||emptyState(),tickets:files.result||[],meta:meta.result||{},version:meta.result?.version||0}:a.result||{state:emptyState(),tickets:[],meta:{},version:0});
  t.onerror=()=>reject(t.error);
 });
}
export async function saveScope(scope,payload,expectedVersion) {
 const database=await db();
 return new Promise((resolve,reject)=>{
  const t=database.transaction(['state','tickets','accounts','metadata'],'readwrite');let failure;
  const current=scope==='device'?t.objectStore('metadata').get(scope):t.objectStore('accounts').get(scope);
  current.onsuccess=()=>{
   const version=current.result?.version||0;
   if(version!==expectedVersion){failure=Error('This vault changed in another tab. Reload before saving; your unsaved form is still open.');t.abort();return;}
   const value={...payload,version:version+1};
   if(scope==='device'){
    t.objectStore('state').put(value.state,'app');const store=t.objectStore('tickets');store.clear();for(const f of value.tickets)store.put(f);
    t.objectStore('metadata').put({...value.meta,version:value.version},scope);
   }else t.objectStore('accounts').put(value,scope);
   t.oncomplete=()=>resolve(value);
  };
  t.onerror=()=>reject(failure||t.error);t.onabort=()=>reject(failure||t.error||Error('Save cancelled.'));
 });
}
