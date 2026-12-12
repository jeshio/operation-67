import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildTankModel } from '../src/tank-model';
import { obstacleModel,depot } from '../src/arena-models';
import { ENEMY_META,type EnemyKind } from '../src/config';
import { SKINS } from '../src/coop';
import { KITS } from '../src/career';
import { GUN } from '../src/weapons';
import { HULL } from '../src/tank-shape';
import { type Enemy } from '../src/simulation';
import { isRaceBossKind,makeRaceBossCombat } from '../src/race-boss';
import { RaceBossView } from '../src/race-boss-view';
import { TankCondition } from '../src/tank-condition';
import { addModuleParts } from '../src/module-view';

const paint=(color:number)=>new THREE.MeshStandardMaterial({color});
function dimensions(root:THREE.Object3D){
  return new THREE.Box3().setFromObject(root);
}
function close(a:number,b:number){assert(Math.abs(a-b)<.001,`${a} vs ${b}`);}
function budget(...groups:THREE.Group[]){
  let draws=0,triangles=0;
  for(const g of groups)g.traverseVisible(mesh=>{
    if(!(mesh instanceof THREE.Mesh))return;
    draws++;
    const geometry=mesh.geometry;
    triangles+=(geometry.index?.count??geometry.attributes.position.count)/3*
      (mesh instanceof THREE.InstancedMesh?mesh.count:1);
    for(const attr of Object.values(geometry.attributes))assert([...attr.array].every(Number.isFinite));
    for(let i=0;i<geometry.attributes.normal.count;i++){
      const n=new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal,i);
      assert(n.lengthSq()>.95,'empty or degenerate face');
    }
  });
  return {draws,triangles};
}
test('all crew colours and kits keep their geometry on mobile with a more detailed hangar preview',()=>{
  for(const skin of SKINS)for(const [kit] of KITS.entries()){
    const color=paint(skin.color);
    const field=buildTankModel('light',true,color,kit,false);
    const preview=buildTankModel('light',true,color,kit,true);
    const simple=budget(field.body,field.turret),full=budget(preview.body,preview.turret);
    assert(simple.draws<=4&&simple.triangles<700);
    assert(full.triangles>simple.triangles);
    assert.equal((field.body.children[0] as THREE.Mesh).material,color);
    close(dimensions(field.body).min.z,-HULL.trackLength/2);
    close(dimensions(field.gun).max.z,GUN.normalTip);
    close(dimensions(field.powerGuns).max.z,GUN.powerTip);
    assert(!field.powerGuns.visible);
  }
});
test('opponents keep independent moving assemblies and bounded geometry for all modes',()=>{
  for(const kind of Object.keys(ENEMY_META) as EnemyKind[]){
    if(isRaceBossKind(kind)){
      const model=new RaceBossView(kind);
      const combat=makeRaceBossCombat(kind,0,0);
      model.update({raceBoss:combat,maxHp:100,hp:100} as Enemy,{x:2,z:3,bodyAngle:1},.016,1,false);
      const {draws,triangles}=budget(model.root);
      assert(draws<48&&triangles<4200,`${kind} ${draws} ${triangles}`);
      continue;
    }
    const model=buildTankModel(kind,false,paint(ENEMY_META[kind].color),0,false);
    const {draws,triangles}=budget(model.body,model.turret);
    assert(draws<=5&&triangles<850,`${kind} ${draws} ${triangles}`);
    assert.equal(!!model.vents,ENEMY_META[kind].tier==='boss');
    assert.equal(model.gun.parent,model.turret);
    if(kind==='flanker')close(model.body.scale.z,HULL.flankerStretch);
    if(kind==='drill'||kind==='saw')close(dimensions(model.body).max.z,HULL.ramZ+HULL.ramLength/2);
  }
});
test('same colour shares geometry but damage, modules and pose stay local to each player',()=>{
  function crew(){
    const parts=buildTankModel('light',true,paint(SKINS[0].color),1,false);
    const root=new THREE.Group();
    root.add(parts.body,parts.turret);
    addModuleParts(['repair','loader'],parts.body,parts.turret,parts.gun,parts.powerGuns);
    const condition=new TankCondition(root,parts.body,parts.turret);
    return {...parts,root,condition,top:parts.turret.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>};
  }
  const a=crew(),b=crew();
  assert.equal(a.top.geometry,b.top.geometry);
  assert.notEqual(a.top.material,b.top.material);
  a.condition.update({hp:10,maxHp:100,adrenaline:true} as Enemy,1,true,true);
  a.turret.rotation.y=1;
  assert.equal(b.turret.rotation.y,0);
  assert.equal(b.top.material.emissive.getHex(),0);
  assert.notEqual(a.top.material.emissive.getHex(),0);
  assert(a.root.getObjectByName('module-repair'));
  assert(a.root.getObjectByName('module-loader'));
});
test('cover variants use bounded unit geometry across different arena sizes',()=>{
  const wall=obstacleModel({kind:'cover',w:2,d:3},false);
  const larger=obstacleModel({kind:'cover',w:4,d:2},false);
  const crate=obstacleModel({kind:'crate',w:1.3,d:1.3},false);
  assert.equal(wall.geometry,larger.geometry);
  assert.notEqual(crate.geometry,larger.geometry);
  const g=new THREE.Group();g.add(wall,crate,depot());
  assert.equal(budget(g).draws,3);
});

test('depot blackout switches off all five panes without changing the model or the lit cache',()=>{
  const lit=depot().geometry,dark=depot(true).geometry;
  assert.equal(depot().geometry,lit);
  assert.equal(depot(true).geometry,dark);
  assert.deepEqual(lit.attributes.position.array,dark.attributes.position.array);
  const a=lit.attributes.color,b=dark.attributes.color;
  const on=new THREE.Color(0xffd480),off=new THREE.Color(0x0b1019);
  let changed=0;
  for(let i=0;i<a.count;i++){
    const before=new THREE.Color().fromBufferAttribute(a,i).getHex();
    const after=new THREE.Color().fromBufferAttribute(b,i).getHex();
    if(before===on.getHex()){assert.equal(after,off.getHex());changed++;}
    else assert.equal(before,after);
  }
  assert.equal(changed,5*6*4);
});
