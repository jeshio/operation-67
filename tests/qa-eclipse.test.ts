import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceBattle, practiceStarts } from '../src/qa-eclipse-scenario';
import { INTRO, MIRRORS, PULSE, seconds } from '../src/eclipse';
import { NET } from '../src/net/config';
import { tankStats } from '../src/modules';
import { emptyInput } from '../src/simulation';

test('local practice starts a playable one-person Eclipse with the selected role',()=>{
  for(const role of ['assault','engineer','scout','guardian'] as const){
    const {sim,driver,run}=practiceBattle(role,'intro');
    assert.equal(run.size,1);assert.equal(sim.members.size,1);assert(sim.soloCrew);
    assert.equal(driver.tank.role,role);assert.equal(driver.tank.hp,tankStats(driver.tank).maxHp);
    assert.equal(driver.tank.modules!.length,11);assert.equal(driver.charge,67);
    assert.equal(seconds(run),-INTRO);
    const move=new Map([[driver.id,{...emptyInput(),x:1,fire:true}]]);
    const initial=driver.tank.x;
    for(let i=0;i<INTRO*NET.tickRate;i++)sim.updateAll(1/NET.tickRate,move);
    assert.equal(driver.tank.x,initial);assert.equal(seconds(run),0);
    for(let i=0;i<10;i++)sim.updateAll(1/NET.tickRate,move);
    assert(driver.tank.x>initial);assert(driver.fired>0);
    sim.pause();const clock=run.ticks;
    sim.updateAll(1/NET.tickRate,move);assert.equal(run.ticks,clock);
    sim.resume();sim.updateAll(1/NET.tickRate,move);assert.equal(run.ticks,clock+1);
  }
});
test('jump starts use the real director and do not replay old rewards',()=>{
  for(const start of ['fight','echo','bosses'] as const){
    const {sim,driver,run}=practiceBattle('guardian',start);
    assert(!sim.opening);assert.equal(seconds(run),practiceStarts[start]);
    assert(run.supplyAt>seconds(run));assert.equal(sim.deliveries.length,0);
    const until=start==='echo'?MIRRORS:start==='bosses'?7*PULSE:1;
    for(let i=0;i<(until-practiceStarts[start])*NET.tickRate;i++){
      assert.equal(sim.phase,'playing');
      sim.updateAll(1/NET.tickRate,new Map());
    }
    assert.equal(seconds(run),until);
    if(start==='fight')assert(sim.portals.length);
    if(start==='echo'){
      const copies=sim.enemies.filter(e=>e.shade?.type==='echo');
      assert.equal(copies.length,1);assert.equal(copies[0].shade?.original,driver.id);
    }
    if(start==='bosses')assert(sim.portals.some(p=>p.shade==='crimson'));
    assert.equal(run.kills,0);
  }
});

test('every role can watch the entire mirror countdown without interruptions',()=>{
  for(const role of ['assault','scout','engineer','guardian'] as const){
    const {sim,driver,run}=practiceBattle(role,'echo');
    for(let i=0;i<(MIRRORS+7-practiceStarts.echo)*NET.tickRate;i++)sim.updateAll(1/NET.tickRate,new Map());
    assert.equal(seconds(run),MIRRORS+7);assert.equal(driver.tank.hp,driver.tank.maxHp);
    assert.deepEqual(sim.enemies.map(e=>e.shade?.type),['echo']);
  }
});
