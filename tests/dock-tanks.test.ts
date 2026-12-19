import test from 'node:test';
import assert from 'node:assert/strict';
import { FUSE, portBatch, type DockTank } from '../src/factory-shape';
import { gunBase } from '../src/arsenal-shape';
import type { CoopSimulation } from '../src/coop';
import { emptyInput } from '../src/simulation';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { campaignPlan } from '../src/campaign';
import { packets, transfer } from './campaign-packets';

function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function dock(kind:DockTank){
  const {sim:s,driver}=practiceCampaign('assault',30);
  step(s,95);
  const op=s.expedition!.operation!,f=op.production!,a=op.arsenal!;
  const boss=s.enemies[0],p=driver.tank;
  driver.shield=0;s.obstacles=[];s.bullets=[];s.spawnTimer=999;
  Object.assign(boss,{x:0,z:-9,bodyAngle:0,angle:0});Object.assign(p,{x:0,z:8});
  // Freeze only the carrier's own orders so the escort's impact is isolated.
  a.hot=op.tick+130;op.next=op.tick+155;delete f.cycle;
  const e=s.createEnemy(kind,{x:0,z:2});e.cooldown=0;
  s.enemies.push(e);f.built.push(e.id);s.spawnIndex++;s.remainingToSpawn--;
  s.drainEvents();
  return {s,e,boss,p,op,a,f};
}
test('the four port blueprints never appear in the ordinary campaign roster',()=>{
  const kinds=new Set(Array.from({length:4},(_,i)=>portBatch(0,i,false,2)).flat().map(l=>l.product));
  assert.deepEqual([...kinds],['dockWelder','dockBomb','dockRiveter','dockRam']);
  for(let wave=1;wave<=67;wave++)for(const k of kinds)assert.ok(!campaignPlan(wave).roster.includes(k));
});
test('the first actual kamikaze locks, signals, then detonates once across host transfer without a kill reward',()=>{
  const {sim:s,driver}=practiceCampaign('assault',30);
  driver.shield=100;
  for(let i=0;i<750&&!s.enemies.some(q=>q.kind==='dockBomb'&&q.state==='windup');i++)step(s);
  const e=s.enemies.find(q=>q.kind==='dockBomb')!;
  assert.equal(e.state,'windup');assert.ok(s.drainEvents().some(v=>v.weapon==='fuse'));
  const other=transfer(s);
  for(const sim of [s,other]){
    sim.drainEvents();
    const kills=sim.kills,score=sim.score;
    step(sim,112);
    assert.equal(sim.drainEvents().filter(v=>v.weapon==='detonation').length,1);
    assert.ok(!sim.enemies.some(q=>q.id===e.id));
    assert.equal(sim.kills,kills);assert.equal(sim.score,score);packets(sim);
  }
});
test('an armed kamikaze can be shot down safely and self-detonation cannot double-pay',()=>{
  const {s,p,e}=dock('dockBomb');
  step(s);assert.equal(e.state,'windup');
  for(let i=0;i<50&&s.enemies.includes(e);i++){
    s.updateAll(1/60,new Map([[p.id,{...emptyInput(),aim:e,fire:true}]]));
  }
  assert.ok(!s.enemies.includes(e));
  step(s,80);assert.equal(p.hp,p.maxHp);
  assert.equal(s.kills,1);assert.equal(s.score,100);
  assert.ok(!s.drainEvents().some(q=>q.weapon==='detonation'));
});
test('dodging the locked line can send an armed kamikaze into the carrier',()=>{
  const {s,p,boss,e}=dock('dockBomb'),hp=boss.hp;
  Object.assign(e,{x:0,z:4});Object.assign(p,{x:0,z:-2});
  step(s);assert.equal(e.state,'windup');
  p.x=8;step(s,105);
  assert.equal(boss.hp,hp-FUSE.backfire);assert.equal(s.kills,0);
  assert.equal(p.hp,p.maxHp);
});
test('a kamikaze hits a stationary driver but cover stops the explosion',()=>{
  for(const cover of [true,false]){
    const {s,p,e}=dock('dockBomb');
    step(s);assert.equal(e.state,'windup');
    if(cover)s.obstacles=[{kind:'cover',id:222,x:0,z:6.8,w:5,d:.4,hp:Infinity}];
    step(s,104);
    assert.equal(p.hp<p.maxHp,!cover);assert.equal(s.kills,0);
    assert.ok(!s.enemies.includes(e));
  }
});
test('the pusher can strike only once, and never steers during its rush',()=>{
  for(const miss of [false,true]){
    const {s,p,e}=dock('dockRam');
    step(s);assert.equal(e.state,'windup');if(miss)p.x=5;
    step(s,79);
    assert.equal(e.state,'recover');assert.equal(p.hp<p.maxHp,!miss);
    assert.equal(s.drainEvents().filter(v=>v.type==='knockback'&&v.source===e.id).length,miss?0:1);
  }
});
test('a riveter burst resumes with the remaining barrels only',()=>{
  const {s,e}=dock('dockRiveter');
  step(s,32);assert.equal(e.burst,1);
  for(const sim of [s,transfer(s)]){
    sim.drainEvents();step(sim,28);
    const shots=sim.drainEvents().filter(v=>v.type==='shot'&&v.source===e.id);
    assert.deepEqual(shots.map(v=>v.muzzles![0].barrel),[1,0]);packets(sim);
  }
});
test('a welder shortens a disabled mount repair only after a complete uninterrupted weld',()=>{
  for(const blocked of [false,true]){
    const {s,e,boss,a,op}=dock('dockWelder');
    const at=gunBase(boss,0),finish=op.tick+250,hp=boss.hp;
    Object.assign(e,{x:at.x,z:at.z+4});Object.assign(a.parts[0],{hp:0,until:finish});
    step(s);assert.equal(e.dockPart,0);
    const next=transfer(s);
    if(blocked)next.obstacles=[{kind:'cover',id:221,x:at.x,z:at.z+2,w:3,d:.5,hp:Infinity}];
    step(next,76);
    const rig=next.expedition!.operation!.arsenal!;
    assert.equal(rig.parts[0].until,finish-(blocked?0:105));assert.equal(next.enemies[0].hp,hp);
    assert.equal(rig.parts[4].until,a.parts[4].until);
  }
});
test('wire state requires factory provenance and rejects a second bomb, forged repairs or a port portal',()=>{
  const {s,e}=dock('dockBomb');step(s);
  for(const change of [
    (v:any)=>v.expedition.operation.production.built=[],
    (v:any)=>v.enemies.find((q:any)=>q.id===e.id).dockPart=1,
    (v:any)=>v.enemies.find((q:any)=>q.id===e.id).stateTime=8,
    (v:any)=>v.portals.push({id:151,kind:'dockBomb',x:5,z:5,remaining:1}),
    (v:any)=>{v.enemies.push({...v.enemies[1],id:183});v.expedition.operation.production.built.push(183);},
  ]){
    const {snap,cp,context}=packets(s);
    change(snap.state);change(cp.simulation.core);
    assert.ok(!validSnapshot(snap,context));assert.ok(!validCheckpoint(cp,context));
  }
});
