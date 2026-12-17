import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import type { HostAssignment } from '../src/protocol';
import type { Role } from '../src/roles';
import { emptyInput } from '../src/simulation';
import { RESCUE } from '../src/tactics';
import { patient,rescueProgress,SHOP } from '../src/workshop';
import { WorkshopView } from '../src/workshop-view';

const dt=1/60,repair={...emptyInput(),skill:true},power={...emptyInput(),power:true};
function team(roles:Role[]=['engineer','assault']){
  const host=new HostSimulation();
  const context:HostAssignment={matchId:'workshop',round:1,hostEpoch:1,host:-1,nonce:'w',checkpoint:null,battleMode:'coop',
    players:roles.map((role,i)=>({id:-1-i,name:role,skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(context);
  const s=host.sim,crew=[...s.members.values()];
  s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  for(const [i,m] of crew.entries()){
    m.shield=0;
    Object.assign(m.tank,{x:0,z:i*9});
  }
  const step=(n:number)=>{for(let i=0;i<n;i++)s.updateAll(dt,new Map());};
  return {s,crew,step,host,context};
}

test('dispatch trades remaining station pulses for one moving recipient without repeating the cast',()=>{
  for(const mechanic of [false,true]){
    const {s,crew:[m,q],step}=team(),k=m.tank.kit!;
    if(mechanic){s.wave=11;k.spec=0;}
    q.tank.hp=5;
    const cast=()=>s.updateAll(dt,new Map([[m.id,repair]]));
    cast();const ready=k.next;cast();assert(k.field);
    step(43);assert.equal(k.field.parts,8);
    const before=q.tank.hp;
    cast();assert(!k.field);assert.equal(k.next,ready);
    assert.equal(k.delivery?.to,q.id);assert.equal(k.delivery.armor,mechanic?32:16);
    q.tank.x=3;cast();step(11);assert.equal(q.tank.hp,before);
    step(45);assert.equal(q.tank.hp,before+(mechanic?32:16));
    assert.equal(k.repaired,mechanic?32:16);
    step(350);assert(!k.delivery);
    assert.equal(s.drainEvents().filter(e=>e.weapon==='delivery').length,1);
  }
});

test('recipient priority uses remaining percentage, range from the station and active seats',()=>{
  const {s,crew:[m,a,b,c]}=team(['engineer','assault','guardian','scout']);
  const k=m.tank.kit!;
  s.wave=16;k.mods[15]=1;
  s.updateAll(dt,new Map([[m.id,{...repair,aim:{x:9,z:1}}]]));
  const f=k.field!;
  Object.assign(a.tank,{x:1,z:1,hp:50});
  Object.assign(b.tank,{x:20,z:1,hp:70});
  Object.assign(c.tank,{x:-5,z:1,hp:1});
  assert.equal(patient(s.targetPlayers(),f),b.tank);
  b.tank.netInactive=true;assert.equal(patient(s.targetPlayers(),f),a.tank);
  a.tank.hp=a.tank.maxHp;assert.equal(patient(s.targetPlayers(),f),undefined);
});

test('one flight reserves the recipient, and destruction or leaving cancels delivery',()=>{
  const {s,crew:[a,b,q],step}=team(['engineer','engineer','assault']);
  b.tank.z=1;q.tank.z=10;q.tank.hp=40;
  const taps=new Map([[a.id,repair],[b.id,repair]]);
  s.updateAll(dt,taps);step(30);s.updateAll(dt,taps);
  assert.equal(a.tank.kit!.delivery?.to,q.id);assert(b.tank.kit!.field);
  assert(!b.tank.kit!.delivery);
  s.damageTank(q.tank,300);step(1);
  assert(!a.tank.kit!.delivery);assert.equal(q.tank.hp,0);
  a.tank.hp=15;s.updateAll(dt,taps);assert(b.tank.kit!.delivery);
  b.away=true;step(1);assert(!b.tank.kit!.delivery);
});

test('station delivery survives host handoff, rejects forged amounts and cannot heal a respawned tank',()=>{
  const {s,crew:[m,q],step,host,context}=team();
  q.tank.hp=10;
  s.updateAll(dt,new Map([[m.id,repair]]));step(27);
  const partial=host.snapshot();
  partial.state.players[0].tank.kit!.field!.parts=SHOP.pulses+1;
  assert(!validSnapshot(partial,context));
  s.updateAll(dt,new Map([[m.id,repair]]));step(6);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,context));assert(validSnapshot(host.snapshot(),context));
  const next=new HostSimulation();next.load({...context,checkpoint:cp,hostEpoch:2});
  for(let i=0;i<45;i++)next.sim.updateAll(dt,new Map());
  assert.equal(next.sim.members.get(q.id)!.tank.hp,28);
  assert.equal(next.sim.members.get(m.id)!.tank.kit!.repaired,18);
  q.tank.controlEpoch!++;step(45);assert.equal(q.tank.hp,10);
  const trip=cp.simulation.coop.members[0].tank.kit!.delivery!;
  trip.armor=1000;assert(!validCheckpoint(cp,context));
  trip.armor=18;trip.to=10;assert(!validCheckpoint(cp,context));
});

test('two active Engineers can send only one rescue, completed once after migration, even as power ends',()=>{
  const {s,crew:[a,b,q],step,host,context}=team(['engineer','engineer','assault']);
  b.tank.z=2;q.tank.z=10;
  a.charge=b.charge=67;
  const both=new Map([[a.id,power],[b.id,power]]);
  s.updateAll(dt,both);step(34);
  s.updateAll(dt,both);assert(!a.tank.kit!.airlift);
  q.shield=0;s.damageTank(q.tank,500);
  a.powerTime=b.powerTime=.4;
  s.updateAll(dt,both);
  const lift=a.tank.kit!.airlift!;
  assert.equal(lift.to,q.id);assert(!b.tank.kit!.airlift);
  step(30);assert.equal(q.tank.hp,0);assert.equal(a.powerTime,0);
  const progress=rescueProgress([a.tank,b.tank],q.id,s.elapsed);
  assert(progress&&progress>.5&&progress<.6);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const next=new HostSimulation();next.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<30;i++)next.sim.updateAll(dt,new Map());
  const saved=next.sim.members.get(q.id)!;
  assert.equal(saved.tank.hp,RESCUE.hp);assert.equal(saved.rescuedWave,s.wave);
  assert.equal(next.sim.members.get(a.id)!.rescues,1);
  saved.shield=0;next.sim.damageTank(saved.tank,500);assert.equal(saved.rescueProgress,undefined);
  cp.simulation.coop.members[0].tank.kit!.airlift!.landed=true;assert(!validCheckpoint(cp,context));
});

test('solo plates consume both bonus drones, absorb at most 20, expire and never replace the map rescue',()=>{
  const {s,crew:[m],step}=team(['engineer']);
  m.charge=67;
  const tap=()=>s.updateAll(dt,new Map([[m.id,power]]));
  tap();tap();assert(!m.tank.kit!.airlift);assert(!m.reserve);
  step(335);tap();const launch=m.tank.kit!.airlift!;
  assert.equal(launch.mode,'plates');assert(!m.reserve);
  step(30);assert(launch.landed);assert.equal(Number(m.reserve?.hp),20);
  tap();assert.equal(m.tank.kit!.airlift,launch);
  step(75);assert.equal(m.powerTime,0);assert(!m.tank.kit!.airlift);
  s.damageTank(m.tank,14);assert.equal(m.tank.hp,90);assert.equal(Number(m.reserve?.hp),6);
  const until=m.reserve!.until;
  s.elapsed=until-2*dt;step(1);assert(m.reserve);step(2);assert(!m.reserve);
  s.damageTank(m.tank,500);assert(m.droneUsed);assert.equal(m.tank.hp,RESCUE.hp);
});

test('workshop batches fit four simultaneous stations, rigs, rescue flights and moving packs without leaks',()=>{
  const {crew}=team(['engineer','engineer','engineer','engineer']);
  const scene=new THREE.Scene(),view=new WorkshopView(scene),tanks=crew.map(m=>m.tank);
  for(const [i,m] of crew.entries()){
    const t=m.tank,k=t.kit!;
    t.netPower=5;t.hp=40;t.z=i*.75;
    k.field={x:0,z:1,parts:4,until:13,r:4};k.last=9;k.next=20;
    k.delivery={x:4,z:0,to:m.id,start:9.7,until:10.2,armor:4,epoch:0};
    k.airlift={mode:'rescue',x:0,z:0,to:tanks[(i+1)%4].id,start:9.85,until:10.75};
    m.reserve={hp:10,until:11};
  }
  for(const still of [false,true]){
    view.update(tanks,1,still,t=>t,10,-1,crew);
    assert.equal(view.carriers.length,8);
    assert(view.carriers.every(c=>Number.isFinite(c.x+c.y+c.z+c.size+c.spin)));
    for(const m of scene.children as THREE.InstancedMesh[]){
      assert(m.visible&&m.count>0&&m.count<=m.instanceMatrix.count);
      assert(m.instanceMatrix.array.every(Number.isFinite));
    }
  }
  view.reset();assert(scene.children.every(m=>!m.visible));assert.equal(view.carriers.length,0);
  assert.equal(scene.children.length,2);
});
