import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, OrthographicCamera } from 'three';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { deckRise, maxGrade } from '../src/crossing-height';
import { oilFloor } from '../src/district-ground';
import { districtSurface, oilHeight } from '../src/district-height';
import { FACTORY, FIREBOX } from '../src/factory-shape';
import { FactoryWarning } from '../src/factory-warning';
import { OilView, pressure } from '../src/oil-field';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { calculateLayout } from '../src/view';

test('Oil Field apron, bank and driver share a surface with flat corners and bounded grades',()=>{
  assert.equal(districtSurface(2),oilHeight);
  assert(oilHeight(0,0)>.3&&oilHeight(16,0)>.2);
  const floor=oilFloor(),p=floor.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i),h=oilHeight(x,z);
    assert(Math.abs(p.getZ(i)-h)<1e-6);
    assert(h>=0&&h<=deckRise);
    if(Math.abs(x)+Math.abs(z)>=36)assert.equal(h,0);
    const dx=oilHeight(x+.01,z)-h,dz=oilHeight(x,z+.01)-h;
    assert(Math.hypot(dx,dz)<=.01*maxGrade);
  }
  floor.dispose();
});

test('both cameras aim at the boiler, charge pad and service road across the slopes',()=>{
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    const player={x:0,z:10};
    rig.update(player,'playing',1/60);
    const lens=rig.perspective({player,elevation:oilHeight(0,10),angle:Math.PI,zoom:1,obstacles:[]},0,true);
    for(const camera of [rig.camera,lens])for(const target of [{x:0,z:0},{x:6,z:-1},{x:-14,z:-7},{x:3.85,z:7}]){
      const at=projectPoint(camera,layout,target,.75+oilHeight(target.x,target.z));
      const hit=groundPoint(camera,layout,at,oilHeight);
      assert(Math.hypot(target.x-hit.x,target.z-hit.z)<.0001);
    }
  }
});

test('steam marks clear the apron and line pressure tracks warning, discharge, phase and shutdown',()=>{
  const {sim:s,driver}=practiceCampaign('assault',15);
  Object.assign(driver.tank,{x:0,z:16});
  s.obstacles=[];s.spawnTimer=999;
  const boss=s.createEnemy('factory',{x:0,z:0});
  boss.attack=1;s.enemies=[boss];s.spawnIndex=1;s.remainingToSpawn--;
  s.updateAll(1/60,new Map());
  const op=s.expedition!.operation!,g=op.production!.cycle!;
  assert(g.kind==='steam'&&g.lance);
  assert.equal(pressure(op).load,0);
  op.tick=g.start+FACTORY.warning/2;
  assert.equal(pressure(op).load,.5);
  const warning=new FactoryWarning(),matrix=new Matrix4();
  warning.update(s,true);
  for(const batch of [warning.marks,warning.wash]){
    assert(batch.count>0);
    for(let i=0;i<batch.count;i++){
      batch.getMatrixAt(i,matrix);
      const v=matrix.elements;
      for(let j=-10;j<=10;j++)assert(v[13]>oilHeight(v[12]+v[8]*j/20,v[14]+v[10]*j/20));
    }
  }
  op.tick+=FACTORY.warning/2;
  assert.deepEqual(pressure(op),{drive:1,load:1,jet:true});
  op.tick=g.end;op.phase=2;
  assert.deepEqual(pressure(op),{drive:1.4,load:0,jet:false});
  op.wreck={id:boss.id,start:op.tick,x:0,z:0,angle:0};
  op.tick+=Math.ceil(FIREBOX.rupture*60);
  assert.equal(pressure(op).drive,0);
});

test('oil tankers move in opposite lanes outside the arena and the hoist stops with the plant',()=>{
  const view=new OilView(),[,,east,west,hoist]=view.root.children;
  view.update(0,1,0);
  const a=east.position.z,b=west.position.z;
  view.update(1,1,0);
  assert(east.position.z>a&&west.position.z<b);
  assert(east.position.x>26&&west.position.x< -26);
  assert.notEqual(hoist.position.y,11);
  view.update(2,0,0);
  const y=hoist.position.y;
  view.update(3,0,0);
  assert.equal(hoist.position.y,y);
  view.dispose();
});
