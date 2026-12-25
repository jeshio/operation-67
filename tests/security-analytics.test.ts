import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {analyticsConfig,analyticsRoutes} from '../server/analytics/http';
import {accountRoutes} from '../server/account/http';
import {digest,randomKey} from '../server/account/oauth';
import {dayAt} from '../server/analytics/store';

const origin='https://game.example.test';
test('analytics requires an explicit owner, active account session and same-origin requests',async()=>{
  assert.equal(analyticsConfig({},undefined),undefined);
  assert.throws(()=>analyticsConfig({ANALYTICS_OWNER_ID:randomUUID()},undefined));
  const owner=randomUUID(),session=randomKey(),stored=[];
  let authorized=true;
  const accounts={origin,clients:{},store:{
    async find(id){return {id:authorized&&id===digest(session)?owner:randomUUID()};},
    async hasSession(id,accountId){return authorized&&id===digest(session)&&accountId===owner;}
  }};
  const store={
    async record(hit){stored.push(hit);},async cost(cost){stored.push(cost);},
    async live(){return {online:3};},async report(){return {rows:[]};}
  };
  const cookie='__Host-67-session='+session;
  let handler=analyticsRoutes(undefined,undefined);
  async function call(path,body?,headers={}){
    const req=Object.assign(Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]),{
      method:body?'POST':'GET',url:path,
      headers:{cookie,host:'game.example.test','x-67-analytics':'1','content-type':'application/json',origin,...headers}
    });
    const res={status:0,body:'',headers:{},setHeader(k,v){this.headers[k]=v;},removeHeader(){},
      writeHead(status){this.status=status;},end(s){this.body=s;}};
    await handler(req,res,path.split('?')[0],'127.0.0.1');
    assert.match(res.headers['Cache-Control'],/no-store/);
    return res;
  }
  const live='/api/analytics/live',page='/analytics',cost='/api/analytics/cost';
  const expense={source:'telegram',campaign:'post',content:'movie',day:'2025-02-28',kopecks:299};
  assert.equal((await call(page)).status,404);
  const profile=async (cookie:string)=>{
    const res=await call('/api/account',undefined,{cookie,'x-67-account':'1'});
    assert.equal(res.status,200);
    return JSON.parse(res.body);
  };
  handler=accountRoutes(accounts,[origin]);
  assert.equal((await profile(cookie)).canViewAnalytics,undefined);
  handler=accountRoutes(accounts,[origin],owner);
  assert.equal((await profile(cookie)).canViewAnalytics,true);
  assert.equal((await profile('')).canViewAnalytics,undefined);
  const other=await profile('__Host-67-session='+randomKey());
  assert.ok(other.account);
  assert.equal(other.canViewAnalytics,undefined);
  assert.ok(!JSON.stringify(other).includes(owner));
  handler=analyticsRoutes({owner,store},accounts);
  for(const headers of [{cookie:''},{cookie:cookie+'; '+cookie},{cookie:'__Host-67-session='+randomKey()},{host:'another.test'}]){
    for(const [path,body] of [[live],[page],[cost,expense]]){
      const res=await call(path,body,headers);
      assert.ok([403,404].includes(res.status));
      assert.doesNotMatch(res.body,/insights.js|online/);
    }
  }
  assert.equal((await call(live)).status,200);
  assert.match((await call(page)).body,/insights.js/);
  assert.equal((await call(live,undefined,{'x-67-analytics':undefined})).status,403);
  for(const headers of [{origin:undefined},{origin:'https://other.test'},{'sec-fetch-site':'cross-site'}]){
    assert.equal((await call(cost,expense,headers)).status,403);
  }
  for(const v of [{kopecks:-1},{kopecks:1.2},{day:'2025-02-29'},{source:'<svg>'}]){
    assert.equal((await call(cost,{...expense,...v})).status,400);
  }
  assert.equal((await call('/api/analytics/report?from=2025-01-01&to=2025-12-31')).status,400);
  assert.equal((await call('/api/analytics/report?from=2025-01-01&to=2025-01-31')).status,200);
  assert.equal(stored.length,0);
  assert.equal((await call(cost,expense)).status,204);
  const event='/api/analytics/event',hit={action:'visit',visitor:randomUUID(),source:'vk',campaign:'a',content:''};
  const battle=randomUUID();
  for(const action of ['visit','hangar','invite','play','wave','boss','victory','stop']){
    const body={...hit,action,...(!['visit','hangar','invite'].includes(action)&&{battle})};
    const res=await call(event,body);
    assert.equal(res.status,204);
    assert.equal(res.headers['X-67-Analytics-Excluded'],'1');
  }
  assert.deepEqual(stored,[expense]);
  const ordinary=await call(event,hit,{cookie:'__Host-67-session='+randomKey()});
  assert.equal(ordinary.status,204);
  assert.equal(ordinary.headers['X-67-Analytics-Excluded'],undefined);
  assert.deepEqual(stored,[expense,hit]);
  authorized=false;
  assert.equal((await call(live)).status,403);
  for(const v of [{action:'play'},{battle:randomUUID()},{visitor:'name'},{name:'private'},{source:'a'.repeat(49)},{action:'other'}]){
    assert.equal((await call(event,{...hit,...v},{cookie:''})).status,400);
  }
  assert.equal((await call(event,hit,{cookie:''})).status,204);
  assert.deepEqual(stored,[expense,hit,hit]);
  assert.equal(dayAt(Date.parse('2026-01-01T21:00:00Z')),'2026-01-02');
});
