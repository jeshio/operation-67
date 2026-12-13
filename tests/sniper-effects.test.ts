import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BALANCE } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { EclipseShots } from '../src/eclipse-shots';
import { infect, updateShade } from '../src/eclipse';
import { practiceBattle } from '../src/qa-eclipse-scenario';
import { SniperEffects, sniperRay } from '../src/sniper-effects';
import { isSniperLine, SNIPER } from '../src/weapons';

type Batch=THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
const close=(a:number,b:number)=>assert(Math.abs(a-b)<.0001,a+' != '+b);

function encounter(){
  const s=new CoopSimulation(67,67,0),driver=s.addMember(-1,'Driver',0);
  s.start(false);s.obstacles=[];s.wave=6;driver.shield=0;
  Object.assign(driver.tank,{x:4,z:-5});
  const e=s.createEnemy('sniper',{x:-12,z:-5});
  e.cooldown=0;s.enemies=[e];
  s.drainEvents();s.updateEnemy(e,0);
  const scene=new THREE.Scene(),view=new SniperEffects(scene);
  const mesh=scene.getObjectByName('sniper-effects') as Batch;
  return {s,e,tank:driver.tank,h:s.hazards[0],view,mesh,scene};
}

test('reticle stays on the locked point after a dodge and the real shot expires once',()=>{
  const {s,tank,e,h,view,mesh}=encounter();
  assert(isSniperLine(h));assert.equal(SNIPER.charge,.9);assert.equal(h.delay,SNIPER.charge);assert.equal(h.radius,.32);
  assert.equal(h.damage,20);assert.equal(h.length,30);
  tank.z+=4;
  const before=structuredClone(h);
  view.update(s,false,false);
  const origin=mesh.geometry.getAttribute('origin'),effect=mesh.geometry.getAttribute('effect');
  assert.equal(effect.getX(1),1);close(origin.getX(1),4);close(origin.getZ(1),-5);
  assert.deepEqual(h,before);
  s.updateHazards(.88);assert(!h.hit);
  s.updateHazards(.03);assert(h.hit);
  view.update(s,false,false);
  assert.equal(effect.getX(1),2);assert(effect.getY(1)>1);
  const blasts=s.drainEvents().filter(ev=>ev.type==='explode');
  assert.equal(blasts.length,1);assert.equal(blasts[0].weapon,'sniper');
  assert.equal(blasts[0].source,e.id);assert.equal(tank.hp,tank.maxHp);
  tank.z=-5;
  s.updateHazards(.03);s.updateHazards(.03);
  assert.equal(tank.hp,tank.maxHp-20);
  s.updateHazards(.22);view.update(s,false,false);
  assert(!mesh.visible);assert.equal(mesh.geometry.instanceCount,0);assert.equal(view.count,0);
});

test('arena circles attributed to a sniper still use the area warning',()=>{
  const {s,e,tank}=encounter();
  s.addHazard(e,tank,2.1,1.3,18);
  const area=s.hazards.at(-1)!;
  assert.equal(area.kind,'circle');
  assert.equal(area.sniper,undefined);
  assert(!isSniperLine(area));
});

test('open water, rotating cover and a disappearing crate use the same sight line as the host',()=>{
  const {s,h,tank,view,mesh}=encounter();
  assert(!s.canDrive(h,tank,.64)&&s.lineOfSight(h,tank));
  close(sniperRay(s,h).length,30);
  const crate={id:7,kind:'crate' as const,x:0,z:-5,w:2,d:6,hp:50,yaw:Math.PI/2};
  s.obstacles=[crate];
  const hit=sniperRay(s,h);
  assert(hit.blocked);close(hit.length,12-3-.12);assert(!s.lineOfSight(h,tank));
  view.update(s,false,false);
  assert.equal(mesh.geometry.instanceCount,3); // no lock behind the crate
  for(let i=0;i<55;i++)s.updateHazards(1/60);
  view.update(s,false,false);
  assert.equal(tank.hp,tank.maxHp);
  assert.equal(mesh.geometry.instanceCount,4);
  close(mesh.geometry.getAttribute('origin').getX(3),-3.12);
  s.obstacles=[];view.update(s,false,false);
  assert.equal(mesh.geometry.instanceCount,3);
  assert(!sniperRay(s,h).blocked);
  const edge=sniperRay(s,{...h,x:0,z:0,angle:0});
  close(edge.length,15);assert(!edge.blocked);
});

test('all sniper effects share a bounded draw, stay visible in darkness and obey reduced motion',()=>{
  const {s,h,view,mesh,scene}=encounter();
  const ordinary={...h,blockedByCover:false};
  const missile={...h,artillery:{style:'rocket' as const,duration:1.5,from:{x:1,y:1,z:1}}};
  assert(!isSniperLine(ordinary));assert(!isSniperLine(missile));
  s.hazards=[ordinary,missile];
  view.update(s,false,false);assert(!mesh.visible);
  const night=practiceBattle('guardian','fight',0).sim;
  night.enemies=s.enemies;night.obstacles=[];
  night.hazards=Array.from({length:BALANCE.hazards},(_,i)=>({...h,id:500+i}));
  view.update(night,false,true);
  assert.equal(view.count,BALANCE.hazards);assert.equal(scene.children.length,1);
  assert.equal(mesh.geometry.instanceCount,mesh.geometry.getAttribute('axis').count);
  assert(!mesh.material.depthTest&&mesh.material.uniforms.night.value);
  view.update(night,true,false);
  assert.equal(mesh.geometry.instanceCount,3*BALANCE.hazards);
  assert(mesh.material.depthTest&&mesh.material.uniforms.still.value);
  view.reset();assert(!mesh.visible&&view.count===0);
});

test('Watcher fires a moving eye with a wake bounded by the actual distance flown',()=>{
  const {sim,driver}=practiceBattle('scout','fight');
  sim.obstacles=[];
  const e=sim.createEnemy('sniper',{x:driver.tank.x,z:driver.tank.z-9});
  infect(sim,e,'watcher');e.cooldown=0;
  updateShade(sim,e,1/60,[driver.tank]);
  assert.equal(sim.hazards.length,0);assert.equal(sim.bullets.length,1);
  const b=sim.bullets[0];assert.equal(b.weapon,'sniper');
  const scene=new THREE.Scene(),shots=new EclipseShots(scene);
  const mesh=scene.getObjectByName('eclipse-shots') as Batch;
  const flight=mesh.geometry.getAttribute('flight');
  for(const time of [0,.15,.55]){
    shots.begin(time,false);
    shots.add({...b,life:b.life-time},b,false);shots.flush();
    close(flight.getW(0),Math.min(4.6,Math.hypot(b.vx,b.vz)*time));
    assert.equal(mesh.geometry.getAttribute('style').getX(0),1);
  }
  shots.begin(1,true);shots.add({...b,life:b.life-1},b,true);shots.flush();
  assert(flight.getW(0)<1);
});
