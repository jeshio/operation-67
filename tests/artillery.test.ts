import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { artilleryPosition, mortarMuzzle, playerMuzzle } from '../src/artillery';
import { ArtilleryView } from '../src/artillery-view';
import { crossingHeight } from '../src/crossing-height';
import { seatArtillery } from '../src/drive-effects';
import { buildTankModel } from '../src/tank-model';
import { GUN, ARTILLERY_GUN } from '../src/weapons';
import { practiceDistrict } from '../src/qa-eclipse-scenario';
import { emptyInput } from '../src/simulation';
import { Simulation } from '../src/simulation';

function field(){
  const sim=new Simulation();
  sim.start(false);
  sim.obstacles=[];
  sim.player.x=0;sim.player.z=4;
  sim.drainEvents();
  return sim;
}

test('player shells leave the recoiling model, arc independently of the tank and vanish on impact',()=>{
  const {sim,driver}=practiceDistrict('artillery',0);
  const t=driver.tank;
  const aim={x:t.x+30,z:t.z-10};
  sim.updateAll(1/60,new Map([[t.id,{...emptyInput(),aim,fire:true}]]));
  const cast=t.cast;
  assert(cast&&!cast.echo);
  assert.equal(t.recoil,1);
  const model=buildTankModel('light',true,new THREE.MeshStandardMaterial(),0,false,'artillery');
  model.turret.position.set(t.x,GUN.turretY+GUN.rootY,t.z);
  model.turret.rotation.y=t.angle;
  model.gun.position.z=-ARTILLERY_GUN.recoil*t.recoil;
  const muzzle=model.gun.localToWorld(new THREE.Vector3(0,GUN.y,GUN.normalTip));
  const from=playerMuzzle(t);
  assert(muzzle.distanceTo(from)<1e-6);
  assert.deepEqual(cast.from,from);
  assert(Math.abs(Math.hypot(cast.x-t.x,cast.z-t.z)-17)<1e-6);
  const view=new ArtilleryView();
  const [wake,rounds]=view.root.children as THREE.InstancedMesh[];
  function sample(time:number,still=false){
    sim.elapsed=time;
    view.update([],0,still,undefined,sim);
    const matrix=new THREE.Matrix4();
    rounds.getMatrixAt(0,matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  }
  model.turret.position.y+=crossingHeight(t.x,t.z);
  seatArtillery(model.gun,t,t.angle,crossingHeight);
  const raised=model.gun.localToWorld(new THREE.Vector3(0,GUN.y,GUN.normalTip));
  assert(sample(sim.elapsed).distanceTo(raised)<1e-5);
  assert(Math.abs(raised.y-from.y-crossingHeight(from.x,from.z))<1e-6);
  assert.deepEqual(cast.from,from);
  seatArtillery(model.gun,t,t.angle);
  assert.equal(model.gun.position.y,0);
  t.x-=4;t.z+=1;t.angle+=Math.PI;
  const mid=sample(cast.until-.23);
  assert(mid.y>from.y);
  assert(Math.abs(mid.x-(from.x+cast.x)/2)<1e-5);
  assert(Math.abs(mid.z-(from.z+cast.z)/2)<1e-5);
  assert(wake.count>1);
  const count=wake.count;
  const fall=sample(cast.until-.01,true);
  assert(fall.y<mid.y&&Math.hypot(fall.x-cast.x,fall.z-cast.z)<.5);
  assert(wake.count<count);
  sample(cast.until);
  assert.equal(rounds.count,0);assert.equal(wake.count,0);
  t.cast={x:cast.x,z:cast.z,r:cast.r,until:sim.elapsed+.2,damage:1,echo:true};
  sample(sim.elapsed);
  assert.equal(rounds.count,0);
});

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
