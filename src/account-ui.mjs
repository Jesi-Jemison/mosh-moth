import {escapeHtml as e,posterMarkup,previewAudit,applyAudit,normaliseMemory} from './memories.mjs';
import {uid} from './data.mjs';
import {cloudState,migrationPreview} from './sync-core.mjs';
const button=(label,action)=>`<button type="button" class="secondary" data-cloud="${action}">${label}</button>`;
export function accountPanel(vault){
 const account=vault.scope!=='device';
 return `<section class="panel full"><h2>Jesicat account &amp; device sync</h2><p>Your original device vault stays separate. Opening an account does not upload this device's shows.</p><p id="cloud-status" role="status">${e(vault.status)}</p>${account?`<p>Account workspace: ${e(vault.scope)}</p><div class="stack">${button('Sync now','sync')}${button('Preview device-vault migration','migrate')}${button('Review conflicts','conflicts')}${button('Download all files for offline use','files')}${button('Close account workspace','device')}</div><label><input id="bullet-consent" type="checkbox" ${vault.value.state.settings.bulletEnabled?'checked':''}> Allow Bullet on this Jesicat account to read concert details and reviewed setlists</label><p class="footnote">Ticket files, booking references and personal notes are never sent to Bullet. Select concerts in Bullet after enabling this permission.</p>`:`<div class="stack"><a class="secondary" href="https://hyper.jesicat.online/settings" target="_blank" rel="noopener noreferrer">Sign in / sign out in Jesicat account settings ↗</a>${button('Preview account vault','check')}${button('Open account workspace on this device','open')}</div>`}<p class="footnote">Offline edits are saved on this device and sync when reconnected. A conflict pauses sync until you choose which version to keep. Closing an account hides its cache; signing out of Jesicat takes effect at the next account check.</p></section>`;
}
export function installAccountUI({vault,getState,getTickets,commit,openModal,closeModal,modalHead,render,toast,download}){
 const run=async(fn)=>{try{await fn();render();}catch(err){toast(err.message);}};
 let audit=[];
 document.addEventListener('change',event=>{
  if(event.target.id==='bullet-consent')void run(async()=>{const next=structuredClone(getState());next.settings.bulletEnabled=event.target.checked;await commit(next);await vault.sync();});
 });
 document.addEventListener('click',async event=>{
  const control=event.target.closest('[data-cloud]');if(!control)return;
  control.disabled=true;const action=control.dataset.cloud;
  await run(async()=>{
   if(action==='check'){
    const info=await vault.accountInfo();
    if(!info.accountId){toast('Sign in through Jesicat account settings first.');return;}
    const account=cloudState(info.data||{vault:[],watchlist:[]});
    const device=getState();
    const preview=migrationPreview(account,device);
    openModal(modalHead('Preview vault recovery')+
      `<p>Jesicat account shows: ${account.vault.length} · Files: ${account.assets.length}.</p>`+
      `<p>Device shows: ${device.vault.length} · Files: ${getTickets().length}.</p>`+
      `<p>A device migration would add ${preview.added} shows and keep ${preview.skipped} existing account matches.</p>`+
      '<p>This preview reads both copies. Open the account workspace to view its shows. To bring device-only shows across, back up this device first and use Preview device-vault migration.</p>');
   }
   if(action==='open'){await vault.useAccount();localStorage.setItem('mosh.account.workspace',vault.scope);}
   if(action==='device'){await vault.useDevice();localStorage.removeItem('mosh.account.workspace');closeModal();}
   if(action==='sync')await vault.sync();
   if(action==='migrate'){
    if(vault.value.meta.conflict)throw Error('Resolve account conflicts before migration.');
    const preview=await vault.migration();
    openModal(modalHead('Review device-vault migration')+`<p>${preview.added} shows to add; ${preview.skipped} existing shows kept. ${preview.tickets.length} file copies to check. This uploads concert details and supported files to your private Jesicat account.</p><p>The original device vault and any saved placements remain available on this device. Existing account edits win.</p>${button('Migrate these shows and files','confirm-migrate')}`);
   }
   if(action==='confirm-migrate'){await vault.migrate();closeModal();toast('Device vault merged. Check sync status for any pending files.');}
   if(action==='files'){for(const a of getState().assets||[])await vault.file(a.id);toast('All current files are cached on this device.');}
   if(action==='conflicts'){
    const c=vault.value.meta.conflict;if(!c){toast('No conflicts need review.');return;}
    openModal(modalHead('Choose which changes to keep')+`<p>Both versions are kept until you choose. Deletion conflicts are shown as “Removed”.</p><form id="conflict-form">${c.conflicts.map((x,i)=>`<fieldset><legend>${e(x.key)} · ${e(x.field||x.reason||'record')}</legend>${['local','remote'].map(side=>`<label><input type="radio" name="choice${i}" value="${side}" required> ${side==='local'?'This device':'Account'}<pre class="conflict-value">${e(x[side]===undefined?'Removed':JSON.stringify(x[side],null,2))}</pre></label>`).join('')}</fieldset>`).join('')}<button class="primary">Save choices and sync</button></form>`);
    document.querySelector('#conflict-form').onsubmit=ev=>{ev.preventDefault();void run(async()=>{const f=new FormData(ev.target);await vault.resolve(c.conflicts.map((_,i)=>f.get('choice'+i)));closeModal();});};
   }
   if(action==='research'){
    openModal(modalHead('Review poster and setlist research')+`<p>Choose the private audit JSON. Records must match attended shows by ID, artist, date and venue. Nothing changes until you select records and confirm.</p><input id="audit-file" type="file" accept="application/json,.json" aria-label="Research JSON"><div id="audit-preview" aria-live="polite"></div>`);
    document.querySelector('#audit-file').onchange=async ev=>{try{
     const f=ev.target.files[0];if(!f)return;if(f.size>3000000)throw Error('Use a research file under 3 MB.');audit=previewAudit(getState(),JSON.parse(await f.text()));
     document.querySelector('#audit-preview').innerHTML=`<form id="audit-form"><p>${audit.filter(x=>!x.error).length} matching records · ${audit.filter(x=>x.error).length} need correction</p>${audit.map((x,i)=>`<label><input type="checkbox" name="row" value="${i}" ${x.error?'disabled':''}> ${e(x.artist)} · ${e(x.error|| (x.existing?'Existing memory preserved unless replacement enabled':'Ready for review'))}</label><details><summary>Research details</summary><pre class="conflict-value">${e(JSON.stringify(x.memory,null,2))}</pre></details>`).join('')}<label><input type="checkbox" name="replace"> Replace existing memory details on selected shows</label><button class="primary">Import selected research</button></form>`;
     document.querySelector('#audit-form').onsubmit=ev=>{ev.preventDefault();void run(async()=>{const f=new FormData(ev.target),result=applyAudit(getState(),audit,f.getAll('row').map(Number),f.has('replace'));await commit(result.next);closeModal();toast(result.added+' concert memories updated.');});};
    }catch(e){document.querySelector('#audit-preview').textContent=e.message;}};
   }
   if(action==='memory-edit'){
    const g=getState().vault.find(g=>g.id===control.dataset.id);if(!g)return;
    const p=g.memory?.poster||{};
    openModal(modalHead('Poster for '+g.artist)+posterMarkup(g)+`<form id="poster-form"><p>Use an official event poster where available, or keep the original typographic commemorative card. Official artwork needs its source.</p><label>Poster image (optional)<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label><label>Artwork type<select name="kind">${['official-event','official-tour','recreated','not-found'].map(k=>`<option ${p.kind===k?'selected':''}>${k}</option>`).join('')}</select></label><label>Source URL<input name="sourceUrl" type="url" value="${e(p.sourceUrl||'')}"></label><label>Attribution<input name="attribution" value="${e(p.attribution||'')}"></label><label>Match confidence<select name="matchConfidence">${['unknown','high','medium','low'].map(k=>`<option ${p.matchConfidence===k?'selected':''}>${k}</option>`).join('')}</select></label><label>Image crop focus<select name="position">${['center','top','bottom'].map(k=>`<option ${p.position===k?'selected':''}>${k}</option>`).join('')}</select></label><label>Research notes<textarea name="notes">${e(g.memory?.notes||'')}</textarea></label><button class="primary">Save poster details</button></form>`);
    document.querySelector('#poster-form').onsubmit=ev=>{ev.preventDefault();void run(async()=>{
     if(JSON.stringify(getState().vault.find(x=>x.id===g.id))!==JSON.stringify(g))throw Error('This concert changed while editing its poster. Copy your changes and reopen it.');
     const f=new FormData(ev.target),file=f.get('image'),hasFile=file?.size>0;
     if(hasFile&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>15728640))throw Error('Use PNG, JPEG or WebP up to 15 MB.');
     const assetId=hasFile?uid():p.assetId||'';const memory=normaliseMemory({...g.memory,notes:f.get('notes'),reviewStatus:'reviewed',poster:{...p,...Object.fromEntries(f),assetId}});
     const next=structuredClone(getState());next.vault.find(x=>x.id===g.id).memory=memory;
     await commit(next,hasFile?[{id:assetId,gigId:g.id,kind:'poster',name:file.name,blob:file,addedAt:new Date().toISOString()}]:[],hasFile&&p.assetId?[p.assetId]:[]);closeModal();toast('Poster details saved.');
    });};
   }
   if(action==='cache-poster'){await vault.file(control.dataset.id);toast('Poster downloaded.');}
  });control.disabled=false;
 });
}
