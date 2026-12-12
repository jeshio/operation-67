import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoleEffects } from '../src/role-effects';
import { CoopSimulation } from '../src/coop';
import { NET } from '../src/net/config';

function party(){
  const s=new CoopSimulation(),scene=new THREE.Scene(),effects=new RoleEffects(scene);
  const members=(['guardian','engineer','scout','assault'] as const).map((role,i)=>{
    const m=s.addMember(-1-i,'P'+i,i);s.assignRole(m,role);return m;
  });
  s.start();
  const friends=members.map((m,i)=>{
    m.shield=0;
    return Object.assign(m.tank,{x:i*2,z:0});
  });
  const fields=scene.children.filter(g=>g.name==='squad-field');
  const motes=scene.getObjectByName('role-particles') as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const surface=(i:number)=>(fields[i].children[1] as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>);
  return {s,members,friends,scene,effects,fields,motes,surface};
}

test('Bastion follows the displayed hull and host radius, ripples on blocks, then clears on reset',()=>{
  const {s,members,friends,effects,fields,surface}=party();
  const [guard,engineer]=friends;
  guard.talents=['canopy'];guard.netPower=members[0].powerTime=7;
  effects.update(friends,1,false,false,t=>({x:t.x+.1,z:t.z-.1}));
  assert.equal(fields[0].position.x,.1);
  assert.equal(fields[0].scale.x,7);assert.equal(fields[0].scale.z,7);
  assert(surface(0).visible);assert(!surface(0).material.depthWrite);
  s.damageTank(engineer,5);
  const blocked=s.drainEvents().find(e=>e.type==='shield')!;
  effects.block(blocked,friends,1);
  effects.update(friends,1.25,false);
  const u=surface(0).material.uniforms;
  assert.equal(u.age.value,.25);assert.equal(u.impact.value.x,2/7);
  effects.update(friends,1.3,true);
  assert.equal(u.time.value,0);assert.equal(u.age.value,1);assert.equal(u.surge.value,0);
  effects.reset();
  assert(fields.every(g=>!g.visible));
  effects.update(friends,1.4,false);assert.equal(u.age.value,1);
  guard.netPower=0;
  effects.update(friends,1.45,false);
  assert(fields.every(g=>!g.visible));
});

test('repair range, actual healing, and reduced motion are distinct signals',()=>{
  const {friends,effects,fields,motes,surface}=party();
  const [patient,engineer,scout,attacker]=friends;
  patient.hp-=1;engineer.talents=['field'];
  effects.update(friends,1,false);
  assert(fields[0].visible);assert.equal(fields[0].scale.x,6.5);
  assert(!surface(0).visible);assert(!motes.visible);
  patient.netRepairing=true;
  effects.update(friends,2,true);
  assert.equal(motes.geometry.instanceCount,3);
  patient.netRepairing=false;patient.hp=patient.maxHp;
  scout.netPower=attacker.netPower=6;
  effects.update(friends,3,false);
  assert(!fields[0].visible);assert(motes.geometry.instanceCount>3);
  effects.update(friends,3.2,true);
  assert(!motes.visible);
});

test('overlapping domes attenuate without growing the scene or leaving stale particles',()=>{
  const {scene,friends,effects,fields,motes,surface}=party();
  const initial=scene.children.length;
  for(const t of friends){t.role='guardian';t.netPower=5;}
  effects.update(friends,1,false);
  assert.equal(fields.filter(g=>g.visible).length,NET.players);
  assert(surface(0).material.uniforms.strength.value<1);
  friends[0].netInactive=true;friends[1].hp=0;
  effects.update(friends,2,false);
  assert.equal(fields.filter(g=>g.visible).length,2);
  for(const t of friends){t.role='scout';t.netInactive=false;t.hp=10;}
  for(let i=0;i<600;i++)effects.update(friends,3+i*.1,false);
  assert.equal(scene.children.length,initial);
  assert(motes.visible);assert(motes.geometry.instanceCount<=24);
  effects.reset();assert(!motes.visible);assert(fields.every(g=>!g.visible));
});
