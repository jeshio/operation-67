import {strict as assert} from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import {HostSimulation} from '../src/net/host';
import {validSnapshot,validCheckpoint} from '../src/net/validation';
import type {HostAssignment} from '../src/protocol';
import {emptyInput,type Bullet,type Input} from '../src/simulation';
import type {Role} from '../src/roles';
import {ASSAULT,breachWindow,dashWait,route,stages} from '../src/assault';
import {AssaultView} from '../src/assault-view';

const dt=1/60,aim={x:10,z:0},skill={...emptyInput(),skill:true,aim},power={...emptyInput(),power:true};
const near=(x:number,y:number)=>assert(Math.abs(x-y)<1e-6,x+' vs '+y);
function setup(roles:Role[]=['assault']){
  const host=new HostSimulation();
  const context:HostAssignment={matchId:'rush',round:1,hostEpoch:1,host:-1,nonce:'r',checkpoint:null,battleMode:'coop',
    players:roles.map((role,i)=>({id:-1-i,name:'Рысь',skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(context);
  const s=host.sim,team=[...s.members.values()],m=team[0],t=m.tank,k=t.kit!;
  s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  for(const [i,q] of team.entries()){
    Object.assign(q.tank,{x:0,z:i*3,angle:Math.PI*.5,bodyAngle:Math.PI*.5});
    q.shield=0;
  }
  const boss=Object.assign(s.createEnemy('drill',aim),{state:'recover' as const,stateTime:15});
  s.enemies=[boss];
  const step=(frames:number,input?:Input)=>{for(let i=0;i<frames;i++)s.updateAll(dt,new Map(input?[[m.id,input]]:[]));};
  return {s,m,t,k,team,boss,step,host,context};
}

test('a hit unlocks one directed dash, preserves the cooldown and does not repeat a rocket salvo',()=>{
  for(const triple of [false,true]){
    const {s,t,k,m,step}=setup();
    if(triple)k.spec=1;
    step(1,skill);const next=k.next;
    step(12,skill);assert(!k.breach);
    step(11);assert(breachWindow(t,s.elapsed));
    assert.deepEqual(route(s,t),{x:6,z:0});
    step(1,{...skill,aim:{x:0,z:-8}});assert(m.dashTime>0);
    step(50,skill);assert.equal(t.x,6);assert.equal(t.z,0);
    assert(m.dashCooldown>3);assert.equal(k.next,next);assert.equal(k.combo,1);
    assert(!breachWindow(t,s.elapsed));
    const events=s.drainEvents();
    assert.equal(events.filter(e=>e.weapon==='breach').length,1);
    assert.equal(events.filter(e=>e.type==='explode'&&e.weapon==='arc').length,triple?3:1);
  }
});

test('a miss, a spent dash or a blocked route cannot spend another dash',()=>{
  const {s,m,k,t,step}=setup();
  s.enemies=[];step(1,skill);step(30);
  assert(!k.breach);
  k.breach={...aim,at:s.elapsed};m.dashCooldown=1;
  step(1,skill);assert(!k.run);assert.equal(t.x,0);
  m.dashCooldown=0;
  s.obstacles=[{kind:'cover',id:1,x:2,z:0,w:1,d:4,hp:100}];
  assert(!route(s,t));step(1,skill);assert.equal(m.dashCooldown,0);
  assert(breachWindow(t,s.elapsed));
  s.obstacles=[];k.breach.x=-9;t.z=k.breach.z=4;t.x=-1;
  assert(!route(s,t),'the river cuts off this route');
  t.x=t.z=k.breach.z=0;k.breach.x=10;
  s.enemies=[s.createEnemy('light',{x:4,z:0})];
  assert.equal(route(s,t)?.x,2.5);
  step(160);assert(!k.breach);
});

test('a run respects a new obstruction and normal dash has priority over simultaneous taps',()=>{
  const {s,m,t,k,step}=setup();
  step(1,skill);step(23);step(1,skill);
  s.obstacles=[{kind:'cover',id:3,x:3,z:0,w:.7,d:4,hp:100}];
  step(20);
  near(t.x,2);assert(s.walkable(t.x,t.z,.64));
  assert(!s.walkable(t.x+.5,t.z,.64));
  m.dashCooldown=0;
  k.breach={x:10,z:0,at:s.elapsed};
  step(1,{...skill,dash:true,x:0,z:1});
  assert(!k.run);assert(t.z>0);
});

test('a fresh salvo during a short run keeps both the stop and launch points through host migration',()=>{
  const {s,m,t,k,context,host,step}=setup();
  s.wave=21;
  step(1,skill);step(23);
  s.obstacles=[{kind:'cover',id:3,x:3,z:0,w:.7,d:4,hp:100}];
  step(1,skill);
  assert.equal(k.run?.to.x,2);
  s.obstacles=[];
  m.charge=67;step(1,{...skill,power:true});
  assert(m.powerTime>0&&k.field&&!k.breach);
  const launch={x:t.x,z:t.z};
  assert.deepEqual(k.field.launch,launch);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,context));assert(validSnapshot(host.snapshot(),context));
  const copy=new HostSimulation();copy.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<16;i++)copy.sim.updateAll(dt,new Map());
  const player=copy.sim.members.get(m.id)!.tank;
  near(player.x,2);
  assert.deepEqual(player.kit!.field!.launch,launch);
  step(22);near(t.x,2);
  assert(breachWindow(t,s.elapsed));
  assert(validSnapshot(host.snapshot(),context));
});

test('migration preserves an in-progress run and rejects forged distance, time and role',()=>{
  const {s,m,k,context,host,step}=setup();
  step(1,skill);step(23);step(1,skill);step(4);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,context));assert(validSnapshot(host.snapshot(),context));
  const copy=new HostSimulation();copy.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<24;i++)copy.sim.updateAll(dt,new Map([[m.id,skill]]));
  const result=copy.sim.members.get(m.id)!;
  near(result.tank.x,6);assert.equal(result.tank.kit!.next,k.next);
  assert(!copy.sim.drainEvents().some(e=>e.weapon==='breach'));
  const run=cp.simulation.coop.members[0].tank.kit!.run!;
  run.to.x=6.01;assert(!validCheckpoint(cp,context));
  run.to.x=6;run.at=s.elapsed+1;assert(!validCheckpoint(cp,context));
  const snap=host.snapshot();snap.state.players[0].tank.role='engineer';
  assert(!validSnapshot(snap,context));
});

test('Fury counts first direct hits of powered shots only and caps at three full bars',()=>{
  const {s,m,k,t,step}=setup();
  m.charge=67;step(1,power);
  const b:Bullet={id:1,x:0,z:0,vx:1,vz:0,life:1,damage:1,owner:'roma',power:true,weapon:'roma',source:t.id};
  for(const skip of [{power:false},{hitIds:[9]},{weapon:'copy'},{weapon:'splash'}])s.creditHit({...b,...skip},1);
  assert(!k.heat);
  for(let i=1;i<=26;i++){
    s.creditHit({...b,id:i},1);
    assert.equal(stages(t),i<4?0:i<12?1:i<24?2:3);
  }
  assert.equal(t.kit!.heat!.hits,24);
  assert.deepEqual(s.drainEvents().filter(e=>e.weapon==='heat').map(e=>e.amount),[1,2,3]);
  step(1,power);assert(m.powerTime>6);
  assert(t.kit!.heat!.spent&&t.kit!.sprintUntil);assert.equal(stages(t),0);
  s.creditHit(b,1);step(6,power);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='overdrive').length,1);
});

test('manual and automatic boosts use the available tiers, independent of roster order, with no stacking',()=>{
  for(const count of [3,4,12,24]){
    const {s,m,team,step}=setup(['assault','scout','assault','engineer']);
    const [,mate,other,away]=team;
    m.powerTime=.005;m.tank.kit!.heat={hits:count};
    other.powerTime=3;other.tank.kit!.heat={hits:count};
    away.away=true;mate.dashCooldown=4;
    s.updateAll(dt,new Map([[other.id,power]]));
    const duration=ASSAULT.thresholds.filter(n=>n<=count).length;
    assert.equal(mate.tank.kit!.rallyUntil,duration?s.elapsed+duration:undefined);
    assert(!away.tank.kit!.rallyUntil&&!mate.tank.kit!.sprintUntil);
    assert.equal(other.tank.kit!.sprintUntil,mate.tank.kit!.rallyUntil);
    assert(!m.tank.kit!.heat);
    const before=mate.dashCooldown;
    near(dashWait(mate.tank,s.elapsed,before),Math.max(before-duration,before/2));
    step(12);near(mate.dashCooldown,before-(duration?2:1)*.2);
    const events=s.drainEvents().filter(e=>e.weapon==='overdrive');
    assert.equal(events.length,duration?2:0);
    step(184);assert(!mate.tank.kit!.rallyUntil);
  }
});

test('manual boost survives transfer without auto-triggering again, rejects invalid state and clears at a break',()=>{
  const {s,m,t,k,step,host,context}=setup(['assault','engineer']);
  m.powerTime=.5;k.heat={hits:12};step(1,power);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const other=new HostSimulation();other.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<40;i++)other.sim.updateAll(dt,new Map());
  assert(!other.sim.drainEvents().some(e=>e.weapon==='overdrive'));
  assert.equal(other.sim.members.get(m.id)!.tank.kit!.sprintUntil,k.sprintUntil);
  const bad=cp.simulation.coop.members[0].tank.kit!;
  bad.heat!.hits=25;assert(!validCheckpoint(cp,context));
  bad.heat!.hits=2;assert(!validCheckpoint(cp,context));
  bad.heat!.hits=12;bad.rallyUntil=s.elapsed+4;assert(!validCheckpoint(cp,context));
  const before=t.x;step(6,{...emptyInput(),x:1});
  near(t.x-before,.7*1.2);
  s.finishWave();assert(!k.sprintUntil&&!k.rallyUntil&&!k.heat);
});

test('full squad effects reuse two batches and suppress moving trails under reduced motion',()=>{
  const {team}=setup(Array<Role>(4).fill('assault'));
  const scene=new THREE.Scene(),view=new AssaultView(scene);
  const crew=team.map(q=>q.tank);
  for(const t of crew){
    t.netPower=3;t.kit!.heat={hits:24,spent:true};
    t.kit!.rallyUntil=t.kit!.sprintUntil=4;
    t.kit!.breach={...aim,at:.3,spent:true};
    t.kit!.run={x:-5,z:0,to:{x:1,z:0},at:1};
  }
  const count=(still:boolean)=>{
    view.update(crew,1.16,still,t=>t,1.16);
    let n=0;
    for(const mesh of scene.children){
      assert(mesh instanceof THREE.InstancedMesh&&mesh.visible);
      assert(mesh.count<=mesh.instanceMatrix.count);
      assert(mesh.instanceMatrix.array.every(Number.isFinite));n+=mesh.count;
    }
    return n;
  };
  assert(count(false)>count(true));assert.equal(scene.children.length,2);
  view.reset();assert(scene.children.every(c=>!c.visible));
});
