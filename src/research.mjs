import {normaliseGig,validDate,safeUrl} from './data.mjs';
import {normaliseActs} from './music.mjs';
import {parseEventSetlist,parseEventTimes} from './event-setlist.mjs';
const fold=v=>String(v||'').trim().toLocaleLowerCase().replace(/\s+/g,' ');
export function previewResearch(vault,input){
  const rows=Array.isArray(input)?input:input?.shows;
  if(!Array.isArray(rows)||rows.length>1000)throw new Error('Use a research JSON array with up to 1,000 shows.');
  const seen=new Set();
  return rows.map(row=>{
    if(!row||typeof row!=='object')throw new Error('Every research result needs a show ID.');
    const g=vault.find(g=>g.id===row.gigId);let error='';
    if(!g||g.status!=='Attended')error='No matching attended show';
    else if(seen.has(g.id))error='Duplicate show ID in research';
    else if(fold(g.artist)!==fold(row.artist)||!validDate(row.date)||g.date!==row.date||fold(g.venue)!==fold(row.venue))error='Artist, date or venue changed; review the match';
    if(g)seen.add(g.id);
    const exact=['exact','exact-event','confirmed'].includes(row.matchStatus);
    const sourceUrls=(row.sources||[]).map(x=>safeUrl(typeof x==='string'?x:x?.url)).filter(Boolean);
    // Suggestions need an exact event match and an inspectable source. Invalid
    // source text is left for manual review instead of entering the vault.
    let suggestedSetlist='',suggestedTimes='';
    if(exact&&sourceUrls.length){
      try{if(row.customSetlist){parseEventSetlist(row.customSetlist,row.artist);suggestedSetlist=String(row.customSetlist).trim();}}catch{}
      try{if(row.setTimes){parseEventTimes(row.setTimes);suggestedTimes=String(row.setTimes).trim();}}catch{}
    }
    const candidate=normaliseGig({...g,artist:g?.artist||row.artist||'Unknown',
      eventUrl:exact?safeUrl(row.eventUrl):'',posterUrl:exact?safeUrl(row.posterUrl):'',posterSourceUrl:exact?safeUrl(row.posterSourceUrl):'',posterKind:exact&&row.posterUrl&&['official-event','official-tour'].includes(row.posterKind)?row.posterKind:'commemorative',setlistUrl:exact?safeUrl(row.setlistUrl):'',supports:exact?row.supports:'',genre:row.genre,
      customSetlist:suggestedSetlist,setTimes:suggestedTimes,
      acts:normaliseActs(row.acts),researchStatus:row.matchStatus||'not-found',researchNotes:row.notes||'',researchSources:sourceUrls.join('\n'),researchCheckedAt:row.checkedAt||''});
    const fields=['eventUrl','posterUrl','posterSourceUrl','setlistUrl','supports','genre','acts','customSetlist','setTimes'];
    const changes=fields.filter(k=>candidate[k]&&(Array.isArray(candidate[k])?candidate[k].length: true)&&!(Array.isArray(g?.[k])?g[k].length:g?.[k]));
    if(changes.includes('posterUrl'))changes.push('posterKind');
    return {gigId:g?.id||String(row.gigId||''),artist:row.artist,error,changes,candidate,exact};
  });
}
export function applyResearch(vault,preview){
  const next=structuredClone(vault);let updated=0;
  for(const r of preview){if(r.error)continue;const index=next.findIndex(g=>g.id===r.gigId);if(index<0)continue;
    const g=next[index];if(g.status!=='Attended'||g.date!==r.candidate.date||fold(g.artist)!==fold(r.candidate.artist)||fold(g.venue)!==fold(r.candidate.venue))continue;
    for(const k of r.changes){if(k==='posterKind'||!(Array.isArray(g[k])?g[k].length:g[k]))g[k]=r.candidate[k];}
    for(const k of ['researchStatus','researchNotes','researchSources','researchCheckedAt'])if(!g[k])g[k]=r.candidate[k];
    g.updatedAt=new Date().toISOString();updated++;
  }return {vault:next,updated};
}
