import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { BattleCoordinator } from '../server/coordinator';
import { operatorRooms,OperatorHistory } from '../server/operator-snapshot';
import { diagnosticSocket } from '../server/diagnostics';
import { createGameServer } from '../server/index';
import { FrameMetrics } from '../src/net/frame-metrics';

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
