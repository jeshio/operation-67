import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArsenalSmoke } from '../src/arsenal-smoke';
import { practiceCampaign } from '../src/qa-eclipse-scenario';

test('both stacks leave bounded world-space smoke trails that thicken under boost, vent and dissipate',()=>{
  const {sim}=practiceCampaign('assault',30);
  for(let i=0;i<100;i++)sim.updateAll(1/60,new Map());
  const op=sim.expedition!.operation!,boss=sim.enemies[0],view=new ArsenalSmoke();
  const plume=view.mesh.geometry.getAttribute('plume');
  const frame=(count:number,small=false)=>{
    for(let i=0;i<count;i++)view.update(op,boss,sim.player,1/60,small);
  };
  frame(1);assert.equal(view.mesh.count,2);
  const idle=plume.getZ(0),first=new THREE.Matrix4(),next=new THREE.Matrix4();
  view.mesh.getMatrixAt(0,first);boss.x-=6;frame(6);
  view.mesh.getMatrixAt(0,next);
  assert.ok(Math.abs(next.elements[12]-first.elements[12])<1);
  assert.ok(next.elements[13]>first.elements[13]);
  op.arsenal!.boost=op.tick+360;frame(300);
  assert.ok(view.mesh.count>30&&view.mesh.count<=64);
  assert.ok(plume.getZ(0)>idle);
  const broadClouds=()=>{
    let count=0;
    for(let i=0;i<view.mesh.count;i++){
      view.mesh.getMatrixAt(i,next);
      if(next.elements[0]>16&&next.elements[0]>next.elements[5]*1.3)count++;
    }
    return count;
  };
  assert.ok(broadClouds()>=4,'black clouds spread across the deck during boost');
  const paused=view.mesh.count;
  view.update(op,boss,sim.player,0,false);assert.equal(view.mesh.count,paused);
  op.arsenal!.hot=op.tick+132;frame(24,true);
  assert.equal(plume.getW(view.mesh.count-1),1);
  assert.ok(broadClouds()>0,'the old smoke lingers as the valves start venting');
  for(let i=0;i<205;i++)view.update(op,undefined,sim.player,1/60,false);
  assert.equal(view.mesh.count,0);assert.equal(view.mesh.visible,false);
  frame(5);view.reset();assert.equal(view.mesh.count,0);
});
