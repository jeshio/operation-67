import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput, type Point } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { ticks, wreckActive } from '../src/operation';
import { breakDuration } from '../src/support';
import { BREAKER, breakerDeath, FAULT, wingStart } from '../src/melee-shape';
import { anchors, drops, MINE, under, mineHint, mineTarget, pinnedLoad, partition, powered, relays, seam, unlocked } from '../src/mine-shape';
import { drillRock, mineHit, mineStrike, prepareMine } from '../src/mine';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const op=(s:CoopSimulation)=>s.expedition!.operation!;
const state=(s:CoopSimulation)=>op(s).mine!;
const tank=(s:CoopSimulation)=>s.members.get(-1)!.tank;
const has=(s:CoopSimulation,id:number)=>s.obstacles.some(o=>o.id===id);
function fixture(n:number,second=true){
  const {sim:s,driver}=practiceCampaign('assault',n);
  s.spawnTimer=999;driver.shield=90;
  if(n===55||n===60){
    Object.assign(driver.tank,n===55?{x:0,z:5.35}:{x:0,z:3.62});
    const e=s.createEnemy(s.wavePlan.bosses[0],n===55?{x:0,z:-3.42}:{x:0,z:10.08});
    s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
    if(second){op(s).phase=2;e.hp=e.maxHp*.45;e.enraged=true;}
  }
  s.drainEvents();return s;
}
function until(s:CoopSimulation,tick:number,fire=0){
  const from=op(s).tick;
  for(let t=from+1;t<=tick;t++){
    const i=emptyInput();
    if(s.wave===60&&t>=34&&t<100&&tank(s).x<6.28)i.x=1;
    i.aim=s.wave>=59?anchors[0]:relays[0];i.fire=t===fire;
    s.updateAll(1/60,new Map([[-1,i]]));
    assert.equal(op(s).tick,t);
  }
}
function route(s:CoopSimulation,a:Point,b:Point){
  const path=s.findPath(a,b,.64);
  for(const q of [...path,b]){
    assert.ok(s.canDrive(a,q,.64),JSON.stringify({a,q}));a=q;
  }
}
test('the mine teaches alternating approaches, relays, shortcuts and loose seams on the actual map',()=>{
  for(let n=51;n<=60;n++){
    const s=fixture(n);transfer(s);
    assert.equal(has(s,752),n===51||n===60);
    assert.equal(has(s,753),n===57||n===60);
    assert.ok(has(s,701)&&has(s,702));
    if(n===52||n===58){
      assert.equal(s.capture!.name,n===52?'Развилка':'Подъёмник');
      s.queueEnemy();s.queueEnemy();assert.ok(s.portals[0].x*s.portals[1].x<0);
    }
    if(n===53||n===56){
      s.queueEnemy();assert.equal(s.portals[0].kind,n===53?'shooter':'medic');
    }
    if(n===57){
      const a={x:-7,z:6},b={x:-4,z:6};
      assert.ok(!s.canDrive(a,b,.64));route(s,a,b);
      drillRock(s,seam(1),.2);assert.ok(s.canDrive(a,b,.64));
    }
  }
  for(const n of [50,61])assert.equal(op(fixture(n)).mine,undefined);
});
test('an occupied seam stays open when a crew drives into the next wave',()=>{
  const s=fixture(60);Object.assign(tank(s),{x:seam(0).x,z:seam(0).z});
  prepareMine(s,op(s));assert.equal(has(s,752),false);assert.equal(has(s,753),true);transfer(s);
});
test('the training line warns for 90 ticks and blocks real shots and hulls for exactly 300',()=>{
  const s=fixture(54);
  const a={x:0,z:2},b={x:0,z:-2};
  until(s,143);assert.ok(s.canDrive(a,b,.64)&&s.lineOfSight(a,b));
  const q=transfer(s);until(q,144);assert.ok(powered(op(q),0));
  assert.ok(!q.canDrive(a,b,.64)&&!q.lineOfSight(a,b));route(q,a,b);
  until(q,443);assert.ok(has(q,750));
  const next=transfer(q);until(next,444);
  assert.ok(next.canDrive(a,b,.64)&&next.lineOfSight(a,b));
  until(next,900);assert.deepEqual(state(next).lines,[0,0]);
});
test('an occupied line cancels instead of spawning over an ally, wreck, portal or supplies',()=>{
  for(const occupant of ['driver','wreck','portal','pickup']){
    const s=fixture(54);until(s,143);
    if(occupant==='driver')Object.assign(tank(s),{x:0,z:0});
    if(occupant==='wreck'){
      const m=s.addMember(-2,'Два',1);s.assignRole(m,'engineer');
      Object.assign(m.tank,{x:0,z:0,hp:0});m.deadWave=54;
    }
    if(occupant==='portal')s.portals.push({x:0,z:0,id:209,kind:'shooter',remaining:1});
    if(occupant==='pickup'){
      s.scatterRepair(tank(s),1);Object.assign(s.pickups[0],{x:0,z:0});
    }
    until(s,144);assert.equal(has(s,750),false,occupant);assert.equal(state(s).lines[0],0);
  }
});
test('a blocked detour rejects energizing the entire proposed segment',()=>{
  const s=fixture(54);
  for(const side of [-1,1])s.obstacles.push({...partition(0),id:900+side,x:side*13,w:20});
  until(s,144);assert.equal(has(s,750),false);
});
test('one section in phase I, staggered second section with independent bypasses in phase II',()=>{
  for(const second of [false,true]){
    const s=fixture(55,second);
    until(s,90);assert.ok(!has(s,750));until(s,91);assert.ok(has(s,750));
    until(s,210);assert.ok(!has(s,751));const q=transfer(s);until(q,211);
    assert.equal(has(q,751),second);
    for(let i=0;i<(second?2:1);i++){
      const {x,z}=partition(i);
      route(q,{x,z:z-1.5},{x,z:z+1.5});
      route(q,tank(q),relays[i]);
    }
    until(q,390);assert.ok(has(q,750));until(q,391);assert.ok(!has(q,750));
    until(q,455);transfer(q);
  }
});
test('normal fire severs only the selected cable, a kill clears the other before loot lands',()=>{
  const s=fixture(55);until(s,251);const q=transfer(s);until(q,259,252);
  assert.deepEqual(state(q).lines,[-1,121]);assert.ok(!has(q,750)&&has(q,751));
  assert.ok(!mineStrike(q,relays[0],-1));
  assert.equal(q.drainEvents().filter(e=>e.weapon==='relay-cut').length,1);
  q.killEnemy(q.enemies[0],'roma',-1);
  assert.ok(!has(q,751));assert.ok(op(q).issued);transfer(q);
  assert.equal(q.score,500);
});
test('a training load is harmless, has one working latch and cannot be rearmed by host transfer',()=>{
  const s=fixture(59);s.members.get(-1)!.shield=0;
  Object.assign(tank(s),drops[0]);until(s,12);
  assert.ok(!mineStrike(s,anchors[1],-1));assert.ok(mineStrike(s,anchors[0],-1));
  const q=transfer(s);assert.ok(!mineStrike(q,anchors[0],-1));
  until(q,84);assert.equal(tank(q).hp,100);assert.equal(state(q).loads[0],-84);
  assert.ok(!mineStrike(transfer(q),anchors[0],-1));
});
test('a real charge breaks the marked seam and stops at the predicted permanent rock',()=>{
  for(const second of [false,true]){
    const s=fixture(60,second);until(s,18);assert.ok(!unlocked(60,op(s)));
    assert.ok(!mineHit(60,op(s),anchors[0],anchors[0],0));until(s,19);
    assert.ok(unlocked(60,op(s)));
    const m=op(s).melee!;
    assert.ok(m.kind==='drill'&&m.wall);
    const stop=m.origin.z-m.length;
    until(s,90);assert.ok(has(s,752));
    const q=transfer(s);until(q,m.end);
    assert.ok(has(q,702)&&!has(q,752));assert.equal(q.enemies[0].z,stop);
    assert.ok(under(q.enemies[0],0));
    assert.ok(Math.abs(stop-BREAKER.tip-BREAKER.bit+6)<.01);assert.ok(!q.enemies[0].attackHit);
    assert.match(mineHint(60,op(q),tank(q)),/КРЕПЛЕНИЕ/);transfer(q);
  }
});
test('a shot while jammed gives 72 ticks of warning, hits once for 8% through the open engine and endangers allies',()=>{
  const s=fixture(60);until(s,190,168);
  const due=state(s).loads[0];assert.ok(due>=168+MINE.fall);
  const m=s.addMember(-2,'Два',1);s.assignRole(m,'assault');m.shield=0;
  Object.assign(m.tank,{x:0,z:1.49});
  const {hp,maxHp}=s.enemies[0];
  until(s,due-1);assert.equal(s.enemies[0].hp,hp);assert.equal(m.tank.hp,100);
  const q=transfer(s);
  for(const sim of [s,q]){
    until(sim,due);assert.equal(state(sim).loads[0],-due);
    assert.ok(Math.abs(hp-sim.enemies[0].hp-maxHp*.08)<.001);
    assert.ok(sim.members.get(-2)!.tank.hp<100);
    const next=transfer(sim);until(next,due+12);
    assert.equal(next.enemies[0].hp,sim.enemies[0].hp);
    assert.ok(!mineStrike(next,anchors[0],-1));
  }
});
test('empty drops stay spent and the drill retains normal missed-charge recovery',()=>{
  const s=fixture(60);until(s,19);
  for(const p of anchors)assert.ok(mineStrike(s,p,-1));
  const {hp}=s.enemies[0];until(s,91);assert.equal(s.enemies[0].hp,hp);
  assert.deepEqual(state(s).loads,[-91,-91]);
  const q=transfer(s);until(q,170);
  assert.equal(q.enemies[0].state,'recover');assert.equal(q.enemies[0].attackHit,false);
  assert.ok(!mineStrike(q,anchors[1],-1));
});
test('the last falling load settles before wave transition, with one kill and one delivery',()=>{
  const s=fixture(60);until(s,190,168);
  s.enemies[0].hp=1;s.remainingToSpawn=0;
  const due=state(s).loads[0];until(s,due-4);
  assert.ok(mineStrike(s,anchors[1],-1));
  const last=state(s).loads[1];
  until(s,due);assert.equal(s.kills,1);assert.equal(s.breakTime,0);assert.ok(op(s).issued);
  const q=transfer(s);until(q,last);
  assert.equal(op(q).wreck!.start,due);
  assert.equal(mineHint(60,op(q),tank(q)),'');
  const clear=due+ticks(breakerDeath.clear),choice=due+ticks(breakerDeath.choice);
  until(q,clear-1);
  assert.ok(wreckActive(op(q)));assert.equal(q.breakTime,0);assert.ok(!q.members.get(-1)!.offer);
  assert.ok(q.pickups.find(p=>p.module)!.flight!.delay>0);
  assert.equal(q.drainEvents().filter(e=>e.type==='supply').length,0);
  const host=transfer(q);until(host,clear);
  assert.ok(!wreckActive(op(host)));
  assert.equal(host.drainEvents().filter(e=>e.type==='supply').length,1);
  until(host,choice-1);
  assert.equal(host.breakTime,0);assert.ok(!host.members.get(-1)!.offer);
  assert.ok(host.pickups.some(p=>p.module&&!p.flight));
  const end=transfer(host);until(end,choice);
  assert.equal(end.breakTime,breakDuration(60));assert.ok(end.members.get(-1)!.offer);
  assert.equal(end.kills,1);assert.equal(end.lootBatch!.id,s.lootBatch!.id);
  assert.equal(end.deliveries.filter(d=>d.source==='boss').length,1);transfer(end);
});
test('surviving escorts keep fighting, with no second delay after the last kill',()=>{
  const s=fixture(60),e=s.enemies[0];
  const guard=s.createEnemy('light',{x:0,z:-5});
  s.enemies.push(guard);s.remainingToSpawn=0;
  s.killEnemy(e);s.killEnemy(e);
  until(s,ticks(breakerDeath.choice)+30);
  assert.equal(s.breakTime,0);assert.equal(s.kills,1);
  assert.ok(s.enemies.includes(guard)&&guard.z> -5);
  s.killEnemy(guard);until(s,op(s).tick+1);
  assert.equal(s.breakTime,breakDuration(60));assert.equal(s.kills,2);
});
test('reject a forged final drill pose, kill tick or premature reward in both network packets',()=>{
  const s=fixture(60);
  s.remainingToSpawn=0;s.killEnemy(s.enemies[0]);
  until(s,ticks(breakerDeath.choice));
  for(const change of [{start:1},{start:-1},{start:999},{x:999},{id:-1},{angle:NaN},null]){
    const {context,cp,snap}=packets(s);
    for(const v of [cp.simulation.core,snap.state]){
      const o=v.expedition!.operation!;
      if(change)Object.assign(o.wreck!,change);
      else delete o.wreck;
    }
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});
test('disconnect while a load is falling keeps its coordinates, credit and deadline',()=>{
  const s=fixture(60);until(s,190,168);
  const other=s.addMember(-2,'Два',1);s.assignRole(other,'guardian');
  const {context}=packets(s),h=new HostSimulation();h.sim=s;
  h.syncMembers(context.players.filter(p=>p.id===-2));
  const q=transfer(s),due=state(q).loads[0];
  assert.equal(state(q).operators[0],-2);
  const before=q.enemies[0].hp;until(q,due);
  assert.ok(q.enemies[0].hp<before);assert.ok(q.members.get(-2)!.damage>0);
});
test('malformed wall geometry, timers, foreign operator IDs and cross-district mechanics fail validation',()=>{
  for(const [n,mutate] of [
    [55,(v:any)=>v.obstacles.find((o:any)=>o.id===750).z++],
    [55,(v:any)=>v.obstacles.push(partition(0))],
    [55,(v:any)=>v.expedition.operation.mine.lines[1]++],
    [55,(v:any)=>v.expedition.operation.mine.rock=3],
    [60,(v:any)=>v.obstacles.find((o:any)=>o.id===706).w++],
    [60,(v:any)=>v.expedition.operation.melee.bore.variant=2],
    [60,(v:any)=>v.expedition.operation.mine.operators[0]=-56],
    [60,(v:any)=>v.expedition.operation.mine.loads[0]+=90],
    [60,(v:any)=>v.expedition.operation.mine.loads.push(0)],
    [60,(v:any)=>delete v.expedition.operation.mine],
    [61,(v:any)=>v.expedition.operation.mine=state(fixture(60))],
  ] as const){
    const s=fixture(n);until(s,223,n===60?168:0);
    const {context,cp,snap}=packets(s);
    mutate(cp.simulation.core);mutate(snap.state);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});
test('normal fire opens the western seam for a second approach and a drop at the eastern pillar',()=>{
  const {sim:s,driver}=practiceCampaign('assault',60);
  s.spawnTimer=999;
  const p=driver.tank;
  Object.assign(p,{x:1.71,z:6.25});
  const shoot=(i:number)=>{
    const input=emptyInput();input.aim=seam(1);input.fire=i===1;
    s.updateAll(1/60,new Map([[-1,input]]));
  };
  for(let i=1;i<=35;i++)shoot(i);
  assert.ok(!has(s,753)&&has(s,752));
  const site={x:-4.22,z:6.25};assert.ok(s.walkable(site.x,site.z,BREAKER.clearance));
  const e=s.createEnemy('drill',site);s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  const hp=e.hp;
  for(let t=1;t<=231;t++){
    const input=emptyInput();input.z=t>=34&&p.z<11.1?1:0;input.aim=anchors[1];input.fire=t===145;
    s.updateAll(1/60,new Map([[-1,input]]));
  }
  assert.ok(!e.attackHit&&has(s,701));
  assert.ok(Math.abs(e.hp-hp*.92)<1e-6);
  assert.ok(state(s).loads[1]<0&&state(s).loads[0]===0);transfer(s);
});
test('a late player crossing the dashed line can cancel the closure, and damage at either site only consumes its own fixture',()=>{
  const s=fixture(55);until(s,89);
  const ally=s.addMember(-2,'Два',1);s.assignRole(ally,'guardian');
  Object.assign(ally.tank,{x:0,z:0});until(s,91);assert.equal(state(s).lines[0],0);
  Object.assign(ally.tank,{x:0,z:3});until(s,212);
  assert.ok(has(s,751)&&!has(s,750));
  assert.ok(mineStrike(s,relays[1],-2));
  assert.deepEqual(state(s).lines,[0,-1]);transfer(s);
});
test('the eastern pass opens on 60 and the full drill can leave the north face after impact',()=>{
  const s=fixture(59);
  assert.ok(has(s,708)&&has(s,710));s.beginWave();
  assert.equal(s.wave,60);assert.ok(!has(s,708)&&!has(s,710));
  const e=s.createEnemy('drill',{x:1.08,z:-8-BREAKER.radius-.01}),goal={x:17.24,z:3.03};
  assert.ok(s.walkable(e.x,e.z,BREAKER.radius));
  for(let i=0;i<1000;i++){
    e.pathTimer-=1/60;s.steer(e,goal,1/60);
    assert.ok(s.walkable(e.x,e.z,BREAKER.radius));
  }
  assert.ok(Math.hypot(e.x-goal.x,e.z-goal.z)<.3);
  assert.ok(has(s,702)&&has(s,706));
});

function coast(s:CoopSimulation,tick:number){
  for(let i=op(s).tick;i<tick;i++)s.updateAll(1/60,new Map([[-1,emptyInput()]]));
  assert.equal(op(s).tick,tick);
}
function fault(){
  const s=fixture(60,false);
  s.enemies[0].attack=1;
  Object.assign(tank(s),{x:0,z:0});
  coast(s,1);
  const m=op(s).melee!;
  assert.ok(m.kind==='drill'&&m.bore?.mode==='fault'&&m.bore.variant===3);
  coast(s,m.lock);
  assert.equal(m.end-m.fire,FAULT.delay);
  assert.deepEqual(m.origin,{x:0,z:0});
  return {s,m};
}
test('the mine fault leaves a safe shoulder, hits the outer band once and survives handover',()=>{
  const {s,m}=fault();
  tank(s).x=5.1;s.members.get(-1)!.shield=0;
  coast(s,m.fire);assert.equal(tank(s).hp,100);
  assert.equal(s.enemies[0].excavator!.vent,'belly');
  coast(s,m.end-1);assert.equal(tank(s).hp,100);
  for(const [radius,hit] of [[5.1,false],[7.6,true],[10.6,false]] as const){
    const q=transfer(s),p=tank(q);p.x=radius;
    assert.ok(q.walkable(p.x,p.z,.64));
    coast(q,m.end);
    const hp=p.hp;
    assert.equal(hp<100,hit);
    assert.equal(op(q).melee!.hit.includes(-1),hit);
    coast(q,m.end+15);assert.equal(tank(q).hp,hp);
    transfer(q);
  }
  const {cp,snap,context}=packets(s);
  for(const state of [cp.simulation.core,snap.state])state.expedition!.operation!.melee!.end++;
  assert.ok(!validCheckpoint(cp,context)&&!validSnapshot(snap,context));
});
test('a fault cannot damage a driver twice and a correctly timed collapse can interrupt the eruption',()=>{
  const {s,m}=fault();
  assert.equal(pinnedLoad(op(s)),-1);
  coast(s,m.fire-MINE.fall+2);
  assert.equal(pinnedLoad(op(s)),0);
  assert.deepEqual(mineTarget(60,op(s),anchors[1])!.point,anchors[0]);
  assert.ok(mineStrike(s,anchors[0],-1));
  const {hp,maxHp}=s.enemies[0];
  coast(s,m.fire);
  assert.ok(m.hit.includes(-1));
  const q=transfer(s);
  coast(q,m.fire+2);
  assert.ok(Math.abs(q.enemies[0].hp-hp+maxHp*.08)<1e-5);
  coast(q,m.end-1);
  Object.assign(tank(q),{x:7.5,z:0});
  q.members.get(-1)!.shield=0;
  const before=tank(q).hp;
  coast(q,m.end);assert.equal(tank(q).hp,before);
});
test('phase two launches out of the mine floor, charges, then extends both drills',()=>{
  const s=fixture(60);
  s.enemies[0].attack=2;
  Object.assign(tank(s),{x:0,z:-2});
  coast(s,1);
  const m=op(s).melee!;
  assert.ok(m.kind==='drill'&&m.bore?.mode==='breach');
  coast(s,m.lock);assert.deepEqual(m.wings,[BREAKER.wing,BREAKER.wing]);
  coast(s,m.fire-1);assert.ok(s.enemies[0].excavator!.buried);
  const q=transfer(s);
  coast(q,wingStart(m));
  assert.ok(!q.enemies[0].excavator!.buried);
  assert.ok(under(q.enemies[0],0));
  assert.equal(m.end-wingStart(m),BREAKER.push);
  coast(q,m.end);transfer(q);
});
test('a stationary driver near the edge does not lock the drill in a repeated zero-length dive',()=>{
  const {sim:s,driver}=practiceCampaign('assault',60);
  driver.shield=90;
  coast(s,94);s.spawnTimer=999;
  let dives=0,idle=0;
  for(let i=0;i<1900;i++){
    coast(s,op(s).tick+1);
    const m=op(s).melee;
    idle=m?0:idle+1;assert.ok(idle<130);
    if(m?.kind!=='drill'||!m.bore||op(s).tick!==m.lock||!['fault','cutoff'].includes(m.bore.mode))continue;
    const p=m.bore.from;
    assert.ok(Math.hypot(m.origin.x-p.x,m.origin.z-p.z)>BREAKER.radius);
    dives++;
  }
  assert.ok(dives>=3);
});

test('the drill keeps attacking when a motionless guardian is pushed against the north abutment',()=>{
  const {sim:s,driver}=practiceCampaign('guardian',60);
  coast(s,94);s.spawnTimer=999;
  for(let i=0;i<1200&&driver.tank.hp>0;i++)coast(s,op(s).tick+1);
  assert.equal(driver.tank.hp,0);
});
