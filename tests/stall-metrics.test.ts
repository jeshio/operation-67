import test from 'node:test';
import assert from 'node:assert/strict';
import { StallMetrics, readTiming } from '../src/net/stall-metrics';
import { multiplayer } from './helpers/multiplayer';

test('directional timing cancels the clock offset and rebases after a minute',()=>{
 const m=new StallMetrics(),origin=1_800_000_000_000;
 m.pong(origin,2030,origin+60);
 assert.deepEqual(readTiming(m.report(origin+60)),{rttPeakMs:60});
 m.pong(origin+1000,3030,origin+1900);
 m.pong(origin+2000,4640,origin+2670);
 assert.deepEqual(readTiming(m.report(origin+3000)),{rttPeakMs:900,upExcessMs:610,downExcessMs:840});
 m.sent(origin+3000);
 m.pong(origin+63000,65830,origin+63860);
 assert.deepEqual(readTiming(m.report(origin+64000)),{rttPeakMs:860});
});

test('render, timer and Worker peaks survive a report, expire and omit unavailable samples',()=>{
 const m=new StallMetrics();
 m.mark('workerGapMs',1000);m.mark('workerGapMs',1050);
 m.mark('timerGapMs',1000);m.mark('timerGapMs',2700);
 m.peak('frameGapMs',1690);m.peak('frameGapMs',16);m.peak('workerDeliveryMs',1650);
 m.peak('wsQueueBytes',Infinity);
 const peaks={frameGapMs:1690,timerGapMs:1700,workerGapMs:50,workerDeliveryMs:1650};
 assert.deepEqual(readTiming(m.report(2700)),peaks);
 m.sent(2700);m.newHost(false);m.mark('workerGapMs',3000);
 assert.deepEqual(readTiming(m.report(3100)),{});
 assert.deepEqual(readTiming(m.report(3100,true)),peaks);
 assert.deepEqual(readTiming(m.report(8000,true)),{});
 for(const value of [-1,0.2,60001,Infinity,'untrusted',{},[]]){
   const packet=m.report(8000) as unknown[];packet[0]=value;assert.equal(readTiming(packet),undefined);
 }
 assert.equal(readTiming([1,2]),undefined);
});

for(const direction of ['up','down'] as const)test('solo room reports a '+direction+' delay without a fake Worker or timer gap',async()=>{
 const f=await multiplayer({count:1,lag:30});
 try{
  await f.start();
  const [link]=f.links,[game]=f.clients;
  link.sent=[];game.recordFrame(780);game.recordFrame(16);
  if(direction==='up')link.delayUp=680;else link.delayDown=680;
  await f.settle(3.5);
  const reports=link.sent.filter(p=>p.type==='health').map(p=>readTiming(p.data.timing)!);
  assert.equal(reports[0].frameGapMs,780);assert.equal(reports.at(-1)?.frameGapMs,undefined);
  const delayed=reports.find(r=>(r[direction==='up'?'upExcessMs':'downExcessMs']??0)>600);
  assert(delayed);assert(delayed.rttPeakMs!>690);
  assert(delayed[direction==='up'?'downExcessMs':'upExcessMs']!<10);
  assert(delayed.workerGapMs!<75&&delayed.timerGapMs!<75&&delayed.workerDeliveryMs!<10);
  assert(game.connected);
 }finally{f.cleanup();}
});

test('timeout preserves a bounded pre-disconnect report when no final pong arrives',async()=>{
 const f=await multiplayer({count:1,lag:30});
 try{
  await f.start();
  const [link]=f.links,[game]=f.clients;
  link.down=false;await f.settle(2);
  game.recordFrame(550);await f.settle(4);
  const drop=(game as any).lastDrop;
  assert.equal(drop.cause,'pong-timeout');
  const peaks=readTiming(drop.timing)!;
  assert(peaks.replyGapMs!>=3000);assert.equal(peaks.frameGapMs,550);
  assert(peaks.snapshotAgeMs!>=1400,'the final snapshot gap has no closing frame');
  assert(!link.open);
 }finally{f.cleanup();}
});

test('background intervals do not become foreground stalls after wake',async()=>{
 const f=await multiplayer({count:1,lag:30});
 try{
  await f.start();
  const [link]=f.links,[game]=f.clients;
  game.sleep();link.sent=[];await f.settle(4);
  assert(link.sent.filter(p=>p.type==='health').every(p=>!p.data.timing));
  link.sent=[];game.wake();await f.settle(1.3);
  const reports=link.sent.filter(p=>p.type==='health').map(p=>readTiming(p.data.timing)!);
  assert(reports.length>=2);
  assert(reports.every(p=>(p.timerGapMs??0)<100&&(p.frameGapMs??0)<100&&(p.snapshotGapMs??0)<100));
 }finally{f.cleanup();}
});
