import { TankCondition } from '../src/tank-condition';
import { Simulation } from '../src/simulation';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildTankModel} from '../src/tank-model';
import {ENEMY_META,type EnemyKind} from '../src/config';
import {specialists} from '../src/roles';
import {TankLod,desktopBudget,screenDetail} from '../src/tank-lod';
import { MobileQuality } from '../src/mobile-quality';

const paint=new THREE.MeshStandardMaterial({color:0x278bc4});
type Model=ReturnType<typeof buildTankModel>;
function geometry(model:Model){
  const parts:THREE.BufferGeometry[]=[];
  for(const group of [model.body,model.tracks,model.turret])group?.traverseVisible(m=>{
    if(m instanceof THREE.Mesh)parts.push(m.geometry);
  });
  return parts;
}
function reach(model:Model){
  const geometry=(model.gun.children[0] as THREE.Mesh).geometry;
  geometry.computeBoundingBox();
  return geometry.boundingBox!.max.z;
}
function count(model:Model){
  return geometry(model).reduce((total,g)=>total+g.index!.count/3,0);
}

test('changing detail preserves gun reach and restores cached geometry without changing other instances',()=>{
  const kinds=(Object.keys(ENEMY_META) as EnemyKind[]).filter(k=>ENEMY_META[k].tier==='regular');
  for(const hero of [true,false])for(const kind of hero?['light' as const]:kinds){
    for(const role of hero?[undefined,...specialists]:[undefined]){
      const a=buildTankModel(kind,hero,paint,0,false,role,true);
      const b=buildTankModel(kind,hero,paint,0,false,role,true);
      const medium=count(a),original=geometry(a),tip=reach(a);
      a.setDetail(0);
      assert.ok(count(a)>medium);
      assert.ok(Math.abs(reach(a)-tip)<.001,kind);
      assert.equal(count(b),medium);
      a.setDetail(2);
      assert.ok(count(a)<medium,kind);
      if(!hero)assert.ok(count(a)<=250,kind);
      assert.ok(Math.abs(reach(a)-tip)<.005,kind);
      a.setDetail(1);
      geometry(a).forEach((g,i)=>assert.equal(g,original[i]));
    }
  }
});

test('width thresholds retain the previous level between switching bands',()=>{
  assert.equal(screenDetail(30,0),0);
  assert.equal(screenDetail(30,1),1);
  assert.equal(screenDetail(20,1),1);
  assert.equal(screenDetail(20,2),2);
  assert.equal(screenDetail(32,1),0);
  assert.equal(screenDetail(26,0),1);
  assert.equal(screenDetail(22,2),1);
  assert.equal(screenDetail(17,1),2);
});

test('a contested slot stays stable, vacates offscreen and respects zoom and pause',()=>{
  const lod=new TankLod(),camera=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);
  camera.position.z=10;camera.updateMatrixWorld();
  function frame(x:number,dt=1/60){
    lod.begin(camera,dt);
    for(const [id,pos] of [[0,0],[2,x],[3,2]])
      lod.consider(camera,600,{x:pos,z:0},0,1,id,id===0,false,Math.abs(pos));
    lod.resolve({...desktopBudget,opponents:1});
    return [0,2,3].map(id=>lod.get(id)?.detail);
  }
  assert.deepEqual(frame(1),[0,0,1]);
  for(let i=0;i<120;i++)assert.deepEqual(frame(i%2?2.2:1.8),[0,0,1]);
  assert.deepEqual(frame(50),[0,2,1]);
  for(let i=0;i<20;i++)frame(50);
  assert.deepEqual(frame(50),[0,2,0]);
  camera.zoom=.2;camera.updateProjectionMatrix();
  for(let i=0;i<120;i++)assert.equal(frame(50,0)[2],0);
  for(let i=0;i<60;i++)frame(50);
  assert.equal(frame(50)[2],2);
  lod.reset();
  assert.equal(lod.get(2),undefined);
});

test('mobile detail caps apply even in a close formation and recover after sustained smooth frames',()=>{
  const q=new MobileQuality(),lod=new TankLod();
  const camera=new THREE.PerspectiveCamera(60,1,.1,100);
  camera.position.z=5;camera.updateMatrixWorld();
  function frame(){
    lod.begin(camera,1/60);
    for(let i=0;i<16;i++)lod.consider(camera,800,{x:0,z:0},0,1,i,i===0,i<4,1);
    lod.resolve(q.vehicles);
    return Array.from({length:16},(_,i)=>lod.get(i)).filter(v=>v?.detail===0).length;
  }
  assert.equal(frame(),12);
  for(const count of [9,5,0]){
    for(let i=0;i<40;i++)q.sample(1/20);
    assert.equal(frame(),count);
  }
  assert.equal(lod.get(0)?.detail,1);
  for(let i=0;i<300;i++)q.sample(1/60);
  for(let i=0;i<60;i++)frame();
  assert.equal(frame(),5);
  assert.equal(lod.get(0)?.detail,0);
});

test('a group crossing a projected threshold changes at most two models per frame',()=>{
  const lod=new TankLod(),camera=new THREE.PerspectiveCamera(60,1,.1,100);
  camera.position.z=10;camera.updateMatrixWorld();
  const frame=(z:number)=>{
    lod.begin(camera,1/60);
    for(let id=2;id<14;id++)lod.consider(camera,800,{x:0,z},0,1,id,false,false,10-z);
    lod.resolve(desktopBudget);
    return lod.counts();
  };
  assert.deepEqual(frame(0),[12,0,0]);
  for(let i=0;i<29;i++)assert.deepEqual(frame(-75),[12,0,0]);
  let previous=12;
  for(let i=0;i<15;i++){
    const [near,mid,far]=frame(-75);
    assert.equal(mid,0);
    assert.ok(near<=previous&&previous-near<=2);
    assert.equal(near+far,12);
    previous=near;
  }
  assert.equal(previous,0);
  assert.deepEqual(frame(20),[0,0,0]);
});

test('damage, recoil, kit and role attachments survive a detail round trip',()=>{
  const model=buildTankModel('light',true,paint,1,false,'engineer',true);
  const module=new THREE.Group();
  model.body.add(module);
  model.gun.position.z=-.15;
  model.turret.rotation.y=1.7;
  const root=new THREE.Group();
  root.add(model.body,model.turret);
  const condition=new TankCondition(root,model.body,model.turret);
  const driver=new Simulation().player;
  driver.hp=driver.maxHp*.1;
  condition.update(driver,.3,false,false,.8);
  const top=model.turret.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
  const ink=top.material,glow=ink.emissive.getHex();
  assert.ok(glow);
  for(const d of [0,1,2,0] as const){
    model.setDetail(d);
    assert.equal(top.material,ink);
    assert.equal(ink.emissive.getHex(),glow);
    assert.equal(module.parent,model.body);
    assert.equal(model.gun.position.z,-.15);
    assert.equal(model.turret.rotation.y,1.7);
  }
});
