import {musicUrl} from '../src/music.mjs';
const cache=new Map();
const decode=s=>s.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&');
export function bandcampId(html){
  const data=html.match(/data-tralbum=["']([^"']+)["']/i);
  if(data){try{const d=JSON.parse(decode(data[1]));if(/^\d+$/.test(String(d.current?.id))&&['album','track'].includes(d.current?.type))return {type:d.current.type,id:d.current.id};}catch{}}
  const meta=html.match(/<meta[^>]*name=["']bc-page-properties["'][^>]*content=["']([^"']+)["']/i);
  if(meta){try{const d=JSON.parse(decode(meta[1]));const type=d.item_type==='a'?'album':d.item_type==='t'?'track':'';if(type&&/^\d+$/.test(String(d.item_id)))return {type,id:d.item_id};}catch{}}
  const embed=html.match(/bandcamp\.com\/EmbeddedPlayer\/(album|track)=(\d+)/);return embed?{type:embed[1],id:embed[2]}:null;
}
async function readPage(url,fetcher){
  const r=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Accept:'text/html'}});
  if(!r.ok)throw new Error('Bandcamp did not return a playable release. Use its Share / Embed link, or choose another service.');
  const reader=r.body.getReader();let html='',bytes=0;const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2500000)throw new Error('Bandcamp page is too large. Paste a Share / Embed link instead.');html+=decoder.decode(value,{stream:true});}}finally{await reader.cancel();}
  return html;
}
export async function resolveBandcamp(raw,fetcher=fetch){
  const url=musicUrl(raw,'bandcamp');if(!url)throw new Error('Use an HTTPS artist, album or track URL on bandcamp.com.');
  if(url.includes('bandcamp.com/EmbeddedPlayer/'))return {embed:url,sourceUrl:url};
  if(cache.has(url)&&Date.now()-cache.get(url).at<3600000)return cache.get(url).value;
  let html=await readPage(url,fetcher),sourceUrl=url,id=bandcampId(html);
  if(!id){const albums=[...html.matchAll(/href=["']([^"']+)["']/gi)];for(const album of albums){let candidate;try{candidate=new URL(decode(album[1]),url);}catch{continue;}if(candidate.hostname!==new URL(url).hostname||!/^\/(album|track)\/[^/]+\/?$/.test(candidate.pathname))continue;sourceUrl=musicUrl(candidate.href,'bandcamp');if(sourceUrl){html=await readPage(sourceUrl,fetcher);id=bandcampId(html);break;}}}
  if(!id)throw new Error('No embeddable release found. Paste the album’s Share / Embed URL or add a Spotify link.');
  const value={embed:`https://bandcamp.com/EmbeddedPlayer/${id.type}=${id.id}/size=large/bgcol=211827/linkcol=ffad5a/tracklist=false/artwork=small/transparent=true/`,sourceUrl};
  if(cache.size>200)cache.clear();cache.set(url,{at:Date.now(),value});return value;
}
export default async function handler(req,res){
  if(req.method!=='GET'){res.setHeader('Allow','GET');res.statusCode=405;return res.end();}
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','public, max-age=3600');
  try{const raw=new URL(req.url,'http://localhost').searchParams.get('url');return res.end(JSON.stringify(await resolveBandcamp(raw)));}
  catch(e){res.statusCode=400;res.setHeader('Cache-Control','no-store');return res.end(JSON.stringify({error:e.message}));}
}
