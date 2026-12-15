import {serializeCalendar,serializeRss} from '../../src/calendar-sharing.mjs';

function subscriptionPassword(authorization){
 if(typeof authorization!=='string')return '';
 const bearer=/^Bearer ([a-f0-9]{64})$/i.exec(authorization);
 if(bearer)return bearer[1];
 const basic=/^Basic ([A-Za-z0-9+/]{1,100}={0,2})$/i.exec(authorization);
 if(!basic)return '';
 return /^mosh:([a-f0-9]{64})$/.exec(Buffer.from(basic[1],'base64').toString('utf8'))?.[1]||'';
}

// The publishable key uses the anonymous role. Only the scoped RPC can return a feed.
const PUBLIC_SUPABASE_URL='https://ajznuoleavjrvzyfucvs.supabase.co';
const PUBLIC_SUPABASE_KEY='sb_publishable_7g3IkiALc2chc_Zr4g457w_qtgT5C_m';

const MIME = {ics:'text/calendar', rss:'application/rss+xml', json:'application/json'};

export function subscriptionHandler({env=process.env, fetcher=fetch}={}){
 return async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  res.setHeader('Referrer-Policy','no-referrer');
  const end=(status,body,type='text/plain')=>{
   res.statusCode=status;
   res.setHeader('Content-Type',type+'; charset=utf-8');
   res.end(req.method==='HEAD'?undefined:body);
  };
  if(env.MOSH_HOSTED_CALENDARS!=='enabled'&&(env.VERCEL_ENV!=='production'||env.MOSH_HOSTED_CALENDARS==='disabled'))return end(404,'Calendar unavailable');
  if(req.method!=='GET'&&req.method!=='HEAD'){
   res.setHeader('Allow','GET, HEAD');
   return end(405,'Method not allowed');
  }
  const url=new URL(req.url,'http://localhost');
  const format=url.searchParams.get('format')||'ics';
  if(url.searchParams.has('token')||!Object.hasOwn(MIME,format))return end(404,'Calendar unavailable');
  const token=subscriptionPassword(req.headers?.authorization);
  if(!token){
   res.setHeader('WWW-Authenticate','Basic realm="Mosh Moth calendar", charset="UTF-8"');
   return end(401,'Calendar password required');
  }
  const origin=(env.MOSH_SUPABASE_URL||PUBLIC_SUPABASE_URL).replace(/\/$/,'');
  const key=env.MOSH_SUPABASE_PUBLISHABLE_KEY||PUBLIC_SUPABASE_KEY;
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin))return end(503,'Calendar temporarily unavailable');
  try{
   const response=await fetcher(origin+'/rest/v1/rpc/mosh_feed_read',{
    method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
    body:JSON.stringify({p_token:token}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
   });
   if(!response.ok)return end(503,'Calendar temporarily unavailable');
   const feed=await response.json();
   if(feed===null)return end(404,'Calendar unavailable');
   if(!['concerts','busy'].includes(feed.kind)||!Array.isArray(feed.entries)||!Number.isSafeInteger(feed.revision)||!Number.isFinite(Date.parse(feed.updatedAt)))return end(503,'Calendar temporarily unavailable');
   if(feed.kind==='busy'&&format!=='ics')return end(404,'Calendar unavailable');
   const entries=feed.entries.map(entry=>({...entry,revised:feed.updatedAt,sequence:feed.revision}));
   const body=format==='ics'?serializeCalendar(entries):format==='rss'?serializeRss(entries):
    JSON.stringify({version:1,revision:feed.revision,concerts:entries});
   return end(200,body,MIME[format]);
  }catch{return end(503,'Calendar temporarily unavailable');}
 };
}
export default subscriptionHandler();
