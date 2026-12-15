export const userAgent = 'MoshMothCollector/1.0 (+https://mosh-moth.jesicat.online)';
const product = 'moshmothcollector';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export class SourceError extends Error {
  constructor(status, message, retryAt = null) {
    super(message);
    this.status = status;
    this.retryAt = retryAt;
  }
}
export function robots(text, url) {
  const path = url.pathname + url.search;
  const groups = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const pair = line.split('#')[0].match(/^\s*([\w-]+):\s*(.*?)\s*$/);
    if (!pair) continue;
    const [, key, value] = pair;
    if (key.toLowerCase() === 'user-agent') {
      if (!current || current.rules.length || current.delay) {
        current = { agents: [], rules: [], delay: 0 };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && /^(allow|disallow)$/i.test(key) && value) {
      current.rules.push([key.toLowerCase(), value]);
    } else if (current && key.toLowerCase() === 'crawl-delay') {
      if (Number.isFinite(Number(value))) current.delay = Math.max(0, Number(value));
    }
  }
  let chosen = groups.filter(group => group.agents.some(a => a !== '*' && a && product.includes(a)));
  if (!chosen.length) chosen = groups.filter(group => group.agents.includes('*'));
  const hits = chosen.flatMap(group => group.rules).filter(([, pattern]) => {
    const anchored = pattern.endsWith('$');
    const glob = anchored ? pattern.slice(0, -1) : pattern;
    const regex = glob.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp('^' + regex + (anchored ? '$' : '')).test(path);
  }).sort(([a, x], [b, y]) => y.length - x.length || (a === 'allow' ? -1 : 1));
  return {allowed: hits[0]?.[0] !== 'disallow', delay: Math.max(1, ...chosen.map(group => group.delay))};
}
async function body(response, limit) {
  const parts = [];
  const reader = response.body?.getReader();
  let count = 0;
  if (!reader) return new Uint8Array();
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      count += value.length;
      if (count > limit) throw new SourceError('partial', 'Response exceeded archive byte limit');
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const output = new Uint8Array(count);
  let offset=0;
  for (const part of parts) { output.set(part,offset); offset+=part.length; }
  return output;
}
function retryAfter(value) {
  if (!value) return null;
  const parsed = /^\d+$/.test(value) ? Date.now()+Number(value)*1000 : Date.parse(value);
  return Number.isFinite(parsed) ? new Date(Math.max(Date.now(),parsed)).toISOString() : null;
}
async function retrieve(url) {
  try {
    return await fetch(url, {
      redirect:'manual', headers:{'User-Agent':userAgent, Accept:'text/html,application/xml,application/rss+xml,text/plain'},
      signal:AbortSignal.timeout(9500),
    });
  } catch {
    throw new SourceError('retry','Source network timeout or connection failure');
  }
}
function classify(response) {
  const status = response.status;
  if (status===429 || status>=500) throw new SourceError('retry', `HTTP ${status}`, retryAfter(response.headers.get('retry-after')));
  if (status===401 || status===403 || status===451) throw new SourceError('blocked', `HTTP ${status} access restriction`);
  if (!response.ok) throw new SourceError('partial', `Unexpected HTTP ${status}`);
}
function decode(bytes, type='') {
  const encoding = bytes[0]===255 && bytes[1]===254 ? 'utf-16le' :
    bytes[0]===254 && bytes[1]===255 ? 'utf-16be' : (type.match(/charset=([\w-]+)/i)?.[1] || 'utf-8');
  try { return new TextDecoder(encoding).decode(bytes); }
  catch { return new TextDecoder().decode(bytes); }
}
export function fetcher(allowed, cached = {}) {
  const cacheMaxAge = 6 * 3600_000;
  const seen = new Map(Object.entries(cached).filter(([origin, entry]) =>
    allowed.has(origin) && Date.now() - entry.fetched < cacheMaxAge && typeof entry.rules === 'string'
  ).map(([origin, entry]) => [origin, {...entry,last:0,delay:0}]));
  let changed=false;
  return {
    get changed() { return changed; },
    get cache() { return Object.fromEntries([...seen].map(([origin,{rules,fetched}])=>[origin,{rules,fetched}])); },
    get cooldown() { return Math.ceil(Math.max(1,...[...seen.values()].map(x=>x.delay || 1))); },
    async page(raw) {
      let url = new URL(raw);
      for (let redirects=0;redirects<4;redirects++) {
        if (url.protocol!=='https:' || url.username || url.password || !allowed.has(url.origin))
          throw new SourceError('blocked','Source linked or redirected outside its reviewed origins');
        let origin = seen.get(url.origin);
        if (!origin) {
          const response = await retrieve(new URL('/robots.txt',url));
          if (![404,410].includes(response.status)) classify(response);
          if (!response.ok) await response.body?.cancel();
          const rules = response.ok ? decode(await body(response,131072),response.headers.get('content-type')||'') : '';
          origin = {rules,last:Date.now(),fetched:Date.now()};
          seen.set(url.origin,origin);
          changed=true;
        }
        const {allowed:permitted,delay} = robots(origin.rules,url);
        origin.delay=delay;
        if (!permitted) throw new SourceError('blocked','robots.txt disallows this path');
        if (delay>20) throw new SourceError('blocked','Crawl-delay exceeds this worker’s time budget');
        await wait(Math.max(0,origin.last+delay*1000-Date.now()));
        const response = await retrieve(url);
        origin.last=Date.now();
        try {
          if ([301,302,303,307,308].includes(response.status)) {
            const target = response.headers.get('location');
            if (!target) throw new SourceError('partial','Redirect omitted Location');
            url = new URL(target,url);
            continue;
          }
          classify(response);
          const contentType = response.headers.get('content-type') || '';
          if (!/\b(html|plain|xml|rss|json)\b/i.test(contentType))
            throw new SourceError('partial','Unrecognized source content type');
          const bytes = await body(response,1572864);
          const text = decode(bytes,contentType);
          if (response.headers.has('cf-mitigated') || /<title>\s*(just a moment|access denied|captcha)/i.test(text))
            throw new SourceError('blocked','Bot challenge or access restriction');
          return {url:url.href,bytes,text};
        } finally {
          if (!response.bodyUsed) await response.body?.cancel().catch(()=>{});
        }
      }
      throw new SourceError('partial','Source redirect limit reached');
    }
  };
}
