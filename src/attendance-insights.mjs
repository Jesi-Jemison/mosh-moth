import {validDate} from './data.mjs';
import {venueId,venueDirectory} from './venues.mjs';

function tally(rows){
  const result=new Map();
  for(const value of rows.filter(Boolean)){
    const name=value.trim();
    if(!name)continue;
    const key=name.toLowerCase();
    const record=result.get(key)||{name,count:0};
    record.count++;
    result.set(key,record);
  }
  return [...result.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'en-AU'));
}
export function attendanceInsights(gigs,assets,year){
  const shows=gigs.filter(gig=>gig.status==='Attended'&&validDate(gig.date)&&gig.date.slice(0,4)===year);
  const venues=new Map(venueDirectory(shows).map(venue=>[venue.id,venue.name]));
  const covered=new Set(assets.filter(item=>item.kind==='view'||item.kind==='media').map(item=>item.gigId));
  return {
    artists:tally(shows.map(gig=>gig.artist)),
    venues:tally(shows.map(gig=>venues.get(venueId(gig))||'')),
    genres:tally(shows.flatMap(gig=>[...new Set(String(gig.genre||'').split(/[;,]/).map(genre=>genre.trim().toLowerCase()).filter(Boolean))])),
    social:shows.filter(gig=>gig.planning?.withFriends||gig.whoWith?.trim()).length,
    media:shows.filter(gig=>covered.has(gig.id)).length,
    missingSetlist:shows.filter(gig=>!gig.setlistUrl&&!gig.memory?.acts?.some(act=>act.songs?.length)).length
  };
}
