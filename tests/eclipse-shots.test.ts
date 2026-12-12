import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CONFIG } from '../src/config';
import { EclipseShots } from '../src/eclipse-shots';
import { practiceBattle } from '../src/qa-eclipse-scenario';
import { infect, updateShade } from '../src/eclipse';
import { GameAudio } from '../src/audio';
import { buildWeaponReports } from '../src/weapon-audio';
import { NET } from '../src/net/config';

function volley(){
  const {sim,driver}=practiceBattle('guardian','bosses');
  sim.obstacles=[];
  const boss=sim.createEnemy('citadel',{x:0,z:0});
  infect(sim,boss,'crimson');
  boss.shade!.special=0;boss.cooldown=1;
  updateShade(sim,boss,1/NET.tickRate,[driver.tank]);
  const events=sim.drainEvents().filter(e=>e.type==='shot');
  assert.equal(events.length,14);
  const scene=new THREE.Scene(),view=new EclipseShots(scene);
  const mesh=scene.getObjectByName('eclipse-shots') as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  return {sim,events,view,mesh,scene};
}

test('one crown per Citadel volley, with separate live rounds and no residual trail',()=>{
  const {sim,events,view,mesh,scene}=volley();
  const before=structuredClone(sim.bullets);
  view.handle(events,1);
  view.begin(1.05,false);
  for(const b of sim.bullets)assert(view.add(b,b,false));
  view.flush();
  assert.equal(mesh.geometry.instanceCount,15);
  assert.equal(view.bullets,14);
  assert.equal(scene.children.length,1);
  assert(mesh.visible&&mesh.material.depthTest&&!mesh.material.depthWrite);
  assert.deepEqual(sim.bullets,before);
  assert.equal(mesh.geometry.getAttribute('flight').getW(1),0);
  view.begin(1.6,false);
  const b=sim.bullets[0];
  const pose={x:b.x,z:b.z+.75};
  view.add({...b,life:b.life-.1,z:b.z+1},pose,false);
  view.flush();
  assert.equal(mesh.geometry.instanceCount,1);
  assert(Math.abs(mesh.geometry.getAttribute('origin').getZ(0)-pose.z)<1e-5);
  assert.equal(mesh.geometry.getAttribute('flight').getW(0),.75);
  view.begin(1.7,false);view.flush();
  assert(!mesh.visible);
});

test('cosmetic bursts cannot displace projectiles, and reduced motion suppresses flashes',()=>{
  const {sim,view,mesh,events}=volley();
  const b={...sim.bullets[0],life:2};
  view.handle(Array.from({length:300},(_,i)=>({...events[0],source:i})),1);
  view.begin(1.02,false);
  for(let i=0;i<CONFIG.limits.bullets;i++)assert(view.add({...b,id:i},b,false));
  assert(!view.add(b,b,false));view.flush();
  assert(mesh.geometry.instanceCount<=mesh.geometry.getAttribute('origin').count);
  view.begin(1.03,true);view.add(b,b,true);view.flush();
  assert.equal(mesh.geometry.instanceCount,1);
  assert(mesh.geometry.getAttribute('flight').getW(0)<1);
  assert.equal(mesh.material.uniforms.clock.value,0);
  view.handle(events,2);view.reset();view.begin(2.1,false);view.flush();
  assert(!mesh.visible);assert.equal(view.bullets,0);
});

test('cover gets an Eclipse impact at the collision point, friendly hits and shield blocks do not',()=>{
  const {sim,view,mesh}=volley();
  sim.bullets=sim.bullets.slice(0,1);
  const b=sim.bullets[0];
  Object.assign(b,{x:0,z:0,vx:0,vz:10});
  sim.obstacles=[{id:2,x:0,z:2,w:2,d:1,kind:'cover',hp:Infinity}];
  sim.updateBullets(.2);
  assert.equal(sim.bullets.length,0);
  const [hit]=sim.drainEvents();
  assert.equal(hit.type,'hit');assert.equal(hit.owner,'enemy');
  assert.equal(hit.weapon,'citadel');assert.equal(hit.y,b.y);
  assert(hit.z<1.5);
  view.handle([hit,{...hit,owner:'roma',source:-1,actorId:-1},{...hit,type:'shield',owner:'roma',actorId:-1}],1);
  view.begin(1.04,false);view.flush();
  assert.equal(mesh.geometry.instanceCount,1);
  assert(Math.abs(mesh.geometry.getAttribute('origin').getZ(0)-hit.z)<1e-5);
});

test('a radial attack uses one sound per caster and tick, with ordinary reports outside Eclipse',()=>{
  const {events,sim}=volley();
  const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
  const played:string[]=[];
  Object.assign(audio,{ctx:{state:'running'},weaponReport:(name:string)=>played.push(name)});
  const first=events[0];
  audio.handle([...events,{...first,tick:first.tick!+1},{...first,source:99},{...first,owner:'roma'}],sim);
  assert.deepEqual(played,['eclipse','eclipse','eclipse','cannon']);
  delete sim.expedition!.eclipse;
  audio.handle([first],sim);
  assert.equal(played.at(-1),'cannon');
  const reports=buildWeaponReports({createBuffer(_channels:number,size:number){
    const data=new Float32Array(size);return {getChannelData:()=>data};
  }} as unknown as BaseAudioContext);
  const samples=reports.eclipse.getChannelData(0);
  assert(samples.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
  assert(samples.some(v=>Math.abs(v)>.2));assert(Math.abs(samples.at(-1)!)<.01);
});
