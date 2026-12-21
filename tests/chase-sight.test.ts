import test from 'node:test';
import assert from 'node:assert/strict';
import { ChaseAwareness } from '../src/chase-awareness';
import { guidePosition, usefulPickup } from '../src/chase-directions';
import { hullLabels, ReloadRing, sightTarget } from '../src/chase-sight';
import { CONFIG } from '../src/config';
import type { LabelRect } from '../src/loot-labels';
import { Simulation, type Pickup } from '../src/simulation';
import { calculateLayout } from '../src/view';

function field(){
  const sim=new Simulation();
  sim.start(false);
  sim.obstacles=[];
  Object.assign(sim.player,{x:0,z:0,angle:0,bodyAngle:Math.PI});
  return sim;
}

test('rapid and boosted fire never flash a reload ring, even between consecutive shots',()=>{
  const ring=new ReloadRing();
  for(const remaining of [-1,CONFIG.player.cooldown,.15,.016,.3,.02,.15,.075,0,.499]){
    assert.equal(ring.update(remaining),undefined);
  }
});

test('long reloads stay visible through the final fraction and reset on a new shot or view change',()=>{
  const ring=new ReloadRing();
  assert.equal(ring.update(1.2),0);
  assert.equal(ring.update(.3),.75);
  assert.equal(ring.update(.5),0);
  assert.equal(ring.update(.25),.5);
  assert.equal(ring.update(0),undefined);
  assert.equal(ring.update(.78),0);
  assert.equal(ring.update(.01),1-.01/.78);
  assert.equal(ring.update(.15),undefined);
  assert.equal(ring.update(.78),0);
  ring.reset();
  assert.equal(ring.update(.04),undefined);
});

test('the sight follows the gun and the nearest exposed hull, including a block before the muzzle',()=>{
  const sim=field();
  const near=sim.createEnemy('light',{x:0,z:6}),far=sim.createEnemy('shooter',{x:0,z:11});
  const side=sim.createEnemy('light',{x:5,z:0});
  sim.enemies=[far,side,near];
  assert.equal(sightTarget(sim,sim.enemies,0),near);
  assert.equal(sightTarget(sim,sim.enemies,Math.PI/2),side);
  assert.equal(sightTarget(sim,sim.enemies,Math.PI),undefined);
  const wall={id:99,x:0,z:8,w:2,d:.5,hp:50,kind:'cover' as const};
  sim.obstacles=[wall];
  assert.equal(sightTarget(sim,sim.enemies,0),near);
  for(wall.z of [3,.9])assert.equal(sightTarget(sim,sim.enemies,0),undefined);
  sim.player.role='artillery';
  assert.equal(sightTarget(sim,sim.enemies,0,{x:0,z:10}),far);
  assert.equal(sightTarget(sim,sim.enemies,0,{x:0,z:-6}),undefined);
});

test('distant contacts can have bars outside radar range without exposing hidden or inactive opponents',()=>{
  const sim=field(),state=new ChaseAwareness();
  const distant=sim.createEnemy('light',{x:0,z:20});
  const hidden=sim.createEnemy('light',{x:0,z:4});
  Object.assign(hidden,{shade:{vanish:1}});
  const dead=sim.createEnemy('light',{x:0,z:3});
  dead.hp=0;
  sim.enemies=[dead,hidden,distant];
  sim.allies=[sim.player,{...sim.player,id:-2,x:17},{...sim.player,id:-3,netInactive:true}];
  state.update(sim,0,.016);
  assert.deepEqual(state.hostiles,[distant]);
  assert.deepEqual(state.allies.map(a=>a.id),[-2]);
  assert.equal(state.contacts.length,0);
  assert.equal(sightTarget(sim,state.hostiles,0),distant);
  state.reset();
  assert.equal(state.allies.length+state.hostiles.length,0);
});

test('bars give the selected tank priority, avoid the reticle and skip occluded tanks',()=>{
  const sim=field(),layout=calculateLayout(390,844,true);
  const near=sim.createEnemy('light',{x:0,z:5}),far=sim.createEnemy('light',{x:0,z:11});
  const view={layout,screen:()=>({x:195,y:389}),pixelsPerUnit:()=>18};
  sim.obstacles=[{id:4,x:0,z:8,w:3,d:1,hp:100,kind:'cover'}];
  const labels=hullLabels(sim,[far,near],near,view);
  assert.deepEqual(labels.map(l=>l.id),[near.id]);
  assert(labels[0].focused&&labels[0].barY<844*.48-22);
  sim.obstacles=[];
  const visible=hullLabels(sim,[far,near],near,view);
  assert(visible[0].focused);
  assert(visible.slice(1).every(l=>Math.abs(l.barY-visible[0].barY)>=20));
});

test('guides rotate with the camera, avoid reserved spots and separate rear markers',()=>{
  const player={x:0,z:0},target={x:10,z:0};
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000);
    const occupied:LabelRect[]=[];
    const left=guidePosition(layout,occupied,player,target,0)!;
    const right=guidePosition(layout,occupied,player,target,Math.PI)!;
    assert(left.x<w/2&&left.angle<0&&right.x>w/2&&right.angle>0);
    const rear=guidePosition(layout,occupied,player,target,-Math.PI/2)!;
    const next=guidePosition(layout,occupied,player,target,-Math.PI/2)!;
    assert(rear.y>h/2&&Math.abs(rear.x-next.x)>=40);
    assert(occupied.every(b=>b.left>=0&&b.top>=0&&b.left+b.width<=w&&b.top+b.height<=h));
  }
});

test('bonus directions drop unusable, expired and mid-flight pickups',()=>{
  const sim=field();
  const p:Pickup={id:3,x:0,z:6,life:8,kind:'heal'};
  sim.player.hp=sim.player.maxHp;
  assert(!usefulPickup(sim,p));
  sim.player.hp-=1;
  assert(usefulPickup(sim,p));
  assert(!usefulPickup(sim,{...p,life:0}));
  assert(!usefulPickup(sim,{...p,flight:{from:sim.player,remaining:1,delay:0}}));
  assert(!usefulPickup(sim,{...p,kind:'module',module:'repair'}));
  sim.charge=CONFIG.power.max;
  assert(!usefulPickup(sim,{...p,kind:'charge'}));
  assert(usefulPickup(sim,{...p,kind:'rapid'}));
});
