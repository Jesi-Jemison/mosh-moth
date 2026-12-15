import {deviceOnlyAsset} from './media.mjs';
import {loadScope,saveScope} from './storage.mjs';
import {emptyState,ticketFileError} from './data.mjs';
import {cloudState,mergeCloud,resolveCloud,equal,migrationPreview} from './sync-core.mjs';

const endpoint='https://hyper.jesicat.online/api/workspace?mosh=1';
export async function accountRequest(command){
 const r=await fetch(endpoint,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(20000),...(command?{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(command)}:{})});
 const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'Account sync is unavailable.'),{status:r.status});return data;
}
export class CloudVault {
 constructor({read=loadScope,write=saveScope,request=accountRequest,onChange=()=>{},onClose=()=>{}}={}){Object.assign(this,{read,write,request,onChange,onClose,scope:'device',status:'Saved on this device.',account:null,busy:false,epoch:0});this.tail=Promise.resolve();}
 serial(fn){const task=this.tail.then(fn);this.tail=task.catch(()=>{});return task;}
 async open(){this.value=await this.read(this.scope);this.onChange();return this.value;}
 async persist(value){this.value=await this.write(this.scope,value,this.value.version);this.onChange();}
 async accountInfo(){const info=await this.request();this.account=info.accountId?info:null;return info;}
 async useAccount(){return this.serial(async()=>{
  const info=await this.accountInfo();if(!info.accountId)throw Error('Sign in to Jesicat in HYPER, then check again.');
  this.epoch++;this.scope=info.accountId;await this.open();this.status='Account workspace open. Sync pending.';
  await this.persist({...this.value,meta:{...this.value.meta,enabled:true}});
  await this.syncUnlocked();
 });}
 async useDevice(){return this.serial(async()=>{this.epoch++;this.scope='device';this.account=null;await this.open();this.status='Saved on this device. Account workspace is closed.';this.onChange();});}
 async commit(state,put=[],remove=[]){const expectedVersion=this.value.version;return this.serial(async()=>{
  if(this.value.version!==expectedVersion)throw Error('This vault changed while saving. Review the current record and try again.');
  if(this.value.meta.conflict)throw Error('Resolve the sync conflict before editing. Both versions are still saved.');
  let files=this.value.tickets.filter(t=>!remove.includes(t.id)&&!put.some(p=>p.id===t.id)).concat(put);
  if(this.scope!=='device')files=files.filter(file=>!deviceOnlyAsset(file.kind));
  const next=structuredClone(state);next.assets=files.map(t=>({id:t.id,gigId:t.gigId,kind:t.kind||'ticket',type:t.blob.type,size:t.blob.size,name:t.name,addedAt:t.addedAt}));
  // Keep remote file descriptors whose bytes haven't downloaded yet.
  for(const a of this.value.state.assets||[])if(!remove.includes(a.id)&&!next.assets.some(x=>x.id===a.id)&&next.vault.some(g=>g.id===a.gigId))next.assets.push(a);
  next.assets=next.assets.filter(a=>next.vault.some(g=>g.id===a.gigId));files=files.filter(f=>next.assets.some(a=>a.id===f.id));
  await this.persist({...this.value,state:cloudState(next,{device:this.scope==='device'}),tickets:files,meta:{...this.value.meta,dirty:this.scope!=='device'||this.value.meta.dirty}});
  this.status=this.scope==='device'?'Saved on this device.':'Saved on this device; waiting to sync.';
  this.onChange();
 });}
 async migration(){const guest=await this.read('device');const preview=migrationPreview(this.value.state,guest.state);return {...preview,tickets:guest.tickets.filter(f=>!deviceOnlyAsset(f.kind)&&preview.idMap.has(f.gigId)).map(f=>({...f,gigId:preview.idMap.get(f.gigId)}))};}
 async migrate(){const preview=await this.migration();const files=preview.tickets.filter(f=>!this.value.tickets.some(x=>x.id===f.id));await this.commit(preview.next,files);await this.sync();return preview;}
 async sync(){return this.serial(()=>this.syncUnlocked());}
 async syncUnlocked(){
  if(this.scope==='device'||!this.value.meta.enabled)return;
  const latest=await this.read(this.scope);if(latest.version!==this.value.version){this.value=latest;this.onChange();}
  if(this.value.meta.conflict)return;
  this.busy=true;this.onChange();
  try{
   for(let attempt=0;attempt<3;attempt++){
    const remote=await this.request();if(remote.accountId!==this.scope)throw Object.assign(Error('Jesicat account changed. Reopen the correct account workspace.'),{status:401});
    const remoteState=cloudState(remote.data||emptyState());
    const base=this.value.meta.base||cloudState(emptyState());
    const merged=mergeCloud(base,this.value.state,remoteState);
    if(merged.conflicts.length){await this.persist({...this.value,meta:{...this.value.meta,conflict:{...merged,remote:remoteState,revision:remote.revision}}});this.status='Conflicting changes need your review. Both versions are kept on this device.';return;}
    let next=cloudState(merged.state);
    if(!equal(next,remoteState)){
     // A deleted local file is not reuploaded. Pending files upload before the
     // metadata CAS, so another device never sees a nonexistent new object.
     const uploaded=this.value.meta.uploaded||[];
     for(const a of next.assets)if(!remoteState.assets.some(f=>f.id===a.id)&&!uploaded.includes(a.id)){
      const file=this.value.tickets.find(f=>f.id===a.id);if(!file)throw Error('A file is not available on this device. Refresh files before syncing.');
      const link=await this.request({action:'mosh-file-upload',accountId:this.scope,id:a.id,type:a.type,size:a.size});
      const response=await fetch(link.url,{method:'PUT',headers:{'Content-Type':a.type,'x-upsert':'false'},body:file.blob,signal:AbortSignal.timeout(60000)});
      if(!response.ok&&response.status!==409)throw Error('File upload failed. Your local copy is still saved.');
      uploaded.push(a.id);await this.persist({...this.value,meta:{...this.value.meta,uploaded}});
     }
     let saved;try{saved=await this.request({action:'mosh-write',accountId:this.scope,revision:remote.revision,data:next});}catch(e){if(e.status===409)continue;throw e;}
     await this.persist({...this.value,state:next,tickets:this.value.tickets.filter(f=>next.assets.some(a=>a.id===f.id)),meta:{...this.value.meta,dirty:false,base:next,revision:saved.revision,conflict:null}});
    }else await this.persist({...this.value,state:next,tickets:this.value.tickets.filter(f=>next.assets.some(a=>a.id===f.id)),meta:{...this.value.meta,dirty:false,base:next,revision:remote.revision,conflict:null}});
    // Preserve pending local bytes; retrieve missing remote files on demand.
    this.status='Concert details synced. Ticket/poster files download when opened.';return;
   }
   throw Error('Changes are arriving from another device. Saved locally; try syncing again.');
  }catch(e){if(e.status===401){this.scope='device';this.account=null;await this.open();this.onClose();}this.status=e.message;throw e;}finally{this.busy=false;this.onChange();}
 }
 async resolve(choices){return this.serial(async()=>{const conflict=this.value.meta.conflict;if(!conflict)throw Error('No conflicts to resolve.');const state=resolveCloud(conflict,choices);await this.persist({...this.value,state,meta:{...this.value.meta,base:conflict.remote,conflict:null,dirty:true}});await this.syncUnlocked();});}
 async file(id){return this.serial(async()=>{
  const cached=this.value.tickets.find(f=>f.id===id);if(cached)return cached;
  const a=this.value.state.assets?.find(a=>a.id===id);if(!a||this.scope==='device')throw Error('File is not available on this device.');
  const link=await this.request({action:'mosh-file-download',accountId:this.scope,id});
  const r=await fetch(link.url,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Could not download file. Try again online.');const blob=await r.blob();
  const err=ticketFileError(blob);if(err||blob.type!==a.type||blob.size!==a.size)throw Error(err||'The saved file does not match its metadata.');
  const file={id:a.id,gigId:a.gigId,name:a.name,kind:a.kind,addedAt:a.addedAt,blob};await this.persist({...this.value,tickets:[...this.value.tickets,file]});return file;
 });}
}
