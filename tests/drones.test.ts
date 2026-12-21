import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {droneCount,flyDrones} from '../src/drones';
import {DroneView} from '../src/drone-view';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint,validSnapshot} from '../src/net/validation';
import type {HostAssignment} from '../src/protocol';
function crew(){
  const host=new HostSimulation();
  const a:HostAssignment={matchId:'drones',round:1,hostEpoch:1,host:-1,nonce:'n',checkpoint:null,battleMode:'coop',
    players:(['engineer','engineer','guardian'] as const).map((role,i)=>({id:-1-i,name:'P'+i,skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(a);
  const s=host.sim;
  s.spawnTimer=999;s.obstacles=[];
  const team=[...s.members.values()];
  for(const m of team){Object.assign(m.tank,{x:0,z:0});flyDrones(s,m);}
  s.elapsed=1.1;
  return {s,a,host,team};
}
test('support flight extends repair without doubling it and transfers cooldown and beam',()=>{
  const {s,a,host,team:[e,f,q]}=crew();
  q.tank.x=6;q.tank.hp=50;
  flyDrones(s,e);flyDrones(s,f);
  assert.equal(q.tank.hp,53);
  assert.equal(e.tank.kit!.flight!.beams[0].target,q.id);
  assert.equal(e.tank.kit!.repaired,3);assert.equal(f.tank.kit!.repaired,0);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,a));
  const next=new HostSimulation();next.load({...a,hostEpoch:2,checkpoint:cp});
  const m=next.sim.members.get(e.id)!;
  assert.deepEqual(m.tank.kit!.flight,e.tank.kit!.flight);
  flyDrones(next.sim,m);assert.equal(m.tank.kit!.repaired,3);
  const snap=host.snapshot();
  assert(validSnapshot(snap,a));
  const beam=snap.state.players[0].tank.kit!.flight!.beams[0];
  beam.target=NaN;assert(!validSnapshot(snap,a));
  beam.target=q.id;beam.y=Infinity;assert(!validSnapshot(snap,a));
  delete beam.y;beam.unit=6;
  assert(!validSnapshot(snap,a));
});
test('drones attack, specialize, intercept and stop firing on death',()=>{
  const {s,team:[e]}=crew();
  const foe=s.createEnemy('drill',{x:5,z:0});
  s.enemies.push(foe);
  const hp=foe.hp;
  flyDrones(s,e);
  assert.equal(foe.hp,hp-7);
  s.elapsed+=2;s.wave=31;e.tank.kit!.spec=1;
  s.shoot(e.tank,'enemy',5);
  assert.equal(s.bullets.length,1);
  flyDrones(s,e);
  assert.equal(s.bullets.length,0);assert.equal(foe.hp,hp-18);
  e.tank.hp=0;s.elapsed+=2;flyDrones(s,e);
  assert.equal(foe.hp,hp-18);assert.equal(e.tank.kit!.flight!.beams.length,0);
});
test('four fully equipped engineers reuse the same airframes, four rotors each and lights',()=>{
  assert.deepEqual([1,10,20,21,31,51,61].map(w=>droneCount(w,false)),[1,1,1,2,2,3,4]);
  const {team:[e]}=crew(),scene=new THREE.Scene(),view=new DroneView(scene);
  const players=Array.from({length:4},()=>({...e.tank,netPower:5}));
  for(let i=0;i<50;i++)view.update(players,i,false,t=>t,61,5);
  assert.equal(scene.children.length,3);
  const mesh=(name:string)=>scene.getObjectByName(name) as THREE.InstancedMesh;
  assert.equal(mesh('drone-hulls').count,24);
  assert.equal(mesh('drone-rotors').count,96);
  const parts=mesh('drone-rotors').instanceMatrix.array;
  view.update(players,5,true,t=>t,61,5);
  const positions=parts.slice();
  view.update(players,6,true,t=>t,61,5);
  assert.deepEqual(parts,positions);
  view.update(players,7,false,t=>t,61,5);
  assert.notDeepEqual(parts,positions);
  view.reset();assert(scene.children.every(o=>!o.visible));
});

test('the two rescue aircraft leave orbit, fly to the wreck and retire without duplicating the swarm',()=>{
  const {team:[e,mate]}=crew(),scene=new THREE.Scene(),view=new DroneView(scene);
  mate.tank.x=10;mate.tank.hp=0;e.tank.netPower=4;
  const pair=[e.tank,mate.tank];
  const lift=e.tank.kit!.airlift={x:0,z:0,start:2,until:2.9,to:mate.id,mode:'rescue'};
  const hulls=scene.getObjectByName('drone-hulls') as THREE.InstancedMesh;
  view.update(pair,2.83,false,t=>t,18,2.83);
  assert.equal(hulls.count,3);
  for(const i of [1,2]){
    const at=new THREE.Matrix4();hulls.getMatrixAt(i,at);
    assert(Math.abs(at.elements[12]-10)<1.3);
  }
  Object.assign(lift,{landed:true});
  view.update(pair,3,false,t=>t,18,3);assert.equal(hulls.count,1);
});
