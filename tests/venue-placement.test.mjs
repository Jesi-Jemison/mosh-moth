import test from 'node:test';
import assert from 'node:assert/strict';
import {venueDirectory, venueMapLinks} from '../src/venues.mjs';
import {cloudState} from '../src/sync-core.mjs';
import {calendarExport, csvExport} from '../src/data.mjs';
import {restoreTickets} from '../src/storage.mjs';

test('venue profiles keep same-name venues in different cities separate', () => {
  const venues = venueDirectory([
    {venue: 'Town Hall', city: 'Sydney', status: 'Attended', date: '2024-02-01'},
    {venue: ' town  hall ', city: 'SYDNEY', status: 'Interested', date: '2026-02-01'},
    {venue: 'Town Hall', city: 'Perth', status: 'Attended', date: '2024-02-02'},
    {venue: ' ', city: 'Sydney', status: 'Interested'}
  ], '2026-01-01');
  assert.equal(venues.filter(venue=>venue.name==='Town Hall').length, 2);
  const sydney = venues.find(venue => venue.name === 'Town Hall' && venue.city === 'Sydney');
  assert.equal(sydney.attended.length, 1);
  assert.equal(sydney.upcoming.length, 1);
  assert.equal(new URL(venueMapLinks(sydney).directions).searchParams.get('destination'), 'Town Hall, Sydney');
  assert.deepEqual(venueMapLinks({name: 'Town Hall', city: ''}), {});
});

test('device placement data stays out of sync payloads and exports for sharing', () => {
  const row = {id:'show', artist:'Band', date:'2026-01-01', placements:[
    {id:'spot', when:'actual', type:'reserved', seat:'private-seat-fixture', ticketId:'private-ticket-fixture'}
  ]};
  const assets = [{id:'private-view',gigId:'show',kind:'view',type:'image/png',size:1}];
  const settings = {venueSpots:[{venue:'town-hall',position:'stage-right',metres:'5'}]};
  const payload = {vault:[row], watchlist:[], assets, settings};
  const device = cloudState(payload, {device:true});
  assert.equal(device.vault[0].placements[0].seat, 'private-seat-fixture');
  assert.equal(device.settings.venueSpots[0].position, 'stage-right');
  assert.equal(device.assets[0].kind, 'view');
  const account = cloudState(device);
  assert.equal(account.vault[0].placements, undefined);
  assert.equal(account.settings.venueSpots, undefined);
  assert.deepEqual(account.assets, []);
  const backup = {tickets:[{id:'private-view',gigId:'show',kind:'view',name:'view.png',data:'data:image/png;base64,AA=='}]};
  assert.equal(restoreTickets(backup,new Map([['show','restored-show']]))[0].kind, 'view');
  assert.doesNotMatch(calendarExport(device.vault), /private-seat-fixture|private-ticket-fixture/);
  assert.doesNotMatch(csvExport(device.vault), /private-seat-fixture|private-ticket-fixture/);
});

test('approved historical venues and aliases retain distinct stable identities', () => {
  const shows = [{venue:'Qudos Bank Arena',city:'Sydney Olympic Park',status:'Attended'}];
  const venues = venueDirectory(shows);
  assert.equal(venues.length, 25);
  const arena = venues.find(venue=>venue.id==='registered:olympic-park-arena');
  assert.equal(arena.name, 'Afterpay Arena');
  assert.deepEqual(arena.attended, shows);
  assert.equal(venues.find(venue=>venue.id==='registered:moshpit-bar').status, 'closed');
  assert.equal(venues.find(venue=>venue.id==='registered:metro-social').parentId, 'registered:metro-theatre');
});
