import test from 'node:test';
import assert from 'node:assert/strict';
import {normaliseGig,emptyState,mergeBackup} from '../src/data.mjs';
import {normaliseMemory,previewAudit,applyAudit,posterMarkup} from '../src/memories.mjs';
const g=normaliseGig({id:'one',artist:'Synthetic Band',date:'2025-01-02',venue:'Test Hall',status:'Attended'});
const state=()=>({...emptyState(),vault:[structuredClone(g)]});
const row=()=>({gigId:'one',artist:g.artist,date:g.date,venue:g.venue,attendanceVerified:true,poster:{kind:'not-found'},acts:[{artist:g.artist,songs:[{title:'Synthetic Song',encore:'1'}],completeness:'partial',sourceUrls:['https://example.org/evidence']}]});
test('audit requires exact attended performance and provenance',()=>{
 const p=previewAudit(state(),{shows:[row()]});assert.equal(p[0].error,'');assert.equal(p[0].memory.acts[0].completeness,'partial');
 for(const changed of [{date:'2025-01-03'},{venue:'Another Hall'},{attendanceVerified:false}])assert.ok(previewAudit(state(),{shows:[{...row(),...changed}]})[0].error);
 assert.throws(()=>normaliseMemory({acts:[{artist:'A',songs:['Song']}]}),/source/);
 assert.throws(()=>normaliseMemory({poster:{kind:'official-event'}}),/source/);
});
test('research import is repeatable, selected and preserves manual metadata by default',()=>{
 const preview=previewAudit(state(),[row()]);const first=applyAudit(state(),preview,[0]);assert.equal(first.added,1);
 const manual=structuredClone(first.next);manual.vault[0].memory.notes='My own note';assert.equal(applyAudit(manual,preview,[0]).added,0);assert.equal(applyAudit(manual,preview,[]).added,0);
 assert.equal(applyAudit(first.next,preview,[0],true).added,0);assert.equal(mergeBackup(emptyState(),first.next).next.vault[0].memory.acts[0].songs[0].title,'Synthetic Song');
});
test('poster fallback escapes content, labels recreation and does not invent unknown times',()=>{
 const html=posterMarkup({...g,artist:'<script>alert(1)</script>',supports:'Support & Co',time:''});assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('Recreated commemorative poster'));assert.ok(!html.includes('Recorded doors'));assert.ok(!html.includes('21:00'));
});
