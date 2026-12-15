export const INTENTIONS = {
  confirmed: 'Confirmed going',
  maybe: 'Maybe',
  radar: 'On my radar',
  choosing: 'Choosing between',
  declined: 'Definitely not going'
};
export const TICKET_STATES = {unknown:'Unknown', needed:'Need a ticket', owned:'Have a ticket'};

const clean = (value, max=120) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const dateKey = /^\d{4}-\d{2}-\d{2}$/;
const timeKey = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function shiftDay(day, amount) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}
const validDay = value => typeof value==='string' && dateKey.test(value) &&
  Number.isFinite(Date.parse(value+'T12:00:00Z')) && shiftDay(value,0)===value;

export function normalisePlan(plan) {
  const intention=Object.hasOwn(INTENTIONS,plan?.intention)?plan.intention:'';
  const ticket=Object.hasOwn(TICKET_STATES,plan?.ticket)?plan.ticket:'';
  const companions=Array.isArray(plan?.companions)?[...new Set(plan.companions.map(name=>clean(name,80)).filter(Boolean))].slice(0,100):[];
  const count=Number(plan?.count);
  const withFriends=plan?.withFriends===true;
  return {intention,ticket,withFriends,companions:withFriends?companions:[],
    count:withFriends&&Number.isSafeInteger(count)&&count>0&&count<=100?count:null,
    group:clean(plan?.group)};
}
export function effectivePlan(gig) {
  const plan=normalisePlan(gig.planning);
  const status=gig.status;
  return {...plan,
    intention:plan.intention||({Interested:'radar',Presale:'radar','Tickets bought':'confirmed',Attending:'confirmed'}[status]||''),
    ticket:plan.ticket||(status==='Tickets bought'?'owned':'unknown')};
}
export function normaliseCalendarSettings(value) {
  const blocks=new Map(), preferred=new Map();
  for(const row of (Array.isArray(value?.blocks)?value.blocks:[]).slice(0,500)){
    const {start,end}=row||{};
    const id=clean(row?.id), label=clean(row?.label), note=clean(row?.note,500);
    if(!id||!label||!validDay(start)||!validDay(end)||end<start)continue;
    const allDay=row.allDay!==false;
    const from=allDay?'':clean(row.from), to=allDay?'':clean(row.to);
    if(!allDay&&(!timeKey.test(from)||!timeKey.test(to)||start===end&&from>=to))continue;
    blocks.set(id,{id,label,note,start,end,allDay,from,to});
  }
  for(const row of (Array.isArray(value?.preferred)?value.preferred:[]).slice(0,500)){
    const group=clean(row?.group), gigId=clean(row?.gigId,500);
    if(group&&gigId)preferred.set(group,{group,gigId});
  }
  return {blocks:[...blocks.values()],preferred:[...preferred.values()]};
}

export function calendarPeriod(mode,day) {
  if(mode==='week'){
    const weekday=new Date(day+'T12:00:00Z').getUTCDay();
    const start=shiftDay(day,-((weekday+6)%7));
    return {start,end:shiftDay(start,6),offset:0};
  }
  const start=day.slice(0,7)+'-01';
  const end=new Date(start+'T12:00:00Z');
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return {start,end:end.toISOString().slice(0,10),offset:(new Date(start+'T12:00:00Z').getUTCDay()+6)%7};
}
export function shiftPeriod(mode,day,amount) {
  if(mode==='week')return shiftDay(day,7*amount);
  const date=new Date(day.slice(0,7)+'-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+amount);
  return date.toISOString().slice(0,10);
}

export function blockConflict(gig, block) {
  if(!validDay(gig.date)||gig.date<block.start||gig.date>block.end)return '';
  if(block.allDay||gig.date>block.start&&gig.date<block.end)return 'Scheduled during unavailable time';
  if(!timeKey.test(gig.time||''))return 'Possible conflict · show time unknown';
  if(gig.date===block.start&&gig.time<block.from||gig.date===block.end&&gig.time>=block.to)return 'Possible conflict · show duration unknown';
  return 'Scheduled during unavailable time';
}

export function showConflictDates(gigs) {
  const seen=new Set(), conflicts=new Set();
  for(const gig of gigs){
    if(!validDay(gig.date)||gig.status==='Cancelled / postponed'||effectivePlan(gig).intention==='declined')continue;
    if(seen.has(gig.date))conflicts.add(gig.date);
    seen.add(gig.date);
  }
  return conflicts;
}
