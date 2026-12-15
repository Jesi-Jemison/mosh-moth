import test from 'node:test';
import assert from 'node:assert/strict';
import {hostedSnapshot} from '../src/hosted-calendar.mjs';

test('projects the selected calendar details without private vault information',()=>{
 const input={id:'show@moshmoth.local',title:'Synthetic Show',date:'2026-12-20',status:'scheduled',
  start:'',venue:'Sydney',notes:'private note',bookingRef:'private booking',companions:['private friend'],
  links:[{label:'private',url:'https://fixture.invalid'}],details:{bio:'private biography'}};
 const [entry]=hostedSnapshot('concerts',[input]);
 assert.deepEqual(entry,{id:input.id,title:input.title,date:input.date,start:'',venue:'Sydney',status:'scheduled'});
 const [busy]=hostedSnapshot('busy',[{...input,title:'Unavailable',busy:true,endDate:input.date}]);
 assert.equal(busy.busy,true);
 assert.equal(busy.endDate,input.date);
 assert.doesNotMatch(JSON.stringify(busy),/private|Sydney/);
});
