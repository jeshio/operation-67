import test from 'node:test';
import assert from 'node:assert/strict';
import { multiplayer } from './helpers/multiplayer';
import { NET } from '../src/net/config';
import { unpackGame } from '../src/net/input-codec';

test('congestion sheds deltas without forcing a stream of repeated keyframes',async()=>{
 const f=await multiplayer({count:4,lag:60});
 try{
  await f.start();
  const link=f.links.find(l=>l.id===f.coordinator.info.host)!;
  const ws=link.connection.transport.ws;
  const frames=()=>link.sent.filter(m=>m.type==='relay').map(m=>unpackGame(m.data.bytes));
  link.sent=[];ws.bufferedAmount=NET.snapshotQueueBytes/2;f.run(1);
  const sparse=frames();
  assert(sparse.length>=1&&sparse.length<=3);
  assert(sparse.every(p=>p.kind==='keyframe'||p.kind==='snapshot'));
  link.sent=[];ws.bufferedAmount=0;f.run(.5);
  assert(frames().filter(p=>p.kind==='delta').length>=8);
  assert(f.clients.every(g=>g.connected&&!g.recovering&&g.diagnostics().tick>=f.host().tick-12));
 }finally{f.cleanup();}
});

test('a congested uplink sheds snapshots before checkpoints and lease requests',async()=>{
 const f=await multiplayer({count:3,lag:60});
 try{
  await f.start();
  const epoch=f.coordinator.info.hostEpoch,link=f.links.find(l=>l.id===f.coordinator.info.host)!;
  const ws=link.connection.transport.ws;
  ws.bufferedAmount=NET.snapshotQueueBytes+1;
  link.sent=[];f.run(1.5);
  assert(!link.sent.some(p=>p.type==='relay'));
  assert(link.sent.some(p=>p.type==='checkpoint'));
  assert(link.sent.some(p=>p.type==='lease-request'));
  ws.bufferedAmount=NET.maxBufferedBytes-1;
  link.sent=[];f.run(1.1);
  assert(!link.sent.some(p=>p.type==='checkpoint'));
  assert(link.sent.some(p=>p.type==='lease-request'));
  assert(link.sent.some(p=>p.type==='ping'));
  ws.bufferedAmount=0;await f.settle(1);
  assert.equal(f.coordinator.info.hostEpoch,epoch);
  assert(f.clients.every(g=>g.connected&&!g.recovering));
  assert(link.sent.some(p=>p.type==='relay'));
 }finally{f.cleanup();}
});

test('a drained socket must not be closed by a stale blocked timestamp after handover',async()=>{
 const f=await multiplayer({count:4,lag:60});
 try{
  await f.start();
  const old=f.coordinator.info.host,link=f.links.find(l=>l.id===old)!;
  link.connection.transport.ws.bufferedAmount=300000;
  await f.settle(1.7);
  link.connection.transport.ws.bufferedAmount=0;
  await f.settle(1.5);
  assert.notEqual(f.coordinator.info.host,old);
  assert(f.clients.every(g=>g.connected&&!g.recovering));
 }finally{f.cleanup();}
});

test('delayed lease replies cannot keep a stopped simulation in charge',async()=>{
 const f=await multiplayer({count:3,lag:60});
 try{
  await f.start();
  const c=f.coordinator,old=c.info.host,epoch=c.info.hostEpoch,link=f.links.find(l=>l.id===old)!;
  link.delayDown=1600;
  let grant=0,stalled=false;
  const before=c.checkpointAt;
  for(let i=0;i<70;i++){
   if(c.info.hostEpoch===epoch)grant=c.leaseUntil;
   await f.settle(.1);
   if(c.lastReason==='lease-expired')stalled=true;
   if(c.info.hostEpoch!==epoch)assert(f.now()>=grant);
   if(i===39)assert.equal(c.info.hostEpoch,epoch+1,'stop renewing once the local lease ends');
  }
  assert(stalled);
  assert.equal(c.info.hostEpoch,epoch+1);assert.notEqual(c.info.host,old);
  assert.equal(c.info.stage,'running');assert(c.checkpointAt>before);
  assert(f.now()-c.checkpointAt<500);
  assert(!c.authorized(old));assert(f.clients.every(g=>g.connected));
 }finally{f.cleanup();}
});

test('missing progress is detected even if the host keeps renewing successfully',async()=>{
 const f=await multiplayer({count:3,lag:60});
 try{
  await f.start();
  const c=f.coordinator,epoch=c.info.hostEpoch,old=c.info.host,link=f.links.find(l=>l.id===old)!;
  const send=link.send.bind(link);
  link.send=(type,data)=>{if(type!=='checkpoint')send(type,data);};
  await f.settle(3.3);
  assert.equal(c.lastReason,'host-stalled');assert.equal(c.info.hostEpoch,epoch);
  const grant=c.leaseUntil;assert(grant>f.now());
  await f.settle(2);
  assert(f.now()>=grant);assert.equal(c.info.hostEpoch,epoch+1);
  assert.notEqual(c.info.host,old);assert.equal(c.info.stage,'running');
  assert(f.now()-c.checkpointAt<500);
 }finally{f.cleanup();}
});
