import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG as C } from '../src/config';
import { RACE, raceCartObstacle, raceGatePoint, raceSwitch, railPoint } from '../src/race';
import { RaceSimulation } from '../src/race-simulation';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { BattleCoordinator } from '../server/coordinator';
import { validInput } from '../src/protocol';
import { emptyInput } from '../src/simulation';
import { ClientPrediction } from '../src/net/prediction';
import { raceSnapshotCover } from '../src/race-map';

const dt = 1 / 60;
function fixture(count = 2, seed = 67) {
  const sim = new RaceSimulation(seed);
  const players = Array.from({length:count}, (_, index) => sim.addMember(-index-1, `Игрок ${index+1}`,index));
  sim.start();
  const step = (seconds = dt) => { for (let tick = 0; tick < Math.round(seconds / dt); tick++) sim.updateAll(dt, new Map()); };
  const ready = (index: number, x: number) => {
    const player = players[index];
    const lane = sim.race.lanes[player.id]!;
    sim.race.carts[lane].x = x;
    Object.assign(player.tank, railPoint(lane,x-2.8));
    return lane;
  };
  return { sim, players, step, ready };
}

test('all four rails and approaches to all four switches are driveable', () => {
  const sim = new RaceSimulation(67);
  for (let lane = 0; lane < RACE.lanes.length; lane++) {
    for (let x = RACE.start; x <= RACE.finish; x += .5) {
      const point = railPoint(lane,x);
      assert(sim.walkable(point.x,point.z,C.player.radius),`lane ${lane} at ${x}`);
    }
    RACE.stops.forEach((stop,index) => {
      const origin = railPoint(lane, stop.x - 3), target = raceSwitch(index);
      const endpoint = sim.findPath(origin,target,C.player.radius).at(-1);
      assert(endpoint && Math.hypot(endpoint.x-target.x,endpoint.z-target.z) <= RACE.switchRadius);
    });
  }
  for(const [index,stop] of RACE.stops.entries())assert(stop.x-(RACE.stops[index-1]?.x??RACE.start)>=90);
  for(const x of [-173,-77,32,139])for(let lane=0;lane<3;lane++)assert(railPoint(lane+1,x).z-railPoint(lane,x).z>=29);
});

test('only the living owner pushes and a solo cart can clear every boss and finish', () => {
  const {sim,players:[player],step,ready} = fixture(1);
  const lane = ready(0,RACE.start);
  step(.5);
  assert(sim.race.carts[lane].x > RACE.start);
  const first = sim.race.carts[lane].x;
  player.tank.z += 8;
  step(.5);
  assert.equal(sim.race.carts[lane].x,first);
  ready(0,RACE.start+1);
  sim.elapsed = 10;
  step(1.7);
  assert(sim.enemies.some(enemy=>['light','flanker','shooter','mortar'].includes(enemy.kind)));
  player.shield = 0;
  sim.damageTank(player.tank,100);
  const stopped = sim.race.carts[lane].x;
  step(2);
  assert.equal(sim.race.carts[lane].x, stopped);
  assert.equal(player.tank.hp,0);
  step(3.1);
  assert(player.tank.hp > 0);
  RACE.stops.forEach((stop,index)=>{
    ready(0,stop.x-.15);
    step(.25);
    const boss = sim.enemies.find(enemy=>enemy.id===sim.race.stops[index].bossId)!;
    assert.equal(boss.kind,stop.kind);
    assert.equal(sim.race.carts[lane].x,stop.x);
    sim.killEnemy(boss);
    step(.25);
    assert(sim.race.carts[lane].x > stop.x);
  });
  ready(0,RACE.finish-.15);
  step(.2);
  assert.equal(sim.phase,'over');
  assert.equal(sim.race.winner,lane);
});

test('a rival can steal the switch and leave eight seconds ahead after the shared boss', () => {
  const {sim,players:[a,b],step,ready} = fixture();
  const x = RACE.stops[0].x;
  const laneA = ready(0,x), laneB = ready(1,x);
  step();
  const stop = sim.race.stops[0];
  const switchPoint = raceSwitch(0);
  Object.assign(a.tank,switchPoint);
  step(3.02);
  assert.equal(stop.priority,laneA);
  Object.assign(b.tank,switchPoint);
  step(.2);
  assert(stop.contested);
  assert.equal(stop.priority,laneA);
  ready(0,x);
  step(3.02);
  assert.equal(stop.priority,laneB);
  ready(1,x);
  sim.killEnemy(sim.enemies.find(enemy=>enemy.id===stop.bossId)!);
  step(.2);
  assert.equal(sim.race.carts[laneA].x,x);
  assert(sim.race.carts[laneB].x > x);
  sim.elapsed = stop.openAt!+RACE.priorityTime;
  step();
  assert(sim.race.carts[laneA].x > x);
});

test('a cart blocks movement, predicted movement and incoming fire, and waits for the track to clear', () => {
  const {sim,players:[driver,rival],step,ready} = fixture();
  const x = RACE.stops[0].x-7;
  const lane = ready(0,x);
  step();
  const cart = sim.race.carts[lane], point = raceCartObstacle(lane,cart.x);
  Object.assign(driver.tank,{x:point.x-2.28,z:point.z});
  sim.move(driver.tank,.35,0,C.player.radius);
  assert.equal(driver.tank.x,point.x-2.28);
  const prediction=new ClientPrediction(), input={...emptyInput(),x:1,aim:{x:point.x+10,z:point.z}};
  assert(validInput(input));
  prediction.reconcile(sim.state(),driver.id,-1,0);
  prediction.step({matchId:'race',round:1,hostEpoch:1,playerId:driver.id,seq:0,controlEpoch:0,input},16);
  assert.equal(prediction.member?.tank.x,driver.tank.x);

  Object.assign(driver.tank,{x:point.x-8,z:point.z});
  Object.assign(rival.tank,{x:point.x+5,z:point.z});
  rival.shield=0;
  sim.shoot(driver.tank,'roma',25,false,'roma',Math.PI/2);
  sim.updateBullets(.48);
  assert.equal(rival.tank.hp,100);
  assert.equal(sim.bullets.length,0);

  Object.assign(driver.tank,{x:point.x-2.9,z:point.z});
  Object.assign(rival.tank,{x:point.x+2.21,z:point.z});
  const before=cart.x;
  step();
  assert(cart.blocked);
  assert.equal(cart.x,before);
  rival.tank.z+=4;
  step();
  assert(cart.x>before);

  const startAim={...emptyInput(),aim:{x:RACE.start-12,z:0}};
  assert(validInput(startAim));
  assert(!validInput({...startAim,aim:{x:-500,z:0}}));
});

test('closed gate panels stop tanks and shots until the boss releases the lane', () => {
  const {sim,step,ready} = fixture(1);
  const lane=ready(0,RACE.stops[1].x);
  const gate=raceGatePoint(1,lane);
  step();
  assert(!sim.walkable(gate.x,gate.z,C.player.radius));
  assert(!sim.lineOfSight({x:gate.x-1,z:gate.z},{x:gate.x+1,z:gate.z}));
  const boss=sim.enemies.find(enemy=>enemy.id===sim.race.stops[1].bossId)!;
  sim.killEnemy(boss);
  step();
  assert(sim.walkable(gate.x,gate.z,C.player.radius));
  assert(sim.lineOfSight({x:gate.x-1,z:gate.z},{x:gate.x+1,z:gate.z}));
});

test('reinforcements arrive in groups repeatedly even when a cart is parked', () => {
  const {sim,players:[driver],step,ready}=fixture(1);
  const lane=ready(0,RACE.start+13),cart=sim.race.carts[lane];
  driver.tank.z+=8;
  const parked=cart.x;
  step(7);
  assert.equal(cart.wave,1);
  assert(sim.enemies.filter(enemy=>enemy.lane===lane).length>=3);
  for(const enemy of [...sim.enemies])sim.killEnemy(enemy);
  step(11);
  assert(cart.wave>=2);
  assert(sim.enemies.some(enemy=>enemy.lane===lane));
  assert.equal(cart.x,parked);
});

test('bosses gain health and stronger salvos as more drivers reach their checkpoint', () => {
  const {sim,step,ready}=fixture(4);
  const end=RACE.stops.at(-1)!;
  ready(0,end.x-1);
  step();
  const stop=sim.race.stops.at(-1)!, boss=sim.enemies.find(enemy=>enemy.id===stop.bossId)!;
  assert.equal(boss.maxHp,end.hp);
  boss.cooldown=0;
  step();
  const soloSalvo=sim.hazards.filter(hazard=>hazard.source===boss.id).length;
  for(let player=1;player<4;player++)ready(player,end.x-1);
  boss.state='move';boss.cooldown=0;sim.hazards=[];
  step();
  assert.equal(stop.difficulty,4);
  assert(boss.maxHp>end.hp*2.7);
  assert(sim.hazards.filter(hazard=>hazard.source===boss.id).length>soloSalvo);
});

test('four drivers get both formats across seeds and only rival fire hits on the rail map', () => {
  let team: ReturnType<typeof fixture> | undefined;
  let free = false;
  for(let seed=1;seed<25;seed++){
    const drivers = fixture(4,seed), race = drivers.sim.race;
    const lanes = Object.values(race.lanes);
    if(race.teams){
      team = drivers;
      assert.equal(lanes.filter(lane=>lane===1).length,2);
      assert.equal(lanes.filter(lane=>lane===2).length,2);
    }else{
      free = true;
      assert.equal(new Set(lanes).size,4);
    }
  }
  assert(team && free);
  const {sim,players,step} = team;
  const [shooter,...rest] = players;
  const mate = rest.find(player=>sim.race.lanes[player.id]===sim.race.lanes[shooter.id])!;
  const enemy = rest.find(player=>player!==mate)!;
  const x=RACE.start+1;
  Object.assign(shooter.tank,{x,z:0});Object.assign(mate.tank,{x:x+2,z:0});Object.assign(enemy.tank,{x:x+5,z:0});
  mate.shield=enemy.shield=0;
  sim.shoot(shooter.tank,'roma',25,false,'roma',Math.PI/2);
  step(.35);
  assert.equal(mate.tank.hp,100);
  assert.equal(enemy.tank.hp,75);
});

test('race snapshots retain gates, bosses, cart positions and assignments through host migration', () => {
  const players=[-1,-2].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment={matchId:'race',round:1,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'race' as const};
  const host=new HostSimulation();host.load(assignment);
  assert(host.sim instanceof RaceSimulation);
  const race=host.sim.race, slot=race.lanes[-1]!;
  race.carts[slot].x=RACE.stops[1].x;
  Object.assign(host.sim.members.get(-1)!.tank,railPoint(slot,race.carts[slot].x));
  host.step(10);
  const snapshot=host.snapshot(), checkpoint=host.checkpoint();
  assert(validSnapshot(snapshot,assignment));
  assert.equal(snapshot.state.obstacles.length,0);
  assert.deepEqual(raceSnapshotCover(snapshot.state.race!,snapshot.state.elapsed),host.sim.obstacles);
  assert(validCheckpoint(checkpoint,assignment));
  assert(!validCheckpoint(checkpoint,{...assignment,battleMode:'sector'}));
  const altered=structuredClone(checkpoint);altered.simulation.race!.carts[slot].x=901;
  assert(!validCheckpoint(altered,assignment));
  const resumed=new HostSimulation();resumed.load({...assignment,checkpoint,host:-2,hostEpoch:2,nonce:'two'});
  assert.deepEqual(resumed.sim.race,race);
  assert.deepEqual(resumed.sim.enemies,host.sim.enemies);
});

test('a private race can start with one connected driver',()=>{
  let now=0;
  const host=new HostSimulation();
  const coordinator=new BattleCoordinator('solo','0427',false,{
    send:(id,type,value)=>{
      if(type==='prepare'){
        const assignment=value as Parameters<typeof host.load>[0];
        host.load(assignment);
        coordinator.ready(id,assignment.nonce);
        coordinator.renew(id,{...coordinator.context,nonce:now});
      }
      if(type==='stop-host')coordinator.checkpoint(id,host.checkpoint(),true);
    },broadcast:()=>{},changed:()=>{},closed:()=>{},
  },()=>now,'race');
  const id=coordinator.join('solo','Игрок',0);coordinator.tick();
  coordinator.checkpoint(id,host.checkpoint());coordinator.start(id);
  for(now=500;now<=3000;now+=500){coordinator.renew(id,{...coordinator.context,nonce:now});coordinator.tick();}
  assert.equal(coordinator.info.round,1);
  assert.equal(host.sim.phase,'playing');
});
