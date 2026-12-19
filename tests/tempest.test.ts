import { enter } from './helpers/campaign';
import {strict as assert} from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint,validSnapshot} from '../src/net/validation';
import type {HostAssignment} from '../src/protocol';
import {emptyInput} from '../src/simulation';
import {abilities,groundFire} from '../src/skills';
import {TEMPEST,canShift,energized,readyRods} from '../src/tempest';
import {TempestView} from '../src/tempest-view';
import {playerFlightTime} from '../src/artillery';

function setup(count=1){
  const host=new HostSimulation();
  const context:HostAssignment={matchId:'tempest',round:1,hostEpoch:1,host:-1,nonce:'t',checkpoint:null,battleMode:'coop',
    players:Array.from({length:count},(_,i)=>({id:-1-i,name:'Гром',skin:i,role:'artillery',present:true,connected:true,foreground:true}))};
  host.load(context);enter(host.sim,5);
  const s=host.sim,team=[...s.members.values()],m=team[0],t=m.tank,k=t.kit!;
  s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  for(const [i,q] of team.entries())Object.assign(q.tank,{x:0,z:i*2});
  const step=(frames:number)=>{for(let i=0;i<frames;i++)s.updateAll(1/60,new Map());};
  return {s,team,m,t,k,step,context,host};
}
const skill={...emptyInput(),skill:true,aim:{x:-5,z:0}};
const power={...emptyInput(),power:true};
const rods=[{x:-8,z:0,at:1},{x:0,z:0,at:2},{x:0,z:8,at:3}];

test('a moving storm keeps its seven pulses, combo, ramp, expiry and cooldown, even across handoff',()=>{
  const {s,t,m,k,host,context,step}=setup();
  s.updateAll(1/60,new Map([[m.id,skill]]));
  const f=k.field!,start=f.until,next=k.next,last=k.last;
  assert(!canShift(t,s.elapsed));
  const shift={...skill,aim:{x:5,z:0}};
  s.updateAll(1/60,new Map([[m.id,shift]]));assert(!f.drift);
  step(24);
  assert(canShift(t,s.elapsed));
  s.updateAll(1/60,new Map([[m.id,skill]]));assert(!f.drift);
  s.updateAll(1/60,new Map([[m.id,shift]]));step(13);
  assert(f.x>-4&&f.x<0);assert(!canShift(t,s.elapsed));
  assert.equal(k.next,next);assert.equal(k.last,last);assert.equal(f.until,start);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const partial=host.snapshot();assert(validSnapshot(partial,context));
  partial.state.players[0].tank.kit!.field!.drift!.arrived=true;
  assert(!validSnapshot(partial,context));
  const nextHost=new HostSimulation();nextHost.load({...context,checkpoint:cp,hostEpoch:2});
  const q=nextHost.sim,n=q.members.get(m.id)!.tank.kit!;
  for(let i=0;i<25;i++)q.updateAll(1/60,new Map([[m.id,skill]]));
  assert.equal(n.field!.x,5);assert(n.field!.drift!.arrived);
  assert.equal(n.combo,1);assert.equal(n.next,next);
  assert.equal(n.field!.until,start);
  step(210);
  const events=s.drainEvents();
  assert.equal(events.filter(e=>e.weapon==='shift').length,1);
  const pulses=events.filter(e=>e.weapon==='storm');
  assert.equal(pulses.length,7);
  assert(Math.abs(pulses[1].x)<4);
  assert.equal(pulses.at(-1)!.x,5);assert(!k.field);
});

test('Storm tap preserves the second action with no target and can pick a new pack, aimed travel respects range',()=>{
  const {s,m,t,k}=setup();
  abilities(s,m,skill);s.elapsed=.5;
  const tap={...skill,skillAim:'auto' as const};
  abilities(s,m,tap);assert(canShift(t,s.elapsed));
  s.enemies=[-5,8,9].map(x=>s.createEnemy('drill',{x,z:0}));
  abilities(s,m,tap);
  assert.equal(k.field!.drift?.to.x,8);
  s.elapsed=14;abilities(s,m,skill);s.elapsed=14.4;
  abilities(s,m,{...skill,skillAim:{x:31,z:0}});
  assert.equal(k.field!.drift?.to.x,17);
  s.elapsed=15;abilities(s,m);
  assert.equal(k.field!.x,17);
  s.elapsed=28;abilities(s,m,skill);s.elapsed=31.6;assert(!canShift(t,s.elapsed));
});

test('shell flight depends on clamped range in campaign only',()=>{
  for(const [range,seconds] of [[0,.18],[3,.18],[7,.26],[12,.36],[17,.46],[25,.46]]){
    const {s,m,t}=setup();
    s.updateAll(1/60,new Map([[m.id,{...emptyInput(),fire:true,aim:{x:range,z:0}}]]));
    assert.equal(t.cast?.x,Math.min(range,17));
    assert(Math.abs(t.cast!.until-s.elapsed-seconds)<1e-8);
    assert.equal(playerFlightTime(true,range),.75);
  }
});

test('the nearest hull alone takes a critical hit and echoes cannot break more cover',()=>{
  const {s,m,t}=setup();
  const [outer,center,edge]=s.enemies=[.85,.1,2].map(x=>s.createEnemy('drill',{x,z:0}));
  const hp=center.hp;
  const crate={kind:'crate' as const,id:3010,x:0,z:1.8,w:1,d:2,hp:250};
  const cover={...crate,id:3011,x:0,z:0,kind:'cover' as const};
  const far={...crate,id:3012,z:1.91};
  s.obstacles=[crate,cover,far];
  const impact=(echo=false)=>{
    t.cast={x:0,z:0,r:2.6,damage:40,until:s.elapsed,...(echo?{echo:true as const}:{from:{x:0,z:3,y:1}})};
    s.inPlayer(m,()=>groundFire(s,t));
  };
  impact();
  assert.deepEqual([hp-outer.hp,hp-center.hp,hp-edge.hp],[40,60,40]);
  assert.equal(crate.hp,0);assert.deepEqual(s.obstacles,[cover,far]);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='arc'&&e.powered).length,1);
  far.z=0;
  impact(true);
  assert.equal(hp-center.hp,100);assert.equal(far.hp,250);
  assert(!s.drainEvents().some(e=>e.powered));
});

test('two or three hits in one spot focus the discharge exactly once, even after migration',()=>{
  for(const charge of [2,3]){
    const {s,m,t,k,host,context}=setup();
    m.powerTime=4;k.power=9;
    const enemy=s.createEnemy('drill',{x:0,z:0});
    s.enemies=[enemy];
    for(let i=0;i<charge;i++){
      s.elapsed+=.5;
      t.cast={x:i?.9:0,z:0,r:2.6,until:s.elapsed,damage:1,from:{x:0,z:4,y:1}};
      s.inPlayer(m,()=>groundFire(s,t));
    }
    assert.equal(readyRods(t,s.elapsed),charge);
    assert.deepEqual(k.circuit?.rods,[{x:0,z:0,at:.5,charge}]);
    assert(validSnapshot(host.snapshot(),context));
    const cp=host.checkpoint();assert(validCheckpoint(cp,context));
    const next=new HostSimulation();next.load({...context,hostEpoch:2,checkpoint:cp});
    const world=next.sim,own=world.members.get(m.id)!;
    const outer=world.createEnemy('bastion',{x:1,z:0}),outerHp=outer.hp;
    world.enemies.push(outer);
    abilities(world,own,power);abilities(world,own,power);
    assert.equal(enemy.hp-world.enemies[0].hp,charge===3?200:100);
    assert.equal(outerHp-outer.hp,charge===3?60:45);
    assert.equal(world.drainEvents().filter(e=>e.weapon==='discharge'&&e.powered).length,1);
    const bad=cp.simulation.coop.members[0].tank.kit!.circuit!;
    bad.rods[0].charge=4 as 3;assert(!validCheckpoint(cp,context));
    bad.rods[0].charge=3;bad.rods.push({x:5,z:0,at:.8});assert(!validCheckpoint(cp,context));
  }
});

test('successful primary hits place at most three distinct rods, excluding misses, the spacing gap and echoes',()=>{
  const {s,m,t,k}=setup();
  const hit=(x:number,echo=false)=>{
    s.elapsed+=.5;
    t.cast={x,z:0,r:1,until:s.elapsed,damage:5,...(echo?{echo:true as const}:{from:{x:0,z:0,y:1}})};
    s.inPlayer(m,()=>groundFire(s,t));
  };
  s.enemies=[-8,-6,0,4,9].map(x=>s.createEnemy('drill',{x,z:0}));
  hit(-8);assert(!k.circuit);
  m.powerTime=6;
  hit(16);hit(-8,true);assert(!k.circuit);
  hit(-8);assert.equal(readyRods(t,s.elapsed),0);
  hit(-6);assert.equal(readyRods(t,s.elapsed),1);
  hit(0);hit(4);hit(9);
  assert.deepEqual(t.kit?.circuit?.rods.map(p=>p.x),[-8,0,4]);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='rod').length,3);
});

test('the path has finite end caps and side width, and a joint cannot double the discharge',()=>{
  assert(energized({x:-11,z:0},rods));assert(!energized({x:-11.01,z:0},rods));
  assert(energized({x:-4,z:TEMPEST.width},rods));assert(!energized({x:-4,z:TEMPEST.width+.01},rods));
  assert(!energized({x:-4,z:4},rods));
  for(let n=1;n<=3;n++){
    const {s,m,k}=setup();
    s.elapsed=4;m.powerTime=3;k.power=9;k.circuit={rods:rods.slice(0,n)};
    const target=s.createEnemy('drill',{x:-8,z:0});
    const link=s.createEnemy('drill',{x:-4,z:0});
    const joint=s.createEnemy('drill',{x:0,z:0});
    s.enemies=[target,link,joint];
    const before=target.hp;
    abilities(s,m,power);abilities(s,m,power);
    assert.equal(before-target.hp,[30,45,60][n-1]);
    assert.equal(before-link.hp,n===1?0:before-target.hp);
    assert.equal(link.hp,joint.hp);
    assert.equal(m.powerTime,3);assert(k.circuit.fired);
    assert.equal(s.drainEvents().filter(e=>e.weapon==='discharge').length,1);
    m.powerTime=.01;s.updateAll(1/60,new Map());
    const end=s.drainEvents();
    assert.equal(end.filter(e=>e.weapon==='lightning').length,1);
    assert(!end.some(e=>e.weapon==='discharge'));assert(!k.circuit);
  }
});

test('an unused path resolves automatically with the normal finale once after a host handoff',()=>{
  const {s,m,k,host,context}=setup();
  s.elapsed=4;m.powerTime=.03;k.power=9;k.circuit={rods};
  const e=s.createEnemy('drill',{x:-4,z:0});s.enemies=[e];
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const next=new HostSimulation();next.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<4;i++)next.sim.updateAll(1/60,new Map());
  assert.equal(e.hp-next.sim.enemies[0].hp,85+60);
  const events=next.sim.drainEvents();
  assert.equal(events.filter(e=>e.weapon==='discharge').length,1);
  assert.equal(events.filter(e=>e.weapon==='lightning').length,1);
  const bad=cp.simulation.coop.members[0].tank.kit!.circuit!;
  bad.rods[1].x=-7;assert(!validCheckpoint(cp,context));
  bad.rods[1].x=0;bad.rods[2].at=5;assert(!validCheckpoint(cp,context));
  bad.rods[2].at=3;bad.rods.push({x:10,z:10,at:3.1});assert(!validCheckpoint(cp,context));
  s.finishWave();assert(!k.circuit);
});

test('four independent storms and simultaneous three-rod flashes fit the scene, then release all batches',()=>{
  const {s,team}=setup(4),scene=new THREE.Scene(),view=new TempestView(scene);
  const crew=team.map(q=>q.tank);
  for(const m of team){
    abilities(s,m,skill);m.tank.netPower=4;m.tank.kit!.circuit={rods};
  }
  const objects=[...scene.children];
  for(const still of [true,false]){
    for(const m of team)view.flash({type:'scenery',actorId:m.id,x:0,z:0,impacts:rods},4);
    view.update(crew,4.2,still,t=>t,3.3,-1);
    assert.equal(scene.children.filter(c=>c.visible&&c.name==='tempest-shade').length,4);
    for(const item of scene.children)if(item instanceof THREE.InstancedMesh){
      assert(item.visible&&item.count<=item.instanceMatrix.count&&item.count>0);
      assert(item.instanceMatrix.array.every(Number.isFinite));
    }
    assert.deepEqual(scene.children,objects);
    view.reset();assert(scene.children.every(c=>!c.visible));
  }
});

test('four charged vortex strikes fit alongside four active storms, with reduced motion too',()=>{
  const {team,s}=setup(4),scene=new THREE.Scene(),view=new TempestView(scene);
  const crew=team.map(m=>m.tank);
  for(const m of team){
    abilities(s,m,skill);
    m.tank.netPower=4;
    m.tank.kit!.circuit={rods:[{x:2,z:m.tank.z,at:1,charge:3}]};
  }
  for(const still of [false,true]){
    for(const m of team)view.flash({type:'scenery',actorId:m.id,x:2,z:m.tank.z,
      impacts:[{x:2,z:m.tank.z}],amount:200,powered:true},4);
    view.update(crew,4.1,still,t=>t,3.3,-1);
    assert.equal((scene.getObjectByName('tempest-cloud') as THREE.InstancedMesh).count,8);
    for(const batch of scene.children)if(batch instanceof THREE.InstancedMesh){
      assert(batch.count<=batch.instanceMatrix.count);
      assert(batch.instanceMatrix.array.every(Number.isFinite));
    }
    view.reset();assert(scene.children.every(c=>!c.visible));
  }
});

test('one player spending a charge leaves the other circuit armed, including after host migration',()=>{
  const {s,team,host,context}=setup(2);
  const [a,b]=team;
  s.elapsed=4;
  for(const q of team){
    q.powerTime=2;q.tank.kit!.power=8;
    q.tank.kit!.circuit={rods:structuredClone(rods)};
  }
  const enemy=s.createEnemy('drill',{x:-3,z:0});
  s.enemies=[enemy];const before=enemy.hp;
  s.updateAll(1/60,new Map([[a.id,power]]));
  assert.equal(before-enemy.hp,60);assert(!b.tank.kit!.circuit!.fired);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const next=new HostSimulation();next.load({...context,hostEpoch:2,checkpoint:cp});
  const world=next.sim;
  world.updateAll(1/60,new Map([[a.id,power]]));
  assert.equal(before-world.enemies[0].hp,60);
  world.updateAll(1/60,new Map([[b.id,power]]));
  assert.equal(before-world.enemies[0].hp,120);
  assert.deepEqual(world.drainEvents().filter(e=>e.weapon==='discharge').map(e=>e.actorId),[b.id]);
});

test('Hunt yields to a shift on the pulse itself and resumes from the destination',()=>{
  const {s,m,k}=setup();
  k.mods[15]=0;
  abilities(s,m,skill);
  s.enemies=[-2,8].map(x=>s.createEnemy('drill',{x,z:0}));
  s.elapsed=k.pulse;
  abilities(s,m,{...skill,aim:{x:5,z:0}});
  assert.equal(k.field!.x,-5);
  s.elapsed+=.5;abilities(s,m);
  assert.equal(k.field!.x,5);
  s.elapsed=k.pulse;abilities(s,m);
  assert.equal(k.field!.x,6.8);
});

test('a storm strike fades at its impact point and a matching finale only draws one channel',()=>{
  const scene=new THREE.Scene(),view=new TempestView(scene);
  const arcs=scene.getObjectByName('tempest-arcs') as THREE.InstancedMesh;
  const draw=(now:number)=>view.update([],now,false,t=>t,now);
  const target={x:1,z:-3};
  view.lightning.hit({type:'scenery',weapon:'lightning',...target},2);
  draw(2);const count=arcs.count;
  assert(arcs.visible&&count>14);
  const strike=arcs.instanceMatrix.array.slice(0,count*16);
  view.lightning.hit({type:'explode',weapon:'storm',...target},2);
  draw(2.1);
  assert.equal(arcs.count,count);
  // Matrix columns are start, end, then width / alpha / warmth.
  assert(arcs.instanceMatrix.array[9]<strike[9]);
  for(let i=0;i<count;i++)for(const j of [0,1,2,4,5,6])
    assert.equal(arcs.instanceMatrix.array[16*i+j],strike[16*i+j]);
  draw(2.45);assert(!arcs.visible);
  view.reset();draw(2.1);assert(!arcs.visible);
});
