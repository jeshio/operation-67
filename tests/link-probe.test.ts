import assert from 'node:assert/strict';
import test from 'node:test';
import { LinkProbe } from '../src/net/link-probe';
import { StallMetrics } from '../src/net/stall-metrics';
import { multiplayer } from './helpers/multiplayer';

const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
const success=()=>Response.json({ok:true});
test('paired checks start together, isolate direction and leave ordinary timings unchanged',async t=>{
 let now=10000,seq=0,finish!:(res:Response)=>void;
 const clock=new StallMetrics();
 clock.pong(9000,520,9040);
 const http=t.mock.method(globalThis,'fetch',()=>new Promise<Response>(resolve=>finish=resolve));
 const p=new LinkProbe('https://game.example',()=>now,id=>{seq=id;return true;});
 p.tick(1049,true,0);p.tick(1599,false,0);assert.equal(seq,0);assert.equal(http.mock.callCount(),0);
 p.tick(1050,true,140);assert.equal(seq,1);assert.equal(http.mock.callCount(),1);
 const [url,init]=http.mock.calls[0].arguments;
 assert.equal(url,'https://game.example/api/ping');
 assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');
 now+=40;finish(success());await flush();
 p.echo(seq+1,1520,clock);assert.equal(p.report(),undefined);
 assert.equal(p.report(true)?.wsResult,'pending');
 for(let i=0;i<28;i++){now+=50;p.tick(1100+i*50,true,0);}
 p.echo(seq,2910,clock);
 assert.deepEqual(p.report(),{httpResult:'ok',wsResult:'ok',httpMs:40,wsMs:1440,elapsedMs:1440,
   timerGapMs:90,replyGapMs:1050,wsQueueBytes:140,upExcessMs:1390,downExcessMs:10});
 assert.deepEqual(clock.excess(10000,1520,10040),{up:0,down:0});
 p.sent();assert.equal(p.report(),undefined);assert.equal(p.report(true)?.httpMs,40);
 now=19999;p.tick(1800,false,0);assert.equal(seq,1);
 now=20000;p.tick(1600,false,0);assert.equal(seq,2);
 now+=760;p.echo(seq,11600,clock);finish(success());await flush();
 assert.equal(p.report()?.timerGapMs,760,'delayed callbacks before the next tick are visible');
 p.clear();assert.equal(p.report(true),undefined);
});

test('timeouts and failures remain distinct from a zero RTT, and stale results cannot cross a reconnect',async t=>{
 let now=10000,seq=0;
 const requests:{resolve:(r:Response)=>void;signal:AbortSignal}[]=[];
 t.mock.method(globalThis,'fetch',(_url:string,init:RequestInit)=>new Promise<Response>(resolve=>requests.push({resolve,signal:init.signal!})));
 const p=new LinkProbe('https://game.example',()=>now,id=>{seq=id;return seq!==2;});
 p.tick(1600,false,0);now+=4000;p.tick(5600,false,0);
 assert(requests[0].signal.aborted);assert.equal(p.report()?.httpResult,'timeout');
 assert.equal(p.report()?.wsResult,'timeout');assert.equal(p.report()?.wsMs,null);
 p.clear();now+=10000;p.tick(1200,true,90000);
 requests[0].resolve(success());await flush();
 assert.equal(p.report(true)?.httpResult,'pending');
 assert.equal(p.report(true)?.wsResult,'blocked');
 requests[1].resolve(new Response('',{status:503}));await flush();
 assert.equal(p.report()?.httpResult,'failed');assert.equal(p.report()?.httpMs,null);
 now+=10000;p.clear();p.tick(1200,true,0);p.clear();
 assert(requests[2].signal.aborted);
});

for(const count of [1,2])test('a healthy '+(count===1?'solo host':'guest')+' sends no extra traffic and probe echoes cannot keep a silent socket alive',async t=>{
 const f=await multiplayer({count,lag:30});
 try{
  await f.start();
  const i=f.clients.findIndex(g=>(g.id===f.coordinator.info.host)===(count===1));
  const link=f.links[i],game=f.clients[i];
  const http=t.mock.method(globalThis,'fetch',async()=>success());
  await f.settle(4);assert.equal(http.mock.callCount(),0);
  assert(!link.sent.some(m=>m.type==='link-check'));
  link.handlers.delete('pong');link.handlers.delete('lease');
  const start=f.now();
  while(link.open&&f.now()-start<5500)await f.settle(.1);
  assert(!link.open);
  assert(f.now()-start<=(count===1?5200:3200));
  assert.equal(http.mock.callCount(),1);
  assert.equal(link.sent.filter(m=>m.type==='link-check').length,1);
  const probe=link.sent.find(m=>m.type==='health'&&m.data.probe)?.data.probe;
  assert.equal(probe?.wsResult,'ok');assert.equal(probe?.httpResult,'ok');
  assert.equal((game as any).lastDrop.cause,'pong-timeout');
  assert.deepEqual((game as any).lastDrop.probe,probe);
 }finally{f.cleanup();}
});
