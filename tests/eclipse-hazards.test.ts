import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BALANCE, CONFIG } from '../src/config';
import { SOUND_WAVE, infect, shadeKind, updateShade, waveArrival } from '../src/eclipse';
import { EclipseHazards } from '../src/eclipse-hazards';
import { EclipseShots } from '../src/eclipse-shots';
import { ArtilleryView } from '../src/artillery-view';
import { artilleryPosition } from '../src/artillery';
import { GameAudio } from '../src/audio';
import { practiceBattle } from '../src/qa-eclipse-scenario';
import { type GameEvent } from '../src/simulation';

function attack(kind:'bell'|'mourner'|'hive'){
  const {sim,driver}=practiceBattle('guardian','bosses');
  sim.obstacles=[];
  const e=sim.createEnemy(shadeKind(kind),{x:0,z:0});
  infect(sim,e,kind);
  e.shade!.special=0;
  updateShade(sim,e,1/60,[driver.tank]);
  const scene=new THREE.Scene(),view=new EclipseHazards(scene);
  const get=(name:string)=>scene.getObjectByName('eclipse-'+name) as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  return {sim,driver,e,scene,view,zone:sim.hazards[0],get};
}

test('the chime is an annulus at the authoritative radius, even with no caster left',()=>{
  for(const kind of ['bell','mourner'] as const){
    const {view,sim,zone,get}=attack(kind);
    assert(zone.ring);assert.equal(zone.life,SOUND_WAVE[kind]/SOUND_WAVE.speed);
    assert.equal(sim.drainEvents().find(e=>e.type==='warning')?.weapon,kind);
    const seal=get('seals'),front=get('fronts');
    view.update(sim.hazards,false);
    assert(seal.visible&&!front.visible);
    for(let i=0;i<88;i++)sim.updateHazards(1/60);
    assert.equal(sim.drainEvents().filter(e=>e.type==='explode'&&e.weapon==='ring').length,1);
    view.update(sim.hazards,false);
    assert(!seal.visible&&front.visible&&!get('fangs').visible);
    assert.equal(front.material.uniforms.halfWidth.value,SOUND_WAVE.halfWidth);
    const attributes=front.geometry.attributes;
    assert.equal(attributes.wave.getX(0),kind==='bell'?1:2);
    assert(Math.abs(attributes.zone.getZ(0)-zone.radius)<1e-5);
    view.update([],true);
    assert(!front.visible);
  }
});

test('the dash cue is local to the incoming edge, ignoring a safe centre, missed and spent waves',()=>{
  const {driver,zone}=attack('bell');
  const t=driver.tank;
  t.x=zone.x;t.z=zone.z;
  assert.equal(waveArrival(zone,t),Infinity);
  t.x+=zone.radius+SOUND_WAVE.halfWidth+CONFIG.player.radius+SOUND_WAVE.speed*.24;
  assert(waveArrival(zone,t)>1.4);
  zone.delay=0;
  assert(Math.abs(waveArrival(zone,t)-.24)<1e-5);
  zone.hitPlayers=[t.id];
  assert.equal(waveArrival(zone,t),Infinity);
  zone.hitPlayers=[];zone.radius+=5;
  assert.equal(waveArrival(zone,t),Infinity);
});

test('a marked area erupts only at impact and never leaves spikes on reset or with reduced motion',()=>{
  const {sim,view,zone,get,scene}=attack('hive');
  const seal=get('seals'),spikes=get('fangs');
  const before=structuredClone(zone);
  view.update(sim.hazards,false);
  assert(seal.visible&&!spikes.visible);assert.deepEqual(zone,before);
  assert.equal(seal.geometry.attributes.zone.getZ(0),zone.radius);
  for(let i=0;i<90;i++)sim.updateHazards(1/60);
  assert(zone.hit);
  view.update(sim.hazards,false);assert(spikes.visible);
  view.update(sim.hazards,true);assert(seal.visible&&!spikes.visible&&seal.material.uniforms.still.value);
  const crowd=Array.from({length:BALANCE.hazards},(_,id)=>({...zone,id}));
  view.update(crowd,false);
  assert.equal(spikes.geometry.instanceCount,BALANCE.hazards);
  assert.equal(scene.children.length,3);
  view.reset();assert(scene.children.every(mesh=>!mesh.visible));
});

test('the Eclipse mortar eye follows the original arc and disappears on impact',()=>{
  const {scene,sim}=attack('hive');
  const flight=new ArtilleryView(),shots=new EclipseShots(scene);
  sim.hazards=[];
  sim.launchArtillery(3,{x:-5,y:1,z:0},{x:5,z:0},{duration:1,damage:18,radius:1.8,style:'shell'});
  sim.updateHazards(.5);
  const h=sim.hazards[0],p=artilleryPosition(h.artillery!,h,.5);
  shots.begin(0,false);flight.update(sim.hazards,0,false,shots);
  shots.flush();
  const g=(scene.getObjectByName('eclipse-shots') as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry;
  assert.equal(g.instanceCount,1);
  assert(Math.abs(g.attributes.origin.getY(0)-p.y)<1e-5);
  for(let i=0;i<31;i++)sim.updateHazards(1/60);
  shots.begin(31/60,false);flight.update(sim.hazards,0,false,shots);shots.flush();
  assert.equal(g.instanceCount,0);
  assert.equal(sim.hazards[0].hit,true);
});

test('one caster targeting four drivers plays one warning and one impact without swallowing the bell',()=>{
  const {sim,driver,e}=attack('bell');
  for(let i=0;i<4;i++)sim.addHazard(e,driver.tank,2.1,1.3,1);
  const events:GameEvent[]=sim.drainEvents();
  for(let i=0;i<90;i++)sim.updateHazards(1/60);
  events.push(...sim.drainEvents().filter(e=>e.type==='explode'));
  const audio=new GameAudio({muted:false,narratorMuted:true,musicMuted:true});
  const played:string[]=[];
  Object.assign(audio,{ctx:{state:'running'},weaponReport:(name:string)=>played.push(name),tone:()=>played.push('tone'),burst:()=>played.push('burst')});
  audio.handle(events,sim);
  assert.deepEqual(played,['toll','tone','tone','eclipse','burst','toll','tone']);
});
