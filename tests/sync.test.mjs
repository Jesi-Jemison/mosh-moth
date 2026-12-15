import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,normaliseGig} from '../src/data.mjs';
import {cloudState,mergeCloud,resolveCloud,equal,migrationPreview} from '../src/sync-core.mjs';
import {CloudVault} from '../src/cloud.mjs';
const gig=(id='one',extra={})=>normaliseGig({id,artist:'Synthetic Band',date:'2025-01-02',venue:'Test Hall',city:'Sydney',status:'Attended',createdAt:'2025-01-01',...extra});
const state=(rows=[])=>cloudState({...emptyState(),vault:rows});
const base=()=>state([gig()]);
test('independent fields merge; same-field edits and delete/edit conflicts need choices',()=>{
 const b=base(),l=structuredClone(b),r=structuredClone(b);l.vault[0].notes='local';r.vault[0].rating='5';
 let m=mergeCloud(b,l,r);assert.equal(m.conflicts.length,0);assert.equal(m.state.vault[0].notes,'local');assert.equal(m.state.vault[0].rating,'5');
 r.vault[0].notes='remote';m=mergeCloud(b,l,r);assert.equal(m.conflicts.length,1);assert.equal(resolveCloud(m,['remote']).vault[0].notes,'remote');
 l.vault=[];m=mergeCloud(b,l,r);assert.equal(m.conflicts.length,1);assert.equal(resolveCloud(m,['local']).vault.length,0);
 const withFile=base();withFile.assets=[{id:'f',gigId:'one',kind:'ticket',type:'image/png',size:10,name:'Synthetic',addedAt:'2025-01-01'}];
 const edited=structuredClone(withFile);edited.vault[0].notes='Keep this edit';const grouped=mergeCloud(withFile,edited,state());
 assert.equal(resolveCloud(grouped,['local']).assets.length,1);assert.equal(resolveCloud(grouped,['remote']).assets.length,0);
});
test('deletions propagate without resurrection; two independently-created duplicate shows are flagged',()=>{
 const b=base(),l=structuredClone(b);l.vault=[];assert.equal(mergeCloud(b,l,b).state.vault.length,0);
 const m=mergeCloud(state(),state([gig('local')]),state([gig('remote')]));assert.ok(m.conflicts.some(c=>c.reason?.startsWith('Possible duplicate')));
});
test('migration is repeatable and preserves account edits and file mappings',()=>{
 const a=base();a.vault[0].notes='account edit';const guest=state([gig('different')]);const p=migrationPreview(a,guest);
 assert.equal(p.added,0);assert.equal(p.next.vault[0].notes,'account edit');assert.equal(p.idMap.get('different'),'one');
 assert.equal(migrationPreview(p.next,guest).added,0);
});
function fixture(){
 const slots=new Map();let remote=state(),revision=null,online=true,account='user-a',failAfterWrite=false;
 const read=async scope=>structuredClone(slots.get(scope)||{state:state(),tickets:[],meta:{},version:0});
 const write=async(scope,value,version)=>{assert.equal(slots.get(scope)?.version||0,version,'stale local save');const v=structuredClone({...value,version:version+1});slots.set(scope,v);return v;};
 const request=async body=>{
  if(!online)throw Error('Offline');if(!body)return {accountId:account,revision,data:structuredClone(remote)};
  if(body.accountId!==account)throw Object.assign(Error('Account changed'),{status:401});
  if(body.revision!==revision)throw Object.assign(Error('Revision changed'),{status:409});
  remote=structuredClone(body.data);revision=(revision||0)+1;if(failAfterWrite){failAfterWrite=false;throw Error('Response lost');}return {revision};
 };
 return {read,write,request,slots,get remote(){return remote;},set remote(v){remote=structuredClone(v);revision=(revision||0)+1;},set online(v){online=v;},set account(v){account=v;},loseResponse(){failAfterWrite=true;}};
}
test('two sessions converge, offline queue survives restart, and a lost response is idempotent',async()=>{
 const f=fixture(),a=new CloudVault(f),b=new CloudVault({...f,read:async()=>({state:state(),tickets:[],meta:{},version:0}),write:async(_,v)=>({...structuredClone(v),version:0})});
 await a.open();await a.useAccount();await b.open();await b.useAccount();
 await a.commit(base());await a.sync();await b.sync();assert.equal(b.value.state.vault.length,1);
 f.online=false;const edit=structuredClone(a.value.state);edit.vault[0].notes='Offline note';await a.commit(edit);await assert.rejects(()=>a.sync(),/Offline/);
 const restored=new CloudVault(f);restored.scope='user-a';await restored.open();assert.equal(restored.value.state.vault[0].notes,'Offline note');assert.equal(restored.value.meta.dirty,true);
 f.online=true;f.loseResponse();await assert.rejects(()=>restored.sync(),/Response lost/);await restored.sync();assert.equal(f.remote.vault[0].notes,'Offline note');assert.equal(f.remote.vault.length,1);
 await b.sync();assert.equal(b.value.state.vault[0].notes,'Offline note');
});
test('remote conflict freezes edits and resolves without losing the other version',async()=>{
 const f=fixture(),a=new CloudVault(f);await a.open();await a.useAccount();await a.commit(base());await a.sync();
 const edit=structuredClone(a.value.state);edit.vault[0].notes='local';await a.commit(edit);const remote=structuredClone(f.remote);remote.vault[0].notes='remote';f.remote=remote;
 await a.sync();assert.ok(a.value.meta.conflict);assert.equal(a.value.meta.conflict.conflicts[0].remote,'remote');
 await assert.rejects(()=>a.commit(edit),/Resolve/);await a.resolve(['remote']);assert.equal(a.value.state.vault[0].notes,'remote');assert.equal(a.value.meta.conflict,null);
});
test('account switch hides cached workspace and cannot send queued data to the new account',async()=>{
 const f=fixture();let closed=0;const a=new CloudVault({...f,onClose:()=>closed++});await a.open();await a.useAccount();await a.commit(base());
 f.account='user-b';await assert.rejects(()=>a.sync(),/account changed/i);assert.equal(a.scope,'device');assert.equal(a.value.state.vault.length,0);assert.equal(closed,1);assert.equal(f.remote.vault.length,0);
});
test('private files upload before metadata, download on demand, and failures retain the local queue',async()=>{
 const f=fixture(),originalFetch=globalThis.fetch,uploaded=new Map();
 let fail=true;const request=async command=>{
  if(command?.action==='mosh-file-upload')return {url:'https://example.org/upload/'+command.id};
  if(command?.action==='mosh-file-download')return {url:'https://example.org/download/'+command.id};
  if(command?.action==='mosh-write'&&command.data.assets.length)assert.ok(uploaded.has('file'),'metadata must follow byte upload');
  return f.request(command);
 };
 globalThis.fetch=async(url,options)=>{if(fail)throw Error('Transfer offline');const id=url.split('/').at(-1);if(options?.method==='PUT'){uploaded.set(id,options.body);return new Response('{}');}return new Response(uploaded.get(id),{headers:{'Content-Type':'image/png'}});};
 try{
  const a=new CloudVault({...f,request});await a.open();await a.useAccount();
  await a.commit(base(),[{id:'file',gigId:'one',kind:'poster',name:'synthetic.png',blob:new Blob(['synthetic'],{type:'image/png'}),addedAt:'2025-01-01'}]);
  await assert.rejects(()=>a.sync(),/Transfer offline/);assert.equal(a.value.tickets.length,1);assert.equal(a.value.meta.dirty,true);assert.equal(f.remote.vault.length,0);
  fail=false;await a.sync();assert.equal(f.remote.assets[0].id,'file');
  const b=new CloudVault({...f,request,read:async()=>({state:state(),tickets:[],meta:{},version:0}),write:async(_,v)=>({...structuredClone(v),version:0})});
  await b.open();await b.useAccount();assert.equal(b.value.tickets.length,0);assert.equal((await b.file('file')).blob.size,9);
  f.remote=state();await b.sync();assert.equal(b.value.tickets.length,0,'remote deletion removes stale cache from backups');
 }finally{globalThis.fetch=originalFetch;}
});
test('a queued edit refuses to overwrite a sync that completed while the save was waiting',async()=>{
 const f=fixture(),a=new CloudVault(f);await a.open();await a.useAccount();
 let release;const block=new Promise(r=>release=r);const ahead=a.serial(async()=>{await block;await a.persist({...a.value,meta:{...a.value.meta,otherChange:true}});});
 const stale=a.commit(base());release();await ahead;await assert.rejects(()=>stale,/changed while saving/);assert.equal(a.value.state.vault.length,0);
});
