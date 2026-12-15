import {safeUrl,validDate} from './data.mjs';
import {effectivePlan,normaliseCalendarSettings,shiftDay} from './planning.mjs';
import {normaliseActs} from './music.mjs';
import {venueId,venueMapLinks} from './venues.mjs';
import {venueRegister} from './venue-register.mjs';

const clean=(value,max=300)=>typeof value==='string'?value.trim().slice(0,max):'';
function publicLink(value){
 const url=safeUrl(value);
 if(!url)return '';
 const link=new URL(url);
 if(link.protocol!=='https:')return '';
 link.search='';
 link.hash='';
 return link.href;
}
function publicYouTube(value){
 const url=safeUrl(value);
 if(!url)return '';
 const link=new URL(url);
 if(link.protocol!=='https:'||link.port)return '';
 const id=link.hostname==='youtu.be'?link.pathname.slice(1):
  ['www.youtube.com','youtube.com','music.youtube.com'].includes(link.hostname)&&link.pathname==='/watch'?link.searchParams.get('v'):'';
 return /^[\w-]{11}$/.test(id||'')?'https://www.youtube.com/watch?v='+id:'';
}

export function normaliseCalendarDetails(details){
 const bioSource=publicLink(details?.bioSource),albumSource=publicLink(details?.albumSource);
 return {
  bio:bioSource?clean(details?.bio,800):'',bioSource,
  album:albumSource?clean(details?.album):'',albumSource,
  youtube:publicYouTube(details?.youtube)
 };
}

const ZONES={
 sydney:'Australia/Sydney',newcastle:'Australia/Sydney',wollongong:'Australia/Sydney',
 canberra:'Australia/Sydney',melbourne:'Australia/Melbourne',geelong:'Australia/Melbourne',
 brisbane:'Australia/Brisbane','gold coast':'Australia/Brisbane',
 adelaide:'Australia/Adelaide',perth:'Australia/Perth',hobart:'Australia/Hobart',darwin:'Australia/Darwin'
};
const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function localStart(date,time,zone){
 if(!validDate(date)||!timePattern.test(time||'')||!zone)return '';
 const wanted=date+'T'+time;
 const guessed=Date.parse(wanted+':00Z');
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 const formatted=stamp=>fmt.format(new Date(stamp)).replace(' ','T');
 // Compare candidate offsets before and after a DST transition. Use a date-only
 // entry for ambiguous or nonexistent local times.
 const candidates=new Set();
 for(const sample of [guessed-86400000,guessed+86400000]){
  const offset=Date.parse(formatted(sample)+':00Z')-sample;
  const candidate=guessed-offset;
  if(formatted(candidate)===wanted)candidates.add(candidate);
 }
 return candidates.size===1?new Date([...candidates][0]).toISOString():'';
}
const utcStamp=value=>new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
const stableId=id=>encodeURIComponent(String(id).replace(/[\uD800-\uDFFF]/gu,code=>code.length===1?'\uFFFD':code))+'@moshmoth.local';
const revision=value=>{
 const parsed=Date.parse(value||'');
 return Number.isFinite(parsed)?new Date(parsed).toISOString():'';
};

export function calendarEntries(gigs,{intentions=[],includeLinks=false}={}){
 const selected=new Map();
 for(const gig of gigs){
  const title=clean(gig.artist), date=validDate(gig.date);
  if(!title||!date||!gig.id)continue;
  const intention=effectivePlan(gig).intention;
  if(intentions.length&&!intentions.includes(intention))continue;
  const venue=venueRegister.find(item=>item.id===venueId(gig));
  const city=clean(venue?.city||gig.city);
  const zone=ZONES[city.toLowerCase()];
  const details=normaliseCalendarDetails(gig.calendarDetails);
  const entry={
   id:stableId(gig.id),title,date,venue:clean(gig.venue),city,address:clean(venue?.address),
   start:localStart(date,gig.time,zone),time:timePattern.test(gig.time||'')?gig.time:'',
   status:gig.status==='Cancelled / postponed'?'cancelled':'scheduled',
   revised:revision(gig.updatedAt||gig.createdAt),
   supports:clean(gig.supports,800),genre:clean(gig.genre),tour:clean(gig.tour),details,
   links:includeLinks?[['Event',publicLink(gig.eventUrl)],['Directions',venue&&venueMapLinks(venue).directions],
    ['Parking',venue&&venueMapLinks(venue).parking],['Artist profile source',details.bioSource],
    ['Album source',details.albumSource],['YouTube',details.youtube],
    ...normaliseActs(gig.acts).slice(0,12).flatMap(act=>[[act.name+' on Bandcamp',publicLink(act.bandcampUrl)],
      [act.name+' on Spotify',publicLink(act.spotifyUrl)],[act.name+' on SoundCloud',publicLink(act.soundcloudUrl)]])]
     .filter(([,url])=>url).map(([label,url])=>({label,url})):[]
  };
  if(!includeLinks)entry.details={bio:'',album:'',bioSource:'',albumSource:'',youtube:''};
  const previous=selected.get(entry.id);
  if(!previous||entry.revised>=previous.revised)selected.set(entry.id,entry);
 }
 return [...selected.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
}

export function busyEntries(settings,start,end){
 return normaliseCalendarSettings(settings).blocks.filter(block=>block.start<=end&&block.end>=start).map(block=>({
  id:'busy-'+stableId(block.id),title:'Unavailable',date:block.start,endDate:block.end,
  start:block.allDay?'':localStart(block.start,block.from,'Australia/Sydney'),
  finish:block.allDay?'':localStart(block.end,block.to,'Australia/Sydney'),
  status:'scheduled',busy:true
 }));
}
export const calendarDescription=entry=>[
 entry.status==='cancelled'&&'Cancelled or postponed',entry.time&&'Doors (local): '+entry.time,
 entry.supports&&'Supporting artists: '+entry.supports,entry.genre&&'Genre: '+entry.genre,
 entry.tour&&'Tour: '+entry.tour,entry.details?.album&&'Album: '+entry.details.album,
 entry.details?.bio&&entry.details.bio,...(entry.links||[]).map(link=>link.label+': '+link.url)
].filter(Boolean).join('\n');
const location=entry=>[entry.venue,entry.address||entry.city].filter(Boolean).join(', ');
const escapeIcs=value=>String(value).replaceAll('\\','\\\\').replace(/\r\n|\r|\n/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
const dateOnly=value=>value.replaceAll('-','');
const encoder=new TextEncoder();

export function serializeCalendar(entries,now=new Date()){
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Mosh Moth//Calendar//EN','CALSCALE:GREGORIAN'];
 for(const entry of entries){
  const timed=entry.start&&(!entry.busy||entry.finish);
  const dateLines=timed?['DTSTART:'+utcStamp(entry.start),...(entry.finish?['DTEND:'+utcStamp(entry.finish)]:[])]:
   ['DTSTART;VALUE=DATE:'+dateOnly(entry.date),'DTEND;VALUE=DATE:'+dateOnly(shiftDay(entry.endDate||entry.date,1))];
  const sequence=Number.isSafeInteger(entry.sequence)?entry.sequence:entry.revised?Math.max(0,Math.min(2147483647,Math.floor((Date.parse(entry.revised)-Date.UTC(2000,0,1))/1000))):0;
  lines.push('BEGIN:VEVENT','UID:'+escapeIcs(entry.id),'DTSTAMP:'+utcStamp(entry.revised||now),
   ...dateLines,'SEQUENCE:'+sequence,'SUMMARY:'+escapeIcs(entry.title));
  if(entry.status==='cancelled')lines.push('STATUS:CANCELLED');
  if(entry.busy)lines.push('CLASS:PRIVATE','TRANSP:OPAQUE');
  if(location(entry))lines.push('LOCATION:'+escapeIcs(location(entry)));
  if(calendarDescription(entry))lines.push('DESCRIPTION:'+escapeIcs(calendarDescription(entry)));
  lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR');
 return lines.flatMap(line=>{
  const chunks=[];
  let part='',size=0;
  for(const char of line){
   const length=encoder.encode(char).length;
   if(size+length>75){chunks.push(part);part=' ';size=1;}
   part+=char;size+=length;
  }
  chunks.push(part);
  return chunks;
 }).join('\r\n')+'\r\n';
}

const xml=value=>String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/[<>&"']/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[char]));
export function serializeRss(entries){
 const items=entries.map(entry=>{
  const link=entry.links?.find(item=>item.label==='Event')?.url;
  const body=[entry.date,location(entry),calendarDescription(entry)].filter(Boolean).join('\n');
  return '<item><guid isPermaLink="false">'+xml(entry.id)+'</guid><title>'+xml(entry.title)+'</title>'+
   (link?'<link>'+xml(link)+'</link>':'')+
   (entry.revised?'<pubDate>'+new Date(entry.revised).toUTCString()+'</pubDate>':'')+
   '<description>'+xml(body)+'</description></item>';
 });
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Mosh Moth concert export</title>'+
  '<link>https://mosh-moth.jesicat.online/</link><description>Selected concert facts</description>'+items.join('')+'</channel></rss>';
}
