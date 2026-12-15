import {mapEvent} from '../src/discovery.mjs';
import {validDate} from '../src/data.mjs';
const cache=new Map();
export async function searchEvents(params,{key=process.env.TICKETMASTER_API_KEY,fetcher=fetch,now=new Date()}={}) {
 const query=String(params.get('q')||'').trim(),city=String(params.get('city')||'').trim(),page=Number(params.get('page')||0);
 if(query.length>150||city.length>100||!Number.isInteger(page)||page<0||page>19)return {code:400,body:{error:'Invalid search. Use a shorter artist/city and a page between 0 and 19.'}};
 const from=params.get('from'),to=params.get('to');
 if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&to<from))return {code:400,body:{error:'Choose a valid date range.'}};
 if(!key)return {code:503,body:{error:'Live search needs a Ticketmaster API key. Add TICKETMASTER_API_KEY in Vercel → Project Settings → Environment Variables, then redeploy.',setupRequired:true}};
 const url=new URL('https://app.ticketmaster.com/discovery/v2/events.json');
 url.search=new URLSearchParams({apikey:key,countryCode:'AU',classificationName:'music',sort:'date,asc',size:'50',page:String(page),startDateTime:from?`${from}T00:00:00Z`:now.toISOString().slice(0,19)+'Z'});
 if(query)url.searchParams.set('keyword',query);if(city)url.searchParams.set('city',city);if(to)url.searchParams.set('endDateTime',`${to}T23:59:59Z`);
 try {const response=await fetcher(url,{signal:AbortSignal.timeout(12000)});
 if(!response.ok)return {code:response.status===429?429:502,body:{error:response.status===429?'Ticketmaster is rate limiting searches. Try again shortly.':'Ticketmaster could not return events. Check your API key or try again later.'}};
 const data=await response.json(),checkedAt=now.toISOString();
 return {code:200,body:{events:(data._embedded?.events||[]).map(x=>mapEvent(x,checkedAt)),page:data.page?.number||0,totalPages:Math.min(data.page?.totalPages||0,20),total:data.page?.totalElements||0,checkedAt,source:'Ticketmaster',coverage:'Ticketmaster feed only. Prices are listed ranges, not guaranteed live inventory. Listed artists are not confirmed as openers.'}};
 }catch{return {code:502,body:{error:'Event search timed out or is unavailable. Please try again.'}};}
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');return res.end(JSON.stringify({error:'Use GET.'}));}
 const params=new URL(req.url,'https://moshmoth.local').searchParams,key=params.toString();
 const cached=cache.get(key);if(cached&&cached.until>Date.now()){res.statusCode=200;return res.end(JSON.stringify(cached.body));}
 const result=await searchEvents(params);
 if(result.code===200){if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(key,{body:result.body,until:Date.now()+300000});}
 res.statusCode=result.code;res.end(JSON.stringify(result.body));
}
