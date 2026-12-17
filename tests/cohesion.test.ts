import test from 'node:test';
import assert from 'node:assert/strict';
import {CoopSimulation} from '../src/coop';
import {composition} from '../src/cohesion';
import type {Role} from '../src/roles';

function setup(roles:Role[]){
  const s=new CoopSimulation();
  const team=roles.map((role,i)=>{const m=s.addMember(-1-i,role,i);s.assignRole(m,role);return m;});
  s.start();s.spawnTimer=999;
  return {s,team};
}
for(const size of [1,2,3,4])test('twenty hits in a crew with '+size+' roles grant exact cohesion charge',()=>{
  const roles:Role[]=['guardian','engineer','artillery','scout'];
  const {s,team:[m]}=setup(roles.map((r,i)=>i<size?r:'guardian'));
  assert.equal(composition(s.members.values()),size);
  for(let i=0;i<20;i++)s.inPlayer(m,()=>s.addCharge(1));
  assert.equal(m.charge,20+size-1);
  m.charge=66;s.inPlayer(m,()=>s.addCharge(10));
  assert.equal(m.charge,67);assert.equal(m.tank.kit?.hundredths,0);
});
test('knockout retains cohesion, loss or rejoin of a seat changes charge and recovery immediately',()=>{
  const {s,team:[m,q]}=setup(['assault','guardian','scout','engineer']);
  q.tank.hp=0;q.deadWave=1;
  const k=m.tank.kit!;
  k.next=10;
  s.updateAll(1/60,new Map());
  assert(Math.abs(k.next-(10-.05/60))<1e-8);
  s.inPlayer(m,()=>s.addCharge(5));assert.equal(k.hundredths,75);
  q.connected=false;
  const next=k.next;
  s.updateAll(1/60,new Map());assert.equal(k.next,next);
  s.inPlayer(m,()=>s.addCharge(2));assert.equal(k.hundredths,95);
  const copy=new CoopSimulation();copy.importCheckpoint(s.exportCheckpoint());
  const restored=copy.members.get(m.id)!;
  copy.members.get(q.id)!.connected=true;
  copy.inPlayer(restored,()=>copy.addCharge(1));
  assert.equal(restored.charge,9);assert.equal(restored.tank.kit?.hundredths,10);
  copy.members.get(q.id)!.away=true;assert.equal(composition(copy.members.values()),3);
});
