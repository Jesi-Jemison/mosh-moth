import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueTimeSuggestion,sameCatalogueShow} from '../src/catalogue-times.mjs';

const row=extra=>({local_date:'2026-12-16',local_time:'19:30:00',listings:[{artist:'Test Band',date:'2026-12-16',time:'19:30:00',url:'https://venue.example/shows/test-band'}],...extra});

test('an agreeing official listing suggests a labelled time and source for the exact show',()=>{
 const suggestion=catalogueTimeSuggestion(row(),'Test Venue');
 assert.deepEqual(suggestion,{artist:'Test Band',date:'2026-12-16',venue:'Test Venue',setTimes:'Advertised | Listed time | 19:30',sourceUrl:'https://venue.example/shows/test-band'});
 assert(sameCatalogueShow({artist:' test band ',date:'2026-12-16',venue:'Test Venue'},suggestion));
 assert.equal(sameCatalogueShow({artist:'Test Band',date:'2026-12-17',venue:'Test Venue'},suggestion),false);
});

test('ambiguous or conflicting listings never suggest a set time',()=>{
 assert.equal(catalogueTimeSuggestion(row({match_issue:'Official listings disagree'}),'Test Venue'),null);
 assert.equal(catalogueTimeSuggestion(row({listings:[...row().listings,{artist:'Test Band',date:'2026-12-16',time:'20:00',url:'https://other.example/show'}]}),'Test Venue'),null);
 assert.equal(catalogueTimeSuggestion(row({listings:[{artist:'Test Band',date:'2026-12-17',time:'19:30:00',url:'https://venue.example/show'}]}),'Test Venue'),null);
 assert.equal(catalogueTimeSuggestion(row({local_time:'TBA'}),'Test Venue'),null);
});
