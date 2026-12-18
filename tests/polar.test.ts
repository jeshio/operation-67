import test from 'node:test';
import assert from 'node:assert/strict';
import type { CoopSimulation } from '../src/coop';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';
import { lightOn, POLAR, snow, switches, receiver, junction, polarHint } from '../src/polar-shape';
import { RACK, rocket, type Fan, type Salvo } from '../src/ranged-shape';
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
    Object.assign(m.tank,switches[1]);
  }
  if(wave===45||wave===50){
    const e=s.createEnemy(s.wavePlan.bosses[0],wave===45?{x:-2.75,z:11.18}:{x:0,z:-5.35});
    s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
    if(second){op(s).phase=2;e.hp=e.maxHp*.45;e.enraged=true;}
  }
  s.drainEvents();
  return s;
}
test('both station controls have a normal driving route and each approach teaches its own task',()=>{
  for(let n=41;n<=50;n++){
    const {sim:s}=practiceCampaign('assault',n);
    for(const p of switches){
      assert.ok(s.walkable(p.x,p.z,POLAR.radius));
      assert.ok(s.canDrive(junction,p,.65));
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
test('one powered lamp outlives its driver leaving, preserves the fan and delays the next flank only once',()=>{
  const s=scene(45,true);
  step(s,35);assert.equal(lightOn(op(s),0),false);
  const q=transfer(s);step(q);
  assert.equal(state(q).until[0],36+360);
  const g=op(q).ranged as Fan;
  const {x,z}=q.enemies[0];
  assert.ok(g.shift);Object.assign(driver(q),junction);
  until(q,g.recover);assert.equal(q.drainEvents().filter(e=>e.weapon==='squall'&&e.type==='shot').length,16);
  step(q);assert.equal(state(q).stoppedUntil,g.recover+61);
  const next=transfer(q);step(next,59);
  assert.equal(next.enemies[0].x,x);assert.equal(next.enemies[0].z,z);
  step(next,10);assert.ok(next.enemies[0].x!==x||next.enemies[0].z!==z);
  until(next,396);assert.equal(lightOn(op(next),0),false);
  assert.equal(next.drainEvents().filter(e=>e.weapon==='light-lock').length,0);
});
test('no panel is required for the fan and the tracer stops at a solid wall',()=>{
  const s=scene(45,true);Object.assign(driver(s),junction);
  const edge=clipped(s,{x:0,z:4},Math.PI,9);
  assert.ok(edge.z>=1&&edge.z<1.5);
  aim(s);const g=op(s).ranged as Fan;
  until(s,g.recover+1);
  assert.deepEqual(state(s).until,[0,0]);assert.equal(state(s).stoppedUntil,0);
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
    step(s,95);assert.deepEqual(state(s).hold,[95,95]);
    s=transfer(s);step(s);assert.equal(state(s).ready,-1);
    const lock=volley(s).fire-RACK.lift;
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
    until(s,g.fire+RACK.flight-1);assert.equal(s.enemies[0].hp,before);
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
    const g=volley(s),lock=g.fire-RACK.lift;
    until(s,lock-POLAR.hold+Number(late));Object.assign(driver(s),switches[1]);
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
    until(s,third.fire-RACK.lift);assert.equal(third.orbital.returned,-1);
  }
});
test('interception cancels only the missing impact and cannot cause early or duplicate damage',()=>{
  for(const all of [false,true]){
    const s=scene(50,true);step(s);
    const g=volley(s),hp=s.enemies[0].hp;
    until(s,g.fire);
    s.hazards=s.hazards.filter(h=>!all&&h.delay>RACK.flight/60+.01);
    assert.equal(s.hazards.length,all?0:2);
    until(s,g.end-1);assert.equal(s.enemies[0].hp,hp);
    const q=transfer(s);step(q);
    assert.equal(q.enemies[0].hp<hp,!all);assert.equal(volley(q).orbital!.armed,false);transfer(q);
  }
});
test('a direct return can kill the launcher, never reissues the loot or erases flying rockets',()=>{
  const s=scene(50,true);step(s);
  const g=volley(s);until(s,g.fire);s.enemies[0].hp=1;
  until(s,g.fire+RACK.flight);
  assert.equal(s.kills,1);assert.equal(s.enemies.length,0);assert.ok(op(s).issued);
  assert.equal(s.deliveries.filter(p=>p.source==='boss').length,1);
  assert.equal(s.hazards.filter(h=>h.delay>0).length,2);
  const n=transfer(s);step(n,60);
  assert.equal(n.kills,1);assert.equal(n.score,1500);
  assert.equal(n.lootBatch!.id,s.lootBatch!.id);
});
test('without a radar activation the rocket follows the driver until lock, then stays put',()=>{
  const s=scene(50);Object.assign(driver(s),junction);aim(s);
  const g=volley(s);driver(s).x=1;until(s,g.fire-RACK.lift);
  const center={x:1,z:junction.z};assert.deepEqual(g.center,center);
  driver(s).x=-4;until(s,g.fire);
  assert.deepEqual(g.center,center);assert.equal(g.orbital!.returned,0);
  assert.ok(s.hazards.some(h=>Math.hypot(h.x-center.x,h.z-center.z)<.01));
  assert.equal(state(s).used,0);assert.equal(polarHint(50,op(s)),'УЙДИ ОТ МЕТКИ');
});
test('station packets reject forged timing, bogus target positions and cross-wave controls',()=>{
  const s=scene(50);step(s,150);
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
    const q=transfer(s),g=volley(q);until(q,g.fire);
    assert.equal(g.orbital!.returned,-2);assert.deepEqual(g.center,g.origin);
    until(q,g.end);assert.equal(state(q).paid,1);transfer(q);
  }
});
test('a second return in the same phase still redirects but cannot reapply the armour hit',()=>{
  const s=scene(50,true);aim(s);
  const g=volley(s);until(s,g.fire+RACK.flight);
  const {cp,snap,context}=packets(s);
  for(const op of [cp.simulation.core.expedition!.operation!,snap.state.expedition!.operation!]){
    (op.ranged as Salvo).orbital!.armed=true;
  }
  assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  const hp=s.enemies[0].hp;
  Object.assign(driver(s),junction);until(s,g.recover);
  aim(s);const regular=volley(s);assert.equal(regular.orbital,undefined);
  Object.assign(driver(s),switches[1]);until(s,regular.recover);
  aim(s);const next=volley(s);until(s,next.fire);
  assert.equal(next.orbital!.returned,-1);assert.equal(next.orbital!.armed,false);
  const q=transfer(s);until(q,next.end);
  assert.equal(q.enemies[0].hp,hp);assert.equal(state(q).paid,2);
});
