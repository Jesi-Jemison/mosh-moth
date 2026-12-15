// DOM integration checks, not a replacement for a visual/mobile browser audit.
import {JSDOM} from 'jsdom';
import {indexedDB} from 'fake-indexeddb';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {resolve,dirname} from 'node:path';
const html=await readFile('index.html','utf8');
const dom=new JSDOM(html,{url:'https://example.org/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window;Object.assign(w,{indexedDB,structuredClone,Blob,TextEncoder,TextDecoder,AbortSignal,fetch:async()=>Response.json({mode:'device',configured:true})});
w.crypto.randomUUID=randomUUID;w.URL.createObjectURL=()=> 'blob:synthetic-test';w.URL.revokeObjectURL=()=>{};w.scrollTo=()=>{};w.setInterval=()=>0;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
const context=dom.getInternalVMContext(),cache=new Map();
async function moduleAt(path){if(cache.has(path))return cache.get(path);const source=await readFile(path,'utf8');const mod=new vm.SourceTextModule(source,{context,identifier:path,initializeImportMeta(meta){meta.url=new URL('file://'+path).href;}});cache.set(path,mod);return mod;}
const entry=await moduleAt(resolve('src/app.mjs'));await entry.link((name,ref)=>moduleAt(resolve(dirname(ref.identifier),name)));await entry.evaluate();
const tick=()=>new Promise(r=>setTimeout(r,15));
const click=selector=>{const el=w.document.querySelector(selector);assert.ok(el,selector);el.click();};
const route=async name=>{w.location.hash=name;await tick();};
for(const name of ['shows','wallet','calendar','venues','hunt','log','watch','settings','roadmap']){await route(name);assert.ok(w.document.querySelector('main h1'),name);assert.ok(!w.document.querySelector('.fatal'),name);}
await route('settings');assert.ok(w.document.querySelector('[data-cloud="open"]'));
click('[data-cloud="check"]');await tick();assert.match(w.document.querySelector('#toast').textContent,/Sign in/);
const deviceFetch=w.fetch;
let recoveryReads=0;
w.fetch=async(input,options)=>{
 assert.equal(options.method,undefined);
 assert.equal(options.credentials,'include');
 recoveryReads++;
 return Response.json({accountId:'synthetic-owner',revision:3,data:{
  vault:[{id:'existing-show',artist:'Synthetic account show',date:'2025-01-01'}],watchlist:[],assets:[],
 }});
};
click('[data-cloud="check"]');await tick();
assert.match(w.document.querySelector('#modal').textContent,/Jesicat account shows: 1\b/);
assert.match(w.document.querySelector('#modal').textContent,/Device shows: 0\b/);
assert.equal(recoveryReads,1);
assert.equal(w.localStorage.getItem('mosh.account.workspace'),null);
click('#modal [data-action="close"]');
w.fetch=deviceFetch;
await route('shows');click('[data-action="add"]');const form=w.document.querySelector('#gig-form');assert.ok(form);
form.elements.artist.value='Synthetic UI Band';form.elements.date.value='2025-01-02';form.elements.venue.value='Synthetic Hall';form.elements.status.value='Attended';
form.requestSubmit(form.querySelector('button.primary'));await tick();await tick();
assert.match(w.document.querySelector('#modal').textContent,/Synthetic UI Band/);assert.match(w.document.querySelector('.poster-label').textContent,/Recreated/);
click('[data-action="placement-edit"]');
click('#jesi-spot');
let placement=w.document.querySelector('#placement-form');
assert.equal(placement.elements.position.value,'stage-left');
assert.equal(placement.elements.metres.value,'3');
placement.requestSubmit(placement.querySelector('button.primary'));await tick();await tick();
assert.match(w.document.querySelector('#modal').textContent,/Planned · General admission standing/);
click('[data-action="placement-edit"]:not([data-position])');
placement=w.document.querySelector('#placement-form');
placement.elements.type.value='reserved';
placement.elements.when.value='actual';
placement.elements.section.value='Balcony';
placement.elements.row.value='C';
placement.elements.seat.value='12';
placement.requestSubmit(placement.querySelector('button.primary'));await tick();await tick();
assert.match(w.document.querySelector('#modal').textContent,/Actual · Reserved seating/);
assert.match(w.document.querySelector('#modal').textContent,/Balcony · Row C · Seat 12/);
await route('venues');
assert.match(w.document.querySelector('#venue-results').textContent,/Synthetic Hall/);
const venueSearch=w.document.querySelector('#venue-search');
venueSearch.value='Other Hall';venueSearch.dispatchEvent(new w.Event('input'));
assert.equal(w.document.querySelector('[data-action="venue-detail"]'),null);
venueSearch.value='Sydney synthetic';venueSearch.dispatchEvent(new w.Event('input'));
click('[data-action="venue-detail"]');
assert.match(w.document.querySelector('#modal').textContent,/Synthetic UI Band/);
assert.match(w.document.querySelector('#modal a').href,/Synthetic\+Hall/);
click('#modal [data-action="detail"]');
assert.match(w.document.querySelector('#modal').textContent,/Seat 12/);
await route('calendar');
const exportFilter=w.document.querySelector('#calendar-filter-form');
exportFilter.elements.from.value='2025-01-01';
exportFilter.requestSubmit(exportFilter.querySelector('button.primary'));
click('[data-action="calendar-download"]');
assert.match(w.document.querySelector('#calendar-export-preview').textContent,/Synthetic UI Band/);
const onlyMaybe=w.document.querySelector('#calendar-share-form input[value="maybe"]');
onlyMaybe.checked=true;onlyMaybe.dispatchEvent(new w.Event('change',{bubbles:true}));
assert.match(w.document.querySelector('#calendar-export-preview').textContent,/No dated shows/);
onlyMaybe.checked=false;onlyMaybe.dispatchEvent(new w.Event('change',{bubbles:true}));
click('[data-format="dispatch"]');
assert.match(w.document.querySelector('#dispatch-preview').textContent,/No email is sent/);
const beforeHostedFetch=w.fetch;
const hostedCalls=[];
let activeHosted=true;
const hostedRecord={id:'f4a05f0a-f77d-4a36-b174-18b8d303c2a1',kind:'concerts',revision:1,updated_at:'2026-12-15T00:00:00Z',expires_at:'2099-12-31T00:00:00Z'};
w.fetch=async(input,options)=>{
 if(!options?.body)return Response.json({accountId:'synthetic-owner'});
 const command=JSON.parse(options.body);
 assert.equal(command.accountId,'synthetic-owner');
 hostedCalls.push(command);
 if(command.action==='mosh-feed-create')return Response.json({subscription:{id:hostedRecord.id,token:'a'.repeat(64),revision:1}});
 if(command.action==='mosh-feed-list')return Response.json({subscription:activeHosted?[hostedRecord]:[]});
 if(command.action==='mosh-feed-revoke'){activeHosted=false;return Response.json({subscription:true});}
 throw Error('Unexpected hosted calendar action');
};
click('#hosted-calendar summary');
click('[data-hosted="create"]');await tick();await tick();
assert.match(w.document.querySelector('[data-hosted-result]').textContent,/Username: mosh/);
assert.doesNotMatch(w.document.querySelector('[data-hosted-result]').textContent,/token=/);
assert.equal(hostedCalls[0].entries[0].title,'Synthetic UI Band');
assert.equal(hostedCalls[0].entries[0].links,undefined);
click('[data-hosted="list"]');await tick();await tick();
click('[data-hosted="confirm-revoke"]');click('[data-hosted="revoke"]');await tick();await tick();
assert.match(w.document.querySelector('[data-hosted-result]').textContent,/No active subscriptions/);
w.fetch=beforeHostedFetch;

await route('shows');
const dashboardYear=w.document.querySelector('#dashboard-year');assert.ok(dashboardYear);dashboardYear.value='2025';dashboardYear.dispatchEvent(new w.Event('change',{bubbles:true}));await tick();assert.match(w.document.querySelector('.year-dashboard').textContent,/0\.1/);assert.match(w.document.querySelector('.year-dashboard').textContent,/Jan1/);
click('#modal [data-action="close"]');await route('log');assert.equal(w.document.querySelectorAll('.poster-card').length,1);
click('[data-cloud="research"]');assert.ok(w.document.querySelector('#audit-file'));click('#modal [data-action="close"]');
click('[data-action="detail"]');
const originalFetch=w.fetch;
const setlistUrl='https://www.setlist.fm/setlist/synthetic';
w.fetch=async(input,options)=>{
 const url=new URL(input,w.location.href);
 if(url.pathname!=='/api/setlists')return originalFetch(input,options);
 assert.equal(url.origin,w.location.origin);
 assert.deepEqual(Object.fromEntries(url.searchParams),{
  artist:'Synthetic UI Band',date:'2025-01-02',city:'Sydney',venue:'Synthetic Hall'
 });
 return Response.json({total:1,setlists:[{
  url:setlistUrl,artist:{name:'Synthetic UI Band'},eventDate:'02-01-2025',
  sets:{set:[{song:[{name:'Synthetic Song'}]}]}
 }]});
};
click('[data-action="setlist-search"]');await tick();
assert.equal(w.document.querySelector('#setlist-results li').textContent,'Synthetic Song');
assert.equal(w.document.querySelector('.setlist-attribution a').href,setlistUrl);
click('#modal [data-action="close"]');
click('[data-action="detail"]');
assert.equal(w.document.querySelector('#setlist-results').textContent,'');
assert.doesNotMatch(w.document.querySelector('#modal').textContent,/Synthetic Song/);
w.fetch=originalFetch;
click('[data-cloud="memory-edit"]');assert.ok(w.document.querySelector('#poster-form'));
assert.equal(w.document.querySelector('#poster-form input[type="file"]').accept,'image/png,image/jpeg,image/webp');
await tick();await tick();
console.log('PASS: all routes, sign-in guidance, attended-show save, venues, Jesi Spot, reserved seating, poster card, setlist lookup and research/poster review dialogs (DOM integration).');
w.close();
