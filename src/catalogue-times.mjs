import {safeUrl,validDate} from './data.mjs';

const clock=value=>{
 const match=/^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(String(value||'').trim());
 return match?`${match[1]}:${match[2]}`:'';
};

// An official listing's time is not necessarily doors or an act's stage time.
// Keep the label literal and require the included listings to agree.
export function catalogueTimeSuggestion(row,venue){
 if(row?.match_issue||!validDate(row?.local_date)||!venue)return null;
 const listings=Array.isArray(row?.listings)?row.listings:[];
 const timed=listings.filter(item=>item?.time);
 const time=clock(row?.local_time);
 if(!time||!timed.length||timed.some(item=>item.date!==row.local_date||clock(item.time)!==time))return null;
 const sourced=timed.find(item=>safeUrl(item.url)&&item.artist);
 if(!sourced)return null;
 return {artist:String(sourced.artist).trim(),date:row.local_date,venue,
  setTimes:`Advertised | Listed time | ${time}`,sourceUrl:safeUrl(sourced.url)};
}

export function sameCatalogueShow(gig,suggestion){
 const fold=value=>String(value||'').trim().toLocaleLowerCase().replace(/\s+/g,' ');
 return !!(gig&&suggestion&&gig.date===suggestion.date&&
  fold(gig.artist)===fold(suggestion.artist)&&fold(gig.venue)===fold(suggestion.venue));
}
