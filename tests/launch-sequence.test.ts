import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { launchFort } from '../src/launch-fort';
import { launchSequence, approachPose, testInterval } from '../src/launch-sequence';
import { BASE, shortcut, systems } from '../src/launch-shape';
import { launchField } from '../src/arenas';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { systemStrike } from '../src/launch';
import type { CoopSimulation } from '../src/coop';
import { transfer } from './campaign-packets';

function step(sim:CoopSimulation,n:number){
  for(let j=0;j<n;j++)sim.updateAll(1/60,new Map());
}
const state=(s:CoopSimulation)=>s.expedition!.operation!;

test('power waits for capture and keeps travelling during the intermission and host transfer',()=>{
  const {sim,driver}=practiceCampaign('assault',62);
  sim.spawnTimer=999;
  Object.assign(driver.tank,{x:sim.capture!.x,z:sim.capture!.z});
  assert.equal(approachPose(sim).online,false);
  for(let j=0;j<1800&&!sim.breakTime;j++)step(sim,1);
  assert.equal(sim.capture?.status,'complete');
  const tick=state(sim).tick;
  step(sim,60);
  const copy=transfer(sim);
  assert.deepEqual(approachPose(copy),approachPose(sim));
  assert.equal(approachPose(copy).energized,0);
  step(copy,78);
  assert.equal(state(copy).tick,tick);
  assert.equal(approachPose(copy).energized,1);
  assert.ok(approachPose(copy).radar);
});

test('the bypass drives the actual split doors, with no replay on pause or host change',()=>{
  const {sim,driver}=practiceCampaign('guardian',63);
  sim.spawnTimer=999;
  Object.assign(driver.tank,shortcut);
  step(sim,BASE.hold-1);
  assert.equal(approachPose(sim).plates,0);
  step(sim,18);
  const pose=approachPose(sim);
  assert.ok(pose.plates>0&&pose.plates<1);
  sim.pause();step(sim,100);sim.resume();
  assert.deepEqual(approachPose(sim),pose);
  const copy=transfer(sim);
  assert.deepEqual(approachPose(copy),pose);
  step(copy,60);
  assert.equal(approachPose(copy).plates,1);
  assert.ok(!copy.obstacles.some(o=>o.id===850));
});

test('the same tower rises, turns on the bearings and comes home without moving its base',()=>{
  const rig=launchFort(true);
  const y=(t:number)=>{
    rig.update(launchSequence(64,t,0));
    return new Box3().setFromObject(rig.root,true);
  };
  try{
    const start=y(0),high=y(4.7);
    assert.ok(Math.abs(high.max.y-start.max.y-2.85)<.01);
    assert.equal(high.min.y,start.min.y);
    const deck=rig.root.getObjectByName('turntable')!;
    assert.ok(deck.rotation.y>1&&deck.rotation.y<Math.PI);
    assert.ok(rig.root.getObjectByName('side-shield')!.visible);
    assert.ok(!rig.root.getObjectByName('workshop-chassis')!.visible);
    y(8.9);
    assert.ok(!rig.root.getObjectByName('side-shield')!.visible);
    assert.ok(rig.root.getObjectByName('workshop-chassis')!.visible);
    const rest=y(3*testInterval);
    assert.equal(rest.max.y,start.max.y);
    assert.ok(deck.rotation.y<.001);
    const still=launchSequence(64,5,0,0,true);
    assert.equal(still.lift+still.turn,0);
    assert.equal(launchSequence(61,5,0).energized,0);
  }finally{rig.dispose();}
});

test('all 8 sabotage layouts survive a transfer and entry to the new apron without relighting',()=>{
  const far=launchFort(true),near=launchFort();
  try{
    for(let down=0;down<8;down++){
      const {sim,driver}=practiceCampaign('assault',65,undefined,0,true);
      sim.spawnTimer=999;
      for(const [i,system] of systems.entries())if(down&1<<i){
        Object.assign(driver.tank,system.panel);step(sim,BASE.hold);
        for(let j=0;j<4;j++)assert.ok(systemStrike(sim,system));
      }
      step(sim,down===7?1:BASE.limit-state(sim).tick);
      assert.equal(state(sim).base!.down,down);
      const copy=transfer(sim);
      for(const s of [sim,copy]){
        s.advanceBreak(s.breakTime);
        const direct=practiceCampaign('assault',66,undefined,down,true).sim;
        assert.deepEqual(approachPose(s),approachPose(direct));
      }
      const pose=approachPose(sim);
      far.update(pose,driver.tank);
      sim.remainingToSpawn=0;sim.finishWave();sim.advanceBreak(sim.breakTime);
      assert.equal(sim.districtField,launchField);
      assert.equal(state(sim).base!.down,down);
      near.update(launchSequence(67,3,down));
      for(const rig of [far,near]){
        const part=(name:string)=>rig.root.getObjectByName(name)!;
        assert.equal(part('radar-dish').rotation.z>1,!!(down&1));
        assert.equal(part('side-shield').visible,!(down&2));
        assert.equal(part('power-circuit').visible,!(down&2));
        assert.equal(part('workshop-door').rotation.z!==0,!!(down&4));
      }
    }
  }finally{far.dispose();near.dispose();}
});

test('the guard-free rehearsal plays through 61–67 with real objectives, supply and no damage',()=>{
  const {sim,driver}=practiceCampaign('assault',61,undefined,0,'quiet');
  const seen=new Set<number>();
  let cargo:number|undefined;
  for(let i=0;i<9800&&sim.wave<67;i++){
    seen.add(sim.wave);
    if(sim.wave===62)Object.assign(driver.tank,{x:0,z:4.65});
    if(sim.wave===63)Object.assign(driver.tank,shortcut);
    if(sim.wave===65&&!sim.breakTime){
      const op=state(sim);
      const i=op.objects.findIndex(o=>o.hp>0);
      if(i!==-1){
        Object.assign(driver.tank,systems[i].panel);
        if(op.objects[i].activeUntil)systemStrike(sim,systems[i]);
      }
    }
    if(sim.wave===65&&sim.breakTime)cargo=sim.lootBatch!.id;
    if(sim.wave===66)assert.equal(sim.lootBatch?.id,cargo);
    step(sim,1);
    assert.equal(sim.enemies.length+sim.hazards.length+sim.portals.length,0);
  }
  assert.deepEqual([...seen],[61,62,63,64,65,66]);
  assert.equal(sim.wave,67);assert.equal(sim.districtField,launchField);
  assert.ok(cargo!==undefined);
  assert.equal(driver.tank.hp,driver.tank.maxHp);
  assert.equal(state(sim).base!.down,7);
  assert.equal(launchSequence(67,0,7).deploy,0);
  assert.equal(launchSequence(67,2.5,7).deploy,1);
});
