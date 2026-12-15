const text=(v,max=2000)=>typeof v==='string'?v.trim().slice(0,max):'';
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const pick=(v,values,fallback)=>values.includes(v)?v:fallback;
export function normaliseMemory(value){
 if(value===undefined||value===null)return undefined;
 if(typeof value!=='object'||Array.isArray(value))throw Error('Concert memory must be an object.');
 const p=value.poster||{};
 const poster={kind:pick(p.kind,['official-event','official-tour','recreated','not-found'],'not-found'),sourceUrl:url(p.sourceUrl),assetId:/^[-\w]{1,200}$/.test(p.assetId||'')?p.assetId:'',matchConfidence:pick(p.matchConfidence,['high','medium','low','unknown'],'unknown'),attribution:text(p.attribution),reuseNotes:text(p.reuseNotes),originalBrief:text(p.originalBrief,6000),position:pick(p.position,['center','top','bottom'],'center')};
 if(poster.kind.startsWith('official')&&!poster.sourceUrl)throw Error('Official posters need a source URL.');
 const acts=(value.acts||[]);if(!Array.isArray(acts)||acts.length>50)throw Error('Use at most 50 acts per show.');
 return {poster,checkedAt:text(value.checkedAt,100),reviewStatus:pick(value.reviewStatus,['pending','reviewed','uncertain','not-found'],'pending'),notes:text(value.notes,10000),acts:acts.map(a=>{
  if(!text(a.artist))throw Error('Each setlist needs an act name.');
  const songs=a.songs||[];if(!Array.isArray(songs)||songs.length>300)throw Error('Invalid song list.');
  const sourceUrls=(Array.isArray(a.sourceUrls)?a.sourceUrls:[]).map(url).filter(Boolean).slice(0,30);
  const completeness=pick(a.completeness,['complete','partial','unknown','not-found'],'unknown');
  if(songs.length&&!sourceUrls.length)throw Error('Researched songs need a source URL.');
  return {artist:text(a.artist,250),completeness,sourceUrls,checkedAt:text(a.checkedAt,100),confidence:pick(a.confidence,['high','medium','low','unknown'],'unknown'),conflicts:text(a.conflicts,4000),songs:songs.map(s=>{const item=typeof s==='string'?{title:s}:s;if(!text(item?.title))throw Error('Each song needs a title.');return {title:text(item.title,500),coverArtist:text(item.coverArtist,250),encore:text(item.encore,100)};})};})};
}
const fold=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
export function previewAudit(state,input){
 const rows=Array.isArray(input)?input:input?.shows;if(!Array.isArray(rows)||!rows.length||rows.length>1000)throw Error('Choose a research JSON with a shows array (1–1,000 records).');
 const ids=new Set();return rows.map(row=>{
  const g=state.vault.find(g=>g.id===row.gigId);let error='';
  if(ids.has(row.gigId))error='Duplicate show ID in this audit.';ids.add(row.gigId);
  if(!g)error='Show not found in this vault.';
  else if(g.status!=='Attended'||row.attendanceVerified!==true)error='Attendance is not confirmed.';
  else if(!g.date||g.date!==row.date||fold(g.artist)!==fold(row.artist)||!g.venue||fold(g.venue)!==fold(row.venue))error='Artist, date or venue does not match. Review the source record first.';
  let memory;try{memory=normaliseMemory({...row,acts:row.acts||row.setlists||[]});}catch(e){error=e.message;}
  return {gigId:row.gigId,artist:g?.artist||text(row.artist),error,memory,existing:!!g?.memory};
 });
}
export function applyAudit(state,preview,selected,replace=false){
 const next=structuredClone(state);let added=0;
 for(const [i,row]of preview.entries())if(selected.includes(i)){
  const g=next.vault.find(g=>g.id===row.gigId);if(row.error||!g)throw Error('Resolve invalid research records before import.');
  if(g.memory&&!replace)continue;
  if(JSON.stringify(g.memory)===JSON.stringify(row.memory))continue;
  g.memory=normaliseMemory(row.memory);g.updatedAt=new Date().toISOString();added++;
 }
 return {next,added};
}
export const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function posterMarkup(g,assetUrl=''){
 const e=escapeHtml,p=g.memory?.poster;const label=p?.kind==='official-event'?'Official event poster':p?.kind==='official-tour'?'Official tour artwork':'Recreated commemorative poster';
 return `<div class="concert-poster position-${e(p?.position||'center')}">${assetUrl?`<img src="${e(assetUrl)}" alt="${e(label+' for '+g.artist)}" loading="lazy">`:`<div class="poster-type"><small>LIVE MUSIC · I WAS THERE</small><strong>${e(g.artist)}</strong>${g.supports?`<span class="poster-supports">With ${e(g.supports)}</span>`:''}<div class="poster-rule"></div><b>${e(g.date||'Date not recorded')}</b><span>${e(g.venue||'Venue not recorded')}</span>${g.city?`<span>${e(g.city)}</span>`:''}${g.time?`<small>Recorded doors / start: ${e(g.time)}</small>`:''}</div>`}<span class="poster-label">${assetUrl?e(label):'Recreated commemorative poster'}</span></div>`;
}
