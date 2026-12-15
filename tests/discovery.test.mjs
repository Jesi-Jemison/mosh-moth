import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseList,mapEvent,mergeLog} from '../src/discovery.mjs';
import {searchEvents} from '../api/events.mjs';
test('history list handles plain names, quoted CSV, pipes and tabs',()=>{
 assert.equal(parseList('Band One\nBand Two')[1].status,'Attended');
 const a=parseList('artist,date,venue,city,notes\n"Band, One",2025-12-12,Enmore,Sydney,"Great, night"');assert.equal(a[0].artist,'Band, One');assert.equal(a[0].notes,'Great, night');
 assert.equal(parseList('Band|2025-12-12|Enmore|Sydney')[0].venue,'Enmore');
 assert.equal(parseList('artist\tdate\nBand\t2025-12-12')[0].date,'2025-12-12');
 assert.throws(()=>parseList('Band,12/12/2025'));assert.throws(()=>parseList('"Unclosed'));assert.deepEqual(parseList(''),[]);
});
test('history import deduplicates without changing existing records',()=>{const rows=parseList('Band|2025-12-12|Enmore|Sydney\nBand|2025-12-12|Enmore|Sydney');const merged=mergeLog([],rows);assert.equal(merged.added,1);assert.equal(merged.skipped,1);assert.equal(mergeLog(merged.vault,rows).added,0);});
test('event data never invents openers or unavailable prices',()=>{const mapped=mapEvent({id:'a',name:'Band',dates:{start:{localDate:'2026-12-12',localTime:'19:00:00'}},_embedded:{attractions:[{name:'First Band'},{name:'Second Band'}],venues:[{name:'Enmore',city:{name:'Sydney'}}]}});assert.equal(mapped.supports,'');assert.equal(mapped.lineup,'First Band, Second Band');assert.equal(mapped.priceMin,null);assert.equal(mapped.venue,'Enmore');assert.equal(mapped.time,'19:00');});
test('key setup and provider failures are explicit',async()=>{const p=new URLSearchParams();assert.equal((await searchEvents(p,{key:''})).code,503);assert.equal((await searchEvents(p,{key:'secret',fetcher:async()=>({ok:false,status:429})})).code,429);assert.equal((await searchEvents(p,{key:'secret',fetcher:async()=>{throw Error('offline');}})).code,502);assert.equal((await searchEvents(new URLSearchParams('page=-1'),{key:'secret'})).code,400);});
test('search fixes country, supports all-Australia tours and sanitises provider response',async()=>{let sent;const result=await searchEvents(new URLSearchParams('q=Band&city=Sydney&from=2026-12-01&to=2026-12-31'),{key:'secret',fetcher:async u=>{sent=u;return {ok:true,json:async()=>({_embedded:{events:[{id:'a',name:'Band',priceRanges:[{min:50,max:100,currency:'AUD'}]}]},page:{number:0,totalPages:400,totalElements:10000}})};}});assert.equal(sent.searchParams.get('countryCode'),'AU');assert.equal(sent.searchParams.get('city'),'Sydney');assert.equal(sent.searchParams.get('keyword'),'Band');assert.equal(result.body.totalPages,20);assert.equal(result.body.events[0].priceMin,50);assert(!JSON.stringify(result.body).includes('secret'));});
