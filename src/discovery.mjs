import {validDate,normaliseGig,uid,sameGig} from './data.mjs';
export function mapEvent(row,checkedAt=new Date().toISOString()) {
 const v=row._embedded?.venues?.[0]||{}, names=[...new Set((row._embedded?.attractions||[]).map(a=>a.name).filter(Boolean))];
 const prices=(row.priceRanges||[]).filter(p=>Number.isFinite(p.min)&&p.min>=0);
 const p=prices.find(p=>p.currency==='AUD')||prices[0];
 return {id:String(row.id),artist:row.name||'Untitled event',tour:row.name||'',date:row.dates?.start?.dateTBD?'':validDate(row.dates?.start?.localDate),time:row.dates?.start?.timeTBA?'':row.dates?.start?.localTime?.slice(0,5)||'',venue:v.name||'',city:v.city?.name||'',lineup:names.join(', '),supports:'',priceMin:p?.min??null,priceMax:p?.max??null,currency:p?.currency||'AUD',availability:row.dates?.status?.code||'unknown',ticketUrl:row.url||'',source:'Ticketmaster',sourceUrl:row.url||'',checkedAt,saleDate:row.sales?.public?.startDateTime||'',presales:(row.sales?.presales||[]).map(p=>({name:p.name,date:p.startDateTime})),info:[row.info,row.pleaseNote].filter(Boolean).join('\n')};
}
export function parseList(text) {
 if(typeof text!=='string'||text.length>500000)throw new Error('Use a list under 500 KB.');
 // CSV, TSV or pipe separated; quoted CSV fields may contain commas and newlines.
 const first=text.split(/\r?\n/)[0]||'';const delimiter=first.includes('\t')?'\t':first.includes('|')?'|':',';
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===delimiter&&!quoted){row.push(cell.trim());cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quoted)throw new Error('A quoted field is missing its closing quote.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length>2001)throw new Error('Import up to 2,000 shows at a time.');
 const aliases={artist:'artist',event:'artist',show:'artist',date:'date',venue:'venue',city:'city',notes:'notes',supports:'supports',openers:'supports',paid:'paid',rating:'rating'};
 const header=rows[0]?.map(c=>aliases[c.toLowerCase()]);const hasHeader=header?.includes('artist');
 const keys=hasHeader?header:['artist','date','venue','city','notes'];
 return (hasHeader?rows.slice(1):rows).map((r,i)=>{const g={};r.forEach((v,k)=>{if(keys[k])g[keys[k]]=v;});if(g.date&&!validDate(g.date))throw new Error(`Row ${i+1}: use YYYY-MM-DD, or leave the date blank.`);return normaliseGig({...g,status:'Attended',id:uid()});});
}
export function mergeLog(vault,rows){const next=[...vault];let skipped=0;for(const g of rows){if(next.some(x=>sameGig(x,g)||(!g.date&&!x.date&&x.artist.toLowerCase()===g.artist.toLowerCase()&&x.venue===g.venue&&x.city===g.city)))skipped++;else next.push(g);}return {vault:next,added:next.length-vault.length,skipped};}
