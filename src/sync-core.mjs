import {deviceOnlyAsset,supportsAssetType,MAX_ASSET_BYTES} from './media.mjs';
import {normaliseCalendarSettings} from './planning.mjs';
import {normaliseVenueSpots} from './placements.mjs';
import {emptyState, mergeBackup, normaliseGig, normaliseWatch, sameGig} from './data.mjs';

export const equal=(a,b)=>stable(a)===stable(b);
function stable(x){return JSON.stringify(x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,JSON.parse(stable(x[k])??'null')])):Array.isArray(x)?x.map(v=>JSON.parse(stable(v)??'null')):x);}
export function cloudState(input,{device=false}={}){
 if(!input||!Array.isArray(input.vault)||!Array.isArray(input.watchlist)||input.vault.length>10000||input.watchlist.length>10000)throw Error('Invalid concert workspace.');
 const next=emptyState();next.vault=input.vault.map(row=>{const gig=normaliseGig(row);if(!device){delete gig.placements;delete gig.planning;delete gig.media;delete gig.calendarDetails;}return gig;});next.watchlist=input.watchlist.map(normaliseWatch);
 for(const key of ['vault','watchlist'])if(new Set(next[key].map(g=>g.id)).size!==next[key].length)throw Error('Duplicate record IDs.');
 const prefs=input.settings||{};next.settings={...next.settings,defaultCity:String(prefs.defaultCity||'Sydney').slice(0,100),currency:/^[A-Z]{3}$/.test(prefs.currency)?prefs.currency:'AUD',bargainPercent:Math.max(1,Math.min(90,Number(prefs.bargainPercent)||20)),bulletEnabled:prefs.bulletEnabled===true};
 if(device&&prefs.calendar!==undefined)next.settings.calendar=normaliseCalendarSettings(prefs.calendar);
 if(device&&prefs.venueSpots!==undefined)next.settings.venueSpots=normaliseVenueSpots(prefs.venueSpots);
 next.assets=(input.assets||[]).filter(a=>device||!deviceOnlyAsset(a?.kind)).map(a=>{
  if(!a||!/^[-\w]{1,200}$/.test(a.id)||!next.vault.some(g=>g.id===a.gigId)||!supportsAssetType(a.kind,a.type)||!Number.isSafeInteger(a.size)||a.size<1||a.size>MAX_ASSET_BYTES)throw Error('Invalid file metadata.');
  return {id:a.id,gigId:a.gigId,kind:a.kind,type:a.type,size:a.size,name:String(a.name||'File').slice(0,255),addedAt:String(a.addedAt||'')};
 });
 if(new Set(next.assets.map(a=>a.id)).size!==next.assets.length)throw Error('Duplicate file IDs.');
 return next;
}
function flat(s){const rows={};for(const kind of ['vault','watchlist','assets'])for(const x of s[kind]||[])rows[kind+':'+x.id]=x;rows['settings:preferences']=s.settings;return rows;}
// Three-way field merge: unrelated edits combine; concurrent edits to one field
// and edit/delete conflicts must be resolved by the user. Arrays are atomic.
export function mergeCloud(base,local,remote){
 const b=flat(base),l=flat(local),r=flat(remote),out={},conflicts=[];
 for(const key of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){
  const B=b[key],L=l[key],R=r[key];
  if(equal(L,R))out[key]=L;
  else if(equal(L,B))out[key]=R;
  else if(equal(R,B))out[key]=L;
  else if(!L||!R){out[key]=L;conflicts.push({key,field:null,base:B,local:L,remote:R});}
  else {
   const value={};
   for(const f of new Set([...Object.keys(B||{}),...Object.keys(L),...Object.keys(R)])){
    if(f==='updatedAt'){value[f]=[L[f],R[f]].filter(Boolean).sort().at(-1);continue;}
    if(equal(L[f],R[f]))value[f]=L[f];else if(equal(L[f],B?.[f]))value[f]=R[f];else if(equal(R[f],B?.[f]))value[f]=L[f];else {value[f]=L[f];conflicts.push({key,field:f,base:B?.[f],local:L[f],remote:R[f]});}
   }
   out[key]=value;
  }
 }
 const state=unflat(out);
 // Newly-created duplicates with different IDs require review, not silent loss.
 const seen=[];for(const g of state.vault){const other=seen.find(x=>sameGig(x,g));if(other)conflicts.push({key:'vault:'+g.id,field:null,local:g,remote:undefined,reason:'Possible duplicate of '+other.artist+' ('+other.id+')'});seen.push(g);}
 return {state,conflicts,local:structuredClone(local),remote:structuredClone(remote)};
}
function unflat(rows){const out={...emptyState(),assets:[]};for(const [key,value]of Object.entries(rows)){if(!value)continue;const kind=key.split(':')[0];if(kind==='settings')out.settings=value;else out[kind].push(value);}return out;}
export function resolveCloud(merged,choices){
 const rows=flat(merged.state),fileConflicts=new Set(merged.conflicts.filter(c=>c.key.startsWith('assets:')).map(c=>c.key));
 merged.conflicts.forEach((c,i)=>{if(!['local','remote'].includes(choices[i]))throw Error('Choose a version for every conflict.');const v=c[choices[i]];if(c.field===null)rows[c.key]=v;else if(v===undefined)delete rows[c.key][c.field];else rows[c.key][c.field]=v;});
 // Keep a restored show together with that version's attachments. Explicit file
 // conflict decisions still win. Removed shows never leave orphan descriptors.
 merged.conflicts.forEach((c,i)=>{if(c.key.startsWith('vault:')&&c.field===null&&rows[c.key])for(const asset of merged[choices[i]]?.assets||[])if(asset.gigId===rows[c.key].id&&!fileConflicts.has('assets:'+asset.id))rows['assets:'+asset.id]=asset;});
 for(const key of Object.keys(rows))if(key.startsWith('assets:')&&rows[key]&&!rows['vault:'+rows[key].gigId])delete rows[key];
 return cloudState(unflat(rows));
}
export function migrationPreview(account,guest){const merged=mergeBackup(account,guest);return {...merged,files:(guest.assets||[]).filter(a=>merged.idMap.has(a.gigId)).map(a=>({...a,gigId:merged.idMap.get(a.gigId)}))};}
