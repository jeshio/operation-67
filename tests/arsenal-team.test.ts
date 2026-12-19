import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCK, gunBase } from '../src/arsenal-shape';
import { sabotage, strikeArsenal } from '../src/arsenal';
import type { CoopSimulation } from '../src/coop';
import { dockTank, type Batch, type DockTank } from '../src/factory-shape';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import type { Role } from '../src/roles';
import { packets, transfer } from './campaign-packets';

function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function join(s:CoopSimulation,role:Role='assault'){
  const i=s.members.size,m=s.addMember(-1-i,'Пилот'+i,i);
  s.assignRole(m,role);m.shield=200;
  return m;
}
function crew(n:number){
  const {sim:s,driver}=practiceCampaign('assault',30);
  driver.shield=200;
  while(s.members.size<n)join(s);
  step(s,95);
  const op=s.expedition!.operation!,a=op.arsenal!,f=op.production!;
  return {s,op,a,f,boss:s.enemies[0],p:driver.tank};
}

test('port orders use the crew at booking, including overdrive across migration',()=>{
  for(const n of [1,2,3,4]){
    const {s,boss,f}=crew(n);
    const first=f.cycle as Batch;
    assert.equal(first.crew,n);
    assert.deepEqual(first.lines.map(l=>l.frames),Array(2).fill([120,108,96,84][n-1]));
    boss.hp=boss.maxHp*.64;
    step(s);
    const next=transfer(s),op=next.expedition!.operation!;
    assert.deepEqual(op.production!.cycle,first);
    step(next,first.recover-op.tick+1);
    const boosted=op.production!.cycle as Batch;
    assert.equal(boosted.crew,next.peak);
    assert.equal(boosted.lines[0].frames,[60,54,48,42][next.peak-1]);
    packets(next);
  }
});

test('port launch caps yield to ordinary reinforcements without spending a wave slot twice',()=>{
  for(const n of [1,2,3,4]){
    const {s,f}=crew(n),remaining=s.remainingToSpawn;
    for(let i=0;i<6000&&!s.portals.length;i++){
      step(s);s.drainEvents();
      // Clear the exit immediately, isolating the cumulative launch limit.
      s.enemies=s.enemies.filter(e=>!dockTank(e.kind));
    }
    assert.equal(f.built.length,[12,16,20,24][n-1]);
    assert.equal(s.portals.length,1);
    assert.equal(s.remainingToSpawn,remaining-f.built.length-1);
    packets(s);
  }
});

test('the second bomb waits for a free slot in small crews and launches in larger ones',()=>{
  for(const n of [1,2,3,4]){
    const {s,f}=crew(n);
    for(let i=0;i<1300&&f.batches<4;i++){
      step(s);
      s.enemies=s.enemies.filter(q=>q.kind==='dockBomb'||!dockTank(q.kind));
      // Keep the earlier bombs alive away from the bays.
      s.enemies.filter(e=>e.kind==='dockBomb').forEach((e,j)=>Object.assign(e,{cooldown:10,x:-12-j*3,z:-6}));
    }
    assert.equal(f.batches,4);
    assert.equal(transfer(s).enemies.filter(e=>e.kind==='dockBomb').length,n<3?1:2);
  }
});

test('a late join increases only the next order speed and rescaling preserves damage ratios',()=>{
  const {s,boss,f}=crew(1),first=structuredClone(f.cycle) as Batch;
  boss.hp=boss.maxHp*.6;
  join(s);join(s);
  const next=transfer(s),op=next.expedition!.operation!;
  assert.deepEqual(op.production!.cycle,first);
  assert.ok(Math.abs(next.enemies[0].hp/next.enemies[0].maxHp-.6)<1e-6);
  step(next,first.recover-op.tick+1);
  assert.equal((op.production!.cycle as Batch).lines[0].frames,48);
  packets(next);
});

function yard(role:Role='assault'){
  const base=crew(1),{s,op,boss,f,a,p}=base;
  const m=join(s,role),q=m.tank;
  s.obstacles=[];s.bullets=[];delete f.cycle;
  op.next=op.tick+160;a.hot=op.tick+130;
  Object.assign(boss,{x:0,z:-10,angle:0,bodyAngle:0});
  Object.assign(p,{x:0,z:1});Object.assign(q,{x:0,z:9});
  const add=(kind:DockTank,x=0,z=3)=>{
    const e=s.createEnemy(kind,{x,z});e.cooldown=10;
    s.enemies.push(e);f.built.push(e.id);s.spawnIndex++;s.remainingToSpawn--;
    f.batches=Math.ceil(f.built.length/2);
    return e;
  };
  return {...base,m,q,add};
}

test('the carrier sums recent hull damage including sabotage, then forgets it and returns to the closest tank',()=>{
  const {s,a,boss,p,q}=yard();
  step(s);assert.equal(a.last!.id,p.id);
  const hp=boss.hp;
  s.hurtEnemy(boss,18,p,'roma',p.id,'arc',false);
  const lost=hp-boss.hp;
  sabotage(s,boss,q.id,lost*.7);
  step(s);assert.equal(a.last!.id,p.id);
  sabotage(s,boss,q.id,lost*.7);
  step(s);assert.equal(a.last!.id,q.id);
  const next=transfer(s),rig=next.expedition!.operation!.arsenal!;
  assert.deepEqual(rig.drivers,a.drivers);
  step(next,DOCK.memory-3);assert.equal(rig.last!.id,q.id);
  step(next);assert.equal(rig.last!.id,p.id);
  assert.ok(rig.drivers.every(d=>!d.damage.length));
  packets(next);
});

test('a welder protects the carrier while a ram hunts the gun attacker and drops the preference after four seconds',()=>{
  const {s,op,boss,p,q,add}=yard();
  const ram=add('dockRam');
  step(s);assert.equal(ram.targetId,p.id);
  strikeArsenal(s,op,boss,gunBase(boss,0),0,q.id,5);
  step(s);assert.equal(ram.targetId,q.id);
  const welder=add('dockWelder',0,7);
  step(s);assert.equal(welder.targetId,p.id);
  const next=transfer(s);
  assert.equal(next.enemies.find(e=>e.id===ram.id)!.targetId,q.id);
  step(next,DOCK.memory);
  assert.ok(next.expedition!.operation!.arsenal!.drivers.every(d=>d.weak===undefined));
});

test('a riveter singles out artillery or a parked tank and ignores tiny movement around its anchor',()=>{
  for(const role of ['artillery','assault'] as const){
    const {s,p,q,add}=yard(role);
    if(role==='assault'){
      for(let i=0;i<65;i++){p.x+=.038;q.x=i%2?.08:0;step(s);}
    }
    const e=add('dockRiveter');
    step(s);assert.equal(e.targetId,q.id);
    if(role==='assault'){
      q.x=2;step(s);assert.equal(e.targetId,p.id);
    }
  }
});

test('a kamikaze favours a group, then a separated player, and cannot redirect an armed run',()=>{
  const {s,p,q,add}=yard();
  const third=join(s).tank;
  Object.assign(q,{x:4,z:6});Object.assign(third,{x:6,z:6});
  const bomb=add('dockBomb');
  step(s);assert.equal(bomb.targetId,q.id);
  p.z=-2.3;Object.assign(q,{x:2,z:5});Object.assign(third,{x:6,z:5});
  bomb.cooldown=0;step(s);
  assert.equal(bomb.targetId,p.id);assert.equal(bomb.state,'windup');
  const locked={...bomb.target};
  Object.assign(q,{x:1,z:6});Object.assign(third,{x:3,z:6});
  step(s,15);assert.equal(bomb.targetId,p.id);assert.deepEqual(bomb.target,locked);
  packets(s);
});

test('an escort covers another player while the carrier is firing, but can pursue freely during overheat',()=>{
  const {s,a,op,p,q,add}=yard();
  a.hot=0;
  const ram=add('dockRam',0,4.6);
  step(s);assert.equal(a.last!.id,p.id);assert.equal(ram.targetId,q.id);
  a.hot=op.tick+90;
  ram.z=3;step(s);assert.equal(ram.targetId,p.id);
});

test('pursuers split across comparable targets, respect a taunt and a decoy, and lose sight of a hidden scout',()=>{
  const {s,m,p,q,add}=yard('scout'),guard=join(s,'guardian');
  Object.assign(guard.tank,{x:4,z:4});
  const group=[add('dockRam'),add('dockRam',1,3),add('dockRam',-1,3)];
  const aim=()=>group.forEach(e=>s.updateEnemy(e,1/60));
  aim();assert.equal(new Set(group.map(e=>e.targetId)).size,3);
  m.powerTime=2;aim();assert.ok(group.every(e=>e.targetId!==q.id));
  const copy=q.kit!.field={x:3,z:0,r:1,until:s.elapsed+2};
  aim();assert.ok(group.every(e=>e.targetId===q.id));
  assert.ok(group.every(e=>Math.abs(e.angle-Math.atan2(copy.x-e.x,copy.z-e.z))<.04));
  guard.powerTime=2;aim();assert.ok(group.every(e=>e.targetId===guard.id));
  guard.tank.x=22;aim();assert.ok(group.every(e=>e.targetId===q.id));
  delete q.kit!.field;aim();assert.ok(group.some(e=>e.targetId===p.id));
});

test('leaving removes the driver and pursuit but preserves the committed direction on the next host',()=>{
  const {s,boss,p,q,add}=yard();
  sabotage(s,boss,q.id,56);
  const e=add('dockBomb',0,6);e.cooldown=0;
  step(s);assert.equal(e.targetId,q.id);assert.equal(e.state,'windup');
  const {context,cp,snap}=packets(s);
  snap.state.enemies.find(row=>row.id===e.id)!.targetId=-99;
  assert.ok(!validSnapshot(snap,context));
  const host=new HostSimulation();
  host.load({...context,players:context.players.filter(v=>v.id===p.id),hostEpoch:2,nonce:'move',host:p.id,checkpoint:cp});
  const next=host.sim,op=next.expedition!.operation!,bomb=next.enemies.find(v=>v.id===e.id)!;
  assert.deepEqual(op.arsenal!.drivers.map(d=>d.id),[p.id]);
  assert.equal(bomb.targetId,undefined);assert.deepEqual(bomb.target,e.target);
  assert.equal(next.peak,2);
  step(next);assert.equal(op.arsenal!.last!.id,p.id);packets(next);
});

test('packets reject forged schedules, duplicate drivers and stale or unbounded damage',()=>{
  const {s,boss,p}=crew(3);
  step(s,DOCK.memory-95);
  sabotage(s,boss,p.id,27);step(s);
  for(const change of [
    (op:any)=>op.production.cycle.crew=4,
    (op:any)=>op.production.cycle.lines[1].frames=42,
    (op:any)=>op.arsenal.drivers[1].id=p.id,
    (op:any)=>op.arsenal.drivers[0].weak=op.tick+1,
    (op:any)=>op.arsenal.drivers[0].stillSince=-1,
    (op:any)=>op.arsenal.drivers[0].damage[0].at=0,
    (op:any)=>op.arsenal.drivers[0].damage[0].amount=Infinity,
    (op:any)=>op.arsenal.drivers[0].damage=Array(17).fill({at:op.tick,amount:1}),
  ]){
    const {context,snap,cp}=packets(s);
    change(snap.state.expedition!.operation);
    change(cp.simulation.core.expedition!.operation);
    assert.ok(!validSnapshot(snap,context));assert.ok(!validCheckpoint(cp,context));
  }
});
