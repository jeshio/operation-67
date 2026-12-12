import test from 'node:test';
import assert from 'node:assert/strict';
import { artilleryPosition, mortarMuzzle } from '../src/artillery';
import { Simulation } from '../src/simulation';

function field(){
  const sim=new Simulation();
  sim.start(false);
  sim.obstacles=[];
  sim.player.x=0;sim.player.z=4;
  sim.drainEvents();
  return sim;
}

test('mortar launches from its barrel and hits once when the shell meets the marked zone',()=>{
  const sim=field(), mortar=sim.createEnemy('mortar',{x:0,z:-4});
  mortar.cooldown=0;
  sim.updateEnemy(mortar,1/60);
  const hazard=sim.hazards[0], muzzle=mortarMuzzle(mortar);
  assert.deepEqual(hazard.artillery?.from,muzzle);
  assert.equal(hazard.artillery?.style,'shell');
  const events=sim.drainEvents();
  assert(events.some(e=>e.type==='launch'&&e.y===muzzle.y&&e.source===mortar.id));
  const {hp}=sim.player, flight=hazard.artillery!;
  assert(artilleryPosition(flight,hazard,.5).y>muzzle.y);
  assert.deepEqual(artilleryPosition(flight,hazard,1),{x:hazard.x,z:hazard.z,y:0});
  sim.updateHazards(flight.duration-.1);
  assert.equal(sim.player.hp,hp);
  sim.updateHazards(.11);
  assert.equal(sim.player.hp,hp-hazard.damage);
  const impact=sim.drainEvents();
  assert.equal(impact.filter(e=>e.type==='explode'&&e.artillery==='shell').length,1);
  assert.equal(impact.filter(e=>e.type==='hit').length,1);
  sim.updateHazards(.1);
  assert.equal(sim.player.hp,hp-hazard.damage);
});

test('the blast checks the marked radius at impact and does not damage late entrants',()=>{
  const sim=field(), impact={x:0,z:0};
  sim.launchArtillery(20,{x:-10,z:5,y:2},impact,{duration:1,damage:19,radius:2,style:'rocket'});
  sim.player.z=2.01;
  sim.updateHazards(1);
  assert.equal(sim.player.hp,sim.player.maxHp);
  sim.player.z=1.99;
  sim.updateHazards(.1);
  assert.equal(sim.player.hp,sim.player.maxHp);
});

test('Grad fires airborne rockets for its circular and corridor patterns',()=>{
  const sim=field(), boss=sim.createEnemy('hail',{x:0,z:-5});
  for(const [attack,kind] of ['circle','line'].entries()){
    boss.attack=attack;boss.state='move';boss.cooldown=0;sim.hazards=[];
    sim.updateEnemy(boss,1/60);
    assert(sim.hazards.length>=3);
    assert(sim.hazards.every(h=>h.kind===kind&&h.artillery?.style==='rocket'&&h.artillery.from.y>0));
  }
});
