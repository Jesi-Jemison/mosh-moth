import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEventSetlist,parseEventTimes,playlistRows,reviewSpotifyTracks} from '../src/event-setlist.mjs';

test('multiple acts, covers and encores retain ordered playlist identity',()=>{
 const text='Act: Support\nFirst\nAct: Headliner\nSecond (cover: Original Artist)\nEncore:\nFinal';
 const songs=parseEventSetlist(text);
 assert.deepEqual(songs.map(s=>[s.act,s.title,s.encore]),[
  ['Support','First',false],['Headliner','Second',false],['Headliner','Final',true]]);
 assert.equal(playlistRows(text)[1].query,'Second Original Artist');
 assert.match(playlistRows(text)[1].spotifySearch,/open.spotify.com\/search\/Second%20Original%20Artist/);
});

test('playlist review preserves song order and unmatched blanks',()=>{
 const rows=reviewSpotifyTracks('Act: A\nOne\nTwo','https://open.spotify.com/track/abc123\n','A');
 assert.equal(rows[0].trackUrl,'https://open.spotify.com/track/abc123');
 assert.equal(rows[1].trackUrl,'');
 assert.throws(()=>reviewSpotifyTracks('One','https://evil.example/track/abc','A'),/Spotify track/);
});

test('times distinguish advertised from actual and after midnight',()=>{
 assert.deepEqual(parseEventTimes('Advertised | Doors | 19:00\nActual | Headliner | 00:10 +1'),[
  {kind:'advertised',label:'Doors',time:'19:00'},
  {kind:'actual',label:'Headliner',time:'00:10 +1'}]);
 assert.throws(()=>parseEventTimes('Actual | Headliner | 25:00'),/Advertised/);
});
