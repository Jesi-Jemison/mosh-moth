import {accountRequest as catalogueRequest} from './cloud.mjs';
import {parseEventSetlist,parseEventTimes,playlistRows,reviewSpotifyTracks,formatSetlistFmCandidate} from './event-setlist.mjs';
import {spotifyAuthorization,spotifyToken,playlistTrackUris,createSpotifyEventPlaylist} from './spotify-playlist.mjs';
import {catalogueTimeSuggestion,sameCatalogueShow} from './catalogue-times.mjs';
import {hostedControls,bindHostedControls} from './hosted-calendar.mjs';
import {normaliseCalendarDetails,calendarEntries,busyEntries,serializeCalendar,serializeRss,calendarDescription} from './calendar-sharing.mjs';
import {MAX_ARCHIVE_BYTES,isEncryptedBackup,encryptBackup,decryptBackup} from './encrypted-backup.mjs';
import {attendanceInsights} from './attendance-insights.mjs';
import {deviceOnlyAsset,MEDIA_TYPES,MAX_ASSET_BYTES,MAX_BACKUP_BYTES,normaliseMedia,mediaChecksum} from './media.mjs';
import {INTENTIONS,TICKET_STATES,normalisePlan,effectivePlan,normaliseCalendarSettings,calendarPeriod,shiftDay,shiftPeriod,blockConflict,showConflictDates} from './planning.mjs';
import {venueRegister} from './venue-register.mjs';
import {venueDirectory,matchesVenue,venueMapLinks,venueId} from './venues.mjs';
import {JESI_SPOT,PLACEMENT_TYPES,POSITIONS,normalisePlacements} from './placements.mjs';
import {CloudVault} from './cloud.mjs';
import {accountPanel,installAccountUI} from './account-ui.mjs';
import {posterMarkup,escapeHtml} from './memories.mjs';
import {normaliseActs,actsText,parseActs,choosePlayer} from './music.mjs';
import {previewResearch,applyResearch} from './research.mjs';
import {roadmapPage} from './roadmap.mjs';
import {bulletShare} from './bullet-share.mjs';
import {parseList,mergeLog} from './discovery.mjs';
import { STATUSES,CITIES,FIELDS,emptyState,uid,normaliseGig,normaliseWatch,sameGig,mergeBackup,todayKey,isUpcoming,concertYearSummary,money,formatDate,csvExport,calendarExport,providerLinks,safeUrl,ticketFileError,validDate } from './data.mjs';
import { fullBackup,verifyBackupAttachments } from './storage.mjs';
const $=s=>document.querySelector(s);
const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const image=(name,cls='')=>`<img class="${cls}" src="/assets/${name}.webp" alt="" loading="lazy">`;
const button=(label,action,cls='',extra='')=>`<button type="button" data-action="${action}" class="${cls}" ${extra}>${label}</button>`;
const external=(url,label,cls='')=>safeUrl(url)?`<a class="${cls}" href="${e(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${e(label)} <span aria-hidden="true">↗</span></a>`:'';
const nav=[['shows','My Shows','moth'],['wallet','Ticket Wallet','ticket'],['calendar','Calendar','calendar'],['venues','Venues','city'],['media','Media Vault','moth'],['hunt','Discover','hunt'],['log','Gig Log','calendar'],['watch','Watchlist','watch'],['settings','Settings','settings'],['roadmap','Roadmap','calendar']];
let state,tickets,view=location.hash.slice(1)||'shows',query='',filter='upcoming',sort='date',currentGig=null,currentWatch=null,previewUrl='',toastTimer,lastFocus=null,saving=false;
let spotifyAccessToken='';
let logQuery='', venueQuery='', mediaQuery='', mediaFavorites=false;
let calendarDay=todayKey(),calendarMode='month',calendarFilters={},dashboardYear=todayKey().slice(0,4),editBaseline=null,watchBaseline=null;
const countTickets=id=>(state.assets||tickets).filter(t=>t.gigId===id&&(!t.kind||t.kind==='ticket')).length;
const posterUrls=new Map();
const imageURL=(id,gigId,kind)=>{if(!id)return '';const f=tickets.find(t=>t.id===id&&t.gigId===gigId&&t.kind===kind);if(!f)return '';const key=vault.scope+':'+id;if(!posterUrls.has(key))posterUrls.set(key,URL.createObjectURL(f.blob));return posterUrls.get(key);};
const posterURL=g=>imageURL(g.memory?.poster?.assetId,g.id,'poster');
const hasTicket=g=>!!(countTickets(g.id)||g.ticketAccessUrl);
const sorted=rows=>[...rows].sort((a,b)=>sort==='artist'?a.artist.localeCompare(b.artist):(a.date||'9999').localeCompare(b.date||'9999') || (a.time||'').localeCompare(b.time||''));
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),6500);}
const vault=new CloudVault({onClose:()=>{localStorage.removeItem('mosh.account.workspace');closeModal();render();},onChange:()=>{if(vault.value){state=vault.value.state;tickets=vault.value.tickets;}const status=$('#cloud-status');if(status)status.textContent=vault.status;}});
async function commit(next,put=[],remove=[]){await vault.commit(next,put,remove);if(vault.scope!=='device')void vault.sync().catch(()=>{});}
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function render(){
 if(!nav.some(n=>n[0]===view))view='shows';
 const upcoming=state.vault.filter(g=>isUpcoming(g));
 $('#app').innerHTML=`<aside class="sidebar"><a class="brand" href="#shows">${image('moth')}<span>MOSH MOTH<small>HUNT. STALK. YOINK.</small></span></a><div class="nav-caption">YOUR BACKSTAGE PASS</div><nav aria-label="Main navigation">${nav.map(([key,label,icon])=>`<a href="#${key}" ${view===key?'aria-current="page"':''}>${image(icon)}<span>${label}</span>${key==='shows'?`<b>${state.vault.length}</b>`:''}</a>`).join('')}</nav><div class="sidebar-foot"><span class="local-dot"></span> ${vault.scope==='device'?'Saved on this device':'Private account workspace'}<small>${vault.scope==='device'?'Your tickets stay in your browser.':'Details sync when online.'}<br>Export a backup to keep them safe.</small>${button('Back up my vault ↓','backup','quiet')}</div></aside>
 <div class="workspace"><header class="topbar"><div class="breadcrumb">MY LITTLE GIG UNIVERSE <span>/ ${e(nav.find(n=>n[0]===view)[1])}</span></div><span class="city-label">${image('city')}${e(state.settings.defaultCity)}</span>${button('+ Add a show','add','primary')}</header><main id="main" tabindex="-1">${({shows:showsPage,wallet:walletPage,calendar:calendarPage,venues:venuesPage,media:mediaPage,hunt:huntPage,watch:watchPage,log:logPage,settings:settingsPage,roadmap:roadmapPage})[view]()}</main><footer>MADE FOR THE LIVE MUSIC OBSESSED.<span>Mosh Moth · 0.1 <span class="local-dot"></span> Browser vault</span></footer></div>`;
 bindForms();
}
function pageTitle(eyebrow,title,subtitle,actions=''){return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="muted">${subtitle}</p></div><div class="heading-actions">${actions}</div></div>`;}
function empty(title,copy,action='add',label='+ Add your first show',icon='ticket'){return `<div class="empty">${image(icon)}<h2>${title}</h2><p>${copy}</p>${button(label,action,'primary')}</div>`;}
function card(g){
 if(g.status==='Attended'&&!g.memory?.poster?.assetId)return posterCard(g);
 const stamp=validStamp(g.date),ready=hasTicket(g);
 return `<article class="show-card ${g.status==='Attended'?'poster-card':''} ${g.favorite?'favorite-card':''}">${g.status==='Attended'?posterMarkup(g,posterURL(g)):''}${g.memory?.poster?.assetId&&!posterURL(g)?`<button class="secondary" data-cloud="cache-poster" data-id="${e(g.memory.poster.assetId)}">Download saved poster</button>`:''}<div class="card-top"><span class="chip ${['Tickets bought','Attending'].includes(g.status)?'positive':''}">${e(g.status)}</span>${button(g.favorite?'★':'☆','favorite','star',`data-id="${e(g.id)}" aria-label="${g.favorite?'Unfavourite':'Favourite'} ${e(g.artist)}" aria-pressed="${g.favorite}"`)}</div><div class="show-info"><div class="date-stamp"><span>${stamp.month}</span><b>${stamp.day}</b></div><div><button class="title-button" data-action="detail" data-id="${e(g.id)}"><h2>${e(g.artist)}</h2></button><p>${e(g.tour||'Live in concert')}</p></div></div><div class="show-meta"><p>◷ ${e(formatDate(g.date))}${g.time?' · '+e(g.time):''}</p><p>⌖ ${e([g.venue,g.city].filter(Boolean).join(' · ')||'Venue to be confirmed')}</p>${g.whoWith?`<p>♡ ${e(g.whoWith)}</p>`:''}</div><div class="card-bottom"><span class="${ready?'ticket-ready':'muted'}">${ready?'✓ '+(countTickets(g.id)?countTickets(g.id)+' ticket file'+(countTickets(g.id)>1?'s':''):'Ticket link saved'):'Ticket to be added'}</span>${button('Open show →','detail','text-button',`data-id="${e(g.id)}"`)}</div></article>`;
}
function venuesPage(){
 return pageTitle('','Venues','Find Sydney venues and places from your gig vault.')+
  '<label for="venue-search">Search venues</label>'+
  `<input type="search" id="venue-search" value="${e(venueQuery)}" placeholder="Venue or city"><div class="venue-grid" id="venue-results" aria-live="polite">${venueResults()}</div>`;
}
function venueResults(){
 const rows=venueDirectory(state.vault).filter(venue=>matchesVenue(venue,venueQuery));
 if(!rows.length)return '<p class="muted">No venues match your search.</p>';
 return rows.map(venue=>`<article class="panel"><h2>${e(venue.name)}</h2><p>${e(venue.city||'City unknown')}</p>
  <p>${venue.attended.length} attended · ${venue.upcoming.length} upcoming</p>
  ${button('View venue','venue-detail','secondary',`data-id="${e(venue.id)}" aria-label="View ${e(venue.name)} in ${e(venue.city||'unknown city')}"`)}</article>`).join('');
}
function venueDetail(id){
 const venue=venueDirectory(state.vault).find(candidate=>candidate.id===id);
 if(!venue)return;
 const links=venueMapLinks(venue);
 const parent=venue.parentId&&venueDirectory(state.vault).find(row=>row.id===venue.parentId);
 const status={active:'Active',inactive:'Inactive',closed:'Closed',unverified:'Status unverified'}[venue.status];
 const shows=(title,rows)=>`<section><h3>${title}</h3>${rows.length?`<ul class="venue-shows">${rows.map(gig=>
  `<li>${button(e(gig.artist),'detail','text-button',`data-id="${e(gig.id)}"`)} <span>${e(formatDate(gig.date))}</span></li>`).join('')}</ul>`:'<p class="muted">No shows in your vault.</p>'}</section>`;
 openModal(modalHead(venue.name,venue.city||'City unknown')+
  `${status?`<p class="chip">${status}</p>`:''}${venue.address?`<p>${e(venue.address)}</p>`:''}
  ${venue.aliases?.length?`<p>Formerly ${e(venue.aliases.join(', '))}</p>`:''}
  ${parent?`<p>Performance room at ${button(e(parent.name),'venue-detail','text-button',`data-id="${e(parent.id)}"`)}</p>`:''}
  <p>${venue.attended.length} attended · ${venue.upcoming.length} upcoming</p>
  <div class="stack">${external(links.map,'Find on map','secondary')}${external(links.directions,'Directions','secondary')}${external(venue.parking||links.parking,venue.parking?'Venue parking':'Search nearby parking','secondary')}</div>
  <div class="stack">${external(venue.website,'Venue website','text-button')}${external(venue.visit,'Visitor and access information','text-button')}
   ${external(venue.transport,'Public transport','text-button')}${external(venue.events,'Venue events','text-button')}
   ${external(venue.floorPlan,'Venue floor plan (PDF)','text-button')}${external(venue.source,'Venue information source','text-button')}</div>
  ${shows('Upcoming',venue.upcoming)}${shows('Attended',venue.attended)}
  ${venue.other.length?shows('Other saved shows',venue.other):''}
  ${venueViews(venue)}`);
}
function viewPhoto(gig,row){
 const url=imageURL(row.photoId,gig.id,'view');
 if(!url)return '';
 const label=[row.caption,row.room,formatDate(row.photoDate||gig.date)].filter(Boolean).join(' · ');
 return `<figure class="placement-photo"><img src="${e(url)}" alt="${e(row.caption||'View from my spot')}" loading="lazy"><figcaption>${e(label)}</figcaption></figure>`;
}
function venueViews(venue){
 if(vault.scope!=='device')return '';
 const photos=venue.attended.flatMap(gig=>normalisePlacements(gig.placements).filter(row=>row.when==='actual').map(row=>viewPhoto(gig,row))).filter(Boolean);
 return photos.length?`<section><h3>Views from my spots</h3><div class="venue-grid">${photos.join('')}</div></section>`:'';
}
function placementSummary(gig){
 if(vault.scope!=='device')return '';
 const rows=normalisePlacements(gig.placements);
 return `<section class="ticket-section"><h3>Where I stood or sat</h3>
 <p class="footnote">Private placements are saved in this device vault.</p>
 ${rows.map(row=>{
  const seat=[row.section,row.row&&'Row '+row.row,row.seat&&'Seat '+row.seat].filter(Boolean).join(' · ');
  const position=[row.room,POSITIONS[row.position],row.metres&&row.metres+' m from stage',row.location,seat,row.note].filter(Boolean).join(' · ');
  return `<p><strong>${row.when==='actual'?'Actual':'Planned'} · ${PLACEMENT_TYPES[row.type]}</strong><br>${e(position)}</p>${viewPhoto(gig,row)}<p>
  ${button('Edit placement','placement-edit','text-button',`data-id="${e(gig.id)}" data-position="${e(row.id)}"`)}</p>`;
 }).join('')}
 ${button('Add placement','placement-edit','secondary',`data-id="${e(gig.id)}"`)}</section>`;
}
function editPlacement(id,placementId){
 if(vault.scope!=='device')return;
 const gig=state.vault.find(row=>row.id===id);
 if(!gig)return;
 const original=normalisePlacements(gig.placements);
 const existing=original.find(row=>row.id===placementId);
 if(placementId&&!existing)return;
 if(!existing&&original.length>=100)throw Error('This show already has 100 placements.');
 const row=existing||{type:'unknown',when:'planned'};
 const venue=venueId(gig);
 const venueSpot=(state.settings.venueSpots||[]).find(spot=>spot.venue===venue);
 const options=(choices,selected)=>Object.entries(choices).map(([key,label])=>`<option value="${e(key)}"${key===selected?' selected':''}>${e(label)}</option>`).join('');
 const ticketOptions=Object.fromEntries(tickets.filter(ticket=>ticket.gigId===id&&ticke(!t.kind||t.kind==='ticket')).map(ticket=>[ticket.id,ticket.name]));
 const photoOptions=Object.fromEntries(tickets.filter(file=>file.gigId===id&&file.kind==='view').map(file=>[file.id,file.name]));
 closeModal();
 openModal(modalHead(existing?'Edit placement':'Add placement',gig.artist)+`<form id="placement-form">
 <div class="stack"><button type="button" class="secondary" id="jesi-spot">Use Jesi Spot</button>${venueSpot?'<button type="button" class="secondary" id="venue-spot">Use my venue spot</button>':''}</div>
 <div class="form-grid"><label>When<select name="when">${options({planned:'Planned',actual:'Actual'},row.when)}</select></label>
 <label>Placement type<select name="type">${options(PLACEMENT_TYPES,row.type)}</select></label>
 ${field('room','Room or level',row.room)}<label>Standing position<select name="position">${options({'':'Choose a position',...POSITIONS},row.position)}</select></label>
 ${field('metres','Metres from stage',row.metres,'number','min="0" step="any"')}${field('location','Nearby landmark',row.location)}
 ${field('section','Section or bay',row.section)}${field('row','Row',row.row)}${field('seat','Seat',row.seat)}${field('ticketRef','Private ticket reference',row.ticketRef,'text','maxlength="500"')}
 <label>Ticket wallet file<select name="ticketId">${options({'':'No ticket linked',...ticketOptions},row.ticketId)}</select></label></div>
 ${field('note','Notes',row.note,'text','maxlength="500"')}
 ${venue?'<label><input type="checkbox" name="saveSpot"> Remember this standing position for this venue</label>':''}
 <details${existing?.photoId?' open':''}><summary>View from my spot</summary>
 <label>Saved view photo<select name="photoId">${options({'':'No photo linked',...photoOptions},row.photoId)}</select></label>
 <label>Upload a view photo<input name="photo" type="file" accept="image/png,image/jpeg,image/webp"></label>
 ${field('caption','Photo caption',row.caption,'text','maxlength="500"')}${field('photoDate','Date taken',row.photoDate,'date')}</details>
 <div class="modal-actions">${existing?'<button class="danger" type="submit" value="remove">Remove placement</button>':''}
 <button class="primary" type="submit">Save placement</button></div></form>`);
 const form=$('#placement-form');
 const useSpot=spot=>{
  for(const name of ['room','position','metres','location'])form.elements[name].value=spot[name]||'';
  form.elements.type.value='standing';
 };
 $('#jesi-spot').onclick=()=>useSpot(JESI_SPOT);
 if(venueSpot)$('#venue-spot').onclick=()=>useSpot(venueSpot);
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving)return;
  saving=true;
  try{
   const next=structuredClone(state), show=next.vault.find(item=>item.id===id);
   if(vault.scope!=='device'||!show||venueId(show)!==venueId(gig)||JSON.stringify(normalisePlacements(show.placements))!==JSON.stringify(original))throw Error('This show changed. Reopen it before saving.');
   const placements=original.filter(item=>item.id!==placementId);
   const put=[];
   if(event.submitter?.value!=='remove'){
    const fields=Object.fromEntries(new FormData(form)), photo=fields.photo;
    if(photo?.name){
     if(!photo.size||!['image/png','image/jpeg','image/webp'].includes(photo.type)||ticketFileError(photo))throw Error('Choose a PNG, JPEG or WebP photo up to 15 MB.');
     fields.photoId=uid();
     put.push({id:fields.photoId,gigId:id,kind:'view',name:photo.name,blob:photo,addedAt:new Date().toISOString()});
    }else if(!Object.hasOwn(photoOptions,fields.photoId)){fields.photoId='';}
    placements.push({...fields,id:placementId||uid()});
    if(fields.saveSpot&&venue){
     if(!['standing','mixed'].includes(fields.type)||!fields.position)throw Error('Choose a standing position to remember for this venue.');
     const spots=(next.settings.venueSpots||[]).filter(spot=>spot.venue!==venue);
     if(spots.length>=1000)throw Error('This vault already has 1,000 venue spots.');
     const {room,position,metres,location}=fields;
     next.settings.venueSpots=[...spots,{venue,room,position,metres,location}];
    }
   }
   show.placements=normalisePlacements(placements);
   show.updatedAt=new Date().toISOString();
   const remove=existing?.photoId&&!show.placements.some(item=>item.photoId===existing.photoId)?[existing.photoId]:[];
   await commit(next,put,remove);
   for(const photoId of remove){
    const key='device:'+photoId;
    if(posterUrls.has(key)){URL.revokeObjectURL(posterUrls.get(key));posterUrls.delete(key);}
   }
   closeModal();render();detail(id);toast('Placements updated.');
  }catch(error){toast(error.message);}finally{saving=false;}
 };
}
function mediaPage(){
 const title=pageTitle('','Media Vault','Photos and videos saved with your shows.');
 if(vault.scope!=='device')return title+'<p class="notice">Open the device vault in Settings to use local media.</p>';
 return title+`<div class="stack"><label>Search media<input type="search" id="media-search" value="${e(mediaQuery)}" placeholder="Artist, venue, year or tour"></label>
 <label><input type="checkbox" id="media-favorites"${mediaFavorites?' checked':''}> Favourites only</label></div>
 <div id="media-results">${mediaResults()}</div>`;
}
function mediaResults(){
 const shows=new Map(state.vault.map(gig=>[gig.id,gig]));
 const search=mediaQuery.trim().toLowerCase();
 const media=[];
 for(const file of tickets.filter(item=>deviceOnlyAsset(item.kind))){
  const gig=shows.get(file.gigId);
  if(!gig)continue;
  const info=file.kind==='view'?normalisePlacements(gig.placements).find(item=>item.photoId===file.id):
   normaliseMedia(gig.media).find(item=>item.id===file.id);
  if(!info||mediaFavorites&&!info.favorite)continue;
  const caption=info.caption||file.name;
  if(![gig.artist,gig.venue,gig.date,gig.tour,gig.supports,caption].join(' ').toLowerCase().includes(search))continue;
  const url=imageURL(file.id,gig.id,file.kind);
  if(!url)continue;
  const preview=file.blob.type.startsWith('video/')?`<video src="${e(url)}" controls preload="none" aria-label="${e(caption)}"></video>`:
   `<img src="${e(url)}" alt="${e(caption)}" loading="lazy">`;
  media.push(`<article class="panel media-card">${preview}<h2>${e(caption)}</h2>
   <p>${button(e(gig.artist),'detail','text-button',`data-id="${e(gig.id)}"`)} · ${e(gig.venue)} · ${e(formatDate(info.captured||info.photoDate||gig.date))}</p>
   <div class="stack"><a class="secondary" href="${e(url)}" download="${e(file.name)}">Download original</a>
   ${file.kind==='media'?button(info.favorite?'Remove favourite':'Favourite','media-favorite','text-button',`data-id="${e(file.id)}" aria-pressed="${info.favorite}"`):''}</div></article>`);
 }
 return media.length?`<p class="footnote">${media.length} files</p><div class="venue-grid">${media.join('')}</div>`:'<p class="muted">No media in this view. Open a show to add photos or videos.</p>';
}
function gigMedia(gig){
 if(vault.scope!=='device')return '';
 const media=normaliseMedia(gig.media);
 return `<section class="ticket-section"><h3>Concert photos and videos</h3>
 ${media.map(item=>{
  const file=tickets.find(asset=>asset.id===item.id&&asset.kind==='media'&&asset.gigId===gig.id);
  if(!file)return '';
  return `<p>${e(item.caption||file.name)} ${button('Edit media','media-edit','text-button',`data-id="${e(gig.id)}" data-media-id="${e(item.id)}"`)}</p>`;
 }).join('')}
 ${button('Add photo or video','media-edit','secondary',`data-id="${e(gig.id)}"`)} <a href="#media">Open Media Vault</a></section>`;
}
function editMedia(gigId,mediaId){
 if(vault.scope!=='device')return;
 const gig=state.vault.find(item=>item.id===gigId);
 if(!gig)return;
 const original=normaliseMedia(gig.media), existing=original.find(item=>item.id===mediaId);
 if(mediaId&&!existing)return;
 if(!existing&&original.length>=100)throw Error('This show already has 100 media files.');
 closeModal();
 openModal(modalHead(existing?'Edit concert media':'Add concert media',gig.artist)+`<form id="media-form">
 ${existing?'':`<label>Photo or video<input type="file" required name="file" accept="${MEDIA_TYPES.join(',')}"></label>
 <p class="footnote">PNG, JPEG, WebP, MP4 or WebM · up to 15 MB · saved on this device</p>`}
 ${field('caption','Caption',existing?.caption,'text','maxlength="500"')}
 ${field('captured','Date taken',existing?.captured,'date')}
 <label><input type="checkbox" name="favorite"${existing?.favorite?' checked':''}> Favourite</label>
 <div class="modal-actions">${existing?button('Remove media','media-remove','danger',`data-id="${e(mediaId)}"`):''}
 <button class="primary">Save media</button></div></form>`);
 const form=$('#media-form');
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving)return;
  saving=true;
  try{
   const data=new FormData(form), file=data.get('file');
   const row={id:mediaId||uid(),caption:data.get('caption'),captured:data.get('captured'),favorite:data.get('favorite')==='on',digest:existing?.digest||''};
   const put=[];
   if(!existing){
    if(!file?.size||!MEDIA_TYPES.includes(file.type)||file.size>MAX_ASSET_BYTES)throw Error('Choose a supported photo or video under 15 MB.');
    row.digest=await mediaChecksum(file);
    put.push({id:row.id,gigId,kind:'media',name:file.name,blob:file,addedAt:new Date().toISOString()});
   }
   const next=structuredClone(state), show=next.vault.find(item=>item.id===gigId);
   if(vault.scope!=='device'||!show||JSON.stringify(normaliseMedia(show.media))!==JSON.stringify(original))throw Error('This show changed. Reopen it before saving.');
   if(!existing&&original.some(item=>item.digest===row.digest))throw Error('This file is already saved for this show.');
   if(!existing&&tickets.reduce((total,asset)=>total+asset.blob.size,file.size)>MAX_BACKUP_BYTES)throw Error('This file would exceed the 100 MB restore limit for vault attachments.');
   show.media=[...original.filter(item=>item.id!==mediaId),row];
   await commit(next,put);closeModal();render();detail(gigId);toast('Media saved.');
  }catch(error){toast(error.message);}finally{saving=false;}
 };
}
function validStamp(date){return date?{month:new Date(date+'T12:00:00').toLocaleString('en-AU',{month:'short'}),day:date.slice(-2)}:{month:'DATE',day:'TBC'};}
function posterCard(g){
 const titleClass=(g.headline||g.artist).length>35?' long-title':'';
 const tone=[...g.artist].reduce((n,c)=>n+c.codePointAt(0),0)%4;
 const supports=String(g.supports||'').split(/[;\n]+/).map(s=>s.trim()).filter(Boolean);
 return `<article class="poster-card poster-tone-${tone} ${g.favorite?'favorite-card':''}"><div class="poster-topline"><span>THE GIG ARCHIVE · ${e(g.date?.slice(0,4)||'UNDATED')}</span>${button(g.favorite?'★':'☆','favorite','star',`data-id="${e(g.id)}" aria-label="${g.favorite?'Unfavourite':'Favourite'} ${e(g.artist)}" aria-pressed="${!!g.favorite}"`)}</div><button class="poster-face${titleClass}${supports.length>5?' dense-lineup':''} ${safeUrl(g.posterUrl)?'has-art':''}" data-action="detail" data-id="${e(g.id)}" aria-label="Open ${e(g.artist)} show">${safeUrl(g.posterUrl)?`<img class="poster-art" src="${e(safeUrl(g.posterUrl))}" alt="${e(g.posterKind==='official-tour'?'Tour poster':g.posterKind==='official-event'?'Event poster':'Commemorative artwork')} for ${e(g.artist)}" loading="lazy" referrerpolicy="no-referrer">`:`<span class="poster-kicker">${e(g.tour||'LIVE IN CONCERT')}</span><h2>${e(g.headline||g.artist)}</h2><span class="poster-divider"></span><span class="poster-support-label">${supports.length?'WITH SPECIAL GUESTS':'I WAS THERE.'}</span><span class="poster-supports">${supports.length?supports.slice(0,8).map(e).join('<span aria-hidden="true"> / </span>')+(supports.length>8?' / + '+(supports.length-8)+' more acts':''):''}</span><span class="poster-moth" aria-hidden="true">${image('moth')}</span><span class="poster-date">${e(formatDate(g.date))}</span><span class="poster-venue">${e(g.venue||'Venue not recorded')}</span><span class="poster-city">${e(g.city)}</span>`}</button><div class="poster-caption"><span class="art-kind">${g.posterKind==='official-event'&&g.posterUrl?'Event poster':g.posterKind==='official-tour'&&g.posterUrl?'Tour artwork':g.posterUrl?'Commemorative artwork':'Commemorative design'}</span>${g.posterUrl?`<h2>${e(g.headline||g.artist)}</h2><p>${e(formatDate(g.date))} · ${e(g.venue||'Venue not recorded')}</p>${supports.length?`<p>With ${e(supports.join(' / '))}</p>`:''}`:''}<div class="genre-tags">${String(g.genre||'').split(/[;,]+/).map(t=>t.trim()).filter(Boolean).map(t=>`<span>${e(t)}</span>`).join('')}</div><div class="archive-links">${external(g.eventUrl||g.ticketUrl,'Event','text-button')}${external(g.setlistUrl,'Setlist','text-button')}${external(g.setlistPlaylistUrl,'Setlist playlist','text-button')}${normaliseActs(g.acts).some(a=>choosePlayer(a))?'<span class="music-indicator">♫ Music inside</span>':''}</div><div class="poster-footer"><span>${g.rating?e('★'.repeat(Math.floor(Number(g.rating)))):'Attended'}</span>${button('Open show','detail','text-button',`data-id="${e(g.id)}"`)}</div></div></article>`;
}
function posterFields(g){return `<details ${g.status==='Attended'?'open':''}><summary>Poster & event archive</summary><div class="form-grid">${field('eventUrl','Public event / ticket page',g.eventUrl,'url')}${field('setlistUrl','Exact-show setlist link',g.setlistUrl,'url')}<label>Event setlist<textarea name="customSetlist" rows="8" maxlength="20000" placeholder="Act: Headliner&#10;Song one&#10;Encore:&#10;Final song">${e(g.customSetlist||'')}</textarea></label><p class="footnote">Use Act: before each act and Encore: before encore songs. Covers can end with (cover: Original artist).</p><label>Set times<textarea name="setTimes" rows="4" maxlength="5000" placeholder="Advertised | Doors | 19:00&#10;Actual | Headliner | 21:15&#10;Actual | Encore | 00:10 +1">${e(g.setTimes||'')}</textarea></label><p class="footnote">One time per line: Advertised or Actual | act or doors | HH:MM. Add +1 after midnight.</p><label>Matched Spotify tracks (one URL per song, blank line for unmatched)<textarea name="setlistTracks" rows="6" maxlength="20000" placeholder="https://open.spotify.com/track/...">${e(g.setlistTracks||'')}</textarea></label>${field('setlistPlaylistUrl','Event setlist Spotify playlist',g.setlistPlaylistUrl,'url')}${field('posterUrl','Poster image URL',g.posterUrl,'url')}${field('posterSourceUrl','Poster source / attribution URL',g.posterSourceUrl,'url')}<label>Artwork type<select name="posterKind">${[['commemorative','Commemorative artwork'],['official-event','Official event poster'],['official-tour','Official tour artwork']].map(([v,l])=>`<option value="${v}" ${g.posterKind===v?'selected':''}>${l}</option>`).join('')}</select></label></div><p class="footnote">Leave the image blank for a typographic concert poster. Use a direct image URL for artwork, and keep its original source. Tour artwork can cover several dates.</p></details>`;}
function musicFields(g){return `<details open><summary>Listen to the lineup</summary><label>One act per line<textarea name="musicActs" rows="5" placeholder="Band name | Bandcamp album / artist URL | SoundCloud URL | Spotify URL">${e(actsText(g.acts))}</textarea></label><p class="footnote">Format: Band name | Bandcamp URL | SoundCloud URL | Spotify URL. Leave unavailable links blank. Bandcamp Share / Embed code also works in its column. Players prefer Bandcamp, then SoundCloud, then Spotify; they load when you ask.</p></details>`;}
function calendarDetailsFields(gig){
 if(vault.scope!=='device')return '';
 const detail=normaliseCalendarDetails(gig.calendarDetails);
 return `<details><summary>Sourced calendar details</summary><div class="form-grid">
 ${field('calendarAlbum','Album being toured',detail.album,'text','maxlength="300"')}
 ${field('calendarAlbumSource','Album source (HTTPS)',detail.albumSource,'url')}
 ${field('calendarBioSource','Artist biography source (HTTPS)',detail.bioSource,'url')}
 ${field('calendarYouTube','YouTube video URL',detail.youtube,'url')}</div>
 <label>Short artist biography<textarea name="calendarBio" rows="3" maxlength="800">${e(detail.bio)}</textarea></label>
 <p class="footnote">Add a source for any biography or album you include.</p></details>`;
}
function playlistPreview(g){
 try {const rows=reviewSpotifyTracks(g.customSetlist,g.setlistTracks,g.artist);return '<section class="panel"><h3>Prepare event playlist</h3><p>Review each song and its artist on Spotify. Covers search for the original artist. Match every track before creating a private playlist, or add your existing playlist URL in Edit show.</p><ol>'+rows.map(row=>'<li>'+e(row.act)+' · '+e(row.title)+(row.encore?' (encore)':'')+' '+external(row.trackUrl||row.spotifySearch,row.trackUrl?'Matched track':'Find track on Spotify','text-button')+'</li>').join('')+'</ol>'+(!g.setlistPlaylistUrl?button('Create private Spotify playlist','create-setlist-playlist','secondary',`data-id="${e(g.id)}"`):'')+'</section>';}
 catch{return '<p class="notice">Add an Act: line before each act to prepare a playlist.</p>';}
}
function showArchive(g){
 const details=normaliseCalendarDetails(g.calendarDetails);
 const acts=normaliseActs(g.acts),names=[g.headline||g.artist,...String(g.supports||'').split(/[;\n]+/)].map(x=>x.trim()).filter(Boolean);
 const players=acts.length?acts:names.map(name=>({name}));
 return `<section class="event-archive"><h3>The show archive</h3>${details.bio?`<p>${e(details.bio)} ${external(details.bioSource,'Biography source','text-button')}</p>`:''}
 ${details.album?`<p>Album · ${e(details.album)} ${external(details.albumSource,'Album source','text-button')}</p>`:''}
 ${external(details.youtube,'Listen on YouTube','text-button')}${g.genre?`<p class="genre-tags">${e(g.genre)}</p>`:''}<div class="archive-links">${external(g.eventUrl||g.ticketUrl,'Event / ticket page','secondary')}${external(g.setlistUrl,'Exact-show setlist','secondary')}${external(g.setlistPlaylistUrl,'Spotify setlist playlist','secondary')}${external(g.posterSourceUrl,'Poster source','secondary')}</div>${g.posterUrl?`<img class="detail-poster" src="${e(safeUrl(g.posterUrl))}" alt="${e(g.artist)} poster" loading="lazy" referrerpolicy="no-referrer"><p class="footnote">${e(g.posterKind==='official-event'?'Official event poster':g.posterKind==='official-tour'?'Official tour artwork — covers multiple dates':'Commemorative artwork')}</p>`:''}${g.researchNotes?`<details class="research-notes"><summary>Research notes · ${e(g.researchStatus||'Needs review')}</summary><p>${e(g.researchNotes)}</p>${g.researchCheckedAt?`<p class="footnote">Checked ${e(g.researchCheckedAt.slice(0,10))}</p>`:''}<div class="stack">${String(g.researchSources||'').split('\n').filter(Boolean).map((url,i)=>external(url,`Research source ${i+1}`,'text-button')).join('')}</div></details>`:''}${g.customSetlist?`<h3>My setlist</h3><p style="white-space:pre-wrap">${e(g.customSetlist)}</p>`:''}${g.customSetlist?playlistPreview(g):''}${g.setTimes?`<h3>Set times</h3><p style="white-space:pre-wrap">${e(g.setTimes)}</p>`:''}<h3>Listen to the lineup</h3><p class="footnote">Artist catalogue selections, separate from the show’s setlist. Players load on request.</p><div class="lineup-players">${players.map((act,index)=>{const p=choosePlayer(act);return `<section class="act-player"><h4>${e(act.name)}</h4><div class="player-slot">${p?button('Load '+p.provider+' player','load-player','secondary',`data-id="${e(g.id)}" data-index="${index}"`):'<p class="footnote">Add a music link in Edit show.</p>'}</div><div class="archive-links">${external(act.bandcampUrl,'Bandcamp','text-button')}${external(act.soundcloudUrl,'SoundCloud','text-button')}${external(act.spotifyUrl,'Spotify','text-button')}</div></section>`;}).join('')}</div></section>`;
}
async function loadPlayer(target){
 const g=state.vault.find(g=>g.id===target.dataset.id),act=normaliseActs(g?.acts)[Number(target.dataset.index)],p=choosePlayer(target.dataset.fallback?{...act,bandcampUrl:'',bandcampEmbedUrl:''}:act);if(!p)return;
 const slot=target.closest('.player-slot');target.disabled=true;target.textContent='Loading music…';
 try{let embed=p.embed,source=p.url;if(p.provider==='Bandcamp'&&!embed){const r=await fetch('/api/bandcamp?'+new URLSearchParams({url:p.url}));const data=await r.json();if(!r.ok)throw new Error(data.error||'Could not load Bandcamp.');if(!choosePlayer({name:act.name,bandcampEmbedUrl:data.embed})?.embed)throw new Error('Invalid Bandcamp player response.');embed=data.embed;source=data.sourceUrl;}
   if(!slot.isConnected)return;slot.innerHTML=`<iframe class="music-player player-${p.provider.toLowerCase()}" title="${e(act.name)} on ${p.provider}" src="${e(embed)}" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="no-referrer"></iframe>${external(source,'Open '+p.provider,'text-button')}`;
 }catch(err){if(!slot.isConnected)return;const fallback=target.dataset.fallback?null:choosePlayer({...act,bandcampUrl:'',bandcampEmbedUrl:''});slot.innerHTML=`<p class="footnote">${e(err.message)}</p>${external(p.url,'Open '+p.provider,'text-button')}${fallback?button('Try '+fallback.provider,'load-player-fallback','secondary',`data-id="${e(g.id)}" data-index="${target.dataset.index}"`):''}`;}
}
function researchImport(){
 openModal(modalHead('Add researched event details')+`<p class="muted">Match research to existing attended shows by ID, artist, date and venue. Your saved values stay in place; only empty fields are filled. Date and venue conflicts remain review notes.</p><form id="research-form"><label>Research JSON<textarea name="research" rows="7" required></textarea></label><label>Or choose a research JSON file<input type="file" name="file" accept=".json,application/json"></label><button class="secondary">Preview research</button></form><div id="research-preview" aria-live="polite"></div>`);
 $('#research-form').elements.file.onchange=()=>{$('#research-form').elements.research.required=!$('#research-form').elements.file.files.length;};
 $('#research-form').onsubmit=async ev=>{ev.preventDefault();const box=$('#research-preview');try{const file=ev.target.elements.file.files[0];if(file?.size>3000000)throw new Error('Research files must be under 3 MB.');const raw=file?await file.text():ev.target.elements.research.value;const input=JSON.parse(raw),rows=previewResearch(state.vault,input),valid=rows.filter(r=>!r.error);box.innerHTML=`<h3>${valid.length} matched shows · ${rows.length-valid.length} blocked</h3><div class="import-preview"><table><thead><tr><th>Show</th><th>Result</th><th>Empty fields to fill</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${e(r.artist)}</td><td>${e(r.error||r.candidate.researchStatus)}</td><td>${e(r.changes.join(', ')||'Research notes only')}</td></tr>`).join('')}</tbody></table></div>${valid.length?'<button type="button" id="apply-research" class="primary">Save matched research</button>':''}`;$('#apply-research')?.addEventListener('click',async event=>{event.target.disabled=true;try{const next=structuredClone(state),result=applyResearch(next.vault,rows);next.vault=result.vault;await commit(next);closeModal();render();toast(`Research saved for ${result.updated} attended shows. Existing details preserved.`);}catch(err){toast(err.message);event.target.disabled=false;}});}catch(err){box.textContent=err.message;}};
}
function showsPage(){
 const upcoming=state.vault.filter(g=>isUpcoming(g));
 const attended=state.vault.filter(g=>g.status==='Attended').length;
 return `<section class="hero"><div class="hero-copy"><span class="eyebrow">YOUR GIG LIFE. ALL TOGETHER.</span><h1>Follow the noise.<br><em>Keep the memories.</em></h1><p>Every show, every ticket, every “I was there”.<br>One glorious little vault.</p><div class="hero-actions">${button('＋ Add a show','add','primary')}<a class="secondary" href="#hunt">Release the moths ↗</a></div></div>${image('moth','hero-moth')}<div class="hero-caption">MOTH MUST GO TO FLAME.</div></section><section class="stats" aria-label="Vault overview"><div><span>UP NEXT</span><b>${upcoming.length.toString().padStart(2,'0')}</b><small>shows on your radar</small></div><div><span>TICKETS READY</span><b>${upcoming.filter(hasTicket).length.toString().padStart(2,'0')}</b><small>shows with files or links</small></div><div><span>BEEN THERE</span><b>${attended.toString().padStart(2,'0')}</b><small>nights worth remembering</small></div><a href="#wallet">${image('ticket')}<span>Your ticket wallet<small>Less digging. More gigging. →</small></span></a></section>${yearDashboard()}${dashboardInsights()}<section class="library"><div class="section-title"><div><p class="eyebrow">THE GIG VAULT</p><h2>Your shows</h2></div>${button('Import old vault ↓','import','secondary small')}</div><div class="toolbar"><div class="tabs" role="group" aria-label="Show filter">${[['upcoming','Upcoming'],['all','All shows'],['favorites','Favourites'],['history','History']].map(([key,label])=>button(label,'filter',filter===key?'selected':'',`data-value="${key}" aria-pressed="${filter===key}"`)).join('')}</div><div class="search-sort"><label class="search"><span aria-hidden="true">⌕</span><input id="search-shows" aria-label="Search shows" placeholder="Artist, venue, city…" value="${e(query)}"></label><label class="sr-only" for="sort-shows">Sort shows</label><select id="sort-shows"><option value="date" ${sort==='date'?'selected':''}>Soonest first</option><option value="artist" ${sort==='artist'?'selected':''}>Artist A–Z</option></select></div></div><div id="show-results">${showResults()}</div></section><div class="import-banner">${image('hunt')}<div><h3>Already part of the moth cult?</h3><p>Bring your Tampermonkey gigs with you. Import your JSON backup.</p></div>${button('Import my gigs →','import','text-button')}</div>`;
}
function yearDashboard(){
 const years=new Set([todayKey().slice(0,4),dashboardYear,...state.vault.filter(g=>g.status==='Attended'&&validDate(g.date)).map(g=>g.date.slice(0,4))]);
 const summary=concertYearSummary(state.vault,dashboardYear),max=Math.max(1,...summary.months.map(m=>m.count));
 const months=summary.months.map(({month:monthNumber,count})=>`<div class="year-month"><span>${new Intl.DateTimeFormat('en-AU',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2020,monthNumber-1,1)))}</span><span class="year-bar" aria-hidden="true"><i style="width:${Math.round(count/max*100)}%"></i></span><b>${count}</b></div>`).join('');
 return `<section class="year-dashboard" aria-labelledby="year-dashboard-title"><div class="section-title"><div><p class="eyebrow">THE YEAR IN GIGS</p><h2 id="year-dashboard-title">Your concert dashboard</h2><p class="footnote">Shows marked Attended with a recorded date.</p></div><label class="year-picker" for="dashboard-year">Year<select id="dashboard-year" aria-label="Concert dashboard year">${[...years].sort((a,b)=>b.localeCompare(a)).map(year=>`<option value="${e(year)}" ${year===dashboardYear?'selected':''}>${e(year)}</option>`).join('')}</select></label></div><div class="year-kpis"><div><span>CONCERTS ATTENDED</span><b>${summary.total}</b></div><div><span>AVERAGE PER MONTH</span><b>${summary.averagePerMonth.toLocaleString('en-AU',{maximumFractionDigits:1})}</b><small>across 12 months</small></div><div><span>MONTHS WITH SHOWS</span><b>${summary.activeMonths}</b></div></div><div class="year-months" aria-label="Monthly concert totals for ${e(dashboardYear)}">${months}</div></section>`;
}
function dashboardInsights(){
 const insight=attendanceInsights(state.vault,state.assets||tickets,dashboardYear);
 const top=(label,items)=>items.length?`<section><h3>${label}</h3><ol>${items.slice(0,5).map(item=>`<li>${e(item.name)} · ${item.count}</li>`).join('')}</ol></section>`:'';
 return `<details class="panel below-title"><summary>Attendance and research details</summary>
  <p>${insight.artists.length} distinct headliners · ${insight.venues.length} venues · ${insight.social} shows with companions recorded</p>
  <p>${insight.media} shows with media · ${insight.missingSetlist} shows missing an exact-show setlist</p>
  <div class="venue-grid">${top('Most-seen artists',insight.artists)}${top('Most-visited venues',insight.venues)}${top('Genres',insight.genres)}</div>
 </details>`;
}
function showResults(){
 const rows=sorted(state.vault.filter(g=>((filter==='upcoming'&&isUpcoming(g))||filter==='all'||(filter==='favorites'&&g.favorite)||(filter==='history'&&(g.status==='Attended'||(!isUpcoming(g)))))).filter(g=>[g.artist,g.headline,g.supports,g.genre,g.tour,g.venue,g.city,g.whoWith,g.notes].join(' ').toLowerCase().includes(query.toLowerCase())));
 return rows.length?`<div class="show-grid">${rows.map(card).join('')}</div><p class="result-count">${rows.length} show${rows.length===1?'':'s'} · A very good use of your evenings.</p>`:empty(state.vault.length?'No shows in this view.':'Your next great night starts here.',state.vault.length?'Try another filter or search term.':'Add a show, attach your tickets, and make it a night to remember.');
}
function walletPage(){
 const rows=sorted(state.vault.filter(hasTicket));
 return pageTitle('LESS DIGGING. MORE GIGGING.','Ticket Wallet','Your ticket files and access links, organised by show.')+`<div class="notice">Keep the original provider link for app-only or changing barcodes. Your saved files are for tickets your provider allows you to download.</div>`+(rows.length?`<div class="show-grid">${rows.map(card).join('')}</div>`:empty('Every ticket. One place.','Add a show, then save its PDF, ticket image or personal access link.','add','+ Add a show'));
}
function optionList(choices,selected){
 return Object.entries(choices).map(([value,label])=>`<option value="${e(value)}"${value===selected?' selected':''}>${e(label)}</option>`).join('');
}
function filteredCalendarShows(){
 return sorted(state.vault.filter(gig=>{
  const plan=effectivePlan(gig);
  const f=calendarFilters;
  return (!f.intention||plan.intention===f.intention)&&(!f.attendance||gig.status===f.attendance)&&
   ['artist','genre','venue'].every(name=>!f[name]||String(gig[name]||'').toLowerCase().includes(f[name].toLowerCase()))&&
   (!f.from||gig.date>=f.from)&&(!f.to||gig.date&&gig.date<=f.to);
 }));
}
function calendarPage(){
 const device=vault.scope==='device', period=calendarPeriod(calendarMode,calendarDay);
 const {blocks,preferred}=normaliseCalendarSettings(device?state.settings.calendar:null);
 const filters=calendarFilters;
 const rows=filteredCalendarShows().filter(gig=>gig.date>=period.start&&gig.date<=period.end);
 const visibleBlocks=blocks.filter(block=>block.start<=period.end&&block.end>=period.start);
 const calendarLabel=calendarMode==='week'?`${formatDate(period.start)} to ${formatDate(period.end)}`:
  new Date(period.start+'T12:00:00Z').toLocaleDateString('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
 const showLabel=gig=>button(e(gig.artist),'detail','calendar-gig',`data-id="${e(gig.id)}"`);
 const blocksFor=day=>visibleBlocks.filter(block=>block.start<=day&&block.end>=day);
 const rowsByDate=Map.groupBy(rows,gig=>gig.date);
 const conflicts=showConflictDates(state.vault);
 const days=[];
 for(let day=period.start;day<=period.end;day=shiftDay(day,1))days.push(day);
 const grid=calendarMode==='list'?'':`<div class="calendar-grid">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=>`<div class="weekday">${day}</div>`).join('')}
  ${Array.from({length:period.offset},()=>'<div class="calendar-blank"></div>').join('')}
  ${days.map(day=>`<div class="calendar-day ${day===todayKey()?'today':''}"><span>${Number(day.slice(-2))}</span>
  ${(rowsByDate.get(day)||[]).map(showLabel).join('')}${blocksFor(day).map(block=>`<small class="busy-day">${e(block.label)}</small>`).join('')}</div>`).join('')}</div>`;
 const choices=Map.groupBy(state.vault.filter(gig=>device&&effectivePlan(gig).group),gig=>effectivePlan(gig).group);
 return pageTitle('','Your gig calendar','Plan shows around your availability.',button('Export this view','calendar-download','secondary'))+
 `<div class="stack" aria-label="Calendar view">${[['month','Month'],['week','Week'],['list','List']].map(([mode,label])=>button(label,'calendar-mode','secondary',`data-value="${mode}" aria-pressed="${calendarMode===mode}"`)).join('')}
 ${button('Today','calendar-today','secondary')}</div>
 <details class="panel calendar-filters"${Object.values(filters).some(Boolean)?' open':''}><summary>Filter shows</summary>
 <form id="calendar-filter-form"><div class="form-grid">
 ${field('artist','Artist',filters.artist)}${field('genre','Genre',filters.genre)}${field('venue','Venue',filters.venue)}
 <label>Intention<select name="intention">${optionList({'':'All intentions',...INTENTIONS},filters.intention)}</select></label>
 <label>Show status<select name="attendance">${optionList({'':'All statuses',...Object.fromEntries(STATUSES.map(status=>[status,status]))},filters.attendance)}</select></label>
 ${field('from','From',filters.from,'date')}${field('to','To',filters.to,'date')}</div>
 <div class="stack"><button class="primary">Apply filters</button>${button('Clear filters','calendar-clear','secondary')}</div></form></details>
 <div class="calendar-panel"><div class="calendar-title">
 ${button('←','calendar-prev','secondary',`aria-label="Previous ${calendarMode==='week'?'week':'month'}"`)}
 <h2>${e(calendarLabel)}</h2>${button('→','calendar-next','secondary',`aria-label="Next ${calendarMode==='week'?'week':'month'}"`)}</div>${grid}</div>
 <h2 class="below-title">Shows in this view</h2>
 ${rows.length?`<div class="show-grid">${rows.map(gig=>{
  const intention=INTENTIONS[effectivePlan(gig).intention];
  const warnings=gig.status!=='Cancelled / postponed'?blocksFor(gig.date).map(block=>blockConflict(gig,block)).filter(Boolean):[];
  const clash=conflicts.has(gig.date)&&gig.status!=='Cancelled / postponed'&&effectivePlan(gig).intention!=='declined';
  return `<article class="panel"><h3>${showLabel(gig)}</h3><p>${e(formatDate(gig.date))} ${e(gig.time)}</p>
  <p>${e(gig.venue)}${intention?' · '+e(intention):''}</p>${warnings.length?`<p class="chip">${e(warnings[0])}</p>`:''}
  ${clash?'<p class="chip">Other shows on this date</p>':''}</article>`;
 }).join('')}</div>`:'<p class="muted">No shows match this view.</p>'}
 ${device?`<section class="panel below-title"><h2>Availability</h2>
 ${button('Add unavailable time','availability-edit','secondary')}
 ${visibleBlocks.map(block=>`<p>${button(e(block.label),'availability-edit','text-button',`data-id="${e(block.id)}"`)}
 ${e(block.start)}${block.start===block.end?'':' to '+e(block.end)}${block.allDay?' · All day':' · '+e(block.from)+' to '+e(block.to)}</p>`).join('')}</section>
 ${choices.size?`<section class="panel below-title"><h2>Competing shows</h2>
 ${[...choices].map(([group,gigs])=>`<section><h3>${e(group)}</h3><ul>${gigs.map(gig=>{
  const chosen=preferred.some(item=>item.group===group&&item.gigId===gig.id);
  return `<li>${showLabel(gig)} · ${e(formatDate(gig.date))} · ${e(money(gig.faceValue||gig.cheapestSeen,state.settings.currency))} ${e(gig.supports)}
  ${button(chosen?'Clear preference':'Choose this show','calendar-prefer','text-button',`data-id="${e(gig.id)}"`)}</li>`;
 }).join('')}</ul></section>`).join('')}</section>`:''}`:''}`;
}
function calendarShareDialog(){
 const period=calendarPeriod(calendarMode,calendarDay);
 const rows=filteredCalendarShows().filter(gig=>gig.date>=period.start&&gig.date<=period.end);
 const blocks=vault.scope==='device'?busyEntries(state.settings.calendar,period.start,period.end):[];
 openModal(modalHead('Export this calendar view')+`<form id="calendar-share-form">
 <p>Choose what to include. Downloads are snapshots you can review before sharing.</p>
 <fieldset><legend>Intentions</legend><p class="footnote">Leave all unchecked to include every show in this view.</p>
 ${Object.entries(INTENTIONS).map(([value,label])=>`<label><input type="checkbox" name="intention" value="${e(value)}"> ${e(label)}</label>`).join('')}</fieldset>
 <label><input type="checkbox" name="links"> Include public links and sourced artist details</label>
 <div id="calendar-export-preview" aria-live="polite"></div>
 <div class="stack"><button type="button" data-format="ics" class="primary">Download ICS</button>
 <button type="button" data-format="rss" class="secondary">Download RSS</button>
 <button type="button" data-format="json" class="secondary">Download JSON</button>
 ${blocks.length?'<button type="button" data-format="busy" class="secondary">Download busy-only ICS</button>':''}
 <button type="button" data-format="dispatch" class="secondary">Preview Moth Dispatch</button></div>
 <div id="dispatch-preview"></div>${hostedControls(blocks.length>0)}</form>`);
 const form=$('#calendar-share-form');
 const selected=()=>{
  const input=new FormData(form);
  return calendarEntries(rows,{intentions:input.getAll('intention'),includeLinks:input.has('links')});
 };
 const renderPreview=()=>{
  const entries=selected();
  $('#calendar-export-preview').innerHTML=entries.length?`<details open><summary>${entries.length} shows</summary><ul>${entries.map(entry=>`<li>${e(entry.title)} · ${e(formatDate(entry.date))}${entry.status==='cancelled'?' · Cancelled or postponed':''}
  ${[entry.venue,entry.address||entry.city].filter(Boolean).length?`<p>${e([entry.venue,entry.address||entry.city].filter(Boolean).join(', '))}</p>`:''}
  ${calendarDescription({...entry,links:[]}).split('\n').filter(Boolean).map(line=>`<p>${e(line)}</p>`).join('')}
  ${entry.links.map(link=>external(link.url,link.label,'text-button')).join(' ')}</li>`).join('')}</ul></details>`:
   '<p class="muted">No dated shows match this export.</p>';
  $('#dispatch-preview').replaceChildren();
 };
 form.onchange=renderPreview;
 renderPreview();
 bindHostedControls(form,selected,blocks);
 form.onclick=event=>{
  const format=event.target.closest('[data-format]')?.dataset.format;
  if(!format)return;
  const entries=selected();
  if(format==='busy'){download('mosh-moth-busy.ics',serializeCalendar(blocks),'text/calendar;charset=utf-8');return;}
  if(!entries.length){toast('No dated shows match this export.');return;}
  if(format==='ics')download('mosh-moth-calendar.ics',serializeCalendar(entries),'text/calendar;charset=utf-8');
  if(format==='rss')download('mosh-moth-concerts.rss',serializeRss(entries),'application/rss+xml;charset=utf-8');
  if(format==='json')download('mosh-moth-concerts.json',JSON.stringify({version:1,concerts:entries},null,2),'application/json;charset=utf-8');
  if(format==='dispatch'){
   const upcoming=entries.filter(entry=>entry.date>=todayKey()&&entry.status!=='cancelled');
   $('#dispatch-preview').innerHTML=`<section class="panel"><h3>Moth Dispatch preview</h3>
   <p class="footnote">Local preview for this selection. No email is sent.</p>
   ${upcoming.length?`<ol>${upcoming.map(entry=>`<li><strong>${e(entry.title)}</strong> · ${e(formatDate(entry.date))}
   <p>${e([entry.venue,entry.city].filter(Boolean).join(', '))}</p>
   ${entry.links.map(link=>external(link.url,link.label,'text-button')).join(' ')}</li>`).join('')}</ol>`:'<p>No upcoming concerts in this selection.</p>'}</section>`;
  }
 };
}
function editAvailability(id){
 if(vault.scope!=='device')return;
 const settings=normaliseCalendarSettings(state.settings.calendar);
 const block=settings.blocks.find(row=>row.id===id);
 if(id&&!block)return;
 if(!block&&settings.blocks.length>=500)throw Error('This vault already has 500 availability blocks.');
 const row=block||{start:calendarDay,end:calendarDay,allDay:true,from:'18:00',to:'22:00'};
 openModal(modalHead(block?'Edit unavailable time':'Add unavailable time')+`<form id="availability-form">
 ${field('label','Name',row.label,'text','required maxlength="120"')}
 <div class="form-grid">${field('start','Start date',row.start,'date','required')}${field('end','End date',row.end,'date','required')}
 ${field('from','Start time',row.from,'time')}${field('to','End time',row.to,'time')}</div>
 <label><input name="allDay" type="checkbox"${row.allDay?' checked':''}> All day</label>
 ${field('note','Private note',row.note,'text','maxlength="500"')}
 <div class="modal-actions">${block?'<button class="danger" value="remove">Remove</button>':''}<button class="primary">Save availability</button></div></form>`);
 const form=$('#availability-form');
 const toggleTimes=()=>{form.elements.from.disabled=form.elements.to.disabled=form.elements.allDay.checked;};
 form.elements.allDay.onchange=toggleTimes;
 toggleTimes();
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving)return;
  saving=true;
  try{
   if(vault.scope!=='device'||JSON.stringify(normaliseCalendarSettings(state.settings.calendar).blocks)!==JSON.stringify(settings.blocks))throw Error('Availability changed. Reopen the form before saving.');
   const next=structuredClone(state),calendar=normaliseCalendarSettings(next.settings.calendar);
   calendar.blocks=calendar.blocks.filter(item=>item.id!==id);
   if(event.submitter?.value!=='remove'){
    const input=Object.fromEntries(new FormData(form));
    const [entry]=normaliseCalendarSettings({blocks:[{...input,id:id||uid(),allDay:form.elements.allDay.checked}]}).blocks;
    if(!entry)throw Error('Enter a name and a valid start and end.');
    calendar.blocks.push(entry);
   }
   next.settings.calendar=calendar;
   await commit(next);closeModal();render();toast('Availability updated.');
  }catch(error){toast(error.message);}finally{saving=false;}
 };
}
function planningFields(gig){
 if(vault.scope!=='device')return '';
 const plan=normalisePlan(gig.planning);
 return `<details><summary>Calendar plan and companions</summary><div class="form-grid">
 <label>Intention<select name="planIntention">${optionList({'':'Use show status',...INTENTIONS},plan.intention)}</select></label>
 <label>Ticket ownership<select name="planTicket">${optionList({'':'Use show status',...TICKET_STATES},plan.ticket)}</select></label>
 ${field('planGroup','Compare with other shows (give them the same group name)',plan.group,'text','maxlength="120"')}
 ${field('friendCount','Companion count',plan.count??'','number','min="1" max="100"')}</div>
 <label><input name="withFriends" type="checkbox"${plan.withFriends?' checked':''}> Going with friends</label>
 <label>Companion names (optional, one per line)<textarea name="companionNames" rows="3">${e(plan.companions.join('\n'))}</textarea></label>
 </details>`;
}
let discovery=[],discoveryPage=0,discoveryTotal=0,lastSearch=null;
function providerSearch(query, city){
 return `<div class="stack">${providerLinks(query,city).map(provider=>external(provider.url,provider.name,'secondary')).join('')}
 ${external('https://moshtix.com.au/v2/','Moshtix','secondary')}</div>`;
}
function huntPage(){
 const city=state.settings.defaultCity;
 const venues=venueRegister.filter(venue=>venue.status!=='closed'&&venue.status!=='inactive'&&(venue.events||venue.website));
 return pageTitle('','Discover upcoming shows','Find gigs on ticketing sites and venue calendars, then save them to your vault.',button('Add a show','add','primary'))+
 `<section class="panel"><h2>Official venue discoveries</h2><p>Browse collected listings from official sources. Saving a show is your choice.</p><div class="button-row"><button type="button" id="load-catalogue">Load upcoming shows</button><button type="button" id="previous-catalogue" class="secondary" hidden>Previous 100</button><span id="catalogue-page" aria-live="polite"></span></div><div id="catalogue-results" aria-live="polite"></div></section><section class="panel"><h2>Search ticketing sites</h2>
 <form id="hunt-form"><div class="form-grid"><label>Artist or event<input name="query" maxlength="150"></label>
 <label>City<input name="city" value="${e(city)}" maxlength="100"></label></div>
 <button class="secondary">Find provider links</button></form><div id="hunt-results">${providerSearch('',city)}</div></section>
 <section class="panel below-title"><h2>Visit a venue calendar</h2><ul>${venues.map(venue=>`<li>${external(venue.events||venue.website,venue.name,'text-button')}</li>`).join('')}</ul></section>
 <details class="panel below-title"${lastSearch?' open':''}><summary>Search the live event feed</summary>
 <form id="discover-form"><div class="form-grid"><label>Artist or event (optional)<input name="q" placeholder="Leave blank to browse upcoming gigs" maxlength="150"></label>
 <label>Australian city<input name="city" list="discover-cities" value="${e(city)}" placeholder="Leave blank for all Australia" maxlength="100"></label>
 <datalist id="discover-cities">${CITIES.map(item=>`<option value="${item}">`).join('')}</datalist>
 <label>From<input type="date" name="from"></label><label>To<input type="date" name="to"></label></div>
 <button class="primary">Search live feed</button></form><div id="discover-results" aria-live="polite"></div></details>`;
}
function discoveryResults(data){return `<p class="footnote">${data.total} source results · page ${data.page+1} of ${Math.max(1,data.totalPages)} · Checked ${e(new Date(data.checkedAt).toLocaleString('en-AU'))}</p><div class="show-grid">${data.events.map((g,i)=>`<article class="panel"><span class="chip">${e(g.availability)}</span><h2 class="below-title">${e(g.artist)}</h2><p>${e(formatDate(g.date))} ${e(g.time)}</p><p>${e(g.venue||'Venue not supplied')} · ${e(g.city)}</p><p class="ticket-ready">${g.priceMin===null?'Price not supplied':money(g.priceMin,g.currency)+(g.priceMax!==null&&g.priceMax!==g.priceMin?' – '+money(g.priceMax,g.currency):'')} </p><p class="footnote">Listed artists: ${e(g.lineup||'Not supplied')}<br>Openers: not confirmed by feed</p>${g.presales.length?`<p class="footnote">Presales: ${g.presales.map(p=>e(p.name)+' · '+e(p.date||'Date not supplied')).join('<br>')}</p>`:''}<div class="stack">${external(g.ticketUrl,'Check tickets','secondary')}${button('Save show','save-discovered','primary',`data-index="${i}"`)}</div></article>`).join('')}</div>${!data.events.length?'<p class="notice">No matching shows in this feed. Try all Australia, a wider date range or another provider.</p>':''}<div class="hero-actions">${data.page>0?button('← Previous','discover-prev','secondary'):''}${data.page+1<data.totalPages?button('More shows →','discover-next','secondary'):''}</div>`;}
async function runDiscovery(search,page=0){const box=$('#discover-results');if(!box)return;lastSearch=search;box.textContent='Looking for the noise…';try{const response=await fetch('/api/events?'+new URLSearchParams({...search,page}));const data=await response.json();if(response.status===503){
  if(box.isConnected)box.innerHTML=`<p class="notice">The live feed is unavailable. Try these ticketing sites.</p>${providerSearch(search.q,search.city)}`;
  return;
 }if(!response.ok)throw new Error(data.error||'Could not load events.');discovery=data.events;discoveryPage=data.page;discoveryTotal=data.totalPages;if(box.isConnected)box.innerHTML=discoveryResults(data);}catch(err){if(box.isConnected)box.innerHTML=`<div class="notice">${e(err.message)}</div>`;}}
function logPage(){const rows=[...state.vault.filter(g=>g.status==='Attended')].sort((a,b)=>(b.date||'').localeCompare(a.date||''));return pageTitle('I WAS THERE.','Your gig log','Your nights out, collected as posters. Open a show for its lineup, music and memories.','<button class="secondary" data-cloud="research">Review concert memories</button>'+button('Import research','research-import','secondary')+button('Import a list of shows','log-import','primary'))+`<p class="footnote">${rows.length} attended shows · ${new Set(rows.map(g=>g.artist.toLowerCase())).size} artist / event names</p><label class="log-search">Search artists, supports, genres or venues<input id="search-log" value="${e(logQuery)}" placeholder="Try post-rock, Crowbar, or a support act"></label>`+(rows.length?`<div class="show-grid">${rows.filter(g=>[g.artist,g.headline,g.supports,g.genre,g.venue,g.city].join(' ').toLowerCase().includes(logQuery.toLowerCase())).map(card).join('')}</div>`:empty('Start your concert history.','Paste a list or upload a CSV. You can leave dates and venues blank.','log-import','Import shows I have been to','calendar'));}
function logImport(){openModal(modalHead('Bring in your concert history')+`<p class="muted">Paste one artist per line, or use CSV / tab / pipe columns: artist, date, venue, city, notes. Dates use YYYY-MM-DD; leave unknown dates blank. A header row is optional.</p><form id="log-form"><label>Your attended shows<textarea name="list" rows="8" placeholder="artist,date,venue,city,notes\nExample Band,2025-10-12,Enmore Theatre,Sydney,Great night"></textarea></label><label>Or choose a CSV / text file<input type="file" name="file" accept=".csv,.txt,.tsv,text/plain,text/csv"></label><button class="secondary">Preview import</button></form><div id="log-preview" aria-live="polite"></div>`);let pending=[];$('#log-form').onsubmit=async ev=>{ev.preventDefault();try{const f=new FormData(ev.target),file=f.get('file');if(file?.size>500000)throw new Error('Use a list under 500 KB.');const rows=parseList(file?.size?await file.text():String(f.get('list')));if(!rows.length)throw new Error('Add at least one show.');pending=rows;const m=mergeLog(state.vault,rows);$('#log-preview').innerHTML=`<h3>${m.added} shows to add · ${m.skipped} duplicates skipped</h3><div class="import-preview"><table><thead><tr><th>Artist</th><th>Date</th><th>Venue</th><th>City</th></tr></thead><tbody>${rows.map(g=>`<tr><td>${e(g.artist)}</td><td>${e(g.date||'Unknown')}</td><td>${e(g.venue)}</td><td>${e(g.city)}</td></tr>`).join('')}</tbody></table></div><p class="footnote">All imported shows will be marked Attended. Existing shows are kept unchanged.</p><button type="button" id="confirm-log" class="primary">Add to gig log</button>`;$('#confirm-log').onclick=async()=>{const b=$('#confirm-log');b.disabled=true;try{const next=structuredClone(state),merged=mergeLog(next.vault,pending);next.vault=merged.vault;await commit(next);closeModal();render();toast(`Added ${merged.added} attended shows. ${merged.skipped} duplicates skipped.`);}catch(err){toast(err.message);b.disabled=false;}};}catch(err){$('#log-preview').textContent=err.message;}};}
function watchPage(){return pageTitle('A LITTLE OBSESSION IS HEALTHY.','Your watchlist','Keep artists, cities and target prices on your radar. Checks are manual.',button('+ Watch an artist','add-watch','primary'))+(state.watchlist.length?`<div class="watch-grid">${state.watchlist.map(w=>`<article class="watch-card">${image('watch')}<div><h2>${e(w.query)}</h2><p>${e(w.city||'All cities')} · Target ${money(w.maxPrice,state.settings.currency)}</p><small>${w.bestPrice!==''?'Last recorded: '+money(w.bestPrice,state.settings.currency):'No price recorded'}${w.lastChecked?' · '+e(formatDate(w.lastChecked.slice(0,10))):''}</small>${w.lastSummary?`<p class="muted">${e(w.lastSummary)}</p>`:''}<div class="watch-actions">${providerLinks(w.query,w.city).filter(p=>p.name==='Ticketek'?w.ticketek:p.name==='Tixel'?w.tixel:false).map(p=>external(p.url,p.name,'text-button')).join('')}${button('Find Australian tour dates','tour-search','primary small',`data-id="${e(w.id)}"`)}${button('Update watch','edit-watch','secondary small',`data-id="${e(w.id)}"`)}</div></div></article>`).join('')}</div>`:empty('Stalk the shows you love.','Save an artist and a target price. Keep your own notes after checking the source.','add-watch','+ Watch an artist','watch'))+`<p class="footnote">Use Find Australian tour dates to search the live event feed for an artist. Checks run when you request them; background notifications are not enabled.</p>`;}
function settingsPage(){return pageTitle('KEEP YOUR LITTLE UNIVERSE IN ORDER.','Settings & backups','Manage your device vault and private account workspace.')+`<div class="settings-grid">${accountPanel(vault)}<section class="panel"><h2>Your defaults</h2><form id="settings-form"><label>Home city<input name="defaultCity" value="${e(state.settings.defaultCity)}" required maxlength="100" list="cities"></label><datalist id="cities">${CITIES.map(c=>`<option value="${c}">`).join('')}</datalist><label>Currency<select name="currency">${['AUD','NZD','USD','GBP','EUR'].map(c=>`<option ${c===state.settings.currency?'selected':''}>${c}</option>`).join('')}</select></label><label>Bargain target discount (%)<input type="number" min="1" max="90" name="bargainPercent" value="${e(state.settings.bargainPercent)}" required></label><button class="primary">Save preferences</button></form></section><section class="panel"><h2>A safety net for your tickets</h2><p class="muted">Full backup includes your shows, watchlist, settings and attached ticket files. Keep it somewhere private: it contains your ticket access details.</p><div class="stack">${button('Download encrypted backup','encrypted-backup','primary')}${button('Download JSON backup','backup','secondary')}${button('Import / restore JSON backup','import','secondary')}${button('Export shows as CSV ↓','csv','secondary')}${button('Export shows to calendar (.ics) ↓','ics','secondary')}</div><p class="footnote">${state.vault.length} shows · ${tickets.length} ticket files · ${state.watchlist.length} artists watched</p></section><section class="panel full"><h2>Moving from Tampermonkey</h2><ol><li>Open your old Mosh Moth tool and export its JSON backup.</li><li>Choose Import / restore JSON backup above.</li><li>Shows and watch entries merge into this vault. Existing records are kept if duplicates are found.</li><li>Open each show to attach ticket files or a personal access link.</li></ol><div class="notice">Use the account controls above to open your private Jesicat workspace. Email scanning is not enabled. Clearing site data removes your local vault. Preview URLs, a new domain and a different browser each have their own vault; use a full backup to transfer it.</div><p class="muted">There are no analytics. Device mode stays local; account mode uploads details and files to private Jesicat storage. This app does not download ticket files from your provider account or recreate their live barcodes.</p></section></div>`;}
function openModal(html){lastFocus=document.activeElement;$('#modal').innerHTML=html;$('#modal').showModal();$('#modal').querySelector('input,button,select')?.focus();}
function closeModal(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';$('#modal').close();lastFocus?.isConnected&&lastFocus.focus();}
const modalHead=(title,eyebrow='YOUR GIG VAULT')=>`<div class="modal-head"><div><p class="eyebrow">${e(eyebrow)}</p><h2 id="modal-title">${e(title)}</h2></div>${button('×','close','close','aria-label="Close dialog"')}</div>`;
function field(name,label,value='',type='text',extra=''){return `<label>${label}<input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;}
function editGig(id){
 currentGig=id||null;const g=state.vault.find(g=>g.id===id)||{city:state.settings.defaultCity,status:'Interested',quantity:'1'};
 editBaseline=id?structuredClone(g):null;
 openModal(modalHead(id?'Edit your show':'Add a show')+`<form id="gig-form"><div class="form-grid">${field('artist','Artist / event *',g.artist,'text','required maxlength="250"')}${field('tour','Tour / show name',g.tour)}${field('date','Show date',g.date,'date')}${field('time','Doors / start time',g.time,'time')}${field('venue','Venue',g.venue)}${field('city','City',g.city)}<label>Attendance status<select name="status">${STATUSES.map(s=>`<option ${s===g.status?'selected':''}>${e(s)}</option>`).join('')}</select></label>${field('whoWith',"Who’s coming?",g.whoWith)}${field('headline','Poster headline (optional)',g.headline)}${field('supports','Support acts (separate with semicolons)',g.supports)}${field('genre','Genres',g.genre,'text','placeholder="Post-rock; progressive metal"')}${field('rating','Your rating (1–5)',g.rating,'number','min="1" max="5"')}</div><details open><summary>Tickets & booking</summary><div class="form-grid">${field('provider','Ticket provider',g.provider)}${field('quantity','Number of tickets',g.quantity,'number','min="1" max="100"')}${field('bookingRef','Booking reference',g.bookingRef)}${field('seat','Section / row / seat',g.seat)}${field('paid','Total amount paid',g.paid,'number','min="0" step="0.01"')}${field('faceValue','Face value per ticket',g.faceValue,'number','min="0" step="0.01"')}${field('targetPrice','Target price per ticket',g.targetPrice,'number','min="0" step="0.01"')}${field('cheapestSeen','Lowest price you have seen',g.cheapestSeen,'number','min="0" step="0.01"')}</div>${field('ticketAccessUrl','My personal ticket access link',g.ticketAccessUrl,'url','placeholder="https://…"')}<p class="footnote">Use your personal ticket or provider account link here. Add PDFs and images after saving the show.</p></details><details><summary>Source links & presales</summary>${field('ticketUrl','Public ticket listing URL',g.ticketUrl,'url')}${field('tixelUrl','Tixel listing URL',g.tixelUrl,'url')}${field('sourceUrl','Other source URL',g.sourceUrl,'url')}<div class="form-grid">${field('presaleCode','Presale code',g.presaleCode)}${field('presaleDate','Presale date',g.presaleDate,'datetime-local')}${field('saleDate','General sale date',g.saleDate,'datetime-local')}</div></details>${planningFields(g)}${calendarDetailsFields(g)}${posterFields(g)}${musicFields(g)}<label>Notes<textarea name="notes" rows="3">${e(g.notes)}</textarea></label><div class="modal-actions">${button('Cancel','close','secondary')}<button class="primary">${id?'Save changes':'Yoink to vault'}</button></div></form>`);bindModalForms();
}
let setlistCandidates=[];
function setlistResultMarkup(data){
 if(data.error)return `<div class="notice">${e(data.error)}</div>`;
 if(!data.setlists?.length)return '<p class="footnote">No setlist.fm match was found for these details. You can try checking the artist, date and venue in your show record.</p><p class="footnote">Setlist data from <a href="https://www.setlist.fm/" target="_blank" rel="noopener noreferrer">setlist.fm</a>.</p>';
 return `<p class="footnote">${data.total} possible match${data.total===1?'':'es'} · confirm the venue and date before relying on a result.</p>${data.setlists.map((s,index)=>{const venue=s.venue?.name||'Venue not supplied',city=s.venue?.city?.name||'',sets=s.sets?.set||[];return `<article class="setlist-result"><div class="setlist-result-head"><strong>${e(s.artist?.name||'Setlist')}</strong><span>${e(s.eventDate||'Date not supplied')}</span></div><p>${e([venue,city].filter(Boolean).join(' · '))}${s.tour?.name?' · '+e(s.tour.name):''}</p>${sets.map((set,i)=>`<section class="setlist-act"><h4>${e(set.name||'Set '+(i+1))}</h4><ol>${(set.song||[]).map(song=>`<li>${e(song.name)}${song.cover?.name?' <span class="setlist-cover">(cover: '+e(song.cover.name)+')</span>':''}${song.info?' <span class="setlist-cover">('+e(song.info)+')</span>':''}</li>`).join('')}</ol></section>`).join('')}${s.info?`<p class="footnote">${e(s.info)}</p>`:''}<p class="setlist-attribution">${external(s.url,'View this setlist on setlist.fm')}${button('Save reviewed setlist','save-setlist','secondary',`data-index="${index}"`)}</p></article>`}).join('')}<p class="footnote">Setlist data from <a href="https://www.setlist.fm/" target="_blank" rel="noopener noreferrer">setlist.fm</a>.</p>`;
}
async function lookupSetlist(id,trigger){
 const g=state.vault.find(item=>item.id===id);if(!g)return;
 const box=$('#setlist-results');if(!box)return;
 trigger.disabled=true;box.innerHTML='<p class="footnote">Looking up the setlist…</p>';
 try{const params=new URLSearchParams({artist:g.artist,date:g.date||'',city:g.city||'',venue:g.venue||''});const response=await fetch('/api/setlists?'+params);const data=await response.json();if(!response.ok&&!data.error)throw new Error('Could not look up the setlist.');setlistCandidates=data.setlists||[];if(box.isConnected)box.innerHTML=setlistResultMarkup(data);}
 catch(err){if(box.isConnected)box.innerHTML=`<div class="notice">${e(err.message||'Setlist lookup is unavailable. Please try again.')}</div>`;}
 finally{if(trigger.isConnected)trigger.disabled=false;}
}
function detail(id){
 const g=state.vault.find(g=>g.id===id);if(!g)return;currentGig=id;
 const files=(state.assets||tickets).filter(t=>t.gigId===id&&(!t.kind||t.kind==='ticket'));
 openModal(modalHead(g.artist,g.tour||'ALL THE DETAILS. ONE PLACE.')+`<div class="detail-summary"><span class="chip">${e(g.status)}</span><p>${e(formatDate(g.date))}${g.time?' · '+e(g.time):''}</p><h3>${e([g.venue,g.city].filter(Boolean).join(' · ')||'Venue to be confirmed')}</h3>${g.supports?`<p>With ${e(g.supports)}</p>`:''}</div>${g.status==='Attended'?posterMarkup(g,posterURL(g)):''}${g.memory?.poster?`<p class="footnote">${e(g.memory.poster.attribution)} · Match: ${e(g.memory.poster.matchConfidence)} ${external(g.memory.poster.sourceUrl,'Poster source','text-button')}</p>`:''}${showArchive(g)}${placementSummary(g)}${gigMedia(g)}<div class="detail-tools">${g.status==='Attended'?`<button class="secondary" data-cloud="memory-edit" data-id="${e(id)}">Poster details &amp; image</button>`:''}${button('Edit show','edit','secondary',`data-id="${e(id)}"`)}${button('Calendar ↓','gig-ics','secondary',`data-id="${e(id)}"`)}</div><section class="ticket-section setlist-section"><h3>Setlist lookup <span>Review before saving</span></h3><p class="footnote">Search setlist.fm for this artist, date and venue. Review the match; save a matching result after review. Your manual setlist is preserved.</p>${button('Look up on setlist.fm','setlist-search','secondary',`data-id="${e(id)}"`)}<div id="setlist-results" aria-live="polite"></div></section><section class="ticket-section"><h3>Your tickets <span>${files.length} files</span></h3>${g.ticketAccessUrl?external(g.ticketAccessUrl,'Open my ticket / provider','primary'):''}<label class="upload-zone" for="ticket-upload">${image('ticket')}<strong>＋ Add PDF or ticket image</strong><small>PDF, PNG, JPEG or WebP · up to 15 MB each</small></label><input class="sr-only" type="file" id="ticket-upload" accept="application/pdf,image/png,image/jpeg,image/webp" multiple>${files.map(t=>`<div class="file-row"><span class="file-type">${(t.type||t.blob?.type)==='application/pdf'?'PDF':'IMG'}</span><div><strong>${e(t.name)}</strong><small>${((t.size||t.blob?.size||0)/1024).toFixed(0)} KB · ${tickets.some(f=>f.id===t.id)?'Cached on this device':'Download when opened'}</small></div>${button('View','view-ticket','secondary small',`data-id="${e(t.id)}"`)}${button('↓','download-ticket','secondary small',`data-id="${e(t.id)}" aria-label="Download ${e(t.name)}"`)}${button('×','remove-ticket','quiet',`data-id="${e(t.id)}" aria-label="Remove ${e(t.name)}"`)}</div>`).join('')}<p class="footnote">For app-only or changing barcodes, use the original provider. A screenshot may not be accepted for entry.</p></section><dl class="detail-grid">${[['Tickets',g.quantity],['Total paid',money(g.paid,state.settings.currency)],['Booking reference',g.bookingRef],['Seat',g.seat],['Going with',g.whoWith],['Target price',money(g.targetPrice,state.settings.currency)],['Lowest seen',money(g.cheapestSeen,state.settings.currency)],['Rating',g.rating?g.rating+' / 5':''],['Presale code',g.presaleCode],['Presale',g.presaleDate],['General sale',g.saleDate]].filter(([,v])=>v&&v!=='—').map(([k,v])=>`<div><dt>${k}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>${g.memory?.acts?.length?`<section class="notes"><h3>Researched setlists</h3>${g.memory.acts.map(a=>`<h4>${e(a.artist)} · ${e(a.completeness)}</h4><ol>${a.songs.map(song=>`<li>${e(song.title)}${song.encore?' · Encore '+e(song.encore):''}${song.coverArtist?' ('+e(song.coverArtist)+' cover)':''}</li>`).join('')}</ol>${a.sourceUrls.map(u=>external(u,'Setlist source','text-button')).join(' ')}<p>${e(a.conflicts)}</p>`).join('')}</section>`:''}${g.notes?`<section class="notes"><h3>Your notes</h3><p>${e(g.notes)}</p></section>`:''}<div class="source-links">${external(g.ticketUrl,'Ticket listing','text-button')}${external(g.tixelUrl,'Tixel listing','text-button')}${external(g.sourceUrl,'Original source','text-button')}</div><div class="modal-actions">${button('Remove show','remove-gig','danger',`data-id="${e(id)}"`)}${button('Done','close','primary')}</div>`);
 $('#ticket-upload').addEventListener('change',async event=>{
  const input=event.target;input.disabled=true;
  try {const files=[...input.files];if(files.length>20)throw new Error('Add up to 20 files at a time.');for(const f of files){const err=ticketFileError(f);if(err)throw new Error(err);}const added=files.map(f=>({id:uid(),gigId:id,name:f.name,blob:f,addedAt:new Date().toISOString()}));await commit(state,added);closeModal();render();detail(id);toast(`${added.length} ticket file${added.length===1?'':'s'} saved.`);}catch(err){toast(err.message);input.disabled=false;input.value='';}
 });
}
function editWatch(id){currentWatch=id||null;const w=state.watchlist.find(w=>w.id===id)||{city:state.settings.defaultCity,ticketek:true,tixel:true};watchBaseline=id?structuredClone(w):null;openModal(modalHead(id?'Update your watch':'Watch an artist','STALK THE GOOD STUFF.')+`<form id="watch-form"><div class="form-grid">${field('query','Artist / event *',w.query,'text','required maxlength="250"')}${field('city','City',w.city)}${field('maxPrice','Target price',w.maxPrice,'number','min="0" step="0.01"')}${field('bestPrice','Price you checked',w.bestPrice,'number','min="0" step="0.01"')}${field('bestUrl','Listing you checked',w.bestUrl,'url')}${field('lastChecked','Date checked',w.lastChecked?.slice(0,10),'date')}</div><label>Check notes<textarea name="lastSummary">${e(w.lastSummary)}</textarea></label><div class="checkboxes"><label><input type="checkbox" name="ticketek" ${w.ticketek?'checked':''}> Ticketek</label><label><input type="checkbox" name="tixel" ${w.tixel?'checked':''}> Tixel</label></div><p class="footnote">Prices are your own records. Nothing is checked automatically.</p><div class="modal-actions">${id?button('Remove watch','remove-watch','danger',`data-id="${e(id)}"`):button('Cancel','close','secondary')}<button class="primary">Save watch</button></div></form>`);bindModalForms();}
function confirmation(title,copy,action,id){openModal(modalHead(title)+`<p class="muted">${copy}</p><div class="modal-actions">${button('Cancel','close','secondary')}${button('Remove','confirm-'+action,'danger',`data-id="${e(id)}"`)}</div>`);}
async function importVaultData(input,{checkOnly,stillOpen}){
 const scope=vault.scope, version=vault.value.version;
 const {next,added,skipped,idMap}=mergeBackup(checkOnly?emptyState():state,input);
 const {files,verified}=await verifyBackupAttachments(input,idMap);
 if(!stillOpen()||vault.scope!==scope)return '';
 if(checkOnly)return verified?`Backup checked. ${files.length} attachment checksums matched.`:
  `Legacy backup opened. ${files.length} attachments were readable. This backup has no checksums.`;
 if(vault.value.version!==version)throw Error('This vault changed while the backup was checked. Review it and try again.');
 const existing=new Set([...(state.assets||[]),...tickets].map(file=>file.id));
 const put=files.filter(t=>(scope==='device'||!deviceOnlyAsset(t.kind))&&!existing.has(t.id));
 await commit(next,put);render();toast(`Imported ${added} shows and ${put.length} attachment files. ${skipped} existing shows kept.`);
 return '';
}
function encryptedBackupDialog(){
 openModal(modalHead('Download encrypted backup')+`<form id="encrypted-backup-form">
 <p>Use a passphrase you can recover. You will need it to restore this archive on any device.</p>
 <label>Archive passphrase<input name="passphrase" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label>
 <label>Repeat passphrase<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label>
 <p role="status" id="archive-status"></p><button class="primary">Encrypt and download</button></form>`);
 const form=$('#encrypted-backup-form');
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving)return;
  const data=new FormData(form), passphrase=data.get('passphrase'), status=$('#archive-status');
  if(passphrase!==data.get('confirm')){status.textContent='The passphrases do not match.';return;}
  const scope=vault.scope;
  saving=true;event.submitter.disabled=true;
  status.textContent='Preparing your archive…';
  try{
   await ensureAllFiles();
   if(vault.scope!==scope||!form.isConnected||!$('#modal').open)return;
   const archive=await encryptBackup(await fullBackup(state,tickets),passphrase);
   if(vault.scope!==scope||!form.isConnected||!$('#modal').open)return;
   download(`mosh-moth-${todayKey()}.moshbackup`,archive,archive.type);
   closeModal();toast('Encrypted backup downloaded.');
  }catch(error){status.textContent=error.message;event.submitter.disabled=false;}
  finally{saving=false;}
 };
}
function importDialog(){
 openModal(modalHead('Restore a vault backup')+
  `<p class="muted">Choose an encrypted archive, Mosh Moth JSON backup or a legacy JSON export. Existing shows stay as they are when matching records are found.</p>
  <form id="backup-restore-form">
  <label>Backup file<input type="file" name="backup" accept=".moshbackup,.json,application/json" required></label>
  <label id="restore-passphrase" hidden>Archive passphrase<input name="passphrase" type="password" autocomplete="off" maxlength="256" disabled></label>
  <p id="import-message" role="status"></p><div class="stack"><button class="primary">Restore backup</button><button class="secondary" value="check">Check without restoring</button></div></form>`);
 const form=$('#backup-restore-form');
 form.elements.backup.onchange=async()=>{
  const file=form.elements.backup.files[0];
  const encrypted=!!file&&isEncryptedBackup(new Uint8Array(await file.slice(0,9).arrayBuffer()));
  if(!form.isConnected||form.elements.backup.files[0]!==file)return;
  $('#restore-passphrase').hidden=!encrypted;form.elements.passphrase.disabled=!encrypted;
  form.elements.passphrase.required=encrypted;form.elements.passphrase.value='';
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving)return;
  saving=true;event.submitter.disabled=true;
  const message=$('#import-message'), scope=vault.scope;
  try{
   const file=form.elements.backup.files[0];
   if(!file||file.size>MAX_ARCHIVE_BYTES)throw Error('Choose a backup under 150 MB.');
   const encrypted=isEncryptedBackup(new Uint8Array(await file.slice(0,9).arrayBuffer()));
   const input=encrypted?await decryptBackup(new Uint8Array(await file.arrayBuffer()),form.elements.passphrase.value):JSON.parse(await file.text());
   if(vault.scope!==scope||!form.isConnected||!$('#modal').open)return;
   const checkOnly=event.submitter.value==='check';
   const stillOpen=()=>form.isConnected&&$('#modal').open&&vault.scope===scope;
   const result=await importVaultData(input,{checkOnly,stillOpen});
   if(!stillOpen())return;
   if(checkOnly)message.textContent=result;
   else closeModal();
  }catch(error){
   message.textContent=error instanceof SyntaxError?'That file could not be read. Choose a Mosh Moth backup.':error.message;
  }finally{saving=false;event.submitter.disabled=false;}
 };
}

function bindForms(){
 $('#media-search')?.addEventListener('input',event=>{mediaQuery=event.target.value;$('#media-results').innerHTML=mediaResults();});
 $('#media-favorites')?.addEventListener('change',event=>{mediaFavorites=event.target.checked;$('#media-results').innerHTML=mediaResults();});
 $('#calendar-filter-form')?.addEventListener('submit',event=>{
  event.preventDefault();
  const next=Object.fromEntries(new FormData(event.target));
  if(next.from&&next.to&&next.from>next.to){toast('Choose an end date on or after the start date.');return;}
  calendarFilters=next;
  if(next.from)calendarDay=next.from;
  render();
 });
 $('#venue-search')?.addEventListener('input',ev=>{venueQuery=ev.target.value;$('#venue-results').innerHTML=venueResults();});
 $('#search-log')?.addEventListener('input',ev=>{logQuery=ev.target.value;const rows=[...state.vault.filter(g=>g.status==='Attended')].sort((a,b)=>(b.date||'').localeCompare(a.date||''));const grid=$('#main .show-grid');if(grid)grid.innerHTML=rows.filter(g=>[g.artist,g.headline,g.supports,g.genre,g.venue,g.city].join(' ').toLowerCase().includes(logQuery.toLowerCase())).map(card).join('')||'<p class="notice">No posters match this search.</p>';});
 $('#discover-form')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.target));await runDiscovery(f);});
 $('#search-shows')?.addEventListener('input',ev=>{query=ev.target.value;$('#show-results').innerHTML=showResults();});
 $('#sort-shows')?.addEventListener('change',ev=>{sort=ev.target.value;$('#show-results').innerHTML=showResults();});
 $('#dashboard-year')?.addEventListener('change',ev=>{dashboardYear=ev.target.value;render();});
 let catalogueCursors=[null],cataloguePage=0,catalogueHasNext=false;
 async function loadCatalogue(page){
  const trigger=$('#load-catalogue'),previous=$('#previous-catalogue');trigger.disabled=true;previous.disabled=true;
  const box=$('#catalogue-results');box.textContent='Loading official listings…';
  try{const info=await vault.accountInfo();if(!info.accountId)throw Error('Sign in to Jesicat in Settings to browse the catalogue.');
   const data=await catalogueRequest({action:'mosh-catalogue',accountId:info.accountId,afterEvent:catalogueCursors[page]});
   const rows=data.events||[];cataloguePage=page;catalogueHasNext=rows.length===100;
   catalogueCursors=catalogueCursors.slice(0,page+1);
   if(catalogueHasNext)catalogueCursors.push(rows.at(-1).id);
   trigger.textContent=catalogueHasNext?'Next 100 shows':'Reload upcoming shows';
   previous.hidden=page===0;$('#catalogue-page').textContent=rows.length?`Page ${page+1} · shows ${page*100+1}–${page*100+rows.length}`:'No more shows';
   discovery=rows.map(row=>{
    const listing=row.listings?.[0]||{},venue=venueRegister.find(v=>v.id===row.venue_id);
    const name=venue?.name||row.venue_id;
    return {artist:listing.artist||'Untitled event',date:row.local_date||'',time:row.local_time||'',venue:name,city:venue?.city||'Sydney',source:'Official venue catalogue',sourceUrl:listing.url||'',ticketUrl:listing.url||'',checkedAt:listing.checked||'',info:row.match_issue||'',listedStart:catalogueTimeSuggestion(row,name)};
   });
   box.innerHTML=rows.map((row,index)=>{
    const listing=row.listings?.[0]||{},event=discovery[index];
    const existing=state.vault.find(g=>sameCatalogueShow(g,event.listedStart));
    const timeAction=existing&&!existing.setTimes&&event.listedStart?button('Add sourced listed time','save-catalogue-time','secondary',`data-index="${index}" data-id="${e(existing.id)}"`):'';
    return '<article class="panel"><h3>'+e(listing.artist||'Untitled event')+'</h3><p>'+e(row.local_date||'')+' · '+e(row.local_time||'')+'</p><p>'+e(row.match_issue||'')+'</p>'+external(listing.url,'View official listing','secondary')+(existing?'<p class="footnote">Already in your vault.</p>':button('Save show','save-discovered','primary',`data-index="${index}"`))+timeAction+'</article>';
   }).join('')||'<p>No upcoming collected listings available.</p>';
  }catch(err){box.textContent=err.message;}finally{trigger.disabled=false;previous.disabled=false;}
 }
 $('#load-catalogue')?.addEventListener('click',()=>loadCatalogue(catalogueHasNext?cataloguePage+1:0));
 $('#previous-catalogue')?.addEventListener('click',()=>loadCatalogue(Math.max(0,cataloguePage-1)));
 $('#hunt-form')?.addEventListener('submit',event=>{
  event.preventDefault();
  const form=new FormData(event.target);
  $('#hunt-results').innerHTML=providerSearch(String(form.get('query')).trim(),String(form.get('city')).trim());
 });
 $('#settings-form')?.addEventListener('submit',async ev=>{ev.preventDefault();const f=new FormData(ev.target),next=structuredClone(state);next.settings={...next.settings,defaultCity:String(f.get('defaultCity')).trim(),currency:String(f.get('currency')),bargainPercent:Number(f.get('bargainPercent'))};try{await commit(next);render();toast('Preferences saved.');}catch(err){toast(err.message);}});
}
function bindModalForms(){
 $('#gig-form')?.addEventListener('submit',async ev=>{
  ev.preventDefault();if(saving)return;saving=true;ev.submitter.disabled=true;
  try {const f=Object.fromEntries(new FormData(ev.target)),existing=state.vault.find(g=>g.id===currentGig);if(existing&&JSON.stringify(existing)!==JSON.stringify(editBaseline))throw Error('This show changed while you were editing. Copy your changes and reopen it.');parseEventSetlist(f.customSetlist,f.artist);parseEventTimes(f.setTimes);reviewSpotifyTracks(f.customSetlist,f.setlistTracks,f.artist);const g=normaliseGig({...existing,...f,acts:parseActs(f.musicActs),id:existing?.id||uid(),updatedAt:new Date().toISOString()});if(vault.scope==='device'){
   const details=normaliseCalendarDetails({bio:f.calendarBio,bioSource:f.calendarBioSource,
    album:f.calendarAlbum,albumSource:f.calendarAlbumSource,youtube:f.calendarYouTube});
   if(f.calendarBio&&!details.bioSource||f.calendarAlbum&&!details.albumSource)throw Error('Add an HTTPS source for the biography or album.');
   if(f.calendarYouTube&&!details.youtube)throw Error('Enter a YouTube video link.');
   g.calendarDetails=details;
  }
  if(vault.scope==='device')g.planning=normalisePlan({intention:f.planIntention,ticket:f.planTicket,group:f.planGroup,
  withFriends:f.withFriends==='on',count:f.friendCount,companions:String(f.companionNames||'').split('\n')});
  if(state.vault.some(x=>x.id!==g.id&&sameGig(x,g)))throw new Error('This show is already in your vault. Open it to add more tickets.');const next=structuredClone(state);next.vault=next.vault.filter(x=>x.id!==g.id).concat(g);await commit(next);closeModal();render();detail(g.id);toast('Show saved. Add your tickets below.');}catch(err){toast(err.message);ev.submitter.disabled=false;}finally{saving=false;}
 });
 $('#watch-form')?.addEventListener('submit',async ev=>{ev.preventDefault();if(saving)return;saving=true;ev.submitter.disabled=true;try{const f=Object.fromEntries(new FormData(ev.target));if(currentWatch&&JSON.stringify(state.watchlist.find(w=>w.id===currentWatch))!==JSON.stringify(watchBaseline))throw Error('This watch changed while you were editing. Copy your changes and reopen it.');const w=normaliseWatch({...f,id:currentWatch||uid(),ticketek:f.ticketek==='on',tixel:f.tixel==='on'});const next=structuredClone(state);if(next.watchlist.some(x=>x.id!==w.id&&x.query.toLowerCase()===w.query.toLowerCase()&&x.city.toLowerCase()===w.city.toLowerCase()))throw new Error('You are already watching this artist in this city.');next.watchlist=next.watchlist.filter(x=>x.id!==w.id).concat(w);await commit(next);closeModal();render();toast('Watch saved.');}catch(err){toast(err.message);ev.submitter.disabled=false;}finally{saving=false;}});
}
document.addEventListener('error',ev=>{if(!ev.target.matches?.('.poster-art,.detail-poster'))return;const img=ev.target;img.classList.add('artwork-unavailable');img.alt='Poster image is currently unavailable. Open the poster source to view it.';img.removeAttribute('src');},true);
document.addEventListener('click',async ev=>{
 const target=ev.target.closest('[data-action]');if(!target)return;const action=target.dataset.action,id=target.dataset.id;
 try {switch(action){
 case 'add':editGig();break;
 case 'venue-detail':closeModal();venueDetail(id);break;
 case 'placement-edit':editPlacement(id,target.dataset.position);break;
 case 'research-import':researchImport();break;
 case 'create-setlist-playlist':{
  const gig=state.vault.find(g=>g.id===id);if(!gig)break;
  if(!spotifyAccessToken){
   playlistTrackUris(gig);
   const response=await fetch('/api/spotify-config'),config=await response.json();
   if(!config.configured)throw Error('Spotify needs a developer app Client ID and the registered Mosh Moth redirect URI.');
   const auth=await spotifyAuthorization(config.clientId,config.redirectUri);
   sessionStorage.setItem('mosh.spotify.pending',JSON.stringify({verifier:auth.verifier,state:auth.state,gigId:id,redirectUri:config.redirectUri,clientId:config.clientId}));
   location.assign(auth.url);break;
  }
  const before=JSON.stringify(gig),scope=vault.scope;
  target.disabled=true;
  try{const url=await createSpotifyEventPlaylist(gig,spotifyAccessToken);
   if(vault.scope!==scope||JSON.stringify(state.vault.find(g=>g.id===id))!==before)throw Object.assign(Error('This show changed while creating the playlist. Add the playlist link through Edit show.'),{playlistUrl:url});
   const next=structuredClone(state),row=next.vault.find(g=>g.id===id);row.setlistPlaylistUrl=url;row.updatedAt=new Date().toISOString();
   try{await commit(next);}catch(error){error.playlistUrl=url;throw error;}
   toast('Spotify playlist created and linked to this show.');detail(id);
  }catch(error){if(error.playlistUrl)openModal(modalHead('Playlist created on Spotify')+`<p>The playlist was created, but the link could not be saved to this show. Copy it into Edit show.</p>${external(error.playlistUrl,'Open playlist','primary')}<p class="footnote">${e(error.playlistUrl)}</p>`);else throw error;}
  finally{target.disabled=false;}
  break;
 }
 case 'load-player':await loadPlayer(target);break;
 case 'load-player-fallback':target.dataset.fallback='1';await loadPlayer(target);break;
 case 'log-import':logImport();break;
 case 'discover-prev':await runDiscovery(lastSearch,discoveryPage-1);break;
 case 'discover-next':await runDiscovery(lastSearch,discoveryPage+1);break;
 case 'tour-search':{const w=state.watchlist.find(w=>w.id===id);view='hunt';history.replaceState(null,'','#hunt');render();const f=$('#discover-form');f.closest('details').open=true;f.elements.q.value=w.query;f.elements.city.value='';await runDiscovery({q:w.query,city:''});break;}
 case 'save-setlist':{const candidate=setlistCandidates[Number(target.dataset.index)],g=state.vault.find(g=>g.id===currentGig);if(!candidate||!g)break;
 const [day,month,year]=String(candidate.eventDate||'').split('-');const fold=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
 if(g.date!==[year,month,day].join('-')||fold(g.artist)!==fold(candidate.artist?.name)||fold(g.venue)!==fold(candidate.venue?.name))throw Error('Artist, date and venue must match before saving. Review this candidate manually.');
 if(g.customSetlist)throw Error('Your manual setlist is preserved. Copy any additional songs through Edit show.');
 const setlist=formatSetlistFmCandidate(candidate);
 const next=structuredClone(state),row=next.vault.find(g=>g.id===currentGig);row.customSetlist=setlist;row.setlistUrl=candidate.url;row.updatedAt=new Date().toISOString();await commit(next);toast('Reviewed setlist saved.');detail(currentGig);break;}
 case 'save-catalogue-time':{
  const event=discovery[Number(target.dataset.index)],suggestion=event?.listedStart,g=state.vault.find(row=>row.id===id);
  if(!sameCatalogueShow(g,suggestion)||g.setTimes)throw Error('The show changed or already has set times. Review it manually.');
  parseEventTimes(suggestion.setTimes);
  const next=structuredClone(state),row=next.vault.find(item=>item.id===id);
  row.setTimes=suggestion.setTimes;
  row.researchSources=[...new Set([...String(row.researchSources||'').split('\n').filter(Boolean),suggestion.sourceUrl])].join('\n');
  row.updatedAt=new Date().toISOString();await commit(next);render();toast('Sourced listed time added. Your other show details were preserved.');break;
 }
 case 'save-discovered':{const event=discovery[Number(target.dataset.index)];if(!event)break;const g=normaliseGig({...event,id:uid(),status:'Interested',setTimes:event.listedStart?.setTimes||'',researchSources:event.listedStart?.sourceUrl||'',notes:[event.lineup?'Listed artists (roles unconfirmed): '+event.lineup:'',event.info,'Source checked: '+event.checkedAt].filter(Boolean).join('\n'),faceValue:event.currency===state.settings.currency?(event.priceMin??''):'',cheapestSeen:event.currency===state.settings.currency?(event.priceMin??''):''});if(state.vault.some(x=>sameGig(x,g)))throw new Error('This show is already in your vault.');const next=structuredClone(state);next.vault.push(g);await commit(next);toast('Show saved to your vault.');break;}
case 'edit':closeModal();editGig(id);break;case 'detail':closeModal();detail(id);break;case 'setlist-search':await lookupSetlist(id,target);break;case 'close':closeModal();break;
 case 'filter':filter=target.dataset.value;render();break;
 case 'favorite':{const next=structuredClone(state),g=next.vault.find(g=>g.id===id);g.favorite=!g.favorite;await commit(next);render();break;}
 case 'import':importDialog();break;
 case 'encrypted-backup':encryptedBackupDialog();break;
 case 'backup':{const scope=vault.scope;target.disabled=true;await ensureAllFiles();if(vault.scope!==scope||!target.isConnected)break;download(`mosh-moth-full-${todayKey()}.json`,JSON.stringify(await fullBackup(state,tickets),null,2),'application/json');toast('Full backup downloaded. Keep it somewhere private.');render();break;}
 case 'csv':download('mosh-moth-shows.csv',csvExport(state.vault),'text/csv;charset=utf-8');break;
 case 'ics':case 'gig-ics':{const rows=action==='gig-ics'?state.vault.filter(g=>g.id===id):state.vault;if(!rows.some(g=>g.date&&g.status!=='Cancelled / postponed'))throw new Error('Add a show with a confirmed date first.');download('mosh-moth-calendar.ics',calendarExport(rows),'text/calendar;charset=utf-8');break;}
 case 'calendar-mode':calendarMode=target.dataset.value;render();break;
 case 'calendar-today':calendarDay=todayKey();render();break;
 case 'calendar-prev':case 'calendar-next':calendarDay=shiftPeriod(calendarMode,calendarDay,action==='calendar-prev'?-1:1);render();break;
 case 'calendar-clear':calendarFilters={};render();break;
 case 'availability-edit':editAvailability(id);break;
 case 'media-edit':editMedia(id,target.dataset.mediaId);break;
 case 'media-remove':confirmation('Remove this media file?','This removes the stored copy for this show.','media',id);break;
 case 'confirm-media':case 'media-favorite':{
  if(vault.scope!=='device')break;
  const file=tickets.find(item=>item.id===id&&item.kind==='media');
  if(!file)break;
  const next=structuredClone(state),gig=next.vault.find(item=>item.id===file.gigId);
  const item=gig?.media?.find(row=>row.id===id);
  if(!item)break;
  const remove=action==='confirm-media';
  if(remove)gig.media=gig.media.filter(row=>row.id!==id);
  else item.favorite=!item.favorite;
  await commit(next,[],remove?[id]:[]);
  if(remove){
   const key='device:'+id;
   if(posterUrls.has(key)){URL.revokeObjectURL(posterUrls.get(key));posterUrls.delete(key);}
   closeModal();
  }
  render();
  if(remove&&view!=='media')detail(gig.id);
  break;
 }
 case 'calendar-download':calendarShareDialog();break;
 case 'calendar-prefer':{
  if(vault.scope!=='device')break;
  const gig=state.vault.find(row=>row.id===id),group=gig&&effectivePlan(gig).group;
  if(!group)break;
  const next=structuredClone(state),calendar=normaliseCalendarSettings(next.settings.calendar);
  const selected=calendar.preferred.find(row=>row.group===group);
  calendar.preferred=calendar.preferred.filter(row=>row.group!==group);
  if(selected?.gigId!==id){
   if(calendar.preferred.length>=500)throw Error('This vault already has 500 saved comparisons.');
   calendar.preferred.push({group,gigId:id});
  }
  next.settings.calendar=calendar;
  await commit(next);render();break;
 }
 case 'add-watch':editWatch();break;case 'edit-watch':editWatch(id);break;
 case 'remove-gig':confirmation('Remove this show?','This removes the show and its attached files from the current workspace. In account mode the removal syncs to your other devices. Export a backup first if you want to keep a copy.','gig',id);break;
 case 'confirm-gig':{const next=structuredClone(state);next.vault=next.vault.filter(g=>g.id!==id);await commit(next,[],(state.assets||tickets).filter(t=>t.gigId===id).map(t=>t.id));closeModal();render();toast('Show removed.');break;}
 case 'remove-watch':confirmation('Remove this watch?','This removes the artist from your watchlist.','watch',id);break;
 case 'confirm-watch':{const next=structuredClone(state);next.watchlist=next.watchlist.filter(w=>w.id!==id);await commit(next);closeModal();render();toast('Watch removed.');break;}
 case 'remove-ticket':confirmation('Remove this ticket file?','This removes the file from the current workspace. In account mode the removal syncs to your other devices. Your original downloaded file is unchanged.','ticket',id);break;
 case 'confirm-ticket':{const gigId=tickets.find(t=>t.id===id)?.gigId;await commit(state,[],[id]);closeModal();render();detail(gigId);toast('Ticket file removed.');break;}
 case 'download-ticket':{const t=await vault.file(id);download(t.name,t.blob,t.blob.type);break;}
 case 'view-ticket':{const t=await vault.file(id);closeModal();previewUrl=URL.createObjectURL(t.blob);openModal(modalHead(t.name,'YOUR SAVED TICKET')+`<p class="footnote">This is your saved file. Check provider instructions for entry.</p>${t.blob.type==='application/pdf'?`<iframe class="ticket-preview" title="Ticket PDF" src="${previewUrl}"></iframe>`:`<img class="ticket-image" src="${previewUrl}" alt="${e(t.name)}">`}<div class="modal-actions">${button('← Back to show','detail','secondary',`data-id="${e(t.gigId)}"`)}${button('Download file ↓','download-ticket','primary',`data-id="${e(t.id)}"`)}</div>`);break;}
 }}catch(err){toast(err.message||'Something went wrong. Your existing data is still saved.');target.disabled=false;}
});
$('#modal').addEventListener('cancel',ev=>{ev.preventDefault();closeModal();});
$('#modal').addEventListener('click',ev=>{if(ev.target===$('#modal')){const r=$('#modal').getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closeModal();}});
window.addEventListener('hashchange',()=>{view=location.hash.slice(1)||'shows';closeModal();render();window.scrollTo(0,0);$('#main').focus();});
try {await vault.open();render();}catch(err){$('#app').innerHTML=`<main class="fatal">${image('moth')}<h1>Your vault needs browser storage.</h1><p>${e(err.message)}</p><p>Enable storage for this site, then reload. Your data cannot be saved until storage is available.</p></main>`;}

bulletShare('mosh-moth',async()=>state.vault.filter(g=>g.status!=='Cancelled / postponed').map(g=>({
 id:g.id,title:g.artist,date:g.date,kind:'concert',venue:g.venue||'',time:g.time||'',
 acts:g.memory?.acts?.length?g.memory.acts.map(a=>({artist:a.artist,songs:a.songs.map(s=>s.title)})):[{artist:g.artist,songs:[]},...String(g.supports||'').split(/[,\n]/).map(artist=>artist.trim()).filter(Boolean).map(artist=>({artist,songs:[]}))],paid:g.paid,status:g.status
})));


async function ensureAllFiles(){for(const a of state.assets||[])await vault.file(a.id);}
installAccountUI({vault,getState:()=>state,getTickets:()=>tickets,commit,openModal,closeModal,modalHead,render,toast,download});
window.addEventListener('online',()=>void vault.sync().then(()=>{if(!$('#modal').open)render();}).catch(()=>{}));
window.setInterval(()=>{if(vault.scope!=='device'&&!vault.busy&&!$('#modal').open&&!document.activeElement?.closest('form'))void vault.sync().then(render).catch(()=>{});},15000);
window.addEventListener('pagehide',()=>{for(const url of posterUrls.values())URL.revokeObjectURL(url);});
// Account caches stay hidden until the shared session is verified on each load.
const rememberedAccount=localStorage.getItem('mosh.account.workspace');
if(rememberedAccount){try{const info=await vault.accountInfo();if(info.accountId===rememberedAccount){await vault.useAccount();render();}else {localStorage.removeItem('mosh.account.workspace');toast('Account workspace closed. Sign in to reopen it.');}}catch{toast('Account unavailable. Device vault is open; sign in to reopen the account workspace.');}}
if(location.search.includes('code=')||location.search.includes('error=')){
 const params=new URLSearchParams(location.search),savedPending=sessionStorage.getItem('mosh.spotify.pending');
 sessionStorage.removeItem('mosh.spotify.pending');
 history.replaceState(null,'',location.pathname+location.hash);
 try{
  const pending=savedPending?JSON.parse(savedPending):null;
  if(params.get('error'))throw Error('Spotify authorization was cancelled or declined.');
  if(!pending||!params.get('state')||params.get('state')!==pending.state)throw Error('Spotify authorization state did not match. Try connecting again.');
  const token=await spotifyToken({...pending,code:params.get('code')});
  if(!token.access_token||!String(token.scope||'').split(' ').includes('playlist-modify-private'))throw Error('Spotify did not grant private playlist access.');
  spotifyAccessToken=token.access_token;
  if(state.vault.some(g=>g.id===pending.gigId))detail(pending.gigId);
  toast('Spotify connected for this tab. Review the tracks, then create the playlist.');
 }catch(error){toast(error.message);}
}
