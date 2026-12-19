import test from 'node:test';
import assert from 'node:assert/strict';
import type { CoopSimulation } from '../src/coop';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';
import { lightOn, lightCooldown, ringLights, stationPanels, POLAR, snow, switches, receiver, junction, polarHint } from '../src/polar-shape';
import { radiatorOpen, type Rotary } from '../src/squall-shape';
import { ORBIT } from '../src/pole-shape';
import { rocket, type Salvo } from '../src/ranged-shape';
import { PolarView } from '../src/polar-view';
import { prepareStation } from '../src/polar';
import { polarFreight, outerShelters, FIELDS, polarField } from '../src/arenas';
import { clipped } from '../src/ranged-warning';

const op=(s:CoopSimulation)=>s.expedition!.operation!;
const state=(s:CoopSimulation)=>op(s).polar!;
const driver=(s:CoopSimulation)=>s.members.get(-1)!.tank;
const volley=(s:CoopSimulation)=>op(s).ranged as Salvo;
function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function aim(s:CoopSimulation){
  for(let i=0;i<600&&!op(s).ranged;i++)step(s);
  assert.ok(op(s).ranged,'the boss started aiming');
}
function until(s:CoopSimulation,t:number){step(s,t-op(s).tick);}
function scene(wave:number,second=false,extra=false){
  const {sim:s,driver:d}=practiceCampaign('assault',wave);
  s.spawnTimer=999;
  d.shield=90;Object.assign(d.tank,switches[0]);
  if(extra){
    const m=s.addMember(-2,'Два',1);s.assignRole(m,'guardian');m.shield=90;
    Object.assign(m.tank,wave===50?stationPanels(50)[1]:switches[1]);
  }
  if(wave===45||wave===50){
    const e=s.createEnemy(s.wavePlan.bosses[0],wave===45?{x:-5.9,z:12.15}:{x:0,z:-5.35});
    s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
    if(second){op(s).phase=2;e.hp=e.maxHp*.45;e.enraged=true;}
  }
  s.drainEvents();
  return s;
}
test('both station controls have a normal driving route and each approach teaches its own task',()=>{
  for(let n=41;n<=50;n++){
    const {sim:s}=practiceCampaign('assault',n);
    for(const p of stationPanels(n)){
      assert.ok(s.walkable(p.x,p.z,POLAR.radius));
      assert.ok(s.canDrive(junction,p,.65)||s.findPath(junction,p).length);
      assert.ok(s.canDrive(driver(s),p,.65)||s.findPath(driver(s),p).length);
    }
    if(n===43||n===47)assert.equal(s.capture!.z,junction.z);
    if(n===46)assert.ok(s.pickups.some(p=>p.kind==='heal'));
    if(n===41||n===49){
      s.queueEnemy();s.queueEnemy();
      assert.deepEqual(s.portals.map(p=>p.kind),n===41?['light','shooter']:['mortar','flanker']);
      assert.ok(s.portals[0].x*s.portals[1].x<0);
    }
    transfer(s);
  }
});
test('the short snow lesson and four-second gusts on the 12-second clock do not affect other waves',()=>{
  for(const wave of [41,42,43,44,45,46,48,50]){
    const s=scene(wave);let count=0;
    for(let i=1;i<=1440;i++){
      op(s).tick=i;
      const value=snow(wave,op(s));
      assert.ok(value>=0&&value<=1);
      if(value>0)count++;
    }
    assert.equal(count,wave===42?144:wave===45?480:wave===43||wave===44?240:0);
  }
});
test('training spin-up precedes harmless pairs and never consumes the enemy budget',()=>{
  const s=scene(44),p=driver(s),count=s.remainingToSpawn;
  s.members.get(-1)!.shield=0;
  step(s,POLAR.spin);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='prime').length,1);
  const q=transfer(s);step(q,150);
  assert.equal(q.drainEvents().filter(e=>e.weapon==='training-pair').length,4);
  assert.equal(driver(q).hp,p.hp);assert.equal(q.remainingToSpawn,count);assert.equal(q.score,0);
});
test('the whiteout veils the scene only on 45, below aim marks, and keeps the lit boss in view',()=>{
  const view=new PolarView(),s=scene(45);
  const wind=view.wind,u=wind.material.uniforms;
  op(s).tick=151;state(s).until[0]=420;
  s.inPlayer(s.members.get(-1)!,()=>view.update(s,true,true));
  assert.ok(wind.visible&&u.whiteout.value&&!wind.material.depthTest);
  assert.equal(u.wind.value,1);assert.equal(u.clock.value,0);
  assert.equal(u.count.value,1);
  assert.deepEqual(u.a.value.toArray(),[ringLights[0].x,ringLights[0].z,s.enemies[0].x,s.enemies[0].z]);
  assert.deepEqual(u.focus.value.toArray(),[driver(s).x,driver(s).z]);
  assert.ok(wind.renderOrder<view.lights.wash.renderOrder);
  op(s).issued=true;view.update(s,false,false);assert.equal(wind.visible,false);
  const lesson=scene(42);op(lesson).tick=124;view.update(lesson,false,false);
  assert.ok(wind.visible&&!u.whiteout.value&&wind.material.depthTest);
});

test('every station obstacle can fall on 45 and only surviving walls harden on 46',()=>{
  const s=scene(45);
  assert.equal(s.obstacles.length,24);
  assert.ok(s.obstacles.every(o=>o.kind==='crate'&&Number.isFinite(o.hp)));
  const walls=s.obstacles.filter(o=>polarFreight.some(f=>f.id===o.id));
  assert.equal(walls.length,16);
  assert.equal(walls.filter(o=>o.hp===144).length,5);
  assert.equal(walls.filter(o=>o.hp===120).length,11);
  const gone=walls.shift()!;
  s.obstacles=s.obstacles.filter(o=>o!==gone);
  s.wave=46;prepareStation(s);
  assert.ok(s.obstacles.filter(o=>walls.includes(o)).every(o=>o.kind==='cover'&&o.hp===Infinity));
  assert.equal(s.obstacles.filter(o=>o.kind==='cover').length,8);
  assert.ok(!outerShelters.some(o=>s.obstacles.some(q=>q.id===o.id)));
  assert.ok(!s.obstacles.some(o=>o.id===gone.id));
  assert.equal(scene(44).obstacles.filter(o=>o.kind==='cover').length,9);
});

test('a polar barrel against the central shelter chips it until the lane opens, including across handover',()=>{
  const s=scene(45);
  Object.assign(s.enemies[0],{x:0,z:-4.26});
  const fire=(q:CoopSimulation)=>{
    const e=q.enemies[0];
    assert.equal(q.shoot(e,'enemy',5,false,'squall',0,undefined,{x:0,y:3,z:-.9,barrel:0,speed:27}),1);
    q.updateBullets(1/60);
  };
  const wall=(q:CoopSimulation)=>q.obstacles.find(o=>o.id===404);
  fire(s);
  assert.equal(wall(s)!.hp,143);
  assert.ok(s.drainEvents().some(e=>e.type==='hit'&&e.surface==='cover'));
  assert.equal(s.bullets.length,0);
  const next=transfer(s);
  for(let i=0;i<142;i++)fire(next);
  assert.equal(wall(next)!.hp,1);
  fire(next);
  assert.equal(wall(next),undefined);
  assert.equal(next.bullets.length,0);
  assert.equal(next.drainEvents().filter(e=>e.type==='crate'&&e.target===404).length,1);
  fire(next);assert.equal(next.bullets[0].damage,5);
  assert.ok(next.bullets[0].z>-.9);
  packets(next);
});

test('a strafing polar battery crushes the central shelter on contact',()=>{
  const s=scene(45);
  Object.assign(s.enemies[0],{x:0,z:-4.26,angle:-Math.PI/2,attack:1});
  Object.assign(driver(s),{x:-10,z:-4.26});
  step(s,8);
  assert.equal((op(s).ranged as Rotary).mode,'orbit');
  assert.ok(!s.obstacles.some(o=>o.id===404));
  assert.ok(s.walkable(s.enemies[0].x,s.enemies[0].z,3.24));
});

test('the expanded ice on wave 45 retracts on wave 46 and all seven lamp circles are reachable',()=>{
  assert.ok(Math.abs(polarField.ratio/FIELDS[4].ratio-2)<1e-8);
  assert.equal(ringLights.length,7);
  for(const [i,p] of ringLights.entries()){
    const s=scene(45);
    assert.equal(s.arenaBounds,polarField);
    assert.ok(s.walkable(p.x,p.z,POLAR.radius));
    Object.assign(driver(s),p);
    step(s,POLAR.lightHold);
    assert.ok(lightOn(op(s),i));
    assert.equal(state(s).stoppedUntil,POLAR.lightHold+90);
    packets(s);
  }
  const s=scene(45,false,true);
  Object.assign(driver(s),{x:0,z:27});Object.assign(s.members.get(-2)!.tank,{x:1.9,z:27});
  s.pickups.push({id:s.nextId++,kind:'heal',life:25,x:0,z:28});
  s.enemies=[];s.beginWave();
  assert.equal(s.wave,46);assert.equal(s.arenaBounds,FIELDS[4]);
  const restored=transfer(s),crew=restored.targetPlayers();
  for(const p of [...crew,...restored.pickups])assert.ok(restored.walkable(p.x,p.z,.64));
  assert.ok(Math.hypot(crew[0].x-crew[1].x,crew[0].z-crew[1].z)>1.6);
});
test('a searchlight interrupts fire immediately, opens armour for 90 ticks and locks every panel',()=>{
  const s=scene(45,true);
  aim(s);const g=op(s).ranged as Rotary;
  until(s,g.fire+8);
  Object.assign(driver(s),ringLights[0]);
  step(s,35);assert.equal(lightOn(op(s),0),false);
  assert.ok(s.drainEvents().some(e=>e.type==='shot'&&e.weapon==='squall'));
  const q=transfer(s);step(q);
  const t=op(q).tick;
  assert.equal(state(q).until[0],t+360);
  assert.equal(state(q).stoppedUntil,t+90);
  assert.equal(op(q).ranged,undefined);
  const next=transfer(q),boss=next.enemies[0],hp=boss.hp,{x,z}=boss;
  next.hurtEnemy(boss,100,driver(next),'roma',-1,'roma',true);
  assert.equal(hp-boss.hp,175);
  Object.assign(driver(next),ringLights[1]);
  step(next,89);
  assert.equal(boss.x,x);assert.equal(boss.z,z);
  assert.ok(!next.drainEvents().some(e=>e.type==='shot'&&e.weapon==='squall'));
  assert.ok(radiatorOpen(op(next),boss.id,boss.kind));
  step(next);assert.ok(!radiatorOpen(op(next),boss.id,boss.kind));
  until(next,t+360);assert.equal(lightOn(op(next),0),false);
  assert.equal(lightCooldown(op(next)),360);
  until(next,t+719);assert.equal(state(next).until[1],0);
  step(next,36);assert.ok(lightOn(op(next),1));
  assert.equal(next.drainEvents().filter(e=>e.weapon==='light-lock').length,1);
});
test('a whiteout freezes the target through migration and close flanking cannot trigger a reverse burst',()=>{
  const s=scene(45);
  until(s,90);
  assert.deepEqual(state(s).track,{x:driver(s).x,z:driver(s).z});
  const a=transfer(s),b=transfer(s);
  Object.assign(driver(a),{x:-15,z:10});
  Object.assign(driver(b),{x:14,z:-12});
  step(a,158);step(b,158);
  assert.deepEqual(op(a).ranged,op(b).ranged);
  assert.deepEqual(state(a).track,state(b).track);
  until(a,330);assert.equal(state(a).track,undefined);
});
test('direct shots disable either bank for seven seconds and the other keeps its own firing ticks',()=>{
  for(const side of [-1,1]){
    const s=scene(45),e=s.enemies[0];
    s.obstacles=[];Object.assign(e,{x:0,z:0,angle:0,bodyAngle:0});
    Object.assign(driver(s),{x:side*1.9,z:10,angle:Math.PI});
    const fire=()=>{
      s.shoot(driver(s),'roma',120);
      for(let i=0;i<40&&s.bullets.length;i++)s.updateBullets(1/60);
    };
    fire();fire();
    const index=side<0?0:1;
    assert.equal(state(s).guns![index].hp,0);
    assert.equal(state(s).guns![1-index].hp,POLAR.gunHP);
    step(s,55);
    const next=transfer(s);
    step(next,75);
    const shots=next.drainEvents().filter(e=>e.type==='shot'&&e.weapon==='squall');
    assert.ok(shots.length>15&&shots.every(e=>e.muzzles![0].barrel===1-index));
    until(next,419);assert.equal(state(next).guns![index].hp,0);
    assert.ok(next.drainEvents().some(e=>e.weapon==='repair'));
    step(next);assert.deepEqual(state(next).guns![index],{hp:POLAR.gunHP,repairAt:0});
  }
});
test('a heavy series holds its exposed radiators open for 2.75 seconds',()=>{
  const s=scene(45);s.enemies[0].attack=1;aim(s);
  const g=op(s).ranged as Rotary;
  assert.equal(g.recover-g.end,165);
  until(s,g.end);
  const next=transfer(s),e=next.enemies[0],{x,z}=e;
  step(next,164);assert.equal(e.x,x);assert.equal(e.z,z);
  assert.ok(radiatorOpen(op(next),e.id,e.kind));
  step(next);assert.ok(!radiatorOpen(op(next),e.id,e.kind));
});
test('no panel is required for the corridor and the tracer stops at an intact shelter',()=>{
  const s=scene(45,true);Object.assign(driver(s),junction);
  const edge=clipped(s,{x:0,z:4},Math.PI,9);
  assert.ok(edge.z>=1&&edge.z<1.5);
  aim(s);const g=op(s).ranged as Rotary;
  until(s,g.recover+1);
  assert.deepEqual(state(s).until,Array(7).fill(0));assert.equal(state(s).stoppedUntil,0);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='light-on').length,0);
});
test('a missed training return remains harmless and a successful one lands on the fixed receiver',()=>{
  for(const ready of [false,true]){
    const s=scene(48);s.members.get(-1)!.shield=0;
    if(!ready)Object.assign(driver(s),junction);
    step(s,95);const q=transfer(s);step(q);
    assert.equal(!!state(q).ready,ready);
    Object.assign(driver(q),junction);until(q,POLAR.practiceLock);
    const n=transfer(q),trial=state(n).training!;
    assert.equal(trial.returned,ready);assert.deepEqual(trial.center,ready?receiver:junction);
    step(n,POLAR.practiceFlight);assert.equal(driver(n).hp,100);assert.equal(n.hazards.length,0);
    assert.equal(n.drainEvents().filter(e=>e.weapon==='training-hit').length,1);
  }
});
test('two drivers on two panels generate one charge and one return, including host switches at lock and impact',()=>{
  for(const second of [false,true]){
    let s=scene(50,second,true);
    step(s,95);assert.deepEqual(state(s).hold,[95,95,0]);
    s=transfer(s);step(s);assert.equal(state(s).ready,-1);
    const lock=volley(s).fire-ORBIT.lift;
    until(s,lock-1);s=transfer(s);step(s);
    const g=volley(s),before=s.enemies[0].hp,max=s.enemies[0].maxHp;
    assert.deepEqual(g.center,g.origin);assert.equal(g.orbital!.returned,-1);
    assert.equal(state(s).ready,0);assert.equal(state(s).used,second?2:1);
    const target={...g.center};
    until(s,g.fire);assert.equal(s.hazards.length,g.rows*3);
    for(const [i,h] of s.hazards.entries()){
      const r=rocket(g,i);
      assert.equal(h.x,r.point.x);assert.equal(h.z,r.point.z);
      assert.deepEqual(h.artillery!.from,r.from);
    }
    until(s,g.fire+ORBIT.flight-1);assert.equal(s.enemies[0].hp,before);
    const next=transfer(s);
    for(const q of [s,next]){
      step(q);assert.ok(Math.abs(before-q.enemies[0].hp-max*.08)<.00001);
      assert.equal(volley(q).orbital!.armed,false);
      const restored=transfer(q);until(restored,g.end);
      assert.equal(restored.enemies[0].hp,q.enemies[0].hp);
      assert.equal(restored.enemies[0].x,target.x);assert.equal(restored.enemies[0].z,target.z);
      assert.equal(state(restored).ready,0);
    }
    assert.deepEqual(next.hazards,s.hazards);
  }
});
test('the lock tick counts, a later activation stays banked through a conventional volley',()=>{
  for(const late of [false,true]){
    const s=scene(50);Object.assign(driver(s),junction);aim(s);
    const g=volley(s),lock=g.fire-ORBIT.lift;
    until(s,lock-POLAR.hold+Number(late));Object.assign(driver(s),stationPanels(50)[0]);
    until(s,lock+1);
    assert.equal(!!g.orbital!.returned,!late);assert.equal(!!state(s).ready,late);
    if(!late)continue;
    const point={...g.center};Object.assign(driver(s),junction);
    until(s,g.fire);assert.deepEqual(g.center,point);assert.equal(state(s).used,0);
    until(s,g.recover);
    aim(s);
    const regular=volley(s);
    assert.equal(regular.orbital,undefined);assert.equal(state(s).ready,-1);
    until(s,regular.recover);
    aim(s);
    const third=volley(s);assert.ok(third.orbital);
    until(s,third.fire-ORBIT.lift);assert.equal(third.orbital.returned,-1);
  }
});
test('interception cancels only the missing impact and cannot cause early or duplicate damage',()=>{
  for(const all of [false,true]){
    const s=scene(50,true);step(s);
    const g=volley(s),hp=s.enemies[0].hp;
    until(s,g.fire);
    s.hazards=s.hazards.filter(h=>!all&&h.delay>ORBIT.flight/60+.01);
    assert.equal(s.hazards.length,all?0:2);
    until(s,g.end-1);assert.equal(s.enemies[0].hp,hp);
    const q=transfer(s);step(q);
    assert.equal(q.enemies[0].hp<hp,!all);assert.equal(volley(q).orbital!.armed,false);transfer(q);
  }
});
test('a direct return can kill the launcher, never reissues the loot or erases flying rockets',()=>{
  const s=scene(50,true);step(s);
  const g=volley(s);until(s,g.fire);s.enemies[0].hp=1;
  until(s,g.fire+ORBIT.flight);
  assert.equal(s.kills,1);assert.equal(s.enemies.length,0);assert.ok(op(s).issued);
  assert.equal(s.deliveries.filter(p=>p.source==='boss').length,1);
  assert.equal(s.hazards.filter(h=>h.delay>0).length,2);
  const n=transfer(s);step(n,60);
  assert.equal(n.kills,1);assert.equal(n.score,1500);
  assert.equal(n.lootBatch!.id,s.lootBatch!.id);
});
test('without a radar activation the rocket follows the driver until lock, then stays put',()=>{
  const s=scene(50);Object.assign(driver(s),junction);aim(s);
  const g=volley(s);driver(s).x=1;until(s,g.fire-ORBIT.lift);
  const center={x:1,z:junction.z};assert.deepEqual(g.center,center);
  driver(s).x=-4;until(s,g.fire);
  assert.deepEqual(g.center,center);assert.equal(g.orbital!.returned,0);
  assert.ok(s.hazards.some(h=>Math.hypot(h.x-center.x,h.z-center.z)<.01));
  assert.equal(state(s).used,0);assert.equal(polarHint(50,op(s)),'УЙДИ ОТ МЕТКИ');
});
test('host packets reject extra lights, fabricated repairs and a remembered target off the ice',()=>{
  const s=scene(45);step(s,107);
  for(const edit of [
    (w:any)=>w.hold.pop(),(w:any)=>w.until.push(30),(w:any)=>w.until.fill(170),
    (w:any)=>w.guns[0].hp=POLAR.gunHP+1,(w:any)=>w.guns[1].repairAt=108,
    (w:any)=>w.guns[0]={hp:0,repairAt:528},(w:any)=>w.track={x:30,z:30}]){
    const {cp,snap,context}=packets(s);
    for(const state of [cp.simulation.core,snap.state])edit(state.expedition!.operation!.polar);
    assert.equal(validCheckpoint(cp,context),false);
    assert.equal(validSnapshot(snap,context),false);
  }
});

test('station packets reject forged timing, bogus target positions and cross-wave controls',()=>{
  const s=scene(50);aim(s);until(s,volley(s).fire-ORBIT.lift+1);
  for(const edit of [
    (v:any)=>v.polar.hold.push(96),(v:any)=>v.polar.ready=-99,(v:any)=>v.polar.used=3,
    (v:any)=>v.polar.stoppedUntil=180,(v:any)=>v.polar.until=[0,120],
    (v:any)=>v.ranged.center.x++,(v:any)=>v.ranged.fire++,(v:any)=>v.ranged.orbital.returned=-99,
    (v:any)=>v.ranged.orbital.returned=0,(v:any)=>v.polar.series=2,(v:any)=>delete v.polar]){
    const {cp,snap,context}=packets(s);
    edit(cp.simulation.core.expedition!.operation);edit(snap.state.expedition!.operation);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});
test('an absent driver cannot charge, while a completed return survives a departure',()=>{
  for(const key of ['away','connected'] as const){
    const s=scene(48);
    s.members.get(-1)![key]=key==='away';step(s,POLAR.hold);
    assert.deepEqual(state(s).hold,[0,0]);assert.equal(state(s).ready,0);
  }
  for(const t of [96,150]){
    const s=scene(50,false,true);step(s,t);
    const h=new HostSimulation();h.sim=s;
    const {context}=packets(s);
    h.syncMembers(context.players.filter(p=>p.id===-2));
    if(t===96)assert.equal(state(s).ready,-2);
    const q=transfer(s),g=volley(q);while(op(q).tick<g.fire)step(q);
    assert.equal(g.orbital!.returned,-2);assert.deepEqual(g.center,g.origin);
    until(q,g.end);assert.equal(state(q).paid,1);transfer(q);
  }
});
test('a second return in the same phase still redirects but cannot reapply the armour hit',()=>{
  const s=scene(50,true);aim(s);
  const g=volley(s);until(s,g.fire+ORBIT.flight);
  const {cp,snap,context}=packets(s);
  for(const op of [cp.simulation.core.expedition!.operation!,snap.state.expedition!.operation!]){
    (op.ranged as Salvo).orbital!.armed=true;
  }
  assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  const hp=s.enemies[0].hp;
  Object.assign(driver(s),junction);until(s,g.recover);
  aim(s);const regular=volley(s);assert.equal(regular.orbital,undefined);
  Object.assign(driver(s),stationPanels(50)[0]);until(s,regular.recover);
  aim(s);const next=volley(s);until(s,next.fire);
  assert.equal(next.orbital!.returned,-1);assert.equal(next.orbital!.armed,false);
  const q=transfer(s);until(q,next.end);
  assert.equal(q.enemies[0].hp,hp);assert.equal(state(q).paid,2);
});
