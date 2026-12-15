import {safeUrl} from './data.mjs';
const clean = value => String(value || '').trim().slice(0,2000);
export function musicUrl(value, provider) {
  let raw=clean(value); const source=raw.match(/\bsrc=["']([^"']+)["']/i); if(source)raw=source[1].replaceAll('&amp;','&');
  try {const u=new URL(safeUrl(raw)); if(u.protocol!=='https:'||u.port)return '';
    if(provider==='bandcamp' && (/^[a-z0-9-]+\.bandcamp\.com$/.test(u.hostname)||u.hostname==='bandcamp.com')) {
      if(u.hostname==='bandcamp.com')return /^\/EmbeddedPlayer\/(?:album|track)=\d+(?:\/|$)/.test(u.pathname)?u.href:'';
      return /^\/(?:album\/[^/]+|track\/[^/]+|music)?\/?$/.test(u.pathname)?u.href:'';
    }
    if(provider==='spotify' && u.hostname==='open.spotify.com' && /^\/(?:embed\/)?(?:artist|album|track|playlist)\/[A-Za-z0-9]{22}\/?$/.test(u.pathname))return u.origin+u.pathname.replace('/embed/','/');
    if(provider==='soundcloud' && u.hostname==='soundcloud.com' && /^\/[a-z0-9_-]+(?:\/[a-z0-9_/-]+)?\/?$/i.test(u.pathname))return u.origin+u.pathname;
  }catch{} return '';
}
export function normaliseActs(rows) {
  if(typeof rows==='string'){try{rows=JSON.parse(rows);}catch{rows=[];}}
  return (Array.isArray(rows)?rows:[]).slice(0,100).filter(r=>r&&clean(r.name)).map(r=>({name:clean(r.name),bandcampUrl:musicUrl(r.bandcampUrl,'bandcamp'),bandcampEmbedUrl:musicUrl(r.bandcampEmbedUrl,'bandcamp'),soundcloudUrl:musicUrl(r.soundcloudUrl,'soundcloud'),spotifyUrl:musicUrl(r.spotifyUrl,'spotify')}));
}
export function actsText(rows){return normaliseActs(rows).map(a=>[a.name,a.bandcampEmbedUrl||a.bandcampUrl,a.soundcloudUrl,a.spotifyUrl].join(' | ')).join('\n');}
export function parseActs(text){return normaliseActs(String(text||'').split('\n').filter(s=>s.trim()).map(line=>{const [name,bandcampUrl,soundcloudUrl,spotifyUrl]=line.split('|').map(s=>s.trim());return {name,bandcampUrl,soundcloudUrl,spotifyUrl};}));}
export function choosePlayer(act){
  const a=normaliseActs([act])[0];if(!a)return null;
  const bc=a.bandcampEmbedUrl||a.bandcampUrl;
  if(bc)return {provider:'Bandcamp',url:bc,embed:bc.includes('bandcamp.com/EmbeddedPlayer/')?bc:''};
  if(a.soundcloudUrl)return {provider:'SoundCloud',url:a.soundcloudUrl,embed:'https://w.soundcloud.com/player/?url='+encodeURIComponent(a.soundcloudUrl)+'&auto_play=false'};
  if(a.spotifyUrl)return {provider:'Spotify',url:a.spotifyUrl,embed:a.spotifyUrl.replace('open.spotify.com/','open.spotify.com/embed/')};
  return null;
}
