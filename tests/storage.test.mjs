import test from 'node:test';
import assert from 'node:assert/strict';
import {indexedDB} from 'fake-indexeddb';
import {emptyState,normaliseGig} from '../src/data.mjs';
globalThis.indexedDB=indexedDB;
const {loadScope,saveScope,load}=await import('../src/storage.mjs');
test('legacy vault survives account writes; stale tab writes abort atomically',async()=>{
 const original=await loadScope();const guest={...emptyState(),vault:[normaliseGig({id:'legacy',artist:'Synthetic Legacy'})]};
 await saveScope('device',{state:guest,tickets:[],meta:{}},original.version);
 assert.equal((await load()).state.vault[0].id,'legacy');
 const user=await loadScope('account-a');const blob=new Blob(['synthetic file'],{type:'image/png'});
 const saved=await saveScope('account-a',{state:emptyState(),tickets:[{id:'file',gigId:'show',blob}],meta:{dirty:true}},user.version);
 assert.equal((await loadScope('account-a')).tickets[0].blob.size,blob.size);
 await assert.rejects(()=>saveScope('account-a',{state:guest,tickets:[],meta:{}},user.version),/another tab/);
 assert.equal((await loadScope('account-a')).version,saved.version);assert.equal((await loadScope('account-a')).tickets.length,1);
 assert.equal((await loadScope('account-b')).tickets.length,0);assert.equal((await loadScope()).state.vault.length,1);
});

test('backup manifest checks bytes, completeness and identity without requiring a cloud connection',async()=>{
 const {fullBackup,verifyBackupAttachments}=await import('../src/storage.mjs');
 globalThis.FileReader=class {
  async readAsDataURL(blob){
   this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
   this.onload();
  }
 };
 const show=normaliseGig({id:'gig',artist:'Fixture'});
 const file={id:'clip',gigId:'gig',kind:'media',name:'clip.webm',blob:new Blob(['clip'],{type:'video/webm'})};
 const state={...emptyState(),vault:[show],assets:[{id:file.id,gigId:show.id}]};
 const backup=await fullBackup(state,[file]);
 const ids=new Map([['gig','existing-gig']]);
 const result=await verifyBackupAttachments(backup,ids);
 assert.equal(result.verified,true);
 assert.equal(result.files[0].gigId,'existing-gig');
 assert.equal(await result.files[0].blob.text(),'clip');
 await assert.rejects(fullBackup(state,[]),/missing or duplicated/);
 await assert.rejects(verifyBackupAttachments({...backup,tickets:[]},ids),/manifest is incomplete/);
 const changed={...backup.tickets[0],data:'data:video/webm;base64,ZmxpcA=='};
 await assert.rejects(verifyBackupAttachments({...backup,tickets:[changed]},ids),/checksum/);
 await assert.rejects(verifyBackupAttachments({...backup,tickets:[{...backup.tickets[0],name:'other.webm'}]},ids),/metadata check/);
 const {attachmentManifest,...legacy}=backup;
 assert.equal((await verifyBackupAttachments(legacy,ids)).verified,false);
});
