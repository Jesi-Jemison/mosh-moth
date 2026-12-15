import {extract, sydneyParts} from './extract.mjs';
import {fetcher, SourceError} from './fetch.mjs';

const endpoint = Deno.env.get('SUPABASE_URL');
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const bucket = 'mosh-source-pages';
const headers = {apikey:service, Authorization:'Bearer '+service};
const json = (value,status=200) => Response.json(value,{status});
const client = async (path, payload) => {
  const response = await fetch(endpoint+path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
  if (!response.ok) { console.error('Database request failed',path,response.status,await response.text()); throw Error('Database request failed'); }
  return response.json().catch(()=>null);
};
const rpc = (name,payload) => client('/rest/v1/rpc/mosh_collection_'+name,payload);
const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
  .map(n=>n.toString(16).padStart(2,'0')).join('');
const gzip = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();

async function archive(id, page, rows, verify) {
  const hash = await sha(page.bytes);
  const urlHash = await sha(new TextEncoder().encode(page.url));
  const object = `${id}/${urlHash}/${hash}.gz`;
  const zipped = await gzip(page.bytes);
  const response = await fetch(endpoint+'/storage/v1/object/'+bucket+'/'+object,{
    method:'POST',headers:{...headers,'Content-Type':'application/gzip','x-upsert':'false'},body:zipped,
    signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const error = await response.json().catch(()=>null);
    if (response.status!==409 && error?.error!=='Duplicate' && error?.code!=='ResourceAlreadyExists')
      throw new SourceError('retry',`Archive write failed (HTTP ${response.status})`);
  } else await response.body?.cancel();
  if (verify) {
    const stored=await fetch(endpoint+'/storage/v1/object/authenticated/'+bucket+'/'+object,{
      headers,signal:AbortSignal.timeout(10000),
    });
    if (!stored.ok || !stored.body) throw new SourceError('retry','Pilot archive could not be read back');
    const original=await new Response(stored.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (await sha(new Uint8Array(original))!==hash) throw new SourceError('retry','Pilot archive SHA-256 mismatch');
  }
  return {url:page.url,hash,object,bytes:zipped.byteLength,rows};
}

async function collect(src,rkey,autofollow) {
  const lease = crypto.randomUUID();
  const claim = await rpc('claim',{src,rkey,lease});
  if (!claim) return json({status:'busy, disabled, or already completed'});
  const {source,job,expired} = claim;
  const initial = {url:source.url,adapter:source.adapter};
  const pending = job.pending ?? [initial];
  const visited = new Set(job.visited);
  const known = new Set([...visited,...pending.map(item=>item.url)]);
  const pages = [];
  const done = [];
  const issues = [];
  const removed = [];
  const today = sydneyParts(new Date()).day;
  const limit = rkey.startsWith('pilot-') ? 4 : 240;
  const opts = source.options;
  const origins = new Set([new URL(source.url).origin]);
  if (opts.feed) origins.add(new URL(opts.feed).origin);
  const transport = fetcher(origins,job.robots_cache);
  let attempts = job.attempts;
  let status = 'queued';
  let retryAt = null;
  // One short request per invocation keeps checkpoints inside the Edge runtime limit.
  if (pending.length && visited.size<limit) {
    const item = pending[0];
    try {
      const page = await transport.page(item.url);
      let parsed;
      if (item.adapter==='venue-feed' && page.url===source.url) {
        const recognized = page.text.includes(opts.feed) && /moshtixFeed\.init\s*\(/.test(page.text);
        parsed={recognized,rows:[],detail:[],unparsed:0,pages:[]};
        if (recognized && !known.has(opts.feed)) pending.push({url:opts.feed,adapter:'moshtix-rss'});
      } else {
        parsed=extract(page.text,page.url,item.adapter,today,{...opts,id:item.id,listing:item.listing});
        const detail = rkey.startsWith('pilot-') && opts.pilotDetail
          ? parsed.detail.filter((entry)=>entry.url===opts.pilotDetail) : parsed.detail;
        const additions = [
          ...parsed.pages.map((url)=>({url,adapter:item.adapter})),
          ...detail.map((entry)=>({url:entry.url,id:entry.id,
            ...(entry.artist?{listing:{artist:entry.artist,date:entry.date}}:{}),
            adapter:({century:'century-detail',arena:'arena-detail',tiktok:'tiktok-detail',opera:'opera-detail',state:'state-detail','oztix-list':'oztix-detail'})[item.adapter] || 'structured'})),
        ];
        for (const next of additions) {
          if (known.has(next.url)) continue;
          if (!origins.has(new URL(next.url).origin)) {
            issues.push('Unreviewed navigation omitted: '+next.url);
            continue;
          }
          known.add(next.url);
          pending.push(next);
        }
      }
      pages.push(await archive(src,page,parsed.rows,rkey.startsWith('pilot-')));
      if (!parsed.recognized) issues.push('Unrecognized listing format at '+page.url);
      if (parsed.unparsed) issues.push(`${parsed.unparsed} listing dates need review at ${page.url}`);
      pending.shift();
      done.push(item.url);
      attempts=0;
    } catch(error) {
      const failure = error instanceof SourceError ? error : new SourceError('retry','Collector processing failure');
      console.error('Collection issue',src,rkey,failure.message);
      if (failure.status==='retry' && attempts<2) {
        attempts++;
        retryAt=failure.retryAt || new Date(Date.now()+(attempts===1?30:120)*1000).toISOString();
      } else {
        issues.push(`${failure.message}: ${item.url}`);
        pending.shift();
        done.push(item.url);
        attempts=0;
        if (failure.status==='blocked' || failure.retryAt) {
          status=failure.status==='blocked'?'blocked':'failed';
          retryAt=failure.retryAt;
        }
      }
    }
  }
  if (visited.size+done.length>=limit && pending.length) {
    issues.push('Page budget reached; remaining pages retained in checkpoint');
    status='partial';
  }
  if (!pending.length && status==='queued') {
    status=issues.length || job.issues.length ? 'partial' : 'complete';
  }
  // Expire only this source's objects while its lease excludes another writer.
  if (!job.pending && expired.length) {
    const response=await fetch(endpoint+'/storage/v1/object/'+bucket,{method:'DELETE',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({prefixes:expired}),signal:AbortSignal.timeout(10000)}).catch(()=>null);
    if (response?.ok) { removed.push(...expired); await response.body?.cancel(); }
    else { await response?.body?.cancel(); console.error('Archive expiry request failed',src); }
  }
  // The request itself obeys per-origin Crawl-delay; hold a cooldown across invocations too.
  const cooldown=transport.cooldown;
  if (transport.changed) await rpc('cache_robots',{src,rkey,lease,cache:transport.cache});
  await rpc('checkpoint',{src,rkey,lease,result:{pages,expired:removed,issues,visited:done,pending,status,attempts,
    retry_at:retryAt,cooldown}});
  // Continuation can be picked up by an existing scheduler or invoked by an operator.
  // The database enforces the lease, persisted Retry-After and unique source/run key.
  const delay=Math.max(cooldown*1000+250, retryAt ? Date.parse(retryAt)-Date.now()+250 : 0);
  if (autofollow && status==='queued' && delay<=90000) {
    globalThis.EdgeRuntime?.waitUntil((async()=>{
      await new Promise(resolve=>setTimeout(resolve,delay));
      await rpc('dispatch',{src,rkey,follow:true});
    })().catch(()=>console.error('Collector continuation dispatch failed',src,rkey)));
  }
  return json({source:src,run:rkey,status,pending:pending.length,archived:pages.length,
    sightings:pages.reduce((sum,page)=>sum+page.rows.length,0),issues,retryAt});
}

Deno.serve(async request=>{
  if (request.method!=='POST') return json({error:'Method not allowed'},405);
  const secret=request.headers.get('x-mosh-collector-token') || '';
  if (!/^[a-f0-9]{64}$/.test(secret)) return json({error:'Unauthorized'},401);
  try {
    if (!(await rpc('authorize',{secret}))) return json({error:'Unauthorized'},401);
    const {source,run,follow=false}=await request.json();
    if (!/^[a-z0-9-]{1,80}$/.test(source||'') || !/^(?:daily|pilot|manual)-[a-z0-9-]{3,58}$/.test(run||''))
      return json({error:'Invalid source or run key'},400);
    return await collect(source,run,follow===true);
  } catch {
    return json({error:'Collection request failed; resume the existing run after the lease expires'},500);
  }
});
