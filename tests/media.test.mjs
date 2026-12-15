import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudState} from '../src/sync-core.mjs';
import {mediaChecksum,supportsAssetType} from '../src/media.mjs';
import {restoreTickets} from '../src/storage.mjs';
import {attendanceInsights} from '../src/attendance-insights.mjs';

test('local originals retain stable references and are redacted from account scope', async()=>{
  const blob=new Blob(['content'],{type:'video/webm'});
  const digest=await mediaChecksum(blob);
  assert.equal(digest,await mediaChecksum(new Blob(['content'])));
  const input={vault:[{id:'show',artist:'Band',media:[{id:'clip',digest,caption:'Local'}]}],watchlist:[],assets:[
    {id:'clip',gigId:'show',kind:'media',type:'video/webm',size:blob.size}
  ]};
  const device=cloudState(input,{device:true});
  assert.equal(device.vault[0].media[0].digest,digest);
  assert.equal(device.assets[0].id,'clip');
  assert.equal(cloudState(device).vault[0].media,undefined);
  assert.deepEqual(cloudState(device).assets,[]);
  assert.equal(supportsAssetType('view','video/webm'),false);
  assert.equal(supportsAssetType('media','image/svg+xml'),false);
});
test('device video restores as an original, not as a ticket',async()=>{
  const encoded=Buffer.from('original').toString('base64');
  const input={tickets:[{id:'clip',gigId:'old',kind:'media',name:'clip.webm',data:'data:video/webm;base64,'+encoded}]};
  const [restored]=restoreTickets(input,new Map([['old','new']]));
  assert.equal(restored.gigId,'new');
  assert.equal(restored.kind,'media');
  assert.equal(await restored.blob.text(),'original');
});
test('attendance insights use attended shows and exclude tickets from media counts',()=>{
  const shows=[
    {id:'one',artist:'Band',venue:'Qudos Bank Arena',city:'Sydney',date:'2026-03-12',status:'Attended',genre:'Rock; rock',whoWith:'Friend'},
    {id:'two',artist:'BAND',venue:'Afterpay Arena',city:'Sydney',date:'2026-09-12',status:'Attended',setlistUrl:'https://example.org/set'},
    {id:'future',artist:'Other',date:'2026-11-12',status:'Interested'}
  ];
  const insight=attendanceInsights(shows,[{kind:'ticket',gigId:'one'},{kind:'media',gigId:'two'}],'2026');
  assert.deepEqual(insight.artists,[{name:'Band',count:2}]);
  assert.deepEqual(insight.venues,[{name:'Afterpay Arena',count:2}]);
  assert.deepEqual(insight.genres,[{name:'rock',count:1}]);
  assert.equal(insight.social,1);
  assert.equal(insight.media,1);
  assert.equal(insight.missingSetlist,1);
});
