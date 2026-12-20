import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign, type Rehearsal } from '../src/qa-eclipse-scenario';
import { emptyInput, type Input, type Point } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { plinthId, TABLE } from '../src/launch-table';
import { gunCenter, SIEGE } from '../src/siege-shape';
import { enemyHitTime, obstacleClearance } from '../src/tank-shape';
import { at, bearing, centerAt, chassisHeight, cylinder, duration, footPose, lane, safeGap, WALK } from '../src/walker-shape';
import { validSnapshot,validCheckpoint } from '../src/net/validation';
import { packets,transfer } from './campaign-packets';

const setup=(mode:Rehearsal='walk',mask=0)=>practiceCampaign('guardian',67,undefined,mask,mode).sim;
const state=(s:CoopSimulation)=>s.expedition!.operation!;
const siege=(s:CoopSimulation)=>state(s).siege!;
const walk=(s:CoopSimulation)=>siege(s).walk!;
const member=(s:CoopSimulation)=>s.members.get(-1)!;
const pilot=(s:CoopSimulation)=>member(s).tank;
const boss=(s:CoopSimulation)=>s.enemies.find(e=>e.kind==='citadel')!;
const hit=(s:CoopSimulation,p:Point,n=1e5)=>s.hurtEnemy(boss(s),n,p,'roma',-1,'roma',true);
const start=SIEGE.entry+duration.rise;
function until(s:CoopSimulation,t:number,input?:Partial<Input>){
  const commands=input?new Map([[-1,{...emptyInput(),...input}]]):new Map();
  for(let n=state(s).tick;n<t&&s.phase==='playing';n++){
    s.updateAll(1/60,commands);s.drainEvents();
  }
  assert.equal(state(s).tick,t);
}

test('a lethal volley cannot skip either transition and a broken battery stays broken for all eight sabotage masks',()=>{
  for(let mask=0;mask<8;mask++){
    const s=setup('ground',mask);
    until(s,343);
    const e=boss(s);
    hit(s,gunCenter(0),300);
    hit(s,e);hit(s,e);
    assert.equal(e.hp,e.maxHp*SIEGE.stop);
    assert.equal(walk(s).move,'rise');
    assert.equal(siege(s).units[0].hp,0);
    assert.equal(s.hazards.length+s.bullets.length,0);
    assert.ok(!siege(s).order&&!siege(s).bay&&!siege(s).drone);
    const copy=transfer(s);
    until(copy,343+duration.rise);
    hit(copy,boss(copy));hit(copy,boss(copy));
    assert.equal(boss(copy).hp,e.maxHp*WALK.critical);
    assert.equal(walk(copy).move,'shed');
    assert.ok(siege(copy).units.every(u=>!u.shield&&!u.recharge));
    until(copy,343+duration.rise+duration.shed+4);
    assert.equal(siege(copy).units[0].hp,0);
    assert.equal(state(copy).base!.down,mask);
    packets(copy);
  }
});

test('a planted foot crushes cargo, hits once, pushes away and carries the entire plinth through migration',()=>{
  const s=setup(),p=pilot(s);
  Object.assign(p,{x:11,z:-11});
  const before=s.obstacles.length;
  until(s,start+WALK.stomp-1);
  const w=walk(s);
  assert.equal(w.move,'stride');
  assert.ok(footPose(w,start+52,w.leg).y>4);
  assert.equal(footPose(w,start+WALK.stomp,w.leg).y,0);
  assert.equal(p.hp,p.maxHp);
  until(s,start+WALK.stomp);
  assert.equal(p.knockback?.source,boss(s).id);
  assert.ok(s.obstacles.length<before);
  const hp=p.hp;
  assert.ok(hp<p.maxHp);
  until(s,start+98);
  assert.equal(p.hp,hp);
  const copy=transfer(s);
  until(copy,start+140);until(s,start+140);
  assert.deepEqual(walk(s),walk(copy));
  const e=boss(copy);
  assert.ok(Math.hypot(e.x,e.z)>3);
  assert.deepEqual(centerAt(walk(copy),state(copy).tick),{x:e.x,z:e.z});
  assert.ok(copy.obstacles.filter(o=>o.id>=plinthId).every(o=>o.x===e.x&&o.z===e.z));
  assert.equal(pilot(copy).hp,hp);
  assert.equal(copy.walkable(e.x,e.z,.64),false);
  packets(copy);
});

test('shooting a loaded ram at the wall cancels a step, exposes the works and preserves the missing gun',()=>{
  const s=setup();
  member(s).shield=55;
  until(s,start+duration.stride+duration.low+5);
  const e=boss(s),w=walk(s);
  assert.ok(e.z>3);
  assert.equal(w.move,'stride');
  assert.ok(Math.abs(w.goal.x)>1);
  const q=cylinder(w),p=at(e,w.angle,16);
  const u=enemyHitTime(p,e,e,state(s))!;
  assert.ok(u>0&&u<.34);
  hit(s,q,51);
  assert.ok(w.stress>0&&w.stress<1);
  const copy=transfer(s);
  hit(copy,q,51);
  assert.equal(walk(copy).move,'fault');
  const lost=siege(copy).units[1];lost.hp=0;
  const hp=boss(copy).hp;
  hit(copy,at(e,Math.PI/4,10.8),36);
  assert.equal(boss(copy).hp,hp-72);
  until(copy,w.since+69);
  assert.ok(chassisHeight(walk(copy),state(copy).tick)<.2);
  const restored=transfer(copy);
  until(restored,w.since+5+duration.fault);
  assert.equal(walk(restored).move,'high');
  assert.equal(boss(restored).x,e.x);assert.equal(boss(restored).z,e.z);
  assert.equal(siege(restored).units[1].hp,0);
  assert.equal(restored.bullets.length,0);
  packets(restored);
});

test('blocked drivers and arena corners allow a sidestep, intact guns fire and both decks remain active',()=>{
  for(const [x,z] of [[0,11.45],[29,20],[-29,20],[29,-20],[-29,-20]]){
    const s=setup();
    Object.assign(pilot(s),{x,z});member(s).shield=50;
    until(s,start+147);
    assert.ok(Math.hypot(boss(s).x,boss(s).z)>2);
    assert.ok(s.bullets.some(b=>b.weapon==='citadel-shell'));
    until(s,start+duration.stride+100);
    assert.equal(walk(s).move,'low');
    const copy=transfer(s);
    until(copy,start+duration.stride*2+duration.low+62);
    assert.equal(walk(copy).move,'high');
    assert.ok(copy.obstacles.filter(o=>o.kind==='cover'&&o.id<plinthId).every(o=>obstacleClearance(boss(copy).x,boss(copy).z,o)>TABLE.radius));
    assert.ok(copy.walkable(x,z,.64));
    packets(copy);
  }
});

test('low rays end at cover, high beams fire twice with a safe interval and survive handover',()=>{
  const s=setup(),p=pilot(s);
  const a=bearing(boss(s),{x:9,z:18});
  assert.ok(lane(boss(s),a,s.obstacles).length<10);
  assert.ok(lane(boss(s),a).length>18);
  const t=start+duration.stride*2+duration.low;
  member(s).shield=50;
  until(s,t+60);
  member(s).shield=0;
  const w=walk(s);
  Object.assign(p,at(w.origin,w.angle,12));
  until(s,t+61);
  const hp=p.hp;
  assert.ok(hp<p.maxHp);
  const copy=transfer(s);
  until(copy,t+116);
  assert.equal(pilot(copy).hp,hp);
  Object.assign(pilot(copy),at(w.origin,w.angle+Math.PI/8,12));
  until(copy,t+117);
  assert.ok(pilot(copy).hp<hp);
  packets(copy);
});

test('a reachable gap for each driver, a reverse pulse and working silos even after losing all four turrets',()=>{
  const s=setup('emergency');
  const positions=[[0,19],[-29,20],[29,-20],[-20,-9]];
  for(let i=0;i<4;i++){
    const m=i?s.addMember(-1-i,'Игрок '+i,i):member(s);
    Object.assign(m.tank,{x:positions[i][0],z:positions[i][1]});
  }
  for(const u of siege(s).units)u.hp=0;
  const t=SIEGE.entry+duration.shed;
  until(s,t);
  const w=walk(s);
  assert.equal(w.gaps.length,4);
  assert.ok(!safeGap(w,pilot(s)));
  for(const [i,p] of s.targetPlayers().entries()){
    const d=Math.hypot(p.x,p.z),q=at(w.origin,w.gaps[i],d);
    assert.ok(safeGap(w,q));
    const travel=Math.hypot(q.x-p.x,q.z-p.z);
    assert.ok(travel<5);
    if(i===0)Object.assign(p,q);
  }
  const copy=transfer(s);
  until(copy,t+WALK.pulse+WALK.sweep);
  assert.equal(pilot(copy).hp,pilot(copy).maxHp);
  until(copy,t+duration.out+45);
  assert.ok(copy.hazards.some(h=>h.artillery?.style==='rocket'));
  until(copy,t+duration.out+duration.barrage+29);
  assert.equal(walk(copy).move,'back');
  assert.ok(!copy.bullets.some(b=>b.weapon==='citadel-shell'));
  packets(copy);
});

test('holding fire from the old safe distance loses. A lethal stomp ends the rehearsal as a defeat',()=>{
  const s=setup('emergency');
  for(let i=0;i<3000&&s.phase==='playing'&&!siege(s).done;i++){
    s.updateAll(1/60,new Map([[-1,{...emptyInput(),fire:true,aim:{x:0,z:0}}]]));s.drainEvents();
  }
  assert.ok(pilot(s).hp<=0&&!siege(s).done);
  const walkGame=setup();
  pilot(walkGame).hp=1;
  until(walkGame,start+WALK.stomp);
  assert.equal(walkGame.phase,'dying');
  assert.ok(!siege(walkGame).done&&!state(walkGame).issued);
  packets(walkGame);
});

test('overheating mid-stride returns the raised foot without finishing the interrupted strike',()=>{
  const s=setup();
  until(s,start+56);
  const w=walk(s),t=state(s).tick,foot=footPose(w,t,w.leg);
  assert.ok(foot.y>4);
  hit(s,boss(s));
  const copy=transfer(s);
  assert.equal(walk(copy).move,'shed');
  assert.deepEqual(footPose(walk(copy),t,w.leg),foot);
  until(copy,t+40);
  assert.equal(footPose(walk(copy),t+40,w.leg).y,0);
  assert.equal(pilot(copy).hp,pilot(copy).maxHp);
  const {snap,context}=packets(copy);
  snap.state.expedition!.operation!.siege!.walk!.landing!.feet[0].y=100;
  assert.equal(validSnapshot(snap,context),false);
});

test('zero cancels all live threats without a campaign victory, rewards or a second kill on transfer',()=>{
  const s=setup('emergency');
  until(s,SIEGE.entry+duration.shed+duration.out+62);
  assert.ok(s.hazards.length&&s.bullets.length);
  hit(s,boss(s));
  const stop=state(s).tick;
  const copy=transfer(s);
  until(copy,stop+110,{fire:true,aim:{x:0,z:0}});
  assert.equal(siege(copy).done,stop);
  assert.equal(boss(copy).hp,0);
  assert.equal(copy.breakTime+copy.bullets.length+copy.hazards.length+copy.deliveries.length,0);
  assert.ok(!state(copy).settled&&!state(copy).issued&&!copy.expedition!.won);
  packets(copy);
});

test('invalid moves, hit lists, phase changes and displaced colliders fail snapshot and checkpoint validation',()=>{
  const s=setup();
  until(s,start+110);
  const {snap,cp,context}=packets(s);
  for(const patch of [{move:'back'},{move:'toString'},{since:0},{cycle:201},{gaps:[1]},{hit:[-1,-1]},
      {origin:{x:5,z:0}},{goal:{x:0,z:49}},{leg:4},{stress:1},{halt:2},{stamp:{x:1,z:0}}]){
    const a=structuredClone(snap),b=structuredClone(cp);
    Object.assign(a.state.expedition!.operation!.siege!.walk!,patch);
    Object.assign(b.simulation.core.expedition!.operation!.siege!.walk!,patch);
    assert.equal(validSnapshot(a,context),false,JSON.stringify(patch));
    assert.equal(validCheckpoint(b,context),false,JSON.stringify(patch));
  }
  snap.state.obstacles.at(-1)!.x=0;
  snap.state.obstacles.at(-1)!.z=0;
  assert.equal(validSnapshot(snap,context),false);
  delete cp.simulation.core.expedition!.operation!.siege!.full;
  assert.equal(validCheckpoint(cp,context),false);
});
