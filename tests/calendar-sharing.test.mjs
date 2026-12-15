import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {busyEntries,calendarEntries,localStart,serializeCalendar,serializeRss} from '../src/calendar-sharing.mjs';
import {cloudState} from '../src/sync-core.mjs';

const first={
 id:'show-1',artist:'A & <B>',city:'Sydney',venue:'Enmore Theatre',date:'2026-12-19',
 time:'19:30',status:'Interested',updatedAt:'2026-12-14T03:00:00Z',planning:{intention:'confirmed',companions:['Private name']},
 bookingRef:'Secret booking',ticketAccessUrl:'https://example.com/private-wallet',seat:'Private seat',
 notes:'Private note',eventUrl:'https://venue.example/event?buyer=secret#booking',
 calendarDetails:{bio:'A sourced bio',bioSource:'https://artist.example/about',album:'Tour album',albumSource:'https://artist.example/album'}
};
test('filtered exports escape text, omit owner-only data and disclose sourced details only on request',()=>{
 const ignored={...first,id:'show-2',planning:{intention:'maybe'}};
 const minimal=calendarEntries([first,ignored],{intentions:['confirmed']});
 assert.equal(minimal.length,1);
 assert.equal(minimal[0].id,'show-1@moshmoth.local');
 assert.deepEqual(minimal[0].links,[]);
 assert.equal(minimal[0].details.bio,'');
 const entries=calendarEntries([first],{includeLinks:true});
 const rss=serializeRss(entries);
 const xml=new JSDOM(rss,{contentType:'text/xml'}).window.document;
 assert.equal(xml.querySelector('item title').textContent,first.artist);
 assert.equal(xml.querySelector('item guid').getAttribute('isPermaLink'),'false');
 assert.equal(xml.querySelector('item link').textContent,'https://venue.example/event');
 assert.match(xml.querySelector('item description').textContent,/A sourced bio/);
 for(const output of [rss,serializeCalendar(entries),JSON.stringify(entries)]){
  assert.doesNotMatch(output,/Private name|Secret booking|private-wallet|Private seat|Private note|buyer=|#booking/);
 }
 const account=cloudState({vault:[first],watchlist:[],settings:{}});
 assert.equal(account.vault[0].calendarDetails,undefined);
});
test('latest revision wins by stable UID and cancelled entries retain identity',()=>{
 const latest={...first,date:'2026-12-20',updatedAt:'2026-12-14T03:01:00Z',status:'Cancelled / postponed'};
 const old=serializeCalendar(calendarEntries([first]));
 const revised=serializeCalendar(calendarEntries([first,latest]));
 assert.match(old,/DTSTART:20261219T083000Z/);
 assert.match(revised,/DTSTART:20261220T083000Z/);
 assert.equal(revised.match(/BEGIN:VEVENT/g).length,1);
 assert.match(revised,/UID:show-1@moshmoth.local/);
 assert.match(revised,/STATUS:CANCELLED/);
 assert.ok(Number(revised.match(/SEQUENCE:(\d+)/)[1])>Number(old.match(/SEQUENCE:(\d+)/)[1]));
 assert.doesNotMatch(serializeCalendar(calendarEntries([{...first,time:''}])),/DTSTART:20261219T/);
});
test('Sydney calendar handles daylight saving and excludes busy titles and notes',()=>{
 assert.equal(localStart('2026-06-19','19:30','Australia/Sydney'),'2026-06-19T09:30:00.000Z');
 assert.equal(localStart('2026-04-05','02:30','Australia/Sydney'),'');
 assert.equal(localStart('2026-10-04','02:30','Australia/Sydney'),'');
 const output=serializeCalendar(busyEntries({blocks:[{
  id:'one',label:'Private meeting',note:'Private location',start:'2026-12-19',end:'2026-12-19',allDay:false,from:'17:00',to:'18:00'
 }]},'2026-12-01','2026-12-31'));
 assert.match(output,/SUMMARY:Unavailable/);
 assert.match(output,/DTEND:20261219T070000Z/);
 assert.doesNotMatch(output,/Private meeting|Private location/);
});
