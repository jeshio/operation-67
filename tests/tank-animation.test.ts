import assert from 'node:assert/strict';
import test from 'node:test';
import { TankAnimation,pitch,TrackBatches } from '../src/tank-animation';
import { HULL } from '../src/tank-shape';
import * as THREE from 'three';
import { Emitter, Exhaust, terrain } from '../src/tank-exhaust';
import { Suspension } from '../src/drive-motion';
import { Simulation } from '../src/simulation';
import { buildTankModel } from '../src/tank-model';
import { TankCondition } from '../src/tank-condition';
import { buildMachine } from '../src/melee-model';
import { buildGunner } from '../src/ranged-model';
import { buildFactory } from '../src/factory-model';
import { buildFoundry } from '../src/foundry-model';
import { buildArsenal } from '../src/arsenal-model';

test('tracks follow displacement and pivot independently across the yaw seam',()=>{
  for(const hz of [30,60,120]){
    const anim=new TankAnimation(),dt=1/hz;
    for(let i=0;i<=hz;i++)anim.move({x:0,z:i/hz},0,dt);
    assert.ok(Math.abs(anim.phase.z-1/pitch%1)<1e-6);
    assert.ok(Math.abs(anim.phase.x-1/.304)<1e-6);
    assert.equal(anim.phase.x,anim.phase.y);
    for(let i=hz-1;i>=0;i--)anim.move({x:0,z:i/hz},0,dt);
    assert.ok(Math.abs(anim.phase.x)<1e-6);
    assert.ok(anim.left<0&&anim.right<0);
    anim.reset();
    anim.move({x:0,z:0},Math.PI-dt,dt);
    anim.move({x:0,z:0},-Math.PI+dt,dt);
    assert.ok(Math.abs(anim.left-2*HULL.trackX)<1e-6);
    assert.equal(anim.right,-anim.left);
    const phase=anim.phase.clone();
    anim.move({x:1,z:0},0,0);
    anim.move({x:10,z:0},0,dt);
    assert.deepEqual(anim.phase,phase);
    assert.equal(anim.speed,0);
  }
});

test('exhaust trails stay in world space, fade, respect visibility and remain bounded',()=>{
  const effect=new Exhaust(new THREE.Scene()),e=new Emitter(),anim=new TankAnimation();
  const at=new THREE.Vector3(0,0,0),t=new Simulation().player;
  anim.speed=24;
  for(let n=0;n<180;n++){
    effect.emit(e,t,at,0,1,anim,1/60,1,true);
    effect.draw(1/60);
  }
  assert.ok(effect.mesh.count>0&&effect.mesh.count<=96);
  at.z=30;
  const mat=new THREE.Matrix4();
  effect.mesh.getMatrixAt(0,mat);
  assert.ok(mat.elements[14]<2);
  effect.hide(t.id);effect.draw(0);
  assert.equal(effect.mesh.count,0);
  for(let n=0;n<200;n++)effect.emit(e,t,at,0,1,anim,.1,1,true);
  effect.draw(0);
  assert.equal(effect.mesh.count,96);
  effect.draw(1);
  assert.equal(effect.mesh.visible,false);
  assert.ok(terrain(4).amount<terrain().amount);
  const deck=terrain(0,{x:-6,z:0});
  assert.ok(deck.amount<terrain(2).amount);
  assert.equal(terrain(0,{x:-1.2,z:0}),deck,'the level approach is still part of the deck');
  assert.equal(terrain(0,{x:3.4,z:0}),terrain(),'a high snow ridge still throws snow');
  assert.equal(terrain(0,{x:-9.5,z:4}),terrain(),'the river bank between bridges is snow');
});

test('artillery reacts to recoil along the firing axis without modifying combat state',()=>{
  const tank=new Simulation().player;
  tank.role='artillery';tank.recoil=1;tank.angle=Math.PI/2;
  const before=structuredClone(tank);
  const ride=new Suspension().sample(tank,tank,0,0,1/60);
  assert.ok(ride.roll>.04);
  assert.deepEqual(tank,before);
});

test('one batch per visible level keeps independent transforms, rim colours and phases',()=>{
  const scene=new THREE.Scene(),gear=new TrackBatches(scene);
  const field=[0xff0000,0x00ff00].map((color,i)=>{
    const model=buildTankModel('light',true,new THREE.MeshStandardMaterial({color}),0,false,undefined,true);
    const root=new THREE.Group();
    root.position.x=4+i;
    root.add(model.tracks!);
    gear.add(model.tracks!,new THREE.Vector4(i,.3,.2,.1));
    return model;
  });
  gear.flush();
  assert.equal(scene.children.length,1);
  const batch=scene.children[0] as THREE.InstancedMesh;
  assert.equal(batch.count,2);
  assert.equal(batch.geometry.attributes.hubColor.getX(0),1);
  assert.equal(batch.geometry.attributes.hubColor.getY(1),1);
  assert.equal(batch.geometry.attributes.trackPhase.getX(1),1);
  const matrix=new THREE.Matrix4();
  batch.getMatrixAt(1,matrix);
  assert.equal(matrix.elements[12],5);
  gear.clear();
  field[0].setDetail(0);
  gear.add(field[0].tracks!,new THREE.Vector4());
  gear.flush();
  assert.equal(batch.visible,false);
  assert.equal(batch.count,0);
  assert.equal(scene.children.length,2);
});

test('operation wheels rotate separately from their hull, tools and other instances',()=>{
  for(const make of [()=>buildMachine('saw'),()=>buildMachine('drill'),()=>buildGunner('squall'),
    ()=>buildGunner('barrier'),...[1,2,3].map(n=>()=>buildGunner('hail',n)),buildFactory,buildArsenal,buildFoundry]){
    const build=()=>{
      const rig=make(),root=new THREE.Group();
      root.add(rig.body,rig.turret);
      const condition=new TankCondition(root,'hull' in rig?rig.hull:rig.body,rig.turret);
      const moving=new Set<THREE.Material>();
      root.traverse(o=>{
        if(!(o instanceof THREE.Mesh)||!o.geometry.userData.axle)return;
        const tread=o.geometry.getAttribute('tread');
        assert.equal(tread.count,o.geometry.getAttribute('position').count);
        assert.ok(tread.array.some((v:number)=>v>0));
        assert.ok(root.userData.ownedMaterials.includes(o.material));
        moving.add(o.material);
      });
      assert.equal(moving.size,make===buildFoundry||make===buildArsenal?2:1,rig.body.name);
      assert.ok(condition.wheels,rig.body.name);
      return condition.wheels;
    };
    const a=build(),b=build();
    a.move({x:0,z:0},0,1/60);
    a.move({x:0,z:0},.04,1/60);
    assert.ok(a.phase.x>0);
    assert.equal(a.phase.x,-a.phase.y);
    assert.equal(b.phase.length(),0);
  }
});

test('each belt faces outwards and wraps an integer number of links',()=>{
  const model=buildTankModel('light',true,new THREE.MeshStandardMaterial(),0,false,undefined,true);
  for(const detail of [0,1] as const){
    model.setDetail(detail);
    const {position,normal,tread}=model.tracks!.geometry.attributes;
    let vertices=0,links=0;
    for(let i=0;i<tread.count;i++){
      if(tread.getX(i)!==-1)continue;
      vertices++;
      const dot=(position.getY(i)-.36)*normal.getY(i)+position.getZ(i)*normal.getZ(i);
      assert.ok(dot>0);
      links=Math.max(links,tread.getY(i));
    }
    assert.equal(vertices,64);
    assert.equal(links,28);
  }
});

test('near and medium wheel faces retain all six rims and both centre hub colours',()=>{
  const model=buildTankModel('light',true,new THREE.MeshStandardMaterial(),0,false,undefined,true);
  for(const [level,budget] of [[0,220],[1,100],[2,50]] as const){
    model.setDetail(level);
    const g=model.tracks!.geometry;
    assert.ok(g.index!.count/3<=budget);
    if(level===2)continue;
    const {position,tread}=g.attributes;
    const hubs=new Set<string>();
    for(let i=0;i<tread.count;i++){
      const kind=tread.getX(i);
      if(kind<2)continue;
      const z=tread.getY(i);
      assert.equal(kind,z===0?3:2);
      const radius=Math.hypot(position.getY(i)-.36,position.getZ(i)-z);
      assert.ok(Math.abs(radius-.304)<1e-6);
      hubs.add(Math.sign(position.getX(i))+'/'+Math.round(z*100));
    }
    assert.deepEqual([...hubs].sort(),['-1/-65','-1/0','-1/65','1/-65','1/0','1/65']);
  }
});
