import {accountRequest} from './cloud.mjs';

const CONCERT_FIELDS=['id','title','date','start','venue','city','address','supports','tour','genre','status'];
const BUSY_FIELDS=['id','title','date','endDate','start','finish','busy','status'];

export function hostedSnapshot(kind,entries){
 const fields=kind==='busy'?BUSY_FIELDS:CONCERT_FIELDS;
 return entries.map(entry=>Object.fromEntries(fields.filter(key=>Object.hasOwn(entry,key)).map(key=>[key,entry[key]])));
}

export function hostedControls(hasBusy){
 return `<details id="hosted-calendar"><summary>Hosted subscriptions</summary>
 <p>Publish the dates and concert facts selected above. Personal notes, tickets, companions and source links stay out of this subscription. Apply changes here whenever you want the feed to update.</p>
 <label>Snapshot <select name="hostedKind"><option value="concerts">Concerts in this view</option>${hasBusy?'<option value="busy">Busy times in this view</option>':''}</select></label>
 <div class="stack">
 <button type="button" class="secondary" data-hosted="create">Publish this snapshot</button>
 <button type="button" class="secondary" data-hosted="list">Manage subscriptions</button>
 </div>
 <p data-hosted-status role="status"></p><div data-hosted-result></div></details>`;
}

export function bindHostedControls(form,getSnapshot,blocks){
 const panel=form.querySelector('#hosted-calendar');
 const status=panel.querySelector('[data-hosted-status]');
 const result=panel.querySelector('[data-hosted-result]');
 let rows=[], busy=false, owner='';
 const add=(tag,content,parent)=>{
  const element=document.createElement(tag);element.textContent=content;parent.append(element);return element;
 };
 const addButton=(label,action,id,parent)=>{
  const button=add('button',label,parent);button.type='button';button.className='secondary';
  button.dataset.hosted=action;button.dataset.id=id;
 };
 const displayList=()=>{
  result.replaceChildren();
  if(!rows.length){add('p','No active subscriptions.',result);return;}
  const list=add('ul','',result);
  for(const row of rows){
   const item=add('li',`${row.kind==='busy'?'Busy calendar':'Concert calendar'} · updated ${String(row.updated_at).slice(0,10)} · expires ${String(row.expires_at).slice(0,10)}`,list);
   const controls=add('div','',item);controls.className='stack';
   addButton('Update with this view','replace',row.id,controls);
   addButton('Revoke','confirm-revoke',row.id,controls);
  }
 };
 const request=async (action,parameters={})=>{
  const session=await accountRequest();
  if(!session.accountId)throw Error('Sign in to Jesicat before publishing or managing subscriptions.');
  if(owner&&owner!==session.accountId){
   rows=[];owner='';result.replaceChildren();throw Error('The Jesicat account changed. Reload the subscription list.');
  }
  owner=session.accountId;
  return (await accountRequest({action:'mosh-feed-'+action,accountId:owner,...parameters})).subscription;
 };
 const load=async()=>{
  const records=await request('list');
  rows=records.filter(row=>!row.revoked_at&&Date.parse(row.expires_at)>Date.now());
 };
 const displayCredentials=token=>{
  result.replaceChildren();
  add('p','Copy the address and password now. The password is shown once. Use a calendar client that supports HTTP authentication.',result);
  add('p','Address: '+new URL('/api/v1/subscriptions',location.origin).href,result);
  add('p','Username: mosh',result);
  const label=add('label','Calendar password',result);
  const field=add('input','',label);field.readOnly=true;field.value=token;
 };
 panel.addEventListener('click',async event=>{
  const button=event.target.closest('[data-hosted]');
  if(!button||busy)return;
  const action=button.dataset.hosted;
  const row=rows.find(item=>item.id===button.dataset.id);
  if(action==='confirm-revoke'&&row){
   add('p','Revocation stops future updates for everyone with the password.',button.parentElement);
   addButton('Confirm revocation','revoke',row.id,button.parentElement);button.remove();return;
  }
  busy=true;button.disabled=true;status.textContent='Checking Jesicat…';
  try{
   if(action==='list'){await load();displayList();status.textContent='Subscriptions loaded.';return;}
   if(action==='revoke'&&row){await request('revoke',{id:row.id});await load();displayList();status.textContent='Subscription revoked.';return;}
   const kind=row?.kind||form.elements.hostedKind.value;
   const entries=hostedSnapshot(kind,kind==='busy'?blocks:getSnapshot());
   if(!entries.length)throw Error('There are no matching entries to publish in this view.');
   if(action==='create'){
    const subscription=await request('create',{kind,entries});
    displayCredentials(subscription.token);status.textContent='Snapshot published.';return;
   }
   if(action==='replace'&&row){
    row.revision=await request('replace',{id:row.id,revision:row.revision,entries});
    await load();displayList();status.textContent='Subscription updated.';
   }
  }catch(error){status.textContent=error.message||'Could not update the subscription.';}
  finally{busy=false;button.disabled=false;}
 });
}
