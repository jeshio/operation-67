import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, OrthographicCamera } from 'three';
import { millStacks } from '../src/arenas';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { deckRise, maxGrade } from '../src/crossing-height';
import { millFloor } from '../src/district-ground';
import { districtSurface, millHeight } from '../src/district-height';
import { firstPassEnd, returnAt } from '../src/melee-shape';
import { MeleeWarning } from '../src/melee-warning';
import { MillEffects, threatenedStacks } from '../src/mill-effects';
import { MillValley, millSignal } from '../src/mill-valley';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { StreetMeshes } from '../src/street-models';
import { calculateLayout } from '../src/view';

test('the mill roads dip below both banks without lifting the perimeter or exceeding the warning slope',()=>{
  const floor=millFloor(),p=floor.attributes.position;
  assert.equal(districtSurface(6),millHeight);
  assert.equal(millHeight(0,0),0);
  assert(millHeight(-10,6)>.3&&millHeight(10,-6)>.3);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i),h=millHeight(x,z);
    assert(Math.abs(h-p.getZ(i))<1e-6);
    assert(h>=0&&h<=deckRise);
    if(Math.abs(x)+Math.abs(z)>=32)assert.equal(h,0);
    const dx=millHeight(x+.01,z)-h,dz=millHeight(x,z+.01)-h;
    assert(Math.hypot(dx,dz)<=.01*maxGrade);
  }
  floor.dispose();
});

test('a driver on the crest can aim at both sides of the clearing from either camera',()=>{
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    const player={x:8,z:8};
    rig.update(player,'playing',1/60);
    const lens=rig.perspective({player,elevation:millHeight(8,8),angle:Math.PI,zoom:1,obstacles:[]},0,true);
    for(const camera of [rig.camera,lens])for(const target of [{x:0,z:-2},{x:10,z:-6},{x:14,z:0},{x:-8,z:-5}]){
      const at=projectPoint(camera,layout,target,.75+millHeight(target.x,target.z));
      const hit=groundPoint(camera,layout,at,millHeight);
      assert(Math.hypot(target.x-hit.x,target.z-hit.z)<.0001);
    }
  }
});

function attack(wave:number,x=10,z=0,u=10,v=-12){
  const {sim:s,driver}=practiceCampaign('guardian',wave);
  const op=s.expedition!.operation!;
  Object.assign(driver.tank,{x:u,z:v});
  s.spawnTimer=999;
  s.enemies=[s.createEnemy(s.wavePlan.bosses[0],{x,z})];
  s.spawnIndex=1;s.remainingToSpawn--;
  const step=()=>s.updateAll(1/60,new Map());
  for(let i=0;i<200&&(!op.melee||op.tick<op.melee.lock);i++)step();
  const m=op.melee!;
  assert.equal(op.tick,m.lock);
  return {s,op,m,step};
}
test('red straps predict only the log piles actually hit by the locked blade, ram or moving mound',()=>{
  for(const args of [[18,10,0,10,-12],[18,7,-1,7,11],[20,10,0,10,-12],[20,7,-1,7,11]] as const){
    const {s,op,m,step}=attack(...args);
    const standing=()=>millStacks.filter(o=>s.obstacles.some(v=>v.id===o.id));
    const start=standing(),predicted=threatenedStacks(m);
    if(args[1]===10)assert.deepEqual([...predicted],[601]);
    const view=new MeleeWarning(),matrix=new Matrix4();
    view.update(op,false,millHeight);
    for(const batch of [view.marks,view.wash]){
      assert(batch.count>0);
      for(let i=0;i<batch.count;i++){
        batch.getMatrixAt(i,matrix);
        const a=matrix.elements;
        for(let j=-10;j<=10;j++)assert(a[13]>millHeight(a[12]+a[8]*j/20,a[14]+a[10]*j/20));
      }
    }
    for(let i=op.tick;i<m.end;i++)step();
    const after=standing();
    for(const o of start)assert.equal(predicted.has(o.id),!after.includes(o));
    assert.equal(millSignal(op),0);
  }
});

test('chain return cues follow the locked clock even on a client joining during the pause',()=>{
  const {op,m}=attack(18);
  assert(m.kind==='saw'&&m.mill.mode==='chain'&&m.repeat);
  op.tick=firstPassEnd(m)-1;
  assert.equal(millSignal(op),1);
  const b=new StreetMeshes(),effects=new MillEffects();
  const paint=()=>{
    b.begin(millHeight);effects.update(b,structuredClone(op),true);b.end();
    return b.root.children.some(mesh=>mesh.visible);
  };
  assert(!paint());
  op.tick++;
  assert.equal(millSignal(op),2);
  assert(paint());
  op.tick=returnAt(m);
  assert.equal(millSignal(op),1);
  assert(paint());
  op.tick=m.end;
  assert(!paint());
});

test('the mill wheel and suspended timber stay outside the arena, and freeze with the scenery clock',()=>{
  const valley=new MillValley(),[,wheel,load]=valley.root.children;
  valley.update(0);
  const yaw=wheel.rotation.z,x=load.position.x;
  valley.update(3);
  assert(wheel.rotation.z!==yaw&&load.position.x!==x);
  assert(wheel.position.z< -20&&load.position.z>20);
  const pose=load.position.clone();
  valley.update(3);
  assert.deepEqual(load.position,pose);
  valley.dispose();
});
