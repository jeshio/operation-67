import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import type { CoopSimulation } from '../src/coop';
import { emptyInput } from '../src/simulation';
import { CONFIG } from '../src/config';
import { battleTrack } from '../src/music';
import { scoreStart } from '../src/orbit-audio';
import { SIEGE } from '../src/siege-shape';
import { duration } from '../src/walker-shape';
import { ORBIT, orbitAge, omegaCount } from '../src/orbit';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const preview=(crew=1)=>practiceCampaign('assault',67,undefined,0,'orbit',crew).sim;
const op=(s:CoopSimulation)=>s.expedition!.operation!;
const v=(s:CoopSimulation)=>op(s).siege!;
const tank=(s:CoopSimulation)=>s.members.get(-1)!.tank;
function until(s:CoopSimulation,t:number,x=0){
  const inputs=new Map([[-1,{...emptyInput(),x,fire:true,power:true,skill:true}]]);
  for(let i=orbitAge(op(s));i<t&&s.phase==='playing';i++){
    s.updateAll(1/60,inputs);s.drainEvents();
  }
  assert.equal(orbitAge(op(s)),t);
  assert.equal(s.bullets.length+s.hazards.length+s.portals.length+s.deliveries.length+s.breakTime,0);
  assert.equal(s.phase,'playing');
  assert.ok(!op(s).issued&&!op(s).settled&&!s.expedition!.won&&!s.expedition!.fork);
}
for(const crew of [1,2,3,4])test('orbital handoff survives transfers for crew of '+crew,()=>{
  let s=preview(crew);
  const health=s.enemies[0].maxHp;
  until(s,ORBIT.recover-1);
  assert.equal(s.targetPlayers().length,1);
  s=transfer(s);
  until(s,ORBIT.recover);
  assert.equal(s.targetPlayers().length,crew);
  assert.equal(s.pickups.length,crew);
  assert.ok(s.pickups.every(p=>p.kind==='heal'&&!p.reward&&s.walkable(p.x,p.z,.8)));
  const ids=s.pickups.map(p=>p.id);
  const epochs=s.targetPlayers().map(p=>p.controlEpoch);
  s=transfer(s);
  for(const m of s.members.values())s.addMember(m.id,m.name,m.skin);
  until(s,ORBIT.shadow);
  assert.deepEqual(s.pickups.map(p=>p.id),ids);
  assert.deepEqual(s.targetPlayers().map(p=>p.controlEpoch),epochs);
  const kit=s.pickups[0],p=tank(s),hp=p.hp;
  p.x=kit.x;p.z=kit.z;
  until(s,ORBIT.shadow+1);
  assert.equal(p.hp,hp+20);
  for(const t of [ORBIT.entry,ORBIT.dock,ORBIT.split-1,ORBIT.split,ORBIT.ignite-1,ORBIT.ignite,ORBIT.ready]){
    until(s,t);s=transfer(s);
    if(t<ORBIT.split)assert.equal(v(s).omega,undefined);
    else{
      const omega=v(s).omega!;
      assert.equal(omegaCount(omega.crew),Math.max(2,crew));
      assert.equal(omega.maxHp,Math.round(health*1.4));
      assert.equal(omega.hp,t<ORBIT.ignite?0:omega.maxHp);
    }
    assert.equal(s.enemies[0].hp,0);
    assert.equal(s.wave,67);
  }
});
test('braking nudges a nearby driver, leaves cover solid and keeps steering live',()=>{
  const s=preview(),p=tank(s);
  Object.assign(p,{x:0,z:12});
  until(s,ORBIT.brake);
  assert.equal(p.z,12);
  until(s,ORBIT.dock);
  assert.ok(p.z>14&&p.z<17);
  const z=p.z;
  until(s,ORBIT.dock+50,1);
  assert.ok(p.x>2&&p.z>=z&&s.walkable(p.x,p.z,.7));
  const near=preview();
  Object.assign(tank(near),{x:9,z:-16});
  until(near,ORBIT.dock+50);
  assert.ok(near.walkable(tank(near).x,tank(near).z,CONFIG.player.radius));
  assert.ok(tank(near).z<-16);
});
test('a late join cannot rebuild a released machine or refill the bar',()=>{
  let s=preview();
  until(s,ORBIT.split);
  const initial={...v(s).omega!};
  for(const id of [-2,-3])s.assignRole(s.addMember(id,'Пилот '+(-id),-id-1),'scout');
  s=transfer(s);
  assert.deepEqual(v(s).omega,initial);
  until(s,ORBIT.ignite);
  assert.deepEqual(v(s).omega,{...initial,hp:initial.maxHp});
  packets(s);
});
test('a wipe before recovery cannot revive the crew',()=>{
  const s=preview(4);
  tank(s).hp=0;s.members.get(-1)!.deadWave=67;
  s.updateAll(1/60,new Map());
  assert.equal(s.phase,'dying');
  assert.equal(s.targetPlayers().length,0);
  assert.ok(!s.expedition!.won);
});
test('all eight sabotage routes reach Ω from a live first life without using up the next attack warning',()=>{
  for(let mask=0;mask<8;mask++){
    const s=practiceCampaign('assault',67,undefined,mask,'ground').sim;
    const e=s.enemies[0];
    s.members.get(-1)!.shield=50;
    const strike=()=>s.hurtEnemy(e,1e6,e,'roma',-1,'roma',true);
    const run=(ticks:number)=>{
      for(let i=0;i<ticks;i++)s.updateAll(1/60,new Map());
    };
    run(SIEGE.entry);strike();
    run(duration.rise);strike();
    run(duration.shed+duration.out+62);
    assert.equal(battleTrack(s),'citadel');
    assert.ok(s.bullets.length+s.hazards.length>0);
    strike();
    const copy=transfer(s);
    assert.equal(orbitAge(op(copy)),0);
    assert.equal(battleTrack(copy),undefined);
    until(copy,scoreStart-1);
    assert.equal(battleTrack(copy),undefined);
    until(copy,scoreStart);
    assert.equal(battleTrack(copy),'omega');
    until(copy,ORBIT.split);
    assert.equal(battleTrack(copy),'omega');
    until(copy,ORBIT.ready);
    assert.equal(op(copy).base!.down,mask);
    assert.equal(v(copy).omega!.hp,Math.round(e.maxHp*1.4));
    assert.equal(v(copy).order,undefined);
    assert.equal(op(copy).attack,undefined);
    packets(copy);
  }
});
test('reject premature activation and forged crew, timing or health',()=>{
  const s=preview(3);
  until(s,ORBIT.split);
  for(const patch of [{crew:4},{crew:0},{hp:1},{maxHp:1}]){
    const {snap,context,cp}=packets(s);
    Object.assign(snap.state.expedition!.operation!.siege!.omega!,patch);
    Object.assign(cp.simulation.core.expedition!.operation!.siege!.omega!,patch);
    assert.equal(validSnapshot(snap,context),false);
    assert.equal(validCheckpoint(cp,context),false);
  }
  const {snap,context}=packets(s);
  delete snap.state.expedition!.operation!.siege!.omega;
  assert.equal(validSnapshot(snap,context),false);
});
