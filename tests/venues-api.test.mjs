import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/v1/venues.mjs';

function request(method,url){
  const response={headers:{},setHeader(name,value){this.headers[name]=value;},end(body){this.body=body;}};
  handler({method,url},response);
  return response;
}
test('public venue API lists verified registry fields and matches historical aliases',()=>{
  const result=request('GET','/api/v1/venues?q=qudos');
  assert.equal(result.statusCode,200);
  const data=JSON.parse(result.body);
  assert.equal(data.version,1);
  assert.equal(data.venues.length,1);
  assert.equal(data.venues[0].id,'registered:olympic-park-arena');
  assert.equal(data.venues[0].name,'Afterpay Arena');
  assert.equal(data.venues[0].attended,undefined);
  assert.equal(data.venues[0].placements,undefined);
  assert.equal(data.venues[0].areas,undefined);
  assert.equal(JSON.parse(request('GET','/api/v1/venues').body).venues.length,25);
});
test('venue API enforces read-only methods and bounded filters',()=>{
  assert.equal(request('GET','/api/v1/venues?q='+'x'.repeat(121)).statusCode,400);
  assert.equal(request('POST','/api/v1/venues').statusCode,405);
  assert.equal(request('HEAD','/api/v1/venues').body,undefined);
});
