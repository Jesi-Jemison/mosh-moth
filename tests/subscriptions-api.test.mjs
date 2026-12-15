import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionHandler} from '../api/v1/subscriptions.mjs';

const token='a'.repeat(64);
const env={MOSH_HOSTED_CALENDARS:'enabled',MOSH_SUPABASE_URL:'https://fixture.supabase.co',MOSH_SUPABASE_PUBLISHABLE_KEY:'fake'};
const feed={kind:'concerts',revision:12,updatedAt:'2026-12-14T00:00:00Z',
 entries:[{id:'event@moshmoth.local',title:'Fixture',date:'2026-12-19',status:'cancelled'}]};
async function request(handler,url='/',method='GET',authorization='Bearer '+token){
 const res={headers:{},setHeader(name,value){this.headers[name]=value;},end(body){this.body=body;}};
 await handler({url,method,headers:{authorization}},res);return res;
}
test('hosted gateway is disabled by default and does not contact the database',async()=>{
 const response=await request(subscriptionHandler({env:{},fetcher:()=>assert.fail('unexpected RPC')}));
 assert.equal(response.statusCode,404);
});
test('subscription updates preserve revision and UID; revoked links become unavailable',async()=>{
 let current=feed;
 const handler=subscriptionHandler({env,fetcher:async(url,init)=>{
  assert.equal(url,'https://fixture.supabase.co/rest/v1/rpc/mosh_feed_read');
  assert.equal(init.method,'POST');
  assert.deepEqual(JSON.parse(init.body),{p_token:token});
  return Response.json(current);
 }});
 const first=await request(handler);
 assert.equal(first.statusCode,200);
 assert.match(first.headers['Cache-Control'],/no-store/);
 assert.match(first.body,/UID:event@moshmoth.local\r\n.*\r\n/);
 assert.match(first.body,/SEQUENCE:12\r\n/);
 assert.match(first.body,/STATUS:CANCELLED/);
 assert.doesNotMatch(first.body,new RegExp(token));
 const rss=await request(handler,'/?format=rss');
 assert.match(rss.body,/<guid isPermaLink="false">event@moshmoth.local<\/guid>/);
 current={...feed,kind:'busy'};
 assert.equal((await request(handler,'/?format=json')).statusCode,404);
 current=null;
 assert.equal((await request(handler)).statusCode,404);
});

test('accepts calendar Basic credentials and never honours secrets in a URL',async()=>{
 let calls=0;
 const handler=subscriptionHandler({env,fetcher:async()=>{calls++;return Response.json(feed);}});
 const basic='Basic '+Buffer.from('mosh:'+token).toString('base64');
 assert.equal((await request(handler,'/','GET',basic)).statusCode,200);
 const missing=await request(handler,'/','GET','');
 assert.equal(missing.statusCode,401);
 assert.match(missing.headers['WWW-Authenticate'],/^Basic /);
 assert.equal((await request(handler,'/?token='+token)).statusCode,404);
 assert.equal(calls,1);
});

test('production uses the shared project’s publishable connection and passes the credential only in the upstream body',async()=>{
 const handler=subscriptionHandler({env:{VERCEL_ENV:'production'},fetcher:async(url,init)=>{
  assert.equal(url,'https://ajznuoleavjrvzyfucvs.supabase.co/rest/v1/rpc/mosh_feed_read');
  assert.match(init.headers.apikey,/^sb_publishable_/);
  assert.deepEqual(JSON.parse(init.body),{p_token:token});
  assert.equal(init.redirect,'error');
  return Response.json(feed);
 }});
 assert.equal((await request(handler)).statusCode,200);
 const off=subscriptionHandler({env:{VERCEL_ENV:'production',MOSH_HOSTED_CALENDARS:'disabled'},fetcher:()=>assert.fail('unexpected request')});
 assert.equal((await request(off)).statusCode,404);
});
