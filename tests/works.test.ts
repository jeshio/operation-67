import test from 'node:test';
import assert from 'node:assert/strict';
import { MILL } from '../src/foundry-shape';
import { ticks, wreckTiming } from '../src/operation';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput, type Input, type Point } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { pack, unpack } from '../src/net/codec';
import { HostSimulation } from '../src/net/host';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { boiler, generator, hot, mill, panel, spans, trialCart, WORKS } from '../src/works-shape';
import { groundFire } from '../src/skills';
import { bay, hinge, reserved, type Batch } from '../src/factory-shape';
import { hitHinge } from '../src/factory';
import { presentFriendlyBullet } from '../src/combat-view';

const context={matchId:'works',round:1,hostEpoch:1,battleMode:'coop' as const,
  players:[{id:-1,name:'Рома',role:'assault' as const,skin:0,present:true,connected:true,foreground:true}]};
function packets(s:CoopSimulation){
  const h=new HostSimulation();
  h.context={matchId:'works',round:1,hostEpoch:1};h.sim=s;h.tick=s.tick;
  return {snap:unpack(pack(h.snapshot())),cp:unpack(pack(h.checkpoint()))};
}
function transfer(s:CoopSimulation){
  const {snap,cp}=packets(s),label=s.wave+' / '+op(s).tick;
  assert.ok(validSnapshot(snap,context),'snapshot '+label);
  assert.ok(validCheckpoint(cp,context),'checkpoint '+label);
  const h=new HostSimulation();
  h.load({...context,hostEpoch:2,host:-1,nonce:'transfer',checkpoint:cp});
  assert.deepEqual(op(h.sim),snap.state.expedition!.operation);
  return h.sim;
}
function step(s:CoopSimulation,n=1,input:Partial<Input>={}){
  const commands=new Map([[-1,{...emptyInput(),...input}]]);
  for(let j=0;j<n;j++)s.updateAll(1/60,commands);
}
const op=(s:CoopSimulation)=>s.expedition!.operation!;
const w=(s:CoopSimulation)=>op(s).works!;
const driver=(s:CoopSimulation)=>s.members.get(-1)!.tank;
function setup(wave:number){
  const {sim:s,driver:d}=practiceCampaign('assault',wave);
  s.spawnTimer=999;d.shield=0;
  return s;
}
function machine(s:CoopSimulation,place:Point){
  const e=s.createEnemy(s.wavePlan.bosses[0],place);
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  e.hp=e.maxHp*.49;e.enraged=true;op(s).phase=2;
  return e;
}
function production(){
  const s=setup(40),p=driver(s);
  Object.assign(p,{x:1.65,z:.2});const e=machine(s,mill);step(s);
  const g=op(s).production!.cycle as Batch;
  return {s,p,e,g};
}
function artillery(s:CoopSimulation,p:Point){
  const t=driver(s);t.role='artillery';
  t.cast={...p,damage:25,r:2,until:s.elapsed,from:{x:t.x,z:t.z,y:1}};
  groundFire(s,t);t.role='assault';
}
test('belts assist only the matching heading and both approaches lead to the capture node',()=>{
  for(const wave of [31,32,37]){
    const s=setup(wave),p=driver(s);
    if(wave>31){assert.equal(s.capture!.z,1.5);assert.equal(s.capture!.x,0);}
    const go=(z:number,dz:number)=>{
      Object.assign(p,{x:1.65,z});step(s,1,{z:dz});
      return Math.abs(p.z-z);
    };
    assert.ok(Math.abs(go(-1,1)/go(-1,-1)-1.38)<.001);
    assert.equal(go(5,-1)>go(5,1),wave>31);
    transfer(s);
  }
});
test('a panel needs an uninterrupted hold, persists after leaving and reverses or stops the training load',()=>{
  for(const wave of [33,38]){
    const s=setup(wave);
    Object.assign(driver(s),panel);step(s,30);driver(s).x=0;step(s);
    assert.equal(w(s).held,0);Object.assign(driver(s),panel);step(s,44);
    const q=transfer(s);step(q);assert.equal(w(q).switched,op(q).tick);
    const z=trialCart(wave,op(q),0)!.z;
    driver(q).x=0;step(q,60);
    const after=trialCart(wave,op(q),0)!.z;
    if(wave===33)assert.ok(after<z);else assert.equal(after,z);
    assert.equal(q.score,0);transfer(q);
  }
});
test('the tutorial beam opens its span harmlessly on tick 216 and leaves both supports for the saw',()=>{
  const s=setup(34);
  Object.assign(driver(s),{x:0,z:-4.5});
  step(s,215);assert.deepEqual(w(s).spans,[0,0,216]);
  const q=transfer(s),hp=driver(q).hp;
  assert.ok(!q.walkable(0,-5.65,.64));step(q);
  assert.equal(driver(q).hp,hp);assert.ok(q.walkable(0,-5.65,.64));
  q.finishWave();q.advanceBreak(q.breakTime);
  assert.equal(q.wave,35);assert.deepEqual(w(q).spans,[0,0,-1]);transfer(q);
});
test('demolition opens a full-width northern aisle and the saw attacks a driver in the old pocket',()=>{
  const s=setup(34);
  const aisle=()=>s.canDrive({x:-5,z:-11},{x:4,z:-11},1.65);
  assert.ok(!aisle());
  s.finishWave();s.advanceBreak(s.breakTime);
  assert.equal(s.wave,35);
  assert.ok(aisle());
  for(const [x,z] of [[-5.5,-9],[-5,-10],[-4.5,-12.8]]){
    const {sim,driver:d}=practiceCampaign('assault',35);
    Object.assign(d.tank,{x,z});d.shield=0;
    for(let n=0;n<600&&d.tank.hp===100;n++){
      step(sim);
      if(sim.enemies.length)sim.spawnTimer=999;
    }
    assert.ok(sim.drainEvents().some(e=>e.type==='hit'&&e.weapon==='saw'&&e.target===d.id));
    transfer(sim);
  }
});

test('saw III runs through blind freight, keeps its combo on handover and leaves the lane open',()=>{
  const s=setup(35),p=driver(s),e=s.createEnemy('saw',{x:-4.8,z:-12});
  Object.assign(p,{x:-4.8,z:9});s.members.get(-1)!.shield=40;
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  const box=(id:number)=>s.obstacles.find(o=>o.id===id);
  assert.equal(box(300)?.kind,'crate');assert.equal(box(302)?.kind,'crate');
  assert.equal(s.lineOfSight(e,p),false);
  step(s,50);
  assert.ok(Math.abs(e.z+6)<1e-6);
  assert.equal(s.lineOfSight(e,p),false);
  assert.equal(box(300),undefined);
  assert.ok(s.drainEvents().some(v=>v.type==='crate'&&v.weapon==='saw'&&v.target===300));
  for(let n=0;n<100&&!op(s).melee;n++)step(s);
  assert.equal(w(s).lastSaw,'chain');
  const q=transfer(s);
  const {snap,cp}=packets(s);
  snap.state.expedition!.operation!.works!.lastSaw='circle';
  cp.simulation.core.expedition!.operation!.works!.lastSaw='circle';
  assert.equal(validSnapshot(snap,context),false);
  assert.equal(validCheckpoint(cp,context),false);
  for(const sim of [s,q]){
    const modes=[];
    for(let n=0;n<700;n++){
      const {tick,melee}=op(sim);
      if(melee?.kind==='saw'&&melee.start===tick)modes.push(melee.mill.mode);
      step(sim);
    }
    assert.deepEqual(modes.slice(0,4),['chain','rush','cut','circle']);
    assert.equal(modes[4],'rush');
  }
  assert.equal(box(302),undefined);
  assert.equal(box(305)?.kind,'crate');
  s.killEnemy(e);s.finishWave();s.advanceBreak(s.breakTime);
  assert.equal(s.wave,36);
  assert.equal(box(300),undefined);assert.equal(box(302),undefined);
  assert.equal(box(305)?.kind,'cover');assert.equal(box(305)?.hp,Infinity);
  assert.equal(w(s).lastSaw,undefined);transfer(s);
});

test('saw III keeps chasing a turning driver through cover without looping a single move',()=>{
  const {sim:s,driver:d}=practiceCampaign('assault',35);
  d.shield=40;
  for(let n=0;n<180&&!s.enemies.length;n++)step(s);
  const e=s.enemies[0];assert.equal(e.kind,'saw');s.spawnTimer=999;
  const modes=new Set<string>();
  let blind=0,stuck=0;
  for(let n=0;n<1800;n++){
    const a=13*Math.PI/8+Math.floor(n/150)*Math.PI/2;
    const {x,z}=e;
    step(s,1,{x:Math.sin(a),z:Math.cos(a)});
    const {tick,melee}=op(s);
    if(melee?.kind==='saw'&&melee.start===tick)modes.add(melee.mill.mode);
    if(e.state==='move'&&!s.lineOfSight(e,d.tank))blind++;
    stuck=e.state==='move'&&Math.hypot(e.x-x,e.z-z)<.05?stuck+1:0;
    assert.ok(stuck<15);
  }
  assert.ok(blind>30);
  assert.ok(modes.has('intercept')&&modes.has('rush')&&modes.has('cut')&&modes.has('chain'));
  assert.ok(s.drainEvents().some(v=>v.type==='crate'&&v.weapon==='saw'&&v.target===302));
});

test('second-phase saw finds another attack angle when the long boom pins a driver at the boundary',()=>{
  for(const x of [-5,13,17]){
    const s=setup(35),e=machine(s,{x:-2.75,z:11.84});
    e.attack=1;Object.assign(driver(s),{x,z:-13});s.members.get(-1)!.shield=40;
    let chasing=0,attacks=0;
    for(let n=0;n<1300;n++){
      step(s);
      const {tick,melee}=op(s);
      if(melee?.start===tick)attacks++;
      chasing=e.state==='move'&&!melee?chasing+1:0;
      assert.ok(chasing<180,'no attack after three seconds at x='+x);
    }
    assert.ok(attacks>=6);
  }
});

test('each real disc cuts one support, warns for 96 ticks and jams once across a return-sweep handover',()=>{
  for(const side of [1,-1]){
    const s=setup(35),i=side===1?0:1,p=driver(s);
    Object.assign(p,{x:side*9.48,z:spans[i].z});
    const saw=machine(s,{x:6.2*side,z:spans[i].z});
    step(s);const lock=op(s).melee!.lock;
    step(s,lock-op(s).tick);
    const dodge={x:side,z:-side};
    for(let n=lock;n<160&&!w(s).spans[i]&&s.phase==='playing';n++)step(s,1,dodge);
    const due=w(s).spans[i];
    assert.equal(due,op(s).tick+96);assert.ok(op(s).melee!.repeat);
    step(s,lock+70-op(s).tick,dodge);
    step(s,due-op(s).tick-1);
    assert.ok(op(s).melee);assert.equal(w(s).spans[i],due);
    assert.equal(s.walkable(12*side,spans[i].z,.64),false);
    const q=transfer(s);
    for(const game of [s,q]){
      step(game);assert.equal(w(game).spans[i],-1);
      assert.equal(w(game).jamUntil,due+120);assert.equal(op(game).melee,undefined);
      assert.equal(driver(game).hp,100);assert.ok(game.walkable(12*side,spans[i].z,.64));
      assert.equal(game.enemies[0].state,'recover');
      assert.equal(game.drainEvents().filter(e=>e.weapon==='beam-down').length,1);
      step(game,119);assert.equal(game.enemies[0].x,saw.x);
      assert.equal(game.drainEvents().filter(e=>e.weapon==='beam-down').length,0);
    }
    assert.deepEqual(q.enemies,s.enemies);transfer(q);
    q.killEnemy(q.enemies[0]);q.finishWave();
    const loot=q.deliveries.find(d=>d.source==='boss')!;
    assert.ok(q.walkable(loot.x,loot.z,.64));
    assert.ok(q.canDrive(driver(q),loot,.64)||q.findPath(driver(q),loot).length);
    q.advanceBreak(q.breakTime);
    assert.equal(q.wave,36);assert.equal(w(q).spans[i],-1);
    assert.ok(q.canDrive({x:9*side,z:spans[i].z},{x:15*side,z:spans[i].z},.64));transfer(q);
  }
});
test('a beam still lands once if the saw dies during the warning, then the wave and loot settle',()=>{
  const s=setup(35),p=driver(s);
  Object.assign(p,{x:9.48,z:2.65,bodyAngle:-Math.PI/2});const e=machine(s,{x:6.2,z:2.65});
  for(let n=0;n<100&&!w(s).spans[0]&&s.phase==='playing';n++)step(s);
  const due=w(s).spans[0];assert.equal(due,op(s).tick+96);
  s.killEnemy(e);s.remainingToSpawn=0;step(s,due-op(s).tick-1);
  assert.equal(s.breakTime,0);
  const q=transfer(s),hp=driver(q).hp;step(q);
  assert.ok(driver(q).hp<hp);assert.ok(q.breakTime>0);assert.equal(w(q).spans[0],-1);
  assert.equal(q.deliveries.filter(d=>d.source==='boss').length,1);
  transfer(q);
});
test('moving loads accept direct hits, unclaimed loads leave without blocking the wave',()=>{
  const s=setup(39);step(s,96);
  const cart=trialCart(39,op(s),0)!;
  Object.assign(driver(s),{x:cart.x,z:cart.z+3.5});
  step(s,18,{aim:cart,fire:true});
  assert.equal(w(s).caught,1);
  const q=transfer(s);step(q,100);
  artillery(q,trialCart(39,op(q),1)!);
  assert.equal(w(q).caught,3);assert.equal(q.kills,0);transfer(q);
  const skip=setup(39);step(skip,550);
  for(const i of [0,1])assert.equal(trialCart(39,op(skip),i),undefined);
  skip.remainingToSpawn=0;step(skip);assert.ok(skip.breakTime>0);
});
test('generator and return are independent, including the exact arrival tick and second host',()=>{
  for(const shots of [false,true])for(const reverse of [false,true]){
    const {s,p,g}=production(),before=s.remainingToSpawn;
    if(shots)step(s,64,{fire:true,aim:generator});else step(s,64);
    assert.equal(w(s).hits,shots?2:0);
    if(reverse)Object.assign(p,panel);
    step(s,44);
    const q=transfer(s);step(q);driver(q).x=0;step(q,35);
    assert.equal(hot(op(q)),false);
    const h=transfer(q);step(h);
    assert.equal(hot(op(h)),reverse);assert.equal(h.score,100*(+shots + +reverse));
    assert.equal(h.kills,0);assert.equal(h.remainingToSpawn,before-Number(shots)-Number(reverse));
    assert.equal(reserved(op(h).production!),4-Number(shots)-Number(reverse));
    const next=transfer(h);step(next,g.end-op(next).tick);
    assert.equal(op(next).production!.built.length,3-Number(shots)-Number(reverse));
    assert.equal(next.score,h.score);assert.equal(next.remainingToSpawn,before-4);
    if(reverse)step(next,w(next).hotUntil-op(next).tick);
    assert.equal(hot(op(next)),false);transfer(next);
  }
});
test('a final-tick return overrides launch and keeps the boiler open for two full seconds',()=>{
  const {s,p,g}=production();
  // Isolate the second batch from combat while waiting at the control panel.
  s.members.get(-1)!.shield=30;
  const left=g.lines[1];artillery(s,generator);artillery(s,generator);
  assert.equal(left.result,'stopped');
  step(s,g.recover+60-op(s).tick);
  const batch=op(s).production!.cycle as Batch;
  const right=batch.lines[1];
  assert.equal(right.side,-1);
  const due=right.start+right.frames!;
  step(s,due-op(s).tick-WORKS.divert-WORKS.hold);
  Object.assign(p,panel);step(s,WORKS.hold+WORKS.divert);
  assert.equal(right.result,'stopped');assert.equal(w(s).hotUntil,due+WORKS.hot);
  const q=transfer(s);step(q,119);assert.ok(hot(op(q)));transfer(q);
  step(q);assert.equal(hot(op(q)),false);assert.equal(op(q).production!.cycle,undefined);
});
test('hitting a hinge during rerouting cannot also grant a boiler or duplicate the score',()=>{
  const {s,p,g}=production();step(s,100);Object.assign(p,panel);step(s,45);
  const j=hinge(g,g.lines[0]);hitHinge(s,j,0);hitHinge(s,j,0);step(s,50);
  assert.equal(w(s).hotUntil,0);assert.equal(s.score,100);
  assert.equal(op(s).production!.stopped,1);transfer(s);
});
test('boiler only doubles contacts at the exposed mouth and a shot cannot pass the generator',()=>{
  const {s,p,e}=production();
  s.shoot(p,'roma',25,false,'roma',Math.PI);
  const b=s.bullets.pop()!;
  Object.assign(b,{x:generator.x,z:generator.z-1.2,vx:0,vz:26});
  const shown=presentFriendlyBullet(b,.05,[e],s.obstacles,op(s),40);
  assert.ok(shown.z<generator.z-.9);
  Object.assign(p,panel);step(s,82);assert.ok(hot(op(s)));
  const hp=e.hp;
  s.hurtEnemy(e,10,boiler,'roma',p.id,'arc',false);
  const extra=hp-e.hp;
  s.hurtEnemy(e,10,e,'roma',p.id,'arc',false);
  assert.ok(Math.abs(extra-2*(hp-extra-e.hp))<.001);
  s.killEnemy(e);assert.equal(hot(op(s)),false);transfer(s);
});
test('both routes reach capture and loot, the district resets at the next arena',()=>{
  for(const wave of [35,40]){
    const s=setup(wave),p=driver(s);
    Object.assign(p,{x:0,z:0});
    for(const point of [panel,generator,{x:16,z:3},{x:-16,z:-3},mill])
      assert.ok(s.canDrive(p,point,.64)||s.findPath(p,point).length);
    const e=machine(s,wave===40?mill:{x:14,z:3});
    if(wave===40){
      step(s);
      const g=op(s).production!.cycle as Batch;
      for(const l of g.lines)assert.ok(s.canDrive(e,bay(g,l),.75));
    }
    s.killEnemy(e);s.finishWave();
    if(wave===40){assert.equal(s.breakTime,0);step(s,ticks(wreckTiming(op(s)).choice));}
    const loot=s.deliveries.find(d=>d.source==='boss')!;
    assert.ok(s.walkable(loot.x,loot.z,.64));
    assert.ok(s.canDrive(p,loot,.64)||s.findPath(p,loot).length);
    s.advanceBreak(s.breakTime);
    if(wave===40){assert.equal(op(s).works,undefined);assert.equal(s.expedition!.arena,4);}
  }
});
test('reject forged support state, barriers, holds, generator hits and boiler times in both wire forms',()=>{
  const {s}=production();step(s,60);
  for(const alter of [(v:any)=>v.obstacles.splice(v.obstacles.findIndex((o:any)=>o.id===350),1),
    (v:any)=>v.expedition.operation.works.spans[0]=100,
    (v:any)=>v.expedition.operation.works.switched=52,
    (v:any)=>v.expedition.operation.works.held=46,
    (v:any)=>v.expedition.operation.works.hits=2,
    (v:any)=>v.expedition.operation.works.hotUntil=70,
    (v:any)=>v.expedition.operation.works.caught=1]){
    const {snap,cp}=packets(s);
    assert.ok(validSnapshot(snap,context)&&validCheckpoint(cp,context));
    alter(snap.state);alter(cp.simulation.core);
    assert.equal(validSnapshot(snap,context),false);assert.equal(validCheckpoint(cp,context),false);
  }
});
test('the supply capture sends two finite groups and permits a late uncontested hold',()=>{
  const s=setup(37);s.spawnTimer=0;
  Object.assign(driver(s),{x:0,z:7});
  for(let i=0;i<1200;i++){
    step(s);s.enemies=[];s.portals=[];
  }
  assert.equal(s.spawnIndex,4);
  const q=transfer(s);
  Object.assign(driver(q),{x:0,z:1.5});
  for(let i=0;i<1800&&!q.breakTime;i++)step(q);
  assert.ok(q.breakTime>0);assert.equal(q.spawnIndex,4);transfer(q);
});
test('when the feeds swap, the right panel cannot return a part before its cart exists',()=>{
  const {s,p,g}=production();
  s.members.get(-1)!.shield=30;
  step(s,g.recover+MILL.travel-op(s).tick);
  Object.assign(p,panel);
  const second=op(s).production!.cycle as Batch;
  assert.equal(second.lines[1].side,-1);
  step(s,47);assert.equal(w(s).held,0);
  step(s,45);assert.equal(w(s).switched,second.start+92);
  const q=transfer(s);step(q,WORKS.divert);assert.ok(hot(op(q)));
  assert.equal(op(q).production!.stopped,1);
});
