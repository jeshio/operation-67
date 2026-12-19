import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3 } from 'three';
import { FIELDS, launchField } from '../src/arenas';
import { emptyInput } from '../src/simulation';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { TABLE, plinthId, tableObstacles } from '../src/launch-table';
import { launchFort } from '../src/launch-fort';
import { launchSequence } from '../src/launch-sequence';

const tour=()=>practiceCampaign('guardian',67,undefined,0,true);

test('the apron has space for walking, four airframes and both exits from the rails',()=>{
  const {sim:s}=tour();
  const area=launchField.ratio/FIELDS[8].ratio;
  assert.ok(area>1.95&&area<2.05);
  assert.equal(s.districtField,launchField);
  assert.equal(s.arenaBounds,launchField);
  assert.equal(new Set(s.obstacles.map(o=>o.id)).size,s.obstacles.length);
  const walls=tableObstacles().filter(o=>o.id<plinthId);
  assert.ok(s.walkable(0,0,15.5,walls));
  for(const x of [-23,23])for(const z of [-11,11])assert.ok(s.walkable(x,z,5.2));
  for(const side of [-1,1]){
    for(let d=TABLE.inner;d<=TABLE.outerZ;d+=.25)assert.ok(s.walkable(0,side*d,1));
    for(let d=TABLE.inner;d<=TABLE.outerX;d+=.25)assert.ok(s.walkable(side*d,0,.8));
  }
  for(let i=0;i<360;i++){
    const x=Math.cos(i*Math.PI/180),z=Math.sin(i*Math.PI/180);
    assert.ok(!s.walkable(x*10,z*10,.64));
    assert.ok(s.walkable(x*11.4,z*11.4,.64));
    assert.ok(s.walkable(x*TABLE.inner,z*TABLE.inner,1));
    assert.ok(s.walkable(x*TABLE.outerX,z*TABLE.outerZ,.95));
  }
  assert.ok(!s.walkable(37,27,.64));
});

test('a guardian can drive both full circuits on normal input without a dash or damage',()=>{
  const {sim,driver}=tour(),p=driver.tank;
  for(const [w,h] of [[TABLE.inner,TABLE.inner],[TABLE.outerX,TABLE.outerZ]]){
    for(let i=0;i<=240;i++){
      const a=i*Math.PI/120,x=w*Math.sin(a),z=h*Math.cos(a);
      let ticks=0;
      while(Math.hypot(p.x-x,p.z-z)>.1){
        assert.ok(++ticks<180,`blocked on ${w} at ${x}, ${z}`);
        const d=Math.hypot(p.x-x,p.z-z);
        const cmd={...emptyInput(),x:(x-p.x)/d,z:(z-p.z)/d};
        sim.updateAll(1/60,new Map([[driver.id,cmd]]));
      }
    }
  }
  assert.equal(sim.phase,'playing');
  assert.equal(p.hp,p.maxHp);
  assert.equal(sim.enemies.length+sim.portals.length+sim.hazards.length,0);
});

test('shots break freight but leave permanent shelter and the plinth standing',()=>{
  const {sim,driver}=tour();
  const fixed=sim.obstacles.filter(o=>o.kind==='cover');
  const cargo=sim.obstacles.find(o=>o.kind==='crate'&&o.x===5)!;
  for(const aim of [cargo,{x:9,z:18},{x:0,z:0}]){
    for(let i=0;i<150;i++)sim.updateAll(1/60,new Map([[driver.id,{...emptyInput(),aim,fire:true}]]));
  }
  assert.ok(!sim.obstacles.includes(cargo));
  assert.deepEqual(sim.obstacles.filter(o=>o.kind==='cover'),fixed);
});

test('the tour leaves all sabotage routes, the normal battle and the next session intact',()=>{
  for(let wave=61;wave<=67;wave++){
    const {sim}=practiceCampaign('assault',wave);
    assert.equal(sim.districtField,FIELDS[8]);
    assert.ok(Number.isFinite(sim.spawnTimer));
    if(wave===67){
      for(let i=0;i<240;i++)sim.updateAll(1/60,new Map());
      assert.ok(sim.enemies.some(e=>e.kind==='citadel'));
    }
  }
  const {sim}=practiceCampaign('guardian',67,undefined,7,true);
  assert.equal(sim.expedition!.operation!.base!.down,7);
  assert.equal(tour().sim.expedition!.operation!.base!.down,0);
});

test('the preview can approach from the guard wave with the damage and loadout intact',()=>{
  const {sim,driver}=practiceCampaign('guardian',66,undefined,0,true);
  assert.equal(sim.districtField,FIELDS[8]);
  sim.expedition!.operation!.base!.down=5;
  driver.tank.hp=84;
  sim.remainingToSpawn=0;sim.finishWave();sim.advanceBreak(sim.breakTime);
  assert.equal(sim.wave,67);
  assert.equal(sim.districtField,launchField);
  assert.equal(sim.expedition!.operation!.base!.down,5);
  assert.equal(driver.tank.hp,84);
  assert.ok(Math.abs(driver.tank.z-TABLE.entry)<1);
  assert.ok(sim.walkable(driver.tank.x,driver.tank.z,.7));
});

test('near and distant machines share a resting silhouette and bounded geometry',()=>{
  const near=launchFort(),far=launchFort(true);
  try{
    for(const rig of [near,far])rig.update(launchSequence(67,0,0));
    const size=new Box3().setFromObject(near.hull,true);
    assert.ok(size.max.x-size.min.x>=20&&size.max.x-size.min.x<=24);
    assert.ok(size.max.y>21&&size.max.y<22);
    const reactor=new Box3().setFromObject(near.hull.getObjectByName('reactor')!,true);
    assert.ok(reactor.min.y>19&&reactor.max.y>20);
    const distant=new Box3().setFromObject(far.hull,true);
    assert.ok(distant.max.distanceTo(size.max)<.05&&distant.min.distanceTo(size.min)<.05);
    let count=0;
    far.root.traverse(o=>{if(o.type==='Mesh'||o.type==='SkinnedMesh')count++;});
    assert.ok(count<=5);
    for(const rig of [near,far]){
      rig.update(launchSequence(67,2,7));
      assert.equal(rig.root.getObjectByName('power-circuit')?.visible,false);
      rig.update(launchSequence(67,3,0));
      assert.equal(rig.root.getObjectByName('power-circuit')?.visible,true);
    }
  }finally{near.dispose();far.dispose();}
});
