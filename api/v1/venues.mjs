import {venueRegister} from '../../src/venue-register.mjs';
import {matchesVenue} from '../../src/venues.mjs';

const publicVenue = ({id,name,city,status,address,aliases,parentId,website,visit,transport,parking,events,floorPlan,source,checkedOn}) =>
  ({id,name,city,status,address,aliases,parentId,website,visit,transport,parking,events,floorPlan,source,checkedOn:checkedOn||undefined});

export default function venues(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  if(req.method!=='GET'&&req.method!=='HEAD'){
    res.statusCode=405;
    res.setHeader('Allow','GET, HEAD');
    res.setHeader('Cache-Control','no-store');
    return res.end(JSON.stringify({error:'Method not allowed'}));
  }
  const url=new URL(req.url,'http://localhost');
  const query=url.searchParams.get('q')||'';
  if(query.length>120){
    res.statusCode=400;
    res.setHeader('Cache-Control','no-store');
    return res.end(req.method==='HEAD'?undefined:JSON.stringify({error:'Search terms must be 120 characters or less'}));
  }
  const result=venueRegister.filter(venue=>matchesVenue(venue,query)).map(publicVenue);
  res.statusCode=200;
  res.setHeader('Cache-Control','public, max-age=300, s-maxage=900');
  return res.end(req.method==='HEAD'?undefined:JSON.stringify({version:1,venues:result}));
}
