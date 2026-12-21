import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { BattleCoordinator } from '../server/coordinator';
import { operatorRooms,OperatorHistory,operatorRecorder } from '../server/operator-snapshot';
import { release } from '../server/release';
import { diagnosticSocket } from '../server/diagnostics';
import { createGameServer } from '../server/index';
import { FrameMetrics } from '../src/net/frame-metrics';
import { StallMetrics } from '../src/net/stall-metrics';

function fixture(){
 let now=10000;const c=new BattleCoordinator('secret-room','CODE67',false,{send(){},broadcast(){},changed(){},closed(){}},()=>now);
 const a=c.join('secret-token','private-name',0),b=c.join('other-token','other-name',1);c.info.host=a;
 c.health(a,{foreground:true,stepP95:3,serverRtt:120,frameP95Ms:17,fps:60,links:[{peerId:b,route:'relay',directRtt:null,relayRtt:200,loss:0}]});
 const registry={rooms:new Map([['secret-room',{coordinator:c}]])} as any;
 return{c,registry,advance:(ms:number)=>now+=ms};
}
test('operator snapshot whitelists fields, anonymizes rooms/players and marks old reports stale',()=>{
 const f=fixture(),rows=operatorRooms(f.registry,()=> 'room-1'),text=JSON.stringify(rows);
 assert.equal(rows[0].hostSlot,1);assert.equal(rows[0].players[0].rttMs,120);assert.equal(rows[0].players[0].links[0].slot,2);
 for(const secret of ['secret-room','CODE67','secret-token','private-name','other-token','other-name','sessionId','identity'])assert(!text.includes(secret));
 assert.equal(rows[0].players[0].stale,false);f.advance(6000);
 assert.equal(operatorRooms(f.registry,()=> 'room-1')[0].players[0].stale,true);
 const history=new OperatorHistory(),runtime={loopP95Ms:10,loopP99Ms:12,loopMaxMs:20,cpuPercent:5,rssBytes:100,heapUsedBytes:50,uptimeSeconds:1};
 for(let i=0;i<100;i++)history.record(i*5000,runtime,operatorRooms(f.registry,()=> 'room-1'));
 assert.equal(history.read().length,60);assert.equal(history.read()[0].rooms[0].hostRttMs,null,'stale client values excluded from summaries');
 const copy=history.read();copy[0].runtime.cpuPercent=100;assert.equal(history.read()[0].runtime.cpuPercent,5);
 f.c.disconnect(-1,true);assert.equal(operatorRooms(f.registry,()=> 'room-1')[0].players[0].slot,2,'remaining player aliases never shift');
});

test('network events are immediate, anonymous, bounded and reserve room for disconnects',()=>{
 const {registry,c}=fixture(),logs:any[]=[];
 const recorder=operatorRecorder(registry,()=>({connections:2,bufferedBytes:0,maxBufferedBytes:0}),release,row=>logs.push(row));
 try{
  c.health(-1,{foreground:true,stepP95:3,serverRtt:90,queuePeakBytes:12345,capacityBps:12345678,links:[]});
  const room=registry.rooms.get('secret-room');
  registry.onNetworkEvent(room,{event:'route',id:-1,peerId:-2,route:'relay',cause:'probe-timeout'});
  assert.equal(logs[0].cause,'probe-timeout');assert.equal(logs[0].peerSlot,2);
  assert.equal(logs[0].rooms[0].hostQueuePeakBytes,12345);
  for(let i=0;i<50;i++)registry.onNetworkEvent(room,{event:'route',id:-1,peerId:-2,route:'relay',cause:'secret-cause'});
  assert.equal(logs.length,16);
  c.disconnect(-1);registry.onNetworkEvent(room,{event:'disconnect',id:-1,closeCode:1006});
  const last=logs.at(-1);assert.equal(last.reason,'host-disconnected');
  assert.equal(last.player.connected,false);assert.equal(last.closeCode,1006);
  assert.equal(last.player.queuePeakBytes,12345);assert.equal(last.player.capacityBps,12345678);
  assert.equal(recorder.snapshot().events.length,17);
  assert(!/secret-|private-name|guest-key|sessionId/.test(JSON.stringify(logs)));
 }finally{recorder.close();}
 assert.equal(registry.onNetworkEvent,undefined);
});

test('stall reports distinguish the arrival gap and delayed pong, deduplicate peaks and keep reconnect evidence private',()=>{
 const {registry,c}=fixture(),logs:any[]=[];
 const recorder=operatorRecorder(registry,()=>({connections:2,bufferedBytes:40,maxBufferedBytes:30}),release,row=>logs.push(row));
 try{
  const room=registry.rooms.get('secret-room'),metrics=new StallMetrics();
  const report=(receiptGapMs:number,timing=metrics.report(12000))=>{
    c.health(-1,{foreground:true,stepP95:2,serverRtt:40,links:[],timing});
    registry.onNetworkEvent(room,{event:'stall',id:-1,receiptGapMs,timing});
  };
  metrics.mark('healthGapMs',10000);metrics.mark('healthGapMs',11000);
  metrics.pong(10000,120,10040);report(1000);
  assert.equal(logs.length,0);
  for(let i=0;i<100;i++)report(2330);
  assert.equal(logs.length,1);
  assert.equal(logs[0].receiptGapMs,2330);assert.equal(logs[0].player.timing.healthGapMs,1000);
  metrics.pong(11000,2450,12370);
  for(let i=0;i<100;i++)report(40);
  assert.equal(logs.length,2);
  assert.equal(logs[1].player.timing.upExcessMs,1330);assert.equal(logs[1].player.timing.downExcessMs,0);
  registry.onNetworkEvent(room,{event:'client-drop',id:-1,cause:'socket-closed',timing:metrics.report(12370,true)});
  const malicious=metrics.report(12370) as any[];malicious[0]='secret-name';
  report(2000,malicious);
  registry.onNetworkEvent(room,{event:'client-drop',id:-1,cause:'pong-timeout',timing:malicious});
  const events=recorder.snapshot().events as any[];
  assert.equal(events.length,4);assert.equal(events[0].event,'stall');assert.equal(events[0].transport.bufferedBytes,40);
  assert.equal(events[2].beforeDrop.upExcessMs,1330);assert.equal(events[3].beforeDrop,undefined);
  assert.equal(events[3].player.timing,undefined);
  assert(!/secret-|receivedAt|private-name/.test(JSON.stringify([logs,events])));
 }finally{recorder.close();}
});

test('a timer firing before queued Worker messages preserves both halves of a browser pause',()=>{
 const {registry,c}=fixture(),logs:any[]=[];
 const recorder=operatorRecorder(registry,()=>({connections:1,bufferedBytes:0,maxBufferedBytes:0}),release,row=>logs.push(row));
 try{
  const room=registry.rooms.get('secret-room'),m=new StallMetrics();
  const report=(at:number)=>{
    const timing=m.report(at);
    c.health(-1,{foreground:true,stepP95:2,serverRtt:40,links:[],timing});
    registry.onNetworkEvent(room,{event:'stall',id:-1,receiptGapMs:1050,timing});
    m.sent(at);
  };
  m.mark('snapshotGapMs',10000);m.peak('timerGapMs',900);report(10850);
  m.peak('workerDeliveryMs',820);m.mark('snapshotGapMs',10851);report(11900);
  m.peak('workerDeliveryMs',810);report(12900);
  assert.equal(logs.length,2);
  assert.equal(logs[0].player.timing.snapshotAgeMs,850);
  assert.equal(logs[1].player.timing.workerDeliveryMs,820);
  assert.equal(logs[1].player.timing.snapshotGapMs,851);
 }finally{recorder.close();}
});

test('link comparisons keep only bounded measurements and share the client event budget',()=>{
 const {registry}=fixture(),logs:any[]=[];
 const recorder=operatorRecorder(registry,()=>({connections:2,bufferedBytes:0,maxBufferedBytes:0}),release,row=>logs.push(row));
 try{
  const probe={httpResult:'ok',wsResult:'ok',httpMs:36,wsMs:1431,elapsedMs:1431,timerGapMs:52,replyGapMs:1060,
    upExcessMs:1390,downExcessMs:6,wsQueueBytes:300,raw:'private-name',seq:23};
  const submit=(extra:object={},event='link-check')=>registry.onNetworkEvent(registry.rooms.get('secret-room'),
    {id:-1,event,probe:{...probe,...extra}});
  for(const bad of [{wsMs:-1},{httpMs:NaN},{wsResult:'private-name'},{elapsedMs:61000},{upExcessMs:Infinity},
    {timerGapMs:'sensitive'},{httpResult:'pending',httpMs:null}])submit(bad);
  assert.equal(logs.length,0);
  for(let i=0;i<30;i++)submit();
  assert.equal(logs.length,1);assert.equal(logs[0].probe.httpMs,36);assert.equal(logs[0].probe.wsMs,1431);
  submit({httpResult:'pending',httpMs:null},'client-drop');
  assert.equal(logs[1].probe.httpResult,'pending');
  assert(!/private-name|seq|secret-/.test(JSON.stringify([logs,recorder.snapshot().events])));
 }finally{recorder.close();}
});

function request(path:string,method='GET',route='/snapshot'){
 return new Promise<{status:number;body:string}>((resolve,reject)=>{
  const r=http.request({socketPath:path,path:route,method},res=>{let body='';res.on('data',d=>body+=d);res.on('end',()=>resolve({status:res.statusCode!,body}));});r.on('error',reject);r.end();
 });
}
test('operator socket is local-only, mode 600, read-only and public/QA routes remain closed',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'o67-ops-')),path=join(directory,'d.sock');
 const app=createGameServer({production:true,origins:['https://game.example'],operatorSocket:path});
 try{
  await app.listen(0,'127.0.0.1');assert.equal((await stat(path)).mode&0o777,0o600);
  const a=app.http.address();assert(a&&typeof a==='object');const base=`http://127.0.0.1:${a.port}`;
  for(const route of ['/snapshot','/api/qa','/__diagnostics'])assert.equal((await fetch(base+route)).status,404);
  assert.equal((await request(path,'POST')).status,405);assert.equal((await request(path,'GET','/admin')).status,404);
  const snapshot=await request(path);assert.equal(snapshot.status,200);const data=JSON.parse(snapshot.body);
  assert.equal(data.format,1);assert.deepEqual(data.rooms,[]);assert(Array.isArray(data.history));
  assert(!JSON.stringify(data).includes('ALLOWED_ORIGINS'));assert.equal((await (await fetch(base+'/health')).json() as any).draining,false);
 }finally{await app.close();await rm(directory,{recursive:true,force:true});}
});
test('oversized and failing snapshots are reported as unavailable, not successful metrics',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'o67-ops-')),path=join(directory,'d.sock');
 const service=diagnosticSocket(path,()=>({value:'x'.repeat(2*1024*1024)}));
 try{await service.listen();assert.equal((await request(path)).status,503);}finally{await service.close();await rm(directory,{recursive:true,force:true});}
});
test('passive frame timings are bounded, include stalls before render clamping and become unknown in background',()=>{
 const frames=new FrameMetrics();assert.deepEqual(frames.read(10000),{frameP95Ms:null,fps:null});
 for(let i=0;i<100;i++)frames.record(16.7,10000+i);frames.record(250,11000);
 assert(frames.read(11000).fps!<60);frames.record(Infinity,11000);frames.record(-1,11000);
 assert.equal(frames.read(14000).fps,null);frames.clear();assert.equal(frames.read(11000).frameP95Ms,null);
});
