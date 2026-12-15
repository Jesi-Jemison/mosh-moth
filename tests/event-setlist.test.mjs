import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEventSetlist,parseEventTimes,playlistRows,reviewSpotifyTracks,formatSetlistFmCandidate} from '../src/event-setlist.mjs';
import {playlistTrackUris,createSpotifyEventPlaylist} from '../src/spotify-playlist.mjs';

test('multiple acts, covers and encores retain ordered playlist identity',()=>{
 const text='Act: Support\nFirst\nAct: Headliner\nSecond (cover: Original Artist)\nEncore:\nFinal';
 const songs=parseEventSetlist(text);
 assert.deepEqual(songs.map(s=>[s.act,s.title,s.encore]),[
  ['Support','First',false],['Headliner','Second',false],['Headliner','Final',true]]);
 assert.equal(playlistRows(text)[1].query,'Second Original Artist');
 assert.match(playlistRows(text)[1].spotifySearch,/open.spotify.com\/search\/Second%20Original%20Artist/);
});
test('a reviewed setlist.fm result becomes editable songs, covers and encore',()=>{
 const sourced={artist:{name:'Headliner'},sets:{set:[
  {song:[{name:'Opening Song'},{name:'Cover Song',cover:{name:'Original Artist'}}]},
  {encore:1,song:[{name:'Final Song'}]}
 ]}};
 const value=formatSetlistFmCandidate(sourced);
 assert.equal(value,'Act: Headliner\nOpening Song\nCover Song (cover: Original Artist)\nEncore:\nFinal Song');
 assert.deepEqual(parseEventSetlist(value).map(song=>[song.title,song.encore]),[['Opening Song',false],['Cover Song',false],['Final Song',true]]);
 assert.throws(()=>formatSetlistFmCandidate({artist:{name:'Headliner'},sets:{set:[]}}),/no songs/);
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
test('Spotify playlist uses only ordered, reviewed tracks and links the created result',async()=>{
 const gig={id:'gig-1',artist:'Headliner',date:'2026-12-15',venue:'Test Venue',customSetlist:'Act: Headliner\nOne\nTwo',setlistTracks:'https://open.spotify.com/track/abc123\nhttps://open.spotify.com/track/def456'};
 assert.deepEqual(playlistTrackUris(gig),['spotify:track:abc123','spotify:track:def456']);
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return Response.json(calls.length===1?{id:'playlist123',external_urls:{spotify:'https://open.spotify.com/playlist/playlist123'}}:{snapshot_id:'snapshot'}, {status:calls.length===1?201:200});};
 assert.equal(await createSpotifyEventPlaylist(gig,'token',fetcher),'https://open.spotify.com/playlist/playlist123');
 assert.equal(calls[0].body.public,false);
 assert.deepEqual(calls[1].body.uris,['spotify:track:abc123','spotify:track:def456']);
 assert.match(calls[1].url,/\/playlists\/playlist123\/items$/);
 await assert.rejects(createSpotifyEventPlaylist({...gig,setlistTracks:'https://open.spotify.com/track/abc123\n'},'token',fetcher),/Match every/);
 assert.equal(calls.length,2);
});
