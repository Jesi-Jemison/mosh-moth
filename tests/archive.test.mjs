import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normaliseGig,mergeBackup,emptyState} from '../src/data.mjs';
import {musicUrl,choosePlayer,parseActs,actsText} from '../src/music.mjs';
import {previewResearch,applyResearch} from '../src/research.mjs';
import {resolveBandcamp,bandcampId} from '../api/bandcamp.mjs';
const gig=extra=>normaliseGig({id:'test-show',artist:'Test Band',date:'2025-01-01',venue:'Test Venue',status:'Attended',...extra});
const row=extra=>({gigId:'test-show',artist:'Test Band',date:'2025-01-01',venue:'Test Venue',matchStatus:'exact',eventUrl:'https://example.com/event',posterUrl:'https://example.com/poster.jpg',posterKind:'official-tour',genre:'Post-rock',acts:[{name:'Test Band',bandcampUrl:'https://test.bandcamp.com/album/test'}],...extra});
test('music player priority and safe embed URLs reject lookalikes and script injection',()=>{
 const a={name:'Band',bandcampUrl:'https://test.bandcamp.com/music',soundcloudUrl:'https://soundcloud.com/test-band/track',spotifyUrl:'https://open.spotify.com/artist/4yvcSjfu4PC0CYQyLy4wSq'};
 assert.equal(choosePlayer(a).provider,'Bandcamp');assert.equal(choosePlayer({...a,bandcampUrl:''}).provider,'SoundCloud');assert.equal(choosePlayer({...a,bandcampUrl:'',soundcloudUrl:''}).provider,'Spotify');
 for(const value of ['https://bandcamp.com.evil.test/album/a','http://test.bandcamp.com/music','https://test.bandcamp.com:99/music','https://bandcamp.com/EmbeddedPlayer/album=1/../../bad','javascript:alert(1)'])assert.equal(musicUrl(value,'bandcamp'),'');
 assert.equal(choosePlayer({name:'Band',spotifyUrl:'https://open.spotify.com/artist/4yvcSjfu4PC0CYQyLy4wSq'}).embed,'https://open.spotify.com/embed/artist/4yvcSjfu4PC0CYQyLy4wSq');
});
test('per-act links survive text editing, normalisation and backup merge',()=>{
 const acts=parseActs('Band | https://test.bandcamp.com/album/test | | https://open.spotify.com/artist/4yvcSjfu4PC0CYQyLy4wSq\nSupport | | https://soundcloud.com/support/track |');
 assert.deepEqual(parseActs(actsText(acts)),acts);const g=gig({genre:'Doom',acts});assert.deepEqual(mergeBackup(emptyState(),{vault:[g]}).next.vault[0].acts,acts);
});
test('research import fills empty fields and preserves memories, manual links, tour labels and repeated imports',()=>{
 const g=gig({notes:'My memory',genre:'Manual genre',ticketAccessUrl:'https://example.com/private',eventUrl:'https://example.com/manual'});
 const p=previewResearch([g],[row()]);assert.equal(p[0].error,'');const first=applyResearch([g],p).vault;assert.equal(first[0].eventUrl,g.eventUrl);assert.equal(first[0].genre,'Manual genre');assert.equal(first[0].notes,'My memory');assert.equal(first[0].posterKind,'official-tour');assert.equal(first[0].ticketAccessUrl,g.ticketAccessUrl);
 assert.equal(previewResearch(first,[row()])[0].changes.length,0);assert.equal(applyResearch(first,previewResearch(first,[row()])).vault.length,1);
});
test('research blocks wrong identity, non-attended rows and duplicates; conflicting dates only retain notes and band links',()=>{
 const g=gig();for(const change of [{date:'2025-01-02'},{venue:'Other venue'},{artist:'Other band'},{gigId:'other'}])assert(previewResearch([g],[row(change)])[0].error);
 assert(previewResearch([gig({status:'Interested'})],[row()])[0].error);assert(previewResearch([g],[row(),row()])[1].error);
 const p=previewResearch([g],[row({matchStatus:'conflict',notes:'Source date differs',supports:'Wrong support'})]);const out=applyResearch([g],p).vault[0];assert.equal(out.eventUrl,'');assert.equal(out.posterUrl,'');assert.equal(out.supports,'');assert.equal(out.researchNotes,'Source date differs');assert.equal(out.acts.length,1);
});
test('research rechecks identity and empty fields at save time',()=>{
 const g=gig(),p=previewResearch([g],[row()]);assert.equal(applyResearch([{...g,date:'2025-02-02'}],p).updated,0);const out=applyResearch([{...g,genre:'Edited after preview'}],p).vault[0];assert.equal(out.genre,'Edited after preview');
});
test('sourced event setlist and times fill blanks without replacing manual edits',()=>{
 const suggestion=row({sources:['https://example.com/show'],customSetlist:'Act: Test Band\nOpening Song',setTimes:'Advertised | Doors | 19:00'});
 const blank=gig();const preview=previewResearch([blank],[suggestion]);
 assert(preview[0].changes.includes('customSetlist'));assert(preview[0].changes.includes('setTimes'));
 const filled=applyResearch([blank],preview).vault[0];
 assert.equal(filled.customSetlist,suggestion.customSetlist);assert.equal(filled.setTimes,suggestion.setTimes);
 assert.equal(filled.researchSources,'https://example.com/show');
 const manual=gig({customSetlist:'Act: Test Band\nMy Song',setTimes:'Actual | Test Band | 20:15'});
 const kept=applyResearch([manual],previewResearch([manual],[suggestion])).vault[0];
 assert.equal(kept.customSetlist,manual.customSetlist);assert.equal(kept.setTimes,manual.setTimes);
 assert.equal(previewResearch([blank],[{...suggestion,sources:[]}])[0].changes.includes('setTimes'),false);
 assert.equal(previewResearch([blank],[{...suggestion,matchStatus:'conflict'}])[0].changes.includes('customSetlist'),false);
 assert.equal(previewResearch([blank],[{...suggestion,setTimes:'Doors at seven'}])[0].changes.includes('setTimes'),false);
});
test('Bandcamp resolves only allowlisted public pages and never follows redirects',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response('<meta name="bc-page-properties" content="{&quot;item_type&quot;:&quot;a&quot;,&quot;item_id&quot;:12345}">');};
 assert.equal(bandcampId('<div data-tralbum="{&quot;current&quot;:{&quot;type&quot;:&quot;track&quot;,&quot;id&quot;:42}}">').id,42);
 const result=await resolveBandcamp('https://test.bandcamp.com/album/verified-test',fetcher);assert(result.embed.includes('album=12345/'));assert.equal(calls,1);
 await assert.rejects(resolveBandcamp('https://127.0.0.1/album/a',fetcher));assert.equal(calls,1);
 await assert.rejects(resolveBandcamp('https://test.bandcamp.com/album/redirect-test',async(_url,opts)=>{assert.equal(opts.redirect,'manual');return new Response('',{status:302,headers:{location:'http://127.0.0.1'}});}));
 const fetched=[];const root=await resolveBandcamp('https://absolute-test.bandcamp.com/music',async url=>{fetched.push(url);return new Response(fetched.length===1?'<a href="https://evil.test/album/skip">Skip</a><a href="https://absolute-test.bandcamp.com/album/real">Release</a>':'<meta name="bc-page-properties" content="{&quot;item_type&quot;:&quot;a&quot;,&quot;item_id&quot;:6789}">');});assert(root.embed.includes('album=6789/'));assert.equal(fetched[1],'https://absolute-test.bandcamp.com/album/real');
});
