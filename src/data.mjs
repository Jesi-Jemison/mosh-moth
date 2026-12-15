import {normaliseCalendarDetails} from './calendar-sharing.mjs';
import {normaliseMedia} from './media.mjs';
import {normalisePlan,normaliseCalendarSettings} from './planning.mjs';
import {normalisePlacements,normaliseVenueSpots} from './placements.mjs';
import {normaliseMemory} from './memories.mjs';
import {normaliseActs} from './music.mjs';
export const STATUSES = ['Interested','Presale','Tickets bought','Attending','Attended','Cancelled / postponed'];
export const CITIES = ['Sydney','Melbourne','Brisbane','Perth','Adelaide','Canberra','Hobart','Darwin','Gold Coast','Newcastle'];
export const FIELDS = ['artist','tour','supports','date','dateText','time','venue','city','status','paid','faceValue','targetPrice','cheapestSeen','presaleCode','presaleDate','saleDate','ticketUrl','tixelUrl','whoWith','rating','notes','source','sourceUrl','createdAt','updatedAt','lastChecked','provider','bookingRef','seat','quantity','ticketAccessUrl','headline','genre','eventUrl','posterUrl','posterSourceUrl','posterKind','setlistUrl','customSetlist','setTimes','setlistTracks','setlistPlaylistUrl','researchNotes','researchSources','researchCheckedAt','researchStatus','acts'];
export const DEFAULT_SETTINGS = { defaultCity:'Sydney', currency:'AUD', bargainPercent:20 };
export const uid = () => crypto.randomUUID();
export const emptyState = () => ({schema:3, vault:[], watchlist:[], settings:{...DEFAULT_SETTINGS}});
const text = x => typeof x === 'string' ? x.trim().slice(0,20000) : typeof x === 'number' ? String(x) : '';
export function safeUrl(value) {
  try { const u = new URL(text(value)); return ['https:','http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}
export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return '';
  const d = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === value ? value : '';
}
export function normaliseGig(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Each show must be an object.');
  const g = Object.fromEntries(FIELDS.map(k => [k,text(row[k])]));
  if (!g.artist) throw new Error('Every show needs an artist or event name.');
  g.id = text(row.id) || uid();
  g.status = STATUSES.includes(g.status) ? g.status : 'Interested';
  g.date = validDate(g.date);
  g.favorite = row.favorite === true;
  if(row.calendarDetails!==undefined)g.calendarDetails=normaliseCalendarDetails(row.calendarDetails);
  if(row.media!==undefined)g.media=normaliseMedia(row.media);
  if(row.planning!==undefined)g.planning=normalisePlan(row.planning);
  if(row.placements!==undefined)g.placements=normalisePlacements(row.placements);
  if(row.memory!==undefined)g.memory=normaliseMemory(row.memory);
  g.acts = normaliseActs(row.acts);
  g.posterKind = ['official-event','official-tour','commemorative'].includes(g.posterKind) ? g.posterKind : 'commemorative';
  for (const k of ['ticketUrl','tixelUrl','sourceUrl','ticketAccessUrl','eventUrl','posterUrl','posterSourceUrl','setlistUrl','setlistPlaylistUrl']) g[k] = safeUrl(g[k]);
  for (const k of ['paid','faceValue','targetPrice','cheapestSeen']) {
    if (g[k] && (!Number.isFinite(Number(g[k])) || Number(g[k]) < 0)) g[k] = '';
  }
  g.quantity = String(Math.max(1, Math.min(100, Number.parseInt(g.quantity) || 1)));
  g.rating = g.rating && Number(g.rating) >= 1 && Number(g.rating) <= 5 ? String(Number(g.rating)) : '';
  g.createdAt ||= new Date().toISOString();
  g.updatedAt ||= g.createdAt;
  if(g.customSetlist.split(/\r?\n/).filter(Boolean).length>300)throw Error('Use at most 300 setlist lines.');
  if(g.setTimes.split(/\r?\n/).filter(Boolean).length>100)throw Error('Use at most 100 set-time lines.');
  if(g.setlistPlaylistUrl&&!/^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+(?:\?|$)/.test(g.setlistPlaylistUrl))throw Error('Use a Spotify playlist link.');
  return g;
}
const fold = s => text(s).replace(/\s+/g,' ').toLowerCase();
const urlKey = s => { const u = safeUrl(s); if (!u) return ''; const p = new URL(u); p.hash = ''; for (const k of [...p.searchParams.keys()]) if (/^utm_|^fbclid$/.test(k)) p.searchParams.delete(k); return p.href.replace(/\/$/,''); };
export function sameGig(a,b) {
  // Access links and common artist/tour pages can represent several dates. Never collapse known different performances.
  if (a.date && b.date && a.date !== b.date) return false;
  if (a.time && b.time && a.time !== b.time) return false;
  const urls = [a.sourceUrl,a.ticketUrl,a.tixelUrl].map(urlKey).filter(Boolean);
  if (urls.length && [b.sourceUrl,b.ticketUrl,b.tixelUrl].some(u => urls.includes(urlKey(u)))) return true;
  return !!(a.date && a.date === b.date && fold(a.artist) === fold(b.artist) && ((a.venue && fold(a.venue) === fold(b.venue)) || (a.city && fold(a.city) === fold(b.city))));
}
export function normaliseWatch(row) {
  const query = text(row?.query || row?.artist);
  if (!query) throw new Error('Every watch entry needs an artist.');
  return { id:text(row.id) || uid(), query, city:text(row.city), maxPrice:text(row.maxPrice ?? row.targetPrice), bestPrice:text(row.bestPrice), bestUrl:safeUrl(row.bestUrl), lastChecked:text(row.lastChecked), lastSummary:text(row.lastSummary), ticketek:row.ticketek !== false, tixel:row.tixel !== false };
}
export function mergeBackup(current, input) {
  const rows = Array.isArray(input) ? input : input?.vault || input?.gigs;
  if (!Array.isArray(rows) || rows.length > 10000) throw new Error('Choose a Mosh Moth JSON backup with a vault or gigs array (up to 10,000 shows).');
  if (input?.watchlist !== undefined && !Array.isArray(input.watchlist)) throw new Error('The watchlist must be an array.');
  // Validate everything before changing any state. Existing records win; import never silently replaces newer edits.
  const incoming = rows.map(normaliseGig);
  const watches = (input.watchlist || []).map(normaliseWatch);
  const next = structuredClone(current), idMap = new Map(); let added = 0;
  for (const row of incoming) {
    const existing = next.vault.find(g => g.id === row.id || sameGig(g,row));
    if (existing) idMap.set(row.id,existing.id);
    else { next.vault.push(row); idMap.set(row.id,row.id); added++; }
  }
  for (const row of watches) if (!next.watchlist.some(w => w.id === row.id || (fold(w.query) === fold(row.query) && fold(w.city) === fold(row.city)))) next.watchlist.push(row);
  if (!current.vault.length && !current.watchlist.length && input.settings) {
    if (input.settings.calendar!==undefined){
      const calendar=normaliseCalendarSettings(input.settings.calendar);
      calendar.preferred=calendar.preferred.filter(item=>idMap.has(item.gigId)).map(item=>({...item,gigId:idMap.get(item.gigId)}));
      next.settings.calendar=calendar;
    }
    if (input.settings.venueSpots !== undefined) next.settings.venueSpots = normaliseVenueSpots(input.settings.venueSpots);
    next.settings.defaultCity = text(input.settings.defaultCity) || 'Sydney';
    next.settings.currency = /^[A-Z]{3}$/.test(input.settings.currency || '') ? input.settings.currency : 'AUD';
    next.settings.bargainPercent = Math.max(1,Math.min(90,Number(input.settings.bargainPercent)||20));
  }
  return {next, added, skipped:incoming.length-added, idMap};
}
export function todayKey(date = new Date()) { return new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Australia/Sydney'}).format(date); }
export function isUpcoming(g,today=todayKey()) { return g.status !== 'Attended' && g.status !== 'Cancelled / postponed' && (!g.date || g.date >= today); }
export function concertYearSummary(gigs,year) {
  const key=String(year);
  const months=Array.from({length:12},(_,index)=>({month:index+1,count:0}));
  for(const gig of gigs||[]) if(gig.status==='Attended'&&validDate(gig.date)&&gig.date.slice(0,4)===key) months[Number(gig.date.slice(5,7))-1].count++;
  const total=months.reduce((sum,month)=>sum+month.count,0);
  return {year:key,total,averagePerMonth:total/12,activeMonths:months.filter(month=>month.count>0).length,months};
}
export function money(value,currency='AUD') {
  if (value === '' || value === undefined || value === null || !Number.isFinite(Number(value))) return '—';
  try { return new Intl.NumberFormat('en-AU',{style:'currency',currency}).format(Number(value)); } catch { return `AUD ${Number(value).toFixed(2)}`; }
}
export function formatDate(value) { return validDate(value) ? new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(new Date(value+'T12:00:00')) : 'Date to be confirmed'; }
export function csvExport(gigs) {
  const cell = v => '"'+String(v ?? '').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
  return '\uFEFF'+[FIELDS.join(','),...gigs.map(g=>FIELDS.map(k=>cell(typeof g[k]==='object'?JSON.stringify(g[k]):g[k])).join(','))].join('\r\n');
}
const icsText = v => String(v||'').replaceAll('\\','\\\\').replace(/\r\n|\r|\n/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
export function calendarExport(gigs, now=new Date(), {shareable=false}={}) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Mosh Moth//Gig Vault//EN','CALSCALE:GREGORIAN'];
  for (const g of gigs.filter(g=>validDate(g.date) && g.status!=='Cancelled / postponed')) {
    const end=new Date(g.date+'T12:00:00Z'); end.setUTCDate(end.getUTCDate()+1);
    lines.push('BEGIN:VEVENT',`UID:${icsText(g.id)}@moshmoth.local`,`DTSTAMP:${now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z/,'Z')}`,`DTSTART;VALUE=DATE:${g.date.replaceAll('-','')}`,`DTEND;VALUE=DATE:${end.toISOString().slice(0,10).replaceAll('-','')}`,`SUMMARY:${icsText(g.artist)}`,`LOCATION:${icsText([g.venue,g.city].filter(Boolean).join(', '))}`,`DESCRIPTION:${icsText([g.tour,g.supports&&'Supporting artists: '+g.supports,g.time && 'Doors: '+g.time,!shareable&&g.notes].filter(Boolean).join('\n'))}`,'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  // RFC 5545 folds at 75 octets, without splitting a UTF-8 character.
  return lines.flatMap(line=>{ const out=[];let chunk='',size=0; for(const ch of line){const n=new TextEncoder().encode(ch).length;if(size+n>75){out.push(chunk);chunk=' ';size=1;}chunk+=ch;size+=n;}out.push(chunk);return out; }).join('\r\n')+'\r\n';
}
export function providerLinks(query,city) {
  const term = encodeURIComponent([query,city].filter(Boolean).join(' '));
  return [{name:'Ticketek',url:`https://premier.ticketek.com.au/search/SearchResults.aspx?k=${term}`,description:'Primary ticket listings'}, {name:'Tixel',url:`https://tixel.com/au/search?q=${term}`,description:'Resale listings'}, {name:'Ticketmaster',url:`https://www.ticketmaster.com.au/search?q=${term}`,description:'Primary ticket listings'}];
}
export function ticketFileError(file) {
  if (!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)) return 'Use a PDF, PNG, JPEG or WebP ticket.';
  if (file.size > 15*1024*1024) return 'Each ticket file must be under 15 MB.';
  return '';
}

