import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, Mesh, OrthographicCamera, PerspectiveCamera } from 'three';
import { FIELDS, polarField } from '../src/arenas';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { deckRise, maxGrade } from '../src/crossing-height';
import { stationFloor } from '../src/district-ground';
import { districtSurface, stationHeight } from '../src/district-height';
import { IceStation } from '../src/ice-station';
import { POLAR, ringLights, stationPanels } from '../src/polar-shape';
import { PolarView } from '../src/polar-view';
import { consoles, ORBIT, orbitSignal, POLE, poleSalvo } from '../src/pole-shape';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { rotorRay } from '../src/squall-shape';
import type { StreetMeshes } from '../src/street-models';
import { calculateLayout } from '../src/view';

function start(wave:number,p={x:0,z:8}){
  const {sim:s,driver}=practiceCampaign('assault',wave);
  Object.assign(driver.tank,p);
  driver.shield=999;
  const op=s.expedition!.operation!,view=new PolarView(),camera=new PerspectiveCamera();
  camera.position.set(p.x,4,p.z+6);
  const until=(tick:number)=>{
    for(let i=op.tick;i<tick;i++)s.updateAll(1/60,new Map());
    assert.equal(op.tick,tick);
  };
  const put=view.put;
  const calls:Parameters<StreetMeshes['put']>[]=[];
  view.put=function(...args){calls.push(args);put.apply(this,args);};
  function draw(still=false){
    calls.length=0;
    s.inPlayer(driver,()=>view.update(s,still,false,camera));
    const total=view.root.children.reduce((n,o)=>n+(o instanceof InstancedMesh?o.count:0),0);
    assert.equal(total,calls.length,'all panel and weapon signals fit their instanced buffers');
    return calls;
  }
  return {s,op,view,camera,until,draw};
}

test('station banks follow both cameras and stop before the rim and radar aisle',()=>{
  const floor=stationFloor(),v=floor.attributes.position;
  assert.equal(districtSurface(4,FIELDS[4]),stationHeight);
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),z=-v.getY(i),h=stationHeight(x,z);
    assert(h>=0&&h<=deckRise&&Math.abs(v.getZ(i)-h)<1e-6);
    assert(Math.hypot(stationHeight(x+.01,z)-h,stationHeight(x,z+.01)-h)<maxGrade*.01);
    if(Math.hypot(x,z)>21||Math.abs(x)<=7.5)assert.equal(h,0);
  }
  floor.dispose();
  for(const wave of [45,50]){
    const {s}=start(wave);
    assert.equal(s.districtField,polarField);
    assert.equal(districtSurface(4,s.districtField),undefined);
    assert(stationPanels(wave).every(p=>s.walkable(p.x,p.z,.64)));
  }
  for(const [width,height] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(width,height,width<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    for(const sign of [-1,1]){
      const player={x:13.6*sign,z:0};
      assert.equal(stationHeight(player.x,0),.31);
      rig.update(player,'playing',1/60);
      const lens=rig.perspective({player,angle:-sign*Math.PI/2,elevation:.31,obstacles:[],zoom:1},0,true);
      for(const camera of [rig.camera,lens])for(const x of [3,7,10,12]){
        const p={x:x*sign,z:.5};
        const screen=projectPoint(camera,layout,p,.75+stationHeight(p.x,p.z));
        const q=groundPoint(camera,layout,screen,stationHeight);
        assert(Math.hypot(q.x-p.x,q.z-p.z)<.0001);
      }
    }
  }
});

test('whiteout retains true barrel heights and positions when the camera turns',()=>{
  const {view,camera,op,until,draw}=start(45);
  until(154);
  const g=op.ranged;
  assert(g?.kind==='squall');
  for(const x of [0,-6,6]){
    camera.position.set(x,4,x?8:14);
    draw();
    const u=view.wind.material.uniforms;
    assert.equal(u.wind.value,1);
    for(const i of [0,1]){
      const {tip}=rotorRay(g,i?1:-1,op.tick,op);
      const f=u.flashes.value[i];
      assert(f.z>0);
      assert.deepEqual([f.x,u.flashHeight.value[i],f.y],[tip.x,tip.y,tip.z]);
    }
  }
  op.polar!.guns![0].hp=0;
  draw(true);
  assert.equal(view.wind.material.uniforms.flashes.value[0].z,0);
  assert.equal(view.wind.material.uniforms.clock.value,0);
});

test('a foreground mast clears the driver without losing the light, then the vulnerability arc expires',()=>{
  const {view,camera,op,until,draw}=start(45,ringLights[0]);
  const mast=(calls:ReturnType<typeof draw>)=>calls.some(([kind,,x,y,z])=>kind==='box'&&x===0&&y===2.68&&z>21);
  const arc=(calls:ReturnType<typeof draw>)=>calls.filter(([kind,color,,y])=>kind==='lit'&&color===0x44ffe1&&y===.24).length;
  until(105);
  assert.equal(mast(draw()),false);
  assert(view.shafts[0].visible);
  assert.equal(view.wind.material.uniforms.count.value,1);
  const count=arc(draw());
  assert(count>0);
  camera.position.set(-5,4,20.5);
  assert(mast(draw()));
  until(op.polar!.stoppedUntil-6);
  assert(arc(draw(true))<count);
  until(op.polar!.stoppedUntil);
  assert.equal(arc(draw()),0);
  until(POLAR.lightHold+POLAR.light);
  draw();
  assert(!view.shafts[0].visible);
});

test('the orbital pulse respects acquisition, redirection, a delayed lock and a jammed antenna',()=>{
  for(const [pad,expected] of [[{x:0,z:8},'locked'],[consoles[0],'returned'],[consoles[2],'locked']] as const){
    const {op,until,draw}=start(50,pad);
    until(145);
    const g=poleSalvo(op)!;
    assert.equal(orbitSignal(op),'tracking');
    const pulse=()=>draw(true).find(([kind,,,y,,r])=>kind==='ring'&&y===2.5&&r===.59);
    assert(!pulse());
    const first=g.fire;
    until(first-ORBIT.lift-1);
    assert.equal(orbitSignal(op),'tracking');
    if(pad===consoles[2]){
      assert(g.fire>first);
      assert(op.pole!.energy>=POLE.recharge);
    }
    until(g.fire-ORBIT.lift);
    assert.equal(orbitSignal(op),expected);
    assert.equal(pulse()?.[1],expected==='returned'?0x44ffe1:0xff4726);
    op.pole!.order!.muted=true;
    assert(!orbitSignal(op)&&!pulse());
    op.pole!.order!.muted=false;
    until(g.fire+ORBIT.flight);
    assert(!orbitSignal(op)&&!pulse());
  }
});

test('aurora and balloon settle when motion is reduced and release their geometry',()=>{
  const scene=new IceStation(polarField.halfWidth);
  let released=0;
  scene.root.traverse(o=>{if(o instanceof Mesh)o.geometry.addEventListener('dispose',()=>released++);});
  scene.update(0);const parked=scene.balloon.rotation.z;
  scene.update(2);assert.notEqual(scene.balloon.rotation.z,parked);
  scene.update(0);assert.equal(scene.sky.material.uniforms.time.value,0);
  assert.equal(scene.balloon.rotation.z,parked);
  scene.dispose();assert.equal(released,scene.root.children.length);
});
