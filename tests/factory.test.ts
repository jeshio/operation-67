import { arenaObstacles } from '../src/arenas';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { CoopSimulation } from '../src/coop';
import { hitHinge, steamHint } from '../src/factory';
import { bay, berths, capacity, exposed, FACTORY, FIREBOX, firebox, hinge, reserved, steamHitsShutter, valve, type Batch, type Steam } from '../src/factory-shape';
import { pack, unpack } from '../src/net/codec';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import type { Role } from '../src/roles';
import { emptyInput } from '../src/simulation';
import { groundFire } from '../src/skills';
import { enemyHitTime } from '../src/tank-shape';

const context={matchId:'factory',round:1,hostEpoch:1,battleMode:'coop' as const,
  players:[{id:-1,name:'Рома',role:'assault' as const,skin:0,present:true,connected:true,foreground:true}]};
function host(s:CoopSimulation){
  const h=new HostSimulation();h.context={matchId:context.matchId,round:1,hostEpoch:1};
  h.sim=s;h.tick=s.tick;return h;
}
function transfer(s:CoopSimulation){
  const h=host(s),snap=unpack(pack(h.snapshot())),cp=unpack(pack(h.checkpoint()));
  assert.ok(validSnapshot(snap,context),'snapshot '+s.wave+' / '+s.tick);
  assert.ok(validCheckpoint(cp,context),'checkpoint '+s.wave+' / '+s.tick);
  assert.deepEqual(cp.simulation.core.expedition?.operation,snap.state.expedition?.operation);
  const next=new HostSimulation();next.load({...context,hostEpoch:2,host:-1,checkpoint:cp,nonce:'next'});
  return next.sim;
}
function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function until(s:CoopSimulation,t:number){step(s,t-s.expedition!.operation!.tick);}
function setup(wave=15,second=false,role:Role='assault'){
  const {sim:s,driver}=practiceCampaign(role,wave);
  const op=s.expedition!.operation!,f=op.production!,p=driver.tank;
  s.spawnTimer=999;s.obstacles=[];driver.shield=0;
  Object.assign(p,{x:0,z:9});
  const e=s.createEnemy('factory',{x:0,z:0});
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  if(second){op.phase=2;e.hp=e.maxHp*.45;e.enraged=true;}
  s.drainEvents();step(s);
  return {s,driver,p,op,f,e,g:f.cycle as Batch};
}
test('one line, two staggered lines and the port crane publish exact delivery times and products',()=>{
  for(const [wave,phase] of [[15,1],[15,2],[30,1],[30,2]]){
    const {s,f,g,e}=setup(wave,phase===2),before=s.remainingToSpawn;
    assert.equal(g.kind,'batch');
    assert.deepEqual(g.lines.map(l=>l.product),wave===30?['dockWelder','dockBomb']:phase===2?['medic','light']:['medic']);
    assert.equal(g.lines[0].start-g.start,wave===30?45:0);
    if(g.lines[1])assert.equal(g.lines[1].start-g.lines[0].start,90);
    for(const [index,l] of g.lines.entries()){
      assert.equal(l.frames??FACTORY.build,wave===30?120:180);
      until(s,l.start+(l.frames??FACTORY.build)-1);assert.equal(f.built.length,index);assert.equal(l.result,'pending');
      assert.equal(s.remainingToSpawn,before-index);
      assert.equal(e.x,g.origin.x);assert.equal(e.z,g.origin.z);
      const next=transfer(s);step(next);step(s);
      assert.equal(l.result,'built');assert.equal(s.remainingToSpawn,before-index-1);
      const made=s.enemies.find(q=>q.id===f.built[index])!,spot=bay(g,l);
      if(wave===30)assert.ok(e.z>0);
      assert.equal(made.kind,l.product);assert.equal(made.x,spot.x);assert.equal(made.z,spot.z);
      assert.deepEqual(next.enemies,s.enemies);assert.equal(next.score,0);
      transfer(s);
    }
    assert.equal(g.recover-g.end,wave===30?36:90);
    until(s,g.recover);assert.equal(f.cycle,undefined);
    assert.equal(s.spawnIndex+s.remainingToSpawn,s.wavePlan.count);
  }
});
test('all direct-fire roles can stop an actual build, without spending health or awarding a kill',()=>{
  for(const role of ['assault','guardian','scout','engineer'] as const){
    const {s,p,driver,f,g,e}=setup(15,false,role);
    const joint=hinge(g,g.lines[0]),hp=e.hp,budget=s.remainingToSpawn;
    const impact=enemyHitTime(p,joint,e,s.expedition!.operation);
    assert.ok(impact!==undefined&&impact<1);
    if(p.kit)p.kit.flight={next:99,blocks:0,kills:0,beams:[]};
    for(let i=0;i<100&&f.stopped===0;i++){
      s.updateAll(1/60,new Map([[driver.id,{...emptyInput(),aim:joint,fire:true}]]));
    }
    assert.equal(f.stopped,1,role);assert.equal(g.lines[0].hits,2);
    assert.equal(s.score,100);assert.equal(s.remainingToSpawn,budget-1);assert.equal(s.kills,0);
    assert.equal(driver.charge,0);assert.equal(driver.kills,0);assert.equal(e.hp,hp);
    assert.ok(!s.lootBatch);assert.equal(s.pickups.length,0);
    assert.equal(hitHinge(s,joint,0),false);
    until(s,g.recover);assert.equal(f.built.length,0);assert.equal(s.score,100);
  }
});
test('a targeted artillery impact can break a hinge but a near miss and area splash cannot',()=>{
  const {s,p,f,g}=setup(15,false,'artillery');
  const l=g.lines[0],joint=hinge(g,l);
  for(const x of [joint.x-1.2,joint.x,joint.x]){
    p.cast={x,z:joint.z,damage:100,r:3,until:s.elapsed,from:{x:p.x,z:p.z,y:1}};
    groundFire(s,p);
    if(x!==joint.x)assert.equal(l.hits,0);
  }
  assert.equal(f.stopped,1);assert.equal(s.score,100);
});
test('a final tick projectile beats launch, even on either side of a host transfer',()=>{
  const {s,g,p}=setup();
  const l=g.lines[0],j=hinge(g,l),due=l.start+FACTORY.build;
  assert.ok(hitHinge(s,j,0));until(s,due-1);
  s.shoot(p,'roma',25,false,'roma',Math.PI);
  Object.assign(s.bullets[0],{x:j.x,z:j.z+1.1,vx:0,vz:-18});
  const next=transfer(s);
  for(const q of [s,next]){
    step(q);assert.equal(q.score,100);
    const restored=transfer(q);step(restored,50);
    const f=restored.expedition!.operation!.production!;
    assert.equal(f.stopped,1);assert.equal(f.built.length,0);
    assert.equal(restored.enemies.length,1);assert.equal(restored.score,100);
  }
});
test('a full field or a driver on the launch pad times out and returns the reserved slot',()=>{
  for(const full of [false,true]){
    const {s,g,p,f}=setup();
    const l=g.lines[0],before=s.remainingToSpawn;
    until(s,g.end-1);
    if(full)for(let i=1;i<s.pacing().maxActive;i++)
      s.portals.push({id:240+i,kind:'light',x:12,z:-10,remaining:1.5});
    else Object.assign(p,bay(g,l));
    step(s);assert.equal(l.result,'pending');
    step(s,15);assert.equal(exposed(l,s.tick),false);
    const next=transfer(s);step(next,45);
    const prod=next.expedition!.operation!.production!;
    assert.equal(prod.returned,1);assert.equal(reserved(prod),0);assert.equal(prod.built.length,0);
    assert.equal(next.remainingToSpawn,before);assert.equal(next.score,0);assert.equal(f.built.length,0);
    next.killEnemy(next.enemies[0]);
    next.portals=[];next.spawnTimer=0;step(next,500);
    assert.ok(next.remainingToSpawn<before);
  }
});
test('unbuilt hulls never block movement, death closes only unfinished slots and grants one loot batch',()=>{
  for(const launched of [false,true]){
    const {s,p,g,e,f}=setup(30,true),before=s.remainingToSpawn;
    const q=bay(g,g.lines[0]);
    Object.assign(p,{x:q.x,z:q.z+1});s.move(p,0,-1,.64);assert.ok(Math.abs(p.z-q.z)<1e-7);
    Object.assign(p,{x:0,z:9});
    const line=g.lines[Number(launched)];until(s,line.start+line.frames!-1);
    s.shoot(p,'roma',e.maxHp*2,false,'roma',Math.PI);
    Object.assign(s.bullets[0],{x:e.x,z:e.z+3.1,vx:0,vz:-20});
    step(s);assert.equal(f.closed,launched?1:2);assert.equal(f.built.length,Number(launched));
    assert.equal(f.cycle,undefined);assert.equal(s.remainingToSpawn,before-2);
    assert.equal(s.kills,1);assert.equal(s.score,1500);
    const next=transfer(s);next.remainingToSpawn=0;
    step(next);if(launched){assert.equal(next.breakTime,0);next.killEnemy(next.enemies[0]);step(next);}
    assert.equal(next.breakTime,0);step(next,274);
    assert.ok(next.breakTime>0);next.finishWave();
    assert.equal(next.deliveries.filter(d=>d.source==='boss').length,1);
    assert.equal(next.lootBatch!.id,s.lootBatch!.id);
  }
});
test('the boiler locks its bearing, emits individual rivets and resumes a volley exactly once on transfer',()=>{
  for(const second of [false,true]){
    const {s,p,op,driver}=setup(15,second);
    driver.shield=20;
    until(s,op.boiler!.next);
    const volley=op.boiler!.volley!;
    assert.ok(volley);
    const {at,angle}=volley;
    p.x=5;
    until(s,at);
    const first=s.bullets.filter(b=>b.owner==='enemy');
    assert.equal(first.length,1);
    assert.ok(Math.abs(first[0].vx-Math.sin(angle)*FIREBOX.speed)<1e-6);
    const next=transfer(s);
    for(const sim of [s,next]){
      sim.drainEvents();step(sim,2*FIREBOX.interval);
      const shots=sim.drainEvents().filter(q=>q.type==='shot'&&q.weapon==='factory');
      assert.equal(shots.length,second?2:1);
      assert.ok(!sim.expedition!.operation!.boiler!.volley);
      transfer(sim);
    }
    assert.deepEqual(s.bullets,next.bullets);
  }
});

test('a late hinge break interrupts the volley, returns a repair and doubles only firebox hits',()=>{
  const {s,g,e,op}=setup(),a=op.boiler!,l=g.lines[0];
  until(s,l.start+Math.ceil(FACTORY.build*FIREBOX.salvage));
  assert.ok(a.volley);
  const joint=hinge(g,l);
  assert.ok(hitHinge(s,joint,0));assert.ok(hitHinge(s,joint,0));
  assert.equal(a.volley,undefined);
  assert.equal(s.pickups.filter(p=>p.kind==='heal').length,1);
  assert.equal(a.hot,op.tick+FIREBOX.open);
  assert.equal(hitHinge(s,joint,0),false);
  const h=transfer(s),q=h.enemies.find(x=>x.id===e.id)!;
  const hp=q.hp;
  h.hurtEnemy(q,25,firebox(q),'roma',-1,'arc',false);
  assert.equal(hp-q.hp,50);
  h.hurtEnemy(q,25,{x:q.x,z:q.z-2},'roma',-1,'arc',false);
  assert.equal(hp-q.hp,75);
  until(h,a.hot);
  h.hurtEnemy(q,25,firebox(q),'roma',-1,'arc',false);
  assert.equal(hp-q.hp,100);
  assert.equal(h.expedition!.operation!.boiler!.shot,0);
  assert.equal(h.pickups.filter(p=>p.kind==='heal').length,1);
});

test('the shop medic can repair its own factory only during the first three actions',()=>{
  const {s,e,f,g,driver}=setup();
  driver.shield=60;
  until(s,g.end);e.hp-=200;
  const unit=s.enemies.find(q=>q.id===f.built[0])!;
  for(let i=0;i<4;i++){
    unit.cooldown=0;
    s.updateEnemy(unit,1/60);
  }
  assert.equal(e.hp,e.maxHp-200+3*24);
  transfer(s);
});

test('a folded rig advances through crates and the distant steam lane respects solid cover',()=>{
  for(const blocked of [false,true]){
    const {s,e,p,g,f}=setup();
    p.z=17;
    s.obstacles=[{kind:'crate',x:0,z:4.5,id:209,w:1,d:1,hp:55}];
    until(s,g.recover+FACTORY.travel-1);
    assert.ok(e.z>2.8&&!s.obstacles.length);
    if(blocked)s.obstacles.push({kind:'cover',id:201,x:0,z:10,w:12,d:1,hp:Infinity});
    step(s);
    const jet=f.cycle as Steam;
    assert.ok(jet.lance);
    const h=transfer(s),driver=h.targetPlayers()[0],hp=driver.hp;
    until(h,jet.end);
    assert.equal(driver.hp<hp,!blocked);
    assert.equal(h.expedition!.operation!.boiler!.hot,jet.recover);
    transfer(h);
  }
});

test('changing phase while moving cancels a locked shot before the next checkpoint',()=>{
  const {sim:s,driver}=practiceCampaign('assault',15);
  driver.shield=60;
  const op=s.expedition!.operation!;
  for(let i=0;i<800&&(op.production!.cycle||!op.boiler!.volley);i++)step(s);
  assert.ok(op.boiler!.volley&&!op.production!.cycle);
  const e=s.enemies.find(q=>q.kind==='factory')!;
  e.hp=e.maxHp*.48;
  step(s);
  assert.ok(op.changingUntil&&!op.boiler!.volley);
  const h=transfer(s);
  until(h,op.changingUntil);
  const next=h.expedition!.operation!;
  assert.equal(next.phase,2);
  assert.equal((next.production!.cycle as Batch).lines.length,2);
  transfer(h);
});

test('death cancels assembly and waits for the steam plant to collapse before granting the choice',()=>{
  const {s,e,op}=setup();
  until(s,op.boiler!.next);
  assert.ok(op.boiler!.volley);
  s.killEnemy(e);
  assert.ok(!op.boiler!.volley&&!op.production!.cycle&&op.wreck);
  assert.equal(s.remainingToSpawn,0);
  const h=transfer(s);
  step(h,Math.round(FIREBOX.choice*60)-1);assert.equal(h.breakTime,0);
  const restored=transfer(h);step(restored);
  assert.ok(restored.breakTime>0);
  assert.equal(restored.deliveries.filter(q=>q.source==='boss').length,1);
  transfer(restored);
});

test('the wire rejects forged pressure, launch time and gun heading',()=>{
  const {s,op}=setup();
  until(s,op.boiler!.next);
  for(const change of [(a:any)=>a.gun=8,(a:any)=>a.hot+=900,(a:any)=>a.volley.at++,(a:any)=>a.volley.angle+=1]){
    const h=host(s),snap=structuredClone(h.snapshot()),cp=structuredClone(h.checkpoint());
    change(snap.state.expedition!.operation!.boiler);change(cp.simulation.core.expedition!.operation!.boiler);
    assert.equal(validSnapshot(snap,context),false);
    assert.equal(validCheckpoint(cp,context),false);
  }
});

test('a steam cone respects cover, hits once across restores, and never restarts after the phase boundary',()=>{
  for(const blocked of [false,true]){
    const {s,g,f,p,e,op}=setup();
    hitHinge(s,hinge(g,g.lines[0]),0);hitHinge(s,hinge(g,g.lines[0]),0);
    until(s,g.recover+FACTORY.travel-1);
    if(blocked)s.obstacles=[{id:742,x:0,z:6,w:14,d:.45,hp:Infinity,kind:'cover'}];
    step(s);const jet=f.cycle as unknown as Steam;
    assert.equal(jet.kind,'steam');assert.ok(Math.hypot(valve(jet).x-e.x,valve(jet).z-e.z)>3);
    e.hp=e.maxHp*.45;
    until(s,jet.start+59);assert.equal(p.hp,100);step(s);
    assert.equal(jet.hit.length,blocked?0:1);assert.equal(p.hp<100,!blocked);
    const next=transfer(s);until(next,jet.recover);
    assert.equal(next.targetPlayers()[0].hp,p.hp);assert.ok(next.expedition!.operation!.changingUntil);
    assert.equal(op.phase,1);
  }
});
test('the real port approaches can fit both products with no changes to walls or water',()=>{
  const {sim:s}=practiceCampaign('assault',30);step(s,96);
  const g=s.expedition!.operation!.production!.cycle as Batch;
  assert.ok(berths.some(p=>Math.hypot(p.x-g.origin.x,p.z-g.origin.z)<.4));
  for(const l of g.lines){
    until(s,l.start+l.frames!);assert.equal(l.result,'built');
    const p=bay(g,l);assert.ok(s.walkable(p.x,p.z,.75));
  }
});
test('invalid production identities, duplicated rewards, shortened builds and extra lines are rejected',()=>{
  const {s}=setup(30);step(s,84);
  for(const alter of [
    (f:any)=>f.built=[2,2],(f:any)=>f.closed=1,(f:any)=>f.stopped=77,(f:any)=>f.cycle.source++,
    (f:any)=>f.cycle.lines.push(f.cycle.lines[0]),(f:any)=>f.cycle.lines[0].hits=2,
    (f:any)=>f.cycle.lines[1].product='factory',(f:any)=>f.cycle.lines[0].start++,
    (f:any)=>f.cycle.lines[0].result='built',(f:any)=>f.cycle.recover++,
  ]){
    const h=host(s),a=structuredClone(h.snapshot()),b=structuredClone(h.checkpoint());
    alter(a.state.expedition!.operation!.production);alter(b.simulation.core.expedition!.operation!.production);
    assert.equal(validSnapshot(a,context),false);assert.equal(validCheckpoint(b,context),false);
  }
});
test('the port holds production at six live reinforcements in solo and stops after twelve launches',()=>{
  const {s,g,f,driver}=setup(30,true);
  driver.shield=90;
  until(s,g.end);assert.equal(f.built.length,2);
  const deployed=()=>s.enemies.filter(e=>f.built.includes(e.id));
  for(let i=0;i<2300&&(deployed().length<6||f.cycle);i++){
    step(s);
    assert.ok(deployed().length<=6);
    assert.ok(deployed().filter(e=>e.kind==='dockBomb').length<=1);
  }
  assert.equal(deployed().length,6);assert.equal(reserved(f),0);transfer(s);
  for(const q of deployed())s.killEnemy(q);
  for(let i=0;i<3000&&(f.built.length<12||f.cycle);i++)step(s);
  assert.equal(f.built.length,12);assert.equal(reserved(f),0);
  for(const e of [...s.enemies])if(f.built.includes(e.id))s.killEnemy(e);
  step(s,350);assert.equal(f.cycle,undefined);transfer(s);
});
test('when the two lines compete for one remaining launch there is no phantom target or score',()=>{
  const {s,g,op,f,e}=setup();
  until(s,g.end);
  s.killEnemy(s.enemies.find(q=>q.id===f.built[0])!);
  op.phase=2;e.hp=e.maxHp*.45;e.enraged=true;
  s.members.get(-1)!.shield=90;
  // Complete actual paired batches until just one launch is left.
  for(let i=0;i<2400&&f.built.length<capacity(1,1)-1;i++){
    step(s);
    for(const q of [...s.enemies])if(f.built.includes(q.id))s.killEnemy(q);
  }
  assert.equal(f.built.length,capacity(1,1)-1);
  const before=s.remainingToSpawn,score=s.score;
  for(let i=0;i<900&&!reserved(f);i++)step(s);
  const next=f.cycle as Batch;
  assert.equal(reserved(f),2);
  until(s,next.lines[0].start+FACTORY.build);
  assert.deepEqual(next.lines.map(l=>l.result),['built','returned']);
  assert.equal(hitHinge(s,hinge(next,next.lines[1]),0),false);
  assert.equal(f.returned,1);assert.equal(s.remainingToSpawn,before-1);
  assert.equal(s.score,score);transfer(s);
});

test('a port batch waits for both free positions and protects them against escort spawns',()=>{
  const {sim:s}=practiceCampaign('assault',30);
  const op=s.expedition!.operation!,f=op.production!;
  s.obstacles=[];s.spawnIndex=1;s.remainingToSpawn--;
  const e=s.createEnemy('factory',{x:0,z:0});
  s.enemies=[e];
  for(let i=0;i<s.pacing().maxActive-2;i++)s.portals.push({id:230+i,kind:'light',x:13,z:-11,remaining:1});
  step(s);assert.equal(e.attack,0);assert.equal(f.batches,0);
  s.portals.pop();op.firstDone=true;op.escortsAt=0;s.spawnTimer=0;
  step(s);assert.equal(f.batches,1);assert.equal(reserved(f),2);
  assert.equal(s.spawnIndex,1);
});

test('the Boiler releases only a directly struck shutter after the last damaging tick, including host transfer',()=>{
  for(const shielded of [false,true]){
    const {s,g,f,p,e}=setup();
    hitHinge(s,hinge(g,g.lines[0]),0);hitHinge(s,hinge(g,g.lines[0]),0);
    until(s,g.recover+FACTORY.travel-1);
    Object.assign(e,{x:0,z:0});
    Object.assign(p,{x:3.85,z:9});
    const gates=arenaObstacles(2).filter(o=>o.id>=3000);
    s.obstacles=gates.slice();
    if(shielded)s.obstacles.push({id:204,x:3,z:5.9,w:6,d:.45,hp:Infinity,kind:'cover'});
    step(s);
    const jet=f.cycle as Steam;
    assert.equal(jet.kind,'steam');
    assert.equal(steamHitsShutter(jet,gates[1]),!shielded);
    assert.equal(steamHint(s,jet,p),shielded?'ЗА УКРЫТИЕМ':'ВОРОТА ДЕРЖАТ');
    assert.equal(steamHint(s,jet,{x:3.6,z:4}),'ВЫЙДИ ИЗ ПАРА');
    until(s,jet.end-1);
    assert.equal(p.hp,100);
    assert(s.obstacles.includes(gates[1]));
    s.drainEvents();
    const restored=transfer(s);
    for(const sim of [s,restored]){
      step(sim);
      assert.equal(sim.targetPlayers()[0].hp,100);
      assert.equal(sim.obstacles.some(o=>o.id===3001),shielded);
      assert(sim.obstacles.some(o=>o.id===3000));
      assert.deepEqual(sim.life!.opened,shielded?[]:[3001]);
      assert.equal(sim.drainEvents().filter(e=>e.owner==='gate').length,shielded?0:1);
      transfer(sim);
    }
  }
});
