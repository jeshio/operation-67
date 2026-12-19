import { pack, unpack } from '../src/net/codec';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN } from '../src/arenas';
import { campaign, campaignPlan, mission } from '../src/campaign';
import { ENEMY_META } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { breakHint } from '../src/break-hint';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { wreckTiming } from '../src/operation';
import { operation, stage, ticks, sabotageTimeout } from '../src/operation';
import { beams, CORE, touches } from '../src/citadel-shape';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { breakDuration } from '../src/support';
import { readFileSync } from 'node:fs';
import type { EnemyKind } from '../src/config';
const baseline=readFileSync('docs/gameplay/baseline/plans.csv','utf8').trim().split('\n').slice(1)
  .map(line=>line.replaceAll('"','').split(',')).filter(r=>r[1]==='Ледовая переправа');

const envelope={matchId:'schedule',round:1,hostEpoch:1};
const players=[{id:-1,name:'Рома',role:'assault' as const,skin:0,present:true,connected:true,foreground:true}];
const context={...envelope,players,battleMode:'coop' as const};
const steps=(s:CoopSimulation,n:number)=>{for(let i=0;i<n;i++)s.updateAll(1/60,new Map());};
function team(wave:number,n=1){
  const arena=mission(wave).arena;
  const s=new CoopSimulation(6702,6702,arena);
  for(let i=1;i<=n;i++)s.assignRole(s.addMember(-i,'Рома',i-1),'assault');
  s.start(false);s.expedition!.operation=operation(wave);s.wave=wave-1;s.beginWave();s.drainEvents();
  return s;
}
function hostAt(wave:number){
  const host=new HostSimulation();
  host.context=envelope;host.sim=team(wave);
  return host;
}
function principal(s:CoopSimulation){
  const e=s.createEnemy(mission(s.wave).boss!,{x:0,z:s.wave===67?0:-4});
  s.enemies.push(e);s.spawnIndex=1;s.remainingToSpawn--;
  return e;
}
function restore(host:HostSimulation){
  const cp=unpack(pack(host.checkpoint()));
  assert.ok(validCheckpoint(cp,{...context,...host.context}),'checkpoint at '+host.sim.wave);
  const next=new HostSimulation();
  next.load({...envelope,hostEpoch:cp.hostEpoch+1,battleMode:'coop',players,host:-1,checkpoint:cp,nonce:'next'});
  return next;
}

test('67 explicit slots preserve districts, selections, escort budgets and points',()=>{
  assert.equal(campaign.length,67);
  assert.throws(()=>mission(68));
  const waves=(f:(r:typeof campaign[number])=>unknown)=>campaign.filter(f).map(r=>r.wave);
  assert.deepEqual(waves(r=>r.objective==='capture'),[2,7,13,17,22,28,32,37,43,47,52,58,62]);
  assert.deepEqual(waves(r=>r.objective==='sabotage'),[65]);
  assert.equal(waves(r=>r.objective==='clear').length,34);
  assert.deepEqual(waves(r=>r.reward.talent),Array.from({length:13},(_,i)=>(i+1)*5));
  assert.deepEqual(waves(r=>r.reward.tactic),Array.from({length:22},(_,i)=>1+i*3));
  assert.deepEqual(waves(r=>r.reward.tactic&&r.reward.talent),[10,25,40,55]);
  assert.deepEqual(waves(r=>r.reward.source==='wave'),[35,45,55,65]);
  assert.deepEqual(waves(r=>r.reward.family==='drill'),[5,20,35,45,60]);
  assert.deepEqual(waves(r=>r.reward.family==='hail'),[10,25,50,65]);
  assert.deepEqual(waves(r=>r.reward.family==='factory'),[15,30,40,55]);
  assert.equal(waves(r=>r.reward.mini).length,9);
  assert.equal(waves(r=>r.reward.source==='boss').length,9);
  assert.equal(campaign.reduce((n,r)=>n+r.reward.bonus,0),29000);
  for(const [kind,expected] of Object.entries({saw:[3,18,35],drill:[5,20,60],squall:[6,24,45],
    barrier:[9,27,55],hail:[10,25,50],factory:[15,30,40],citadel:[67]})){
    assert.deepEqual(waves(r=>r.boss===kind),expected);
    expected.forEach((w,i)=>assert.equal(mission(w).variant,i+1));
  }
  for(const r of campaign){
    const plan=campaignPlan(r.wave),old=baseline[r.wave-1][3].split('|').filter(Boolean) as EnemyKind[];
    assert.equal(r.arena,CAMPAIGN.filter(x=>x.first<=r.wave).at(-1)!.arena);
    assert.ok(r.terrain&&r.hint&&r.escort.groupSize>0);
    assert.equal(plan.captureIndex!==null,r.objective==='capture');
    assert.ok(plan.bosses.length<=1&&(!plan.bosses.length||plan.captureIndex===null));
    const value=(k:keyof typeof ENEMY_META)=>ENEMY_META[k].tier==='mini'?500:1500;
    assert.equal(old.reduce((n,k)=>n+value(k),0),r.reward.bonus+(r.boss?value(r.boss):0));
    const {sim}=practiceCampaign('assault',r.wave);
    assert.deepEqual(sim.wavePlan.bosses,plan.bosses);
    assert.equal(sim.expedition!.arena,r.arena);
    const host=hostAt(r.wave);
    assert.ok(validSnapshot(host.snapshot(),context),'snapshot '+r.wave);
    assert.ok(validCheckpoint(host.checkpoint(),context),'checkpoint '+r.wave);
    for(let n=1;n<=4;n++){
      const s=host.sim;
      for(const pressure of [-2,0,3]){
        s.expedition!.pressure=pressure;
        const count=s.countFor(n);
        const former=Number(baseline[(n-1)*67+r.wave-1][6]);
        if(r.wave===40)assert.equal(count,[0,53,61,69,77][n]+pressure);
        else if(r.wave===66)assert.equal(count,4+2*n);
        else assert.equal(count-plan.bosses.length,former-old.length+(r.wave>=6&&r.wave<67?pressure:0));
      }
    }
    assert.equal(breakDuration(r.wave,true,r.reward.mini),
      r.wave===67?20:r.reward.talent?(r.reward.tactic?20:15):r.reward.tactic?5:r.reward.mini?10:6);
  }
});

test('normal campaign uses the new route and announces sabotage',()=>{
  const normal=new CoopSimulation();normal.addMember(-1,'Рома',0);normal.start(false);
  normal.wave=44;normal.beginWave();assert.deepEqual(normal.wavePlan.bosses,['squall']);assert.ok(normal.expedition!.operation!.polar);
  const s=team(64);s.finishWave();
  assert.match(breakHint(s),/Диверсия/);
  s.drainEvents();s.advanceBreak(1);
  assert.ok(!s.drainEvents().some(e=>e.text?.includes('босс')));
  s.advanceBreak(5);assert.equal(s.wave,65);assert.equal(s.wavePlan.bosses.length,0);
});

test('cargo, mini repairs and score survive early travel and handoff exactly once',()=>{
  for(const wave of [5,15,35,40,45,50,55,60,65]){
    const host=hostAt(wave),s=host.sim,row=mission(wave);
    if(row.boss){
      s.killEnemy(principal(s));
      assert.equal(!!s.lootBatch,row.reward.source==='boss');
      assert.equal(s.pickups.filter(p=>p.reward==='mini').length,Number(row.reward.mini));
    }else{
      s.remainingToSpawn=0;s.finishWave();assert.equal(s.breakTime,0);
      steps(s,sabotageTimeout-1);assert.equal(s.breakTime,0);assert.equal(s.score,0);
      steps(s,1);assert.equal(s.expedition!.pressure,0);
    }
    const before=s.score,charge=s.members.get(-1)!.charge,kills=s.kills;
    if(wave===60||wave===50||wave===40||wave===15){
      s.remainingToSpawn=0;
      s.finishWave();assert.equal(s.breakTime,0);
      steps(s,ticks(wreckTiming(s.expedition!.operation!).choice));
    }
    s.finishWave();s.finishWave();
    assert.equal(s.score,wave===65?3250:before+250+row.reward.bonus+row.reward.district);
    assert.equal(s.kills,kills);assert.equal(s.members.get(-1)!.charge,charge);
    assert.equal(s.deliveries.filter(d=>d.source==='boss').length,1);
    assert.equal(s.pickups.filter(p=>p.module).length,1);
    const id=s.lootBatch!.id,delivery=s.deliveries[0];
    assert.equal(delivery.count,2);
    const next=restore(host).sim;
    next.finishWave();assert.equal(next.score,s.score);assert.equal(next.lootBatch!.id,id);
    next.advanceBreak(next.breakTime);
    assert.equal(next.wave,wave+1);
    assert.equal(next.lootBatch!.id,id);
    assert.equal(next.pickups.filter(p=>p.module).length,1);
    assert.equal(next.deliveries[0].id,delivery.id);
    assert.equal(next.deliveries[0].startAt,delivery.startAt);
    assert.ok(next.walkable(next.deliveries[0].x,next.deliveries[0].z,.5));
  }
});

test('a locked cross is identical on the wire and deals damage once across two host changes',()=>{
  let h=hostAt(67);
  const s=h.sim;
  s.obstacles=[];s.spawnTimer=999;
  const m=s.members.get(-1)!;m.shield=0;Object.assign(m.tank,{x:0,z:5});
  const e=principal(s);
  const advance=(n:number)=>{for(let i=0;i<n;i++)h.step(h.tick*1000/60);};
  advance(32);
  const snap=unpack(pack(h.snapshot()));
  assert.ok(validSnapshot(snap,context));
  const legacy=structuredClone(snap);delete legacy.state.expedition!.operation;
  assert.equal(validSnapshot(legacy,context),false);
  const op=s.expedition!.operation!;
  assert.equal(stage(op),'locked');
  const rays=beams(s,op.attack!,op.tick);
  assert.deepEqual(rays,beams(s,snap.state.expedition!.operation!.attack!,op.tick));
  assert.ok(touches(rays[0],m.tank));
  assert.equal(rays[0].tip.z,e.z+CORE.tip);
  const frozen=op.attack!.angle;
  h=restore(h);advance(70);
  assert.equal(h.sim.members.get(-1)!.tank.hp,100);
  assert.equal(h.sim.expedition!.operation!.attack!.angle,frozen);
  advance(1);
  const hp=h.sim.members.get(-1)!.tank.hp;
  assert.ok(hp<100);
  assert.deepEqual(h.sim.expedition!.operation!.attack!.hit,[-1]);
  h=restore(h);advance(15);
  assert.equal(stage(h.sim.expedition!.operation!),'recover');
  assert.equal(h.sim.members.get(-1)!.tank.hp,hp);
  advance(99);
  assert.equal(stage(h.sim.expedition!.operation!),'idle');
  assert.equal(h.sim.enemies[0].attack,1);
});

test('cover clips the warning and a late sidestep is never tracked through lock',()=>{
  const s=team(67),p=s.targetPlayers()[0],op=s.expedition!.operation!;
  s.spawnTimer=999;Object.assign(p,{x:0,z:6});s.members.get(-1)!.shield=0;
  s.obstacles=[{id:80,kind:'cover',x:0,z:8,w:4,d:1,hp:Infinity}];
  principal(s);steps(s,10);
  const ray=beams(s,op.attack!,op.tick)[0];assert.ok(ray.length>1&&ray.tip.z+ray.length<=7.5);
  p.x=1;steps(s,22);
  assert.ok(op.attack!.angle>0);
  const locked=structuredClone(op.attack!);
  p.x=-4;steps(s,75);
  assert.deepEqual(op.attack,locked);
  assert.equal(p.hp,100);
  assert.equal(stage(op),'impact');
  assert.equal(s.hazards.length,0);
});

test('both thresholds collapse to one transition after recovery, death cancels it',()=>{
  const host=hostAt(67),s=host.sim;
  s.obstacles=[];s.spawnTimer=999;
  Object.assign(s.targetPlayers()[0],{x:0,z:5});
  const e=principal(s),op=s.expedition!.operation!;
  steps(s,10);e.hp=e.maxHp*.2;steps(s,1);
  assert.equal(op.pending,3);assert.equal(op.phase,1);
  steps(s,op.attack!.recover-op.tick-1);
  assert.equal(stage(op),'recover');assert.equal(op.phase,1);
  steps(s,1);
  assert.equal(stage(op),'transition');
  const resumed=restore(host).sim;
  steps(resumed,ticks(1.6));
  const restored=resumed.expedition!.operation!;
  assert.equal(restored.phase,3);assert.equal(stage(restored),'aim');
  assert.equal(restored.attack!.fire-restored.tick,CORE.align+ticks(1.6));
  s.killEnemy(e);steps(s,1);
  assert.ok(!op.attack&&!op.pending&&!op.changingUntil);
  assert.ok(s.expedition!.won);assert.equal(s.lootBatch,null);
  assert.equal(s.expedition!.fork!.wave,67);
});

test('host rejects invalid time, geometry, duplicate targets, variants and foreign rules',()=>{
  const h=hostAt(67),s=h.sim;
  s.obstacles=[];s.spawnTimer=999;
  Object.assign(s.targetPlayers()[0],{x:0,z:5});principal(s);steps(s,40);
  const snap=h.snapshot(),cp=h.checkpoint();
  assert.ok(validSnapshot(snap,context)&&validCheckpoint(cp,context));
  const legacy=structuredClone(cp);delete legacy.simulation.core.expedition!.operation;
  assert.equal(validCheckpoint(legacy,context),false);
  assert.equal(validSnapshot(snap,{...context,battleMode:'eclipse'}),false);
  for(const alter of [
    (o:any)=>o.variant=3,(o:any)=>o.tick=-1,(o:any)=>o.phase=4,(o:any)=>o.pending=1,
    (o:any)=>o.attack.lock++,(o:any)=>o.attack.angle=Infinity,(o:any)=>o.attack.source=-1,
    (o:any)=>o.attack.origin.x=900,(o:any)=>o.attack.hit=[-1,-1],(o:any)=>o.attack.sweep=31,
    (o:any)=>o.attack.target=-42,(o:any)=>o.objects=Array(17).fill({id:1,hp:10,x:0,z:0,activeUntil:0}),
  ]){
    const a=structuredClone(snap),b=structuredClone(cp);
    alter(a.state.expedition!.operation);alter(b.simulation.core.expedition!.operation);
    assert.equal(validSnapshot(a,context),false);
    assert.equal(validCheckpoint(b,context),false);
  }
  cp.simulation.core.wavePlan.bosses.push('saw');
  assert.equal(validCheckpoint(cp,context),false);
});

test('no escorts interrupt the first demonstration or phase change',()=>{
  const s=team(6,4);
  s.obstacles=[];
  steps(s,1);assert.deepEqual(s.portals.map(p=>p.kind),['squall']);
  for(let i=0;i<600&&!s.expedition!.operation!.firstDone;i++){
    assert.equal(s.spawnIndex,1);
    steps(s,1);
  }
  assert.ok(s.expedition!.operation!.firstDone);
  const e=s.enemies.find(e=>e.kind==='squall')!;
  e.hp=e.maxHp*.4;s.spawnTimer=0;
  const index=s.spawnIndex;
  steps(s,ticks(.8+1.4));assert.equal(s.spawnIndex,index);
  steps(s,ticks(.2));assert.ok(s.spawnIndex>index);
});

test('four seats keep rights and a delayed repair after district travel',()=>{
  const s=team(40,4);
  s.members.get(-2)!.connected=false;
  s.members.get(-3)!.tank.hp=0;
  s.killEnemy(principal(s));
  const batch=s.lootBatch!;
  assert.deepEqual(batch.eligible,[-1,-2,-3,-4]);
  assert.equal(s.deliveries[0].count+s.pickups.filter(p=>p.module).length,9);
  steps(s,ticks(wreckTiming(s.expedition!.operation!).choice));
  s.finishWave();s.advanceBreak(s.breakTime);
  assert.equal(s.expedition!.arena,4);
  assert.equal(s.lootBatch!.id,batch.id);
  assert.equal(s.members.get(-3)!.tank.hp,65);
  s.members.get(-2)!.connected=true;
  assert.ok(s.pickups.some(p=>p.module&&!s.moduleBlock(p,s.members.get(-2)!.tank)));
  const d=s.deliveries[0];
  s.elapsed=d.startAt+3;s.advanceSupport(1/60);s.advanceSupport(1/60);
  assert.equal(s.pickups.filter(p=>p.deliveryId===d.id).length,d.count);
});

test('district credit is separate from boss compensation and a wounded crew can collect one repair',()=>{
  assert.equal(campaign.reduce((n,r)=>n+r.reward.district,0),8*1500);
  for(const wave of [19,34,44,54,64]){
    const s=team(wave);
    s.members.get(-1)!.tank.hp=30;
    s.finishWave();s.finishWave();
    assert.equal(s.pickups.filter(p=>p.kind==='heal').length,1);
  }
  const h=hostAt(20),s=h.sim;
  s.killEnemy(principal(s));const before=s.score;
  s.finishWave();s.finishWave();
  assert.equal(s.score,before+250+mission(20).reward.bonus+1500);
  const next=restore(h);next.sim.finishWave();assert.equal(next.sim.score,s.score);
});

test('campaign rejects oversized entity lists and malformed terrain before reading a district',()=>{
  const h=hostAt(55);
  for(const key of ['obstacles','bullets','hazards','pickups'] as const){
    const snap=h.snapshot();
    Object.assign(snap.state,{[key]:null});
    assert.equal(validSnapshot(snap,context),false);
  }
  for(const [key,count] of [['enemies',13],['hazards',37],['bullets',161],['pickups',17]] as const){
    const snap=h.snapshot();
    Object.assign(snap.state,{[key]:Array(count).fill({})});
    assert.equal(validSnapshot(snap,context),false);
  }
});
