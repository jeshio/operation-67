import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { type CoopSimulation } from '../src/coop';
import { type Point, emptyInput } from '../src/simulation';
import { CONFIG } from '../src/config';
import { tankStats } from '../src/modules';
import { type Role } from '../src/roles';
import { ClientPrediction } from '../src/net/prediction';
import { radiusOf } from '../src/boss-size';
import { localPoint } from '../src/ranged-shape';
import { enemyHitTime, panelHit } from '../src/tank-shape';
import { shells } from '../src/attack-capacity';
import { buildGunner } from '../src/ranged-model';
import { RangedWarning } from '../src/ranged-warning';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { cannon, coreOpen, gunWindow, isStroke, local, pullStage, VISE, wing } from '../src/vise-shape';
import { packets, transfer } from './campaign-packets';

const state=(s:CoopSimulation)=>s.expedition!.operation!;
function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function until(s:CoopSimulation,t:number){step(s,t-state(s).tick);}
function drive(s:CoopSimulation,id:number,x:number,z:number,n:number,dash=false){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map([[id,{...emptyInput(),x,z,dash:dash&&i===0}]]));
}
function setup(count=0,phase:1|2=1,charge=0,role:Role='assault',distance=8){
  const {sim:s,driver}=practiceCampaign(role,27);
  driver.shield=90;s.obstacles=[];s.spawnTimer=999;
  const op=state(s),v=op.vise!,p=driver.tank;
  Object.assign(p,{x:0,z:distance/2});
  const e=s.createEnemy('barrier',{x:0,z:-distance/2});
  e.attack=count;v.charge=charge;op.phase=phase;
  if(phase===2){e.hp=e.maxHp*.5;e.enraged=true;}
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  s.drainEvents();step(s);
  const g=op.ranged;
  assert.ok(isStroke(g));
  const hit=(q:Point,damage:number)=>s.hurtEnemy(e,damage,q,'roma',-1,'breaker',false);
  return {s,e,p,op,v,g,driver,hit};
}
test('all three Barriers grow and the second can crush the central freight in the port',()=>{
  for(const wave of [9,26,27,28,55]){
    const {sim:s}=practiceCampaign('assault',wave);
    assert.equal(!!state(s).vise,wave===9||wave===27||wave===55);
    assert.equal(radiusOf('barrier',true,wave),wave===9?2.9*.84:wave===27?2.9:wave===55?2.9*1.16:1.95);
    if(wave>=26&&wave<=28)assert.equal(s.obstacles.find(o=>o.id===500)!.kind,wave===27?'crate':'cover');
  }
  const {s,e,g}=setup();
  s.obstacles.push({id:500,kind:'crate',x:0,z:1,w:4,d:.8,hp:140});
  until(s,g.fire-VISE.pressLock);
  assert.equal(s.obstacles.length,0);assert.ok(e.z>-2);
  assert.equal(e.maxHp,3375);
  s.addMember(-2,'Лев',1);assert.equal(e.maxHp,5737.5);
});

test('every training class survives the opening combo, standing still and firing still loses',()=>{
  for(const role of ['assault','guardian','artillery','engineer','scout'] as const){
    const {sim:s,driver}=practiceCampaign(role,27);
    let shots=0,hits=0,blocks=0,afterCombo=0;
    for(let i=0;i<600&&driver.tank.hp;i++){
      const e=s.enemies.find(t=>t.kind==='barrier');
      const cmd=emptyInput();
      if(e&&role==='assault'){cmd.aim=e;cmd.fire=true;}
      s.updateAll(1/60,new Map([[driver.id,cmd]]));
      for(const a of s.drainEvents())if(a.weapon==='barrier'){
        if(a.type==='shot')shots++;
        if(a.type==='hit'&&a.target===driver.id&&++hits===5){
          assert.equal(shots,4);
          afterCombo=driver.tank.hp;
        }
        if(a.type==='shield')blocks++;
      }
      if(hits===5&&role!=='assault')break;
    }
    assert.ok(afterCombo>0&&afterCombo<driver.tank.maxHp,role);
    if(role==='assault'){
      assert.ok(blocks>0&&hits>5);
      assert.equal(driver.tank.hp,0);
    }
  }
});

test('the shield never steers a driver and even a Guardian can leave the locked lane without dashing',()=>{
  for(const phase of [1,2] as const){
    const {s,e,p,g,op}=setup(0,phase,0,'guardian');
    until(s,g.fire-VISE.pressLock);
    const a=g.angle;
    assert.ok(p.z-e.z>=VISE.standOff-1e-8);
    step(s,12); // React 0.2 s after the warning.
    drive(s,p.id,1,0,g.end-op.tick);
    assert.equal(g.angle,a);assert.deepEqual(g.press.hit,[]);assert.ok(p.x>5.2);
    const close=setup(0,phase);
    close.p.z=close.e.z+VISE.front;
    const before=[close.p.x,close.p.z,close.p.bodyAngle];
    until(close.s,close.g.fire-1);
    assert.deepEqual([close.p.x,close.p.z,close.p.bodyAngle],before);
    Object.assign(close.p,{x:4,z:close.e.z+1});
    until(close.s,close.g.end);
    assert.deepEqual(close.g.press.hit,[]);
  }
});

test('the pull is short, frontal, cover-blocked and stops before the clamp',()=>{
  for(const [x,z,wall] of [[0,8,0],[0,8,1],[0,-8,0],[-8,0,0],[8,0,0],[4,8,0],[0,13,0],[0,4,0]]){
    const {s,g,v,p,op}=setup(1);
    until(s,g.start+VISE.pull.windup);
    assert.equal(pullStage(g,op.tick,v),'active');
    Object.assign(p,localPoint(g.origin,g.angle,x,z));
    if(wall)s.obstacles.push({x:0,z:1,id:505,w:2,d:.8,kind:'cover',hp:Infinity});
    const body=p.bodyAngle;
    until(s,g.fire-VISE.pull.release);
    const at=local(g.origin,g.angle,p);
    assert.equal(p.bodyAngle,body);
    assert.ok(Math.abs(at.x-x)<1e-8);
    if(!wall&&!x&&z===8)assert.ok(z-at.z>1&&z-at.z<=1.11);
    else assert.ok(Math.abs(at.z-z)<1e-8);
    assert.equal(pullStage(g,op.tick,v),'off');
    until(s,g.fire);
    assert.deepEqual(local(g.origin,g.angle,p),at);
  }
});

test('the visible field follows the boss, clips at cover and goes dark with a broken drive',()=>{
  const {s,g,op,hit}=setup(1),warning=new RangedWarning();
  until(s,g.start+50);
  const {box}=wing(g,1,op.tick);
  s.obstacles.push({id:505,kind:'cover',x:0,z:3,w:8,d:1,hp:Infinity});
  warning.update(s,true);
  const field=warning.root.getObjectByName('vise-pull') as import('three').Mesh;
  assert.ok(field.visible);
  const positions=field.geometry.attributes.position;
  for(let i=0;i<positions.count;i++){
    const at=local(g.origin,g.angle,{x:positions.getX(i),z:positions.getZ(i)});
    assert.ok(at.z>0&&at.z<6.5&&Math.abs(at.x)<=at.z*Math.tan(VISE.pull.arc)+1e-5);
  }
  hit(localPoint(box,box.yaw,1.8,0),VISE.drive);
  warning.update(s);
  assert.ok(!field.visible);
});

test('a Guardian can reverse through the pull and clear both phases before the squeeze',()=>{
  for(const phase of [1,2] as const){
    const {s,g,op,p}=setup(1,phase,0,'guardian');
    until(s,g.start+VISE.pull.windup+6);
    drive(s,p.id,0,1,g.end-op.tick);
    assert.deepEqual(g.press.hit,[]);
    assert.ok(p.z>7);
  }
});

test('solid jaws stop driving and dashes, allow sliding out the ends and release a broken side',()=>{
  for(const sign of [-1,1]){
    const {s,g,p,v,op,hit}=setup(1);
    until(s,g.start+50);
    p.x=2.7*sign;
    p.z=g.origin.z+g.press.reach;
    drive(s,p.id,sign,0,13,true);
    assert.ok(sign*p.x>3.2&&sign*p.x<=3.28001);
    drive(s,p.id,sign,0,3);
    assert.ok(sign*p.x<=3.28001);
    const {box}=wing(g,sign,op.tick);
    hit(localPoint(box,box.yaw,sign*1.8,0),VISE.drive);
    assert.equal(v.arms[sign===1?1:0].hp,0);
    assert.equal(pullStage(g,op.tick,v),'off');
    drive(s,p.id,sign,0,13);
    assert.ok(sign*p.x>4.8);
  }
  const {s,g,p}=setup(1);
  until(s,g.start+48);
  p.x=3.28;p.z=g.origin.z+g.press.reach;
  drive(s,p.id,1,1,35);
  assert.ok(p.z>7&&p.x>3.28);
});

test('a close clamp leaves room to drive out through the inner end even at an angle',()=>{
  const {s,p,g,e,op}=setup(1);
  g.press.reach=VISE.minReach;
  until(s,g.start+48);
  e.angle=e.bodyAngle=g.angle=.73;
  Object.assign(p,localPoint(e,g.angle,0,g.press.reach));
  drive(s,p.id,-Math.sin(g.angle),-Math.cos(g.angle),g.end-op.tick);
  const at=local(e,g.angle,p);
  assert.ok(at.z>3.5&&at.z<4.1);
  assert.deepEqual(g.press.hit,[]);
});

test('a dash evades the impulse, a direct hit only interrupts controls for six ticks',()=>{
  for(const dodge of [false,true]){
    const {s,p,g,driver}=setup();
    until(s,g.fire-1);
    driver.shield=0;
    p.z=g.origin.z+VISE.front;
    drive(s,p.id,1,0,1,dodge);
    assert.deepEqual(g.press.hit,[p.id]);
    assert.equal(!!p.knockback,!dodge);
    assert.equal(p.hp===p.maxHp,dodge);
    drive(s,p.id,1,0,6);
    assert.ok(!p.knockback);
    const x=p.x;
    drive(s,p.id,1,0,1);
    assert.ok(p.x>x);
  }
});

test('prediction and host agree through the end of the pull and a dash into a jaw',()=>{
  const {s,g,driver,p}=setup(1);
  until(s,g.fire-VISE.pull.release-3);
  const client=new ClientPrediction();
  client.reconcile(s.state(),driver.id,0,0);
  for(let seq=1;seq<=16;seq++){
    const input={...emptyInput(),x:seq>=5?1:0,dash:seq===5};
    client.step({matchId:'vise',round:1,hostEpoch:1,playerId:p.id,controlEpoch:0,seq,input},seq*1000/60);
    s.updateAll(1/60,new Map([[p.id,input]]));
    assert.equal(client.member!.tank.z,p.z);
    assert.equal(client.member!.tank.x,p.x);
  }
});

test('both guns lead and keep the announced bearing if the target changes course',()=>{
  const {s,g,p,op}=setup();
  assert.equal(shells(g,g.start),4);
  for(let i=0;i<4;i++){
    const side=i%2?-g.first:g.first;
    const at=gunWindow(g,side,op.tick).next;
    until(s,at-VISE.gunLock-1);
    p.x+=.1;step(s);
    const aim=cannon(g,side);
    const mark=g.press.sights[aim.tip.barrel]!;
    assert.ok(mark.range>0);
    assert.ok(mark.x+Math.sin(aim.angle)*mark.range>p.x+1);
    p.x-=1.5;
    until(s,at);
    const ev=s.drainEvents().find(a=>a.type==='shot'&&a.source===g.source)!;
    const {bulletId,vx,vz,...tip}=ev.muzzles![0];
    const ray=cannon(g,side);
    assert.equal(ray.angle,aim.angle);
    assert.deepEqual(tip,ray.tip);
    assert.equal(g.press.sights[aim.tip.barrel],null);
    assert.ok(Math.abs(Math.atan2(vx,vz)-aim.angle)<1e-6);
    assert.equal(shells(g,at+1),3-i);
  }
});
test('both rounds intercept a crossing tank at short, middle and long range in either phase',()=>{
  for(const phase of [1,2] as const)for(const distance of [8,12,16])for(const sign of [-1,1]){
    const {s,g,op,p,driver}=setup(0,phase,0,'assault',distance);
    driver.shield=0;
    const second=gunWindow(g,-g.first,g.start).next;
    drive(s,p.id,sign,0,second-VISE.gunLock-op.tick);
    const mark=g.press.sights[0]!;
    const ray=cannon(g,-g.first);
    const travel=mark.range/VISE.speed;
    const expected=p.x+sign*tankStats(p,true).speed*((VISE.gunLock-1)/60+travel);
    assert.ok(Math.abs(mark.x+Math.sin(ray.angle)*mark.range-expected)<.01);
    assert.ok(Math.abs(mark.z+Math.cos(ray.angle)*mark.range-p.z)<.01);
    drive(s,p.id,sign,0,VISE.gunLock);
    const tip=cannon(g,-g.first).tip;
    assert.ok(Math.hypot(mark.x-tip.x,mark.z-tip.z)<.01);
    drive(s,p.id,sign,0,Math.ceil(travel*60));
    const hits=s.drainEvents().filter(a=>a.type==='hit'&&a.target===p.id&&a.weapon==='barrier');
    assert.equal(hits.length,2,[phase,distance,sign].join('/'));
  }
});
test('the predicted intercept stays inside the port when a driver reaches the edge',()=>{
  const {sim:s,driver}=practiceCampaign('assault',27),op=state(s);
  while(!op.ranged&&op.tick<220)step(s);
  const g=op.ranged;
  assert.ok(isStroke(g));
  const second=gunWindow(g,-g.first,g.start).next;
  drive(s,driver.id,Math.cos(g.angle),-Math.sin(g.angle),second-op.tick-VISE.gunLock);
  const mark=g.press.sights[0]!;
  const centerZ=mark.z+Math.cos(cannon(g,-g.first).angle)*mark.range;
  assert.ok(Math.abs(centerZ-(s.arenaBounds.halfDepth-CONFIG.player.radius))<.01);
});
test('a reversal after the second lock evades the pair without a dash, including after handoff',()=>{
  const {s,p,g,driver,op}=setup(0,1,0,'assault',12);
  driver.shield=0;
  const second=gunWindow(g,-g.first,g.start).next;
  drive(s,p.id,1,0,second-VISE.gunLock-op.tick);
  const copy=transfer(s);
  assert.deepEqual(state(copy).ranged,g);
  for(const sim of [s,copy]){
    drive(sim,p.id,-1,0,70);
    const tank=sim.members.get(p.id)!.tank;
    assert.equal(tank.hp,tank.maxHp);
  }
  assert.deepEqual(s.bullets,copy.bullets);
});
test('alternating bursts resume at the correct barrel after handoff, leaving discharge and recovery quiet',()=>{
  for(const phase of [1,2] as const)for(const count of [0,1]){
    const {s,g,op}=setup(count,phase);
    const shots=count?(phase===1?2:3):(phase===1?4:5);
    const first=gunWindow(g,g.first,g.start).next;
    assert.equal(shells(g,g.start),shots);
    until(s,first);
    assert.equal(shells(g,first+1),shots-1);
    const next=transfer(s);
    s.drainEvents();next.drainEvents();
    until(s,g.recover);until(next,g.recover);
    const fired=(sim:CoopSimulation)=>sim.drainEvents().filter(a=>a.source===g.source&&a.type==='shot')
      .map(a=>[a.tick,a.muzzles![0].barrel]);
    const events=fired(s);
    assert.deepEqual(fired(next),events);
    assert.deepEqual(state(next),op);
    assert.deepEqual(events.map(a=>a[1]),Array.from({length:shots-1},(_,i)=>(i+count)%2));
    assert.equal(shells(g,g.fire),0);
  }
  const {s,g}=setup(0,2,100);
  assert.equal(shells(g,g.start),0);
  until(s,g.recover);
  assert.ok(!s.drainEvents().some(a=>a.type==='shot'&&a.source===g.source));
});

test('breaking the clutch cancels the rest of a fast burst and releases its slots',()=>{
  const {s,e,g,v,op,hit}=setup(1,2);
  until(s,gunWindow(g,g.first,g.start).next+1);
  assert.equal(shells(g,op.tick,v),2);
  hit(localPoint(e,g.angle,0,3),VISE.clutch);
  assert.ok(coreOpen(g,op.tick));
  assert.equal(shells(g,op.tick,v),0);
  until(s,g.recover);
  assert.equal(s.drainEvents().filter(a=>a.source===g.source&&a.type==='shot').length,1);
});

test('an active shield stops even point-blank rounds, stores energy and discharges into a sector',()=>{
  const {s,e,p,g,v,op,hit}=setup();
  until(s,25);
  const hp=e.hp;
  assert.equal(enemyHitTime(p,e,e,op),panelHit(p,e,g,op.tick,v));
  p.z=e.z+VISE.front+.63;
  s.shoot(p,'roma',40,false,'roma',Math.PI);s.updateBullets(1/60);
  assert.equal(e.hp,hp);assert.ok(v.charge>0);
  hit(localPoint(e,0,0,VISE.front),260);
  assert.equal(v.charge,100);
  until(s,g.recover+1);
  const pulse=op.ranged;
  assert.ok(isStroke(pulse)&&pulse.press.action==='discharge');
  assert.equal(v.charge,0);
  until(s,pulse.fire);
  assert.deepEqual(pulse.press.hit,[p.id]);
  until(s,pulse.end);
  assert.ok(coreOpen(pulse,op.tick));
  const before=e.hp;
  hit(e,20);assert.equal(before-e.hp,40);
  packets(s);
});

test('shooting the marked end disables only that panel, a flank shot can destroy its cannon',()=>{
  const {s,g,e,v,op,hit}=setup();
  until(s,26);
  hit(localPoint(e,0,-3.91,VISE.front),VISE.drive);
  assert.equal(v.arms[0].hp,0);
  assert.equal(v.arms[0].repair,op.tick+VISE.repair);
  const blocked=(x:number)=>panelHit({x,z:8},{x,z:e.z},g,op.tick,v)!==undefined;
  assert.ok(!blocked(-2)&&blocked(2));
  hit(localPoint(e,0,-2.8,.2),VISE.gun);
  assert.equal(v.arms[0].gun,0);
  assert.equal(shells(g,op.tick,v),2);
  const hp=e.hp;hit(localPoint(e,0,0,-3),20);assert.equal(hp-e.hp,35);
  const next=transfer(s);
  until(s,g.end);until(next,g.end);
  assert.deepEqual(state(next),op);
  assert.deepEqual(s.drainEvents().filter(a=>a.type==='shot').map(a=>a.muzzles![0].barrel),[1,1]);
  until(s,v.arms[0].repair);
  assert.equal(v.arms[0].hp,VISE.drive);assert.equal(v.arms[0].gun,0);
});

test('the two jaws close once per driver, a clutch hit interrupts them and leaves the core exposed',()=>{
  for(const phase of [1,2] as const)for(const interrupt of [false,true]){
    const {s,g,e,p,op,hit,driver}=setup(1,phase);
    assert.equal(g.press.action,'clamp');until(s,g.fire-10);
    driver.shield=0;
    assert.equal(panelHit(p,e,g,op.tick,op.vise),undefined);
    if(phase===2)assert.ok(wing(g,-1,g.fire+8).x>-wing(g,1,g.fire+8).x);
    if(interrupt){
      hit(localPoint(e,0,0,3),VISE.clutch);
      assert.ok(g.press.jam==='drive'&&coreOpen(g,op.tick));
    }
    const next=transfer(s);
    until(s,g.end+1);until(next,g.end+1);
    assert.deepEqual(g.press.hit,interrupt?[]:[p.id]);
    assert.deepEqual(state(next),op);
    assert.deepEqual(next.bullets,s.bullets);
    assert.equal(s.drainEvents().filter(a=>a.type==='knockback').length,interrupt?0:1);
    packets(next);
  }
});

test('a solid wall jams the punch, blocks the pulse and stops the knockback',()=>{
  const {s,g,e,p,op}=setup();
  until(s,g.fire-1);
  p.z=e.z+8;
  s.obstacles.push({id:505,kind:'cover',x:0,z:e.z+5,w:11,d:1,hp:Infinity});
  until(s,g.fire+12);
  assert.equal(g.press.jam,'wall');assert.ok(coreOpen(g,op.tick));assert.deepEqual(g.press.hit,[]);
  assert.ok(!p.knockback);
  packets(s);
  const q=setup(0,1,100);
  q.s.obstacles=s.obstacles.map(o=>({...o,z:0}));
  until(q.s,q.g.fire);
  assert.deepEqual(q.g.press.hit,[]);
});

test('the host rejects forged components, angles, timing, duplicate hits and foreign vise state',()=>{
  const {s}=setup();step(s,26);
  for(const mutate of [
    (o:any)=>o.vise.charge=101,(o:any)=>o.vise.arms[1].gun=-1,(o:any)=>o.vise.arms.length=1,
    (o:any)=>o.ranged.press.aim[0]=Math.PI,(o:any)=>o.ranged.press.hit=[-1,-1],
    (o:any)=>o.ranged.press.sights[1].range=VISE.sight+1,(o:any)=>o.ranged.press.sights[1].x=100,
    (o:any)=>o.ranged.press.sights.reverse(),
    (o:any)=>o.ranged.press.sights=[],
    (o:any)=>o.ranged.press.action='sweep',(o:any)=>o.ranged.press.reach=11,
    (o:any)=>o.ranged.fire--,(o:any)=>delete o.ranged.press,
  ]){
    const {cp,snap,context}=packets(s);
    for(const q of [cp.simulation.core,snap.state])mutate(q.expedition!.operation);
    assert.ok(!validSnapshot(snap,context)&&!validCheckpoint(cp,context));
  }
  const other=practiceCampaign('assault',8).sim;
  const {snap,context}=packets(other);
  snap.state.expedition!.operation!.vise=state(s).vise;
  assert.ok(!validSnapshot(snap,context));
});
test('hydraulic geometry and warning batches remain finite through both phases and destruction',()=>{
  const model=buildGunner('barrier',2),marks=new RangedWarning();
  for(const [i,charge] of [[0,0],[1,0],[2,100]]){
    const {s,e,op,g}=setup(i,2,charge);
    for(const t of [g.start+1,g.fire-4,g.fire,g.end,g.recover-1]){
      until(s,t);model.update(e,op,false);marks.update(s);
      model.body.updateMatrixWorld(true);
      model.body.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
      if(t===g.fire-4)assert.ok(marks.marks.count>0);
    }
    model.update(e,op,true);
    model.update(e,op,false,.75);
  }
});
