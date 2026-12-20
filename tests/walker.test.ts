import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign, type Rehearsal } from '../src/qa-eclipse-scenario';
import { emptyInput, type Input, type Point } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { plinthId, TABLE } from '../src/launch-table';
import { gunCenter, SIEGE } from '../src/siege-shape';
import { enemyHitTime, obstacleClearance } from '../src/tank-shape';
import { at, beamClock, bearing, centerAt, chassisHeight, cylinder, duration, footPose, lane, pulseLight, pulsePass, safeGap, shotPose, WALK } from '../src/walker-shape';
import { tankStats } from '../src/modules';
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

test('the skirt scales direct and central hits, but a fault and an overheated reactor bypass it',()=>{
  for(const [mode,percent] of [['ground',70],['walk',55],['emergency',35]] as const){
    const s=setup(mode),e=boss(s);
    member(s).shield=55;
    until(s,SIEGE.entry+(mode==='ground'?0:mode==='walk'?duration.rise:duration.shed));
    function check(p:Point,value:number,kind:string){
      const hp=e.hp;
      hit(s,p,100);
      assert.equal(hp-e.hp,value);
      const event=s.drainEvents().find(a=>a.type==='hit'&&a.target===e.id)!;
      assert.equal(event.siegeHit,kind);
      assert.ok(Math.abs(event.damage!-value)<1e-6);
    }
    check(e,percent,'plate');
    check(at(e,.38,10.8),percent,'plate');
    if(mode==='walk'){
      check(cylinder(walk(s)),100,'breach');
      check(e,200,'breach');
    }
    if(mode==='emergency'){
      until(s,SIEGE.entry+duration.shed+duration.out+127);
      check(e,150,'breach');
    }
    packets(s);
  }
});

test('each real transition repairs up to 25 once per survivor, without revives or replay on transfer',()=>{
  let s=setup('ground',7);
  for(const id of [-2,-3,-4])s.assignRole(s.addMember(id,'Танк '+(-id),-id-1),'assault');
  until(s,SIEGE.entry);
  const hp=()=>[...s.members.values()].map(m=>m.tank.hp);
  pilot(s).hp=30;
  s.members.get(-2)!.tank.hp=91;
  const fallen=s.members.get(-3)!.tank;
  Object.assign(fallen,{x:0,z:-19});
  s.damageTank(fallen,1000,boss(s).id,'citadel');
  hit(s,boss(s));hit(s,boss(s));
  assert.deepEqual(hp(),[55,100,0,100]);
  assert.deepEqual(s.drainEvents().filter(e=>e.type==='zoneRepair').map(e=>[e.target,e.amount]),[[-1,25],[-2,9]]);
  s=transfer(s);
  until(s,start);
  assert.deepEqual(hp(),[55,100,0,100]);
  hit(s,boss(s));hit(s,boss(s));
  assert.deepEqual(hp(),[80,100,0,100]);
  s=transfer(s);
  until(s,start+duration.shed);
  hit(s,boss(s));
  assert.deepEqual(hp(),[80,100,0,100]);
  assert.ok(siege(s).done);
});

test('repeat salvos close from the sides, and laser rotations stay fixed if a coil trips mid-pass',()=>{
  const s=setup('emergency');
  member(s).shield=55;
  const t=SIEGE.entry+duration.shed+duration.out;
  until(s,t);
  assert.equal(shotPose(walk(s),0,0,0).angle,0);
  until(s,t+duration.barrage+duration.back+31);
  const w=walk(transfer(s));
  assert.equal(w.move,'barrage');
  assert.deepEqual([0,1,2].map(i=>shotPose(w,0,0,i).angle),[-.29,.29,0]);
  const low={...w,move:'low' as const,cycle:6};
  const before=beamClock(low,w.since+70);
  low.grid.coils[0]={until:0,trip:w.since+70,bank:0};
  assert.deepEqual(beamClock(low,w.since+70),before);
  const next={...low,since:w.since+400,cycle:10};
  assert.ok(Math.abs(beamClock(next,next.since).sweep)<Math.abs(before.sweep));
  assert.equal(beamClock({...low,move:'high',cycle:8},low.since+117).shift,-Math.PI/12);
});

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
    const q=at(w.origin,w.gaps[i],w.entryRadii![i]);
    assert.ok(safeGap(w,q));
    const travel=Math.hypot(q.x-p.x,q.z-p.z);
    assert.ok(travel>=6-1e-6&&travel<=9+1e-6);
    assert.ok(travel<tankStats(p,true).speed*(WALK.pulse/60-.27));
    assert.ok(s.walkable(q.x,q.z,.64)&&s.canDrive(p,q,.64));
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

test('each class can drive to the marked entry without a dash after 20 ticks of reaction time',()=>{
  for(const role of ['guardian','artillery','assault','engineer','scout'] as const){
    for(const [x,z] of [[0,19],[37,18],[11,2],[14,12],[-2,-11],[-30,20]]){
      const {sim:s,driver}=practiceCampaign(role,67,undefined,0,'emergency');
      const p=driver.tank;
      Object.assign(p,{x,z});
      const t=SIEGE.entry+duration.shed;
      until(s,t+20);
      const w=walk(s),angle=w.gaps[0],q=at(w.origin,angle,w.entryRadii![0]);
      assert.equal(w.move,'out');
      assert.ok(!safeGap(w,p));
      if(!x)assert.ok(Math.hypot(q.x-x,q.z-z)>=6);
      while(state(s).tick<t+WALK.pulse){
        const dx=q.x-p.x,dz=q.z-p.z,d=Math.max(.16,Math.hypot(dx,dz));
        until(s,state(s).tick+1,{x:dx/d,z:dz/d});
      }
      assert.ok(safeGap(w,p),role+' from '+x+','+z);
      assert.equal(w.gaps[0],angle);
      until(s,t+WALK.pulse+WALK.sweep);
      assert.equal(p.hp,p.maxHp);
      assert.deepEqual(w.hit,[]);
    }
  }
});

test('a barrage preserves the previous corridor across transfer, then moves the return lane',()=>{
  const s=setup('emergency'),t=SIEGE.entry+duration.shed;
  member(s).shield=30;
  until(s,t);
  const w=walk(s);
  const {snap,context}=packets(s);
  snap.state.expedition!.operation!.siege!.walk!.entryRadii=[99];
  assert.equal(validSnapshot(snap,context),false);
  until(s,t+duration.out+39);
  assert.deepEqual(walk(s).lastGaps,w.gaps);
  const copy=transfer(s),back=t+duration.out+duration.barrage;
  until(copy,back);until(s,back);
  assert.deepEqual(walk(copy),walk(s));
  assert.ok(Math.abs(walk(s).gaps[0]-w.gaps[0])>.5);
  assert.ok(!pilot(s).knockback);
  const {cp}=packets(copy);
  cp.simulation.core.expedition!.operation!.siege!.walk!.lastGaps=[0];
  assert.equal(validCheckpoint(cp,context),false);
});

test('the front shakes locally, hits once and pushes along its travel, with a final reactor flash',()=>{
  for(const incoming of [false,true]){
    const s=setup('emergency'),t=SIEGE.entry+duration.shed+(incoming?duration.out+duration.barrage:0);
    member(s).shield=30;
    until(s,t+WALK.pulse-1);
    member(s).shield=0;
    const w=walk(s),p=pilot(s);
    assert.equal(pulsePass(w,state(s).tick,p),0);
    assert.equal(pulseLight(w,t+WALK.pulse+(incoming?WALK.sweep:0)),1);
    const last=t+WALK.pulse+WALK.sweep;
    while(!w.hit.length&&state(s).tick<last)until(s,state(s).tick+1);
    assert.ok(pulsePass(w,state(s).tick,p)>.85);
    assert.equal(p.knockback!.source,boss(s).id);
    assert.ok(incoming?p.knockback!.z<0:p.knockback!.z>0);
    const hp=p.hp;
    assert.ok(hp<p.maxHp);
    const copy=transfer(s);
    until(copy,last);
    assert.equal(pilot(copy).hp,hp);
    assert.deepEqual(walk(copy).hit,[-1]);
    assert.equal(pulseLight(w,last+27),0);
  }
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
