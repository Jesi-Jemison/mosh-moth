import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarPeriod,shiftPeriod,effectivePlan,normaliseCalendarSettings,blockConflict,showConflictDates} from '../src/planning.mjs';
import {calendarExport,mergeBackup} from '../src/data.mjs';
import {cloudState} from '../src/sync-core.mjs';

test('calendar weeks start on Monday through year changes',()=>{
  assert.deepEqual(calendarPeriod('week','2026-01-01'),{start:'2025-12-29',end:'2026-01-04',offset:0});
  assert.equal(shiftPeriod('month','2026-01-31',1),'2026-02-01');
  assert.equal(calendarPeriod('month','2024-02-26').end,'2024-02-29');
});
test('legacy intentions remain readable and device changes preserve original attendance status',()=>{
  const original={id:'show',artist:'Band',date:'2026-02-03',status:'Tickets bought'};
  assert.equal(effectivePlan(original).intention,'confirmed');
  assert.equal(effectivePlan(original).ticket,'owned');
  const gig={...original,planning:{intention:'declined',ticket:'owned',withFriends:true,companions:[' Private Person ','Private Person'],count:2}};
  const plan=effectivePlan(gig);
  assert.equal(plan.intention,'declined');
  assert.equal(plan.ticket,'owned');
  assert.deepEqual(plan.companions,['Private Person']);
  const state={vault:[gig],watchlist:[],settings:{calendar:{blocks:[{id:'block',label:'Private holiday',start:'2026-02-03',end:'2026-02-04'}]}}};
  assert.equal(cloudState(state,{device:true}).vault[0].status,'Tickets bought');
  assert.equal(cloudState(state,{device:true}).vault[0].planning.intention,'declined');
  assert.equal(cloudState(state).vault[0].planning,undefined);
  assert.equal(cloudState(state).settings.calendar,undefined);
});
test('availability validates dates and distinguishes overlaps from uncertain times',()=>{
  const settings=normaliseCalendarSettings({blocks:[
    {id:'invalid',label:'Impossible',start:'2026-02-30',end:'2026-03-01'},
    {id:'all',label:'Busy',start:'2026-02-03',end:'2026-02-04'},
    {id:'partial',label:'Busy',allDay:false,start:'2026-02-03',end:'2026-02-03',from:'18:00',to:'21:00'}
  ]});
  assert.equal(settings.blocks.length,2);
  assert.equal(blockConflict({date:'2026-02-04'},settings.blocks[0]),'Scheduled during unavailable time');
  assert.equal(blockConflict({date:'2026-02-03',time:'19:30'},settings.blocks[1]),'Scheduled during unavailable time');
  assert.match(blockConflict({date:'2026-02-03'},settings.blocks[1]),/time unknown/);
  assert.equal(blockConflict({date:'2026-02-05'},settings.blocks[0]),'');
});
test('shareable calendar export retains stable UIDs and excludes private records',()=>{
  const gig={id:'stable-id',artist:'Sample\r\nX-PRIVATE: injection',status:'Interested',date:'2026-02-03',notes:'Private note',planning:{companions:['Private Person']},bookingRef:'Private booking'};
  const output=calendarExport([gig],new Date('2026-01-01T00:00:00Z'),{shareable:true});
  assert.match(output,/UID:stable-id@moshmoth.local/);
  assert.doesNotMatch(output,/Private note|Private Person|Private booking|\r\nX-PRIVATE:/);
  assert.match(output,/DTEND;VALUE=DATE:20260204/);
});
test('device backup restores availability and chosen concert group',()=>{
  const current={vault:[],watchlist:[],settings:{}};
  const backup={vault:[{id:'one',artist:'First',planning:{group:'Weekend'}}],settings:{calendar:{
    preferred:[{group:'Weekend',gigId:'one'},{group:'Old',gigId:'missing'}],
    blocks:[{id:'one',label:'Holiday',start:'2026-02-03',end:'2026-02-05'}]
  }}};
  const restored=mergeBackup(current,backup).next;
  assert.equal(restored.vault[0].planning.group,'Weekend');
  assert.equal(restored.settings.calendar.blocks[0].label,'Holiday');
  assert.deepEqual(restored.settings.calendar.preferred,[{group:'Weekend',gigId:'one'}]);
});

test('conflicts use all eligible shows, even if one is hidden by the calendar filter',()=>{
 const shows=[
  {id:'visible',date:'2026-12-19',status:'Interested',planning:{intention:'confirmed'}},
  {id:'hidden',date:'2026-12-19',status:'Interested',planning:{intention:'maybe'}},
  {date:'2026-12-20',status:'Interested'},
  {date:'2026-12-20',status:'Cancelled / postponed'},
  {date:'2026-12-20',status:'Interested',planning:{intention:'declined'}}
 ];
 assert.deepEqual([...showConflictDates(shows)],['2026-12-19']);
});
