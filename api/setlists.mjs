const maxLengths={artistName:150,cityName:100,venueName:150};
export async function searchSetlists(params,{key=process.env.SETLISTFM_API_KEY,fetcher=fetch}={}){
 const artistName=String(params.get('artist')||'').trim();
 const date=String(params.get('date')||'').trim();
 const cityName=String(params.get('city')||'').trim();
 const venueName=String(params.get('venue')||'').trim();
 if(!artistName||artistName.length>maxLengths.artistName||cityName.length>maxLengths.cityName||venueName.length>maxLengths.venueName||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T00:00:00Z'))) return {code:400,body:{error:'A valid artist and show date are required. City and venue are optional.'}};
 if(!key)return {code:503,body:{error:'Setlist lookup needs a setlist.fm API key. Add SETLISTFM_API_KEY in Vercel → Project Settings → Environment Variables, then redeploy.',setupRequired:true}};
 const [year,month,day]=date.split('-');
 const url=new URL('https://api.setlist.fm/rest/1.0/search/setlists');
 url.search=new URLSearchParams({artistName,date:[day,month,year].join('-'),p:'1',...(cityName?{cityName}:{}),...(venueName?{venueName}:{})});
 try{
  const response=await fetcher(url,{headers:{'Accept':'application/json','x-api-key':key},signal:AbortSignal.timeout(12000)});
  if(response.status===404)return {code:200,body:{setlists:[],total:0,source:'setlist.fm'}};
  if(!response.ok)return {code:response.status===429?429:502,body:{error:response.status===429?'setlist.fm is rate limiting lookups. Try again shortly.':'setlist.fm could not return setlists. Check the API key or try again later.'}};
  const data=await response.json(),items=Array.isArray(data.setlist)?data.setlist:(data.setlist?[data.setlist]:[]);
  return {code:200,body:{setlists:items.slice(0,20),total:Number(data.total)||items.length,source:'setlist.fm'}};
 }catch{return {code:502,body:{error:'Setlist lookup timed out or is unavailable. Please try again.'}};}
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json');
 res.setHeader('Cache-Control','no-store, max-age=0');
 if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');return res.end(JSON.stringify({error:'Use GET.'}));}
 const params=new URL(req.url,'https://moshmoth.local').searchParams;
 const result=await searchSetlists(params);
 res.statusCode=result.code;
 res.end(JSON.stringify(result.body));
}
