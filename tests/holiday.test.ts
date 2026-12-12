import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG as C } from '../src/config';
import { HOLIDAY, HOLIDAY_EFFECTS } from '../src/holiday';
import { ClientPrediction } from '../src/net/prediction';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { Simulation, emptyInput } from '../src/simulation';

const dt=1/60;

test('Santa waits through the solo intro and pause, then repairs the player once',()=>{
  class SoloFixture extends Simulation {
    protected override holidayRandom(){return 0;}
  }
  const sim=new SoloFixture();
  sim.start();
  for(let i=0;i<60;i++)sim.update(dt,emptyInput());
  assert.equal(sim.elapsed,0);
  sim.skipIntro();
  sim.elapsed=sim.holiday.nextAt;
  sim.pause();
  sim.update(dt,emptyInput());
  assert.equal(sim.holiday.event,null);
  sim.resume();
  sim.player.hp=50;
  sim.update(dt,emptyInput());
  assert.equal(sim.player.hp,72);
  assert.equal(sim.holiday.event?.effect,'repair');
  sim.damagePlayer(33);
  assert.equal(sim.player.hp,72);
  assert.equal(sim.drainEvents().filter(e=>e.type==='holiday').length,1);
  sim.update(dt,emptyInput());
  assert(!sim.drainEvents().some(e=>e.type==='holiday'));
  sim.start(false);
  assert.equal(sim.holiday.event,null);
});

for(const battleMode of ['coop','intercept','sector','race'] as const){
  test(`Santa shares state and movement prediction in ${battleMode}`,()=>{
    const players=[-1,-2].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
    const assignment={matchId:`winter-${battleMode}`,round:1,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode};
    const host=new HostSimulation();
    host.load(assignment);
    const sim=host.sim;
    sim.elapsed=sim.holiday.nextAt;
    host.step(10);
    const visit=host.snapshot();
    assert(visit.state.holiday.event);
    assert(visit.events.some(e=>e.type==='holiday'&&e.holiday===visit.state.holiday.event?.effect));
    assert(validSnapshot(visit,assignment));

    const effect=battleMode==='race'?'blizzard':'tailwind';
    const from=sim.elapsed, until=from+HOLIDAY_EFFECTS[effect].duration;
    sim.holiday={nextAt:from+HOLIDAY.interval.min,event:{effect,from,until}};
    sim.elapsed=until-HOLIDAY.fade/2;
    // Keep the moving point at the same simulated instant as the weather.
    if(sim.sector){sim.elapsed-=dt;host.step(11);}
    const checkpoint=host.checkpoint(), snapshot=host.snapshot();
    assert(validCheckpoint(checkpoint,assignment)&&validSnapshot(snapshot,assignment));
    assert(!validSnapshot({...snapshot,state:{...snapshot.state,holiday:undefined}},assignment));
    const illegal=battleMode==='race'?'tailwind':'express';
    snapshot.state.holiday.event={effect:illegal,from,until:from+HOLIDAY_EFFECTS[illegal].duration};
    assert(!validSnapshot(snapshot,assignment));
    const restored=new HostSimulation();
    restored.load({...assignment,checkpoint,host:-2,hostEpoch:2,nonce:'two'});
    assert.deepEqual(restored.sim.holiday,sim.holiday);
    restored.step(20);
    assert(!restored.snapshot().events.some(e=>e.type==='holiday'));

    const driver=sim.members.get(-1)!;
    const point=battleMode==='race'?{x:-200,z:0}:{x:1,z:0};
    Object.assign(driver.tank,point);
    sim.obstacles=[];
    sim.enemies=[];
    const prediction=new ClientPrediction();
    prediction.reconcile(sim.state(),driver.id,0,50);
    const input={...emptyInput(),x:1,aim:{x:point.x+4,z:point.z}};
    prediction.step({...host.context,seq:1,playerId:driver.id,controlEpoch:driver.tank.controlEpoch??0,input},50);
    sim.inPlayer(driver,()=>sim.updateControlled(dt,input));
    const speed=battleMode==='race'?HOLIDAY.snowSpeed:HOLIDAY.driveBoost;
    assert(Math.abs(driver.tank.x-point.x-C.player.speed*(1+(speed-1)/2)*dt)<1e-8);
    assert.equal(prediction.member?.tank.x,driver.tank.x);
  });
}
