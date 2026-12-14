import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG as C } from '../src/config';
import type { Yard } from '../src/intercept';
import { RACE, RACE_ROUTES, AMBUSH_MARKS, catchUp, racePrize, gateOpen, raceSupply, raceSupplyX, legBonus, rockSource, raceBossPoint, raceCartObstacle, raceGatePoint, raceSwitch, railPoint } from '../src/race';
import { RaceSimulation } from '../src/race-simulation';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { BattleCoordinator } from '../server/coordinator';
import { validInput } from '../src/protocol';
import { emptyInput } from '../src/simulation';
import { pack, unpack } from '../src/net/codec';
import { GameStorage } from '../src/storage';
import { courseHint, stationBoss } from '../src/race-guide';
import { ClientPrediction } from '../src/net/prediction';
import { raceCover, raceShortcuts, raceSnapshotCover } from '../src/race-map';
import { bodyPoint, RACE_BOSSES, SHIELD_BURST } from '../src/race-boss';
import { activeHoliday, holidayShield, HOLIDAY, HOLIDAY_EFFECTS } from '../src/holiday';
import { HEAVY_SHELL, isHeavyShell } from '../src/weapons';
import { boxesOverlap, raceBossHull } from '../src/tank-shape';

const dt = 1 / 60;
class RaceFixture extends RaceSimulation {
  santaRoll?:number;
  protected override holidayRandom(salt:number){return this.santaRoll??super.holidayRandom(salt);}
}
function fixture(count = 2, seed = 67) {
  const sim = new RaceFixture(seed);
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

test('every rail, supply pad and approach to the switches is driveable on all five routes', () => {
  const sim = new RaceSimulation(67);
  for (const id of RACE_ROUTES.keys()) {
    const map = id as Yard;
    sim.start(false,[],{map});
    const cover=raceCover(map);
    for(const crate of raceShortcuts(map))assert(!cover.some(o=>boxesOverlap(crate,o)), 'blocked crossover on '+map);
    for (const lane of RACE.lanes.keys()) {
      for (let x = RACE.start; x <= RACE.finish; x += .25) {
        const cart = raceCartObstacle(lane,x,map);
        assert(sim.walkable(x,cart.z,C.player.radius));
        assert(!sim.obstacles.some(o=>boxesOverlap(cart,o)), 'blocked cart on '+map+'/'+lane+' at '+x);
      }
      for (let leg=0;leg<=RACE.stops.length;leg++) {
        for (const kit of ['turbo','repair'] as const) {
          const pad=raceSupply(sim.race,lane,leg,kit);
          assert(sim.walkable(pad.x,pad.z,C.player.radius));
        }
        if (leg===RACE.stops.length) continue;
        const origin=railPoint(lane,RACE.stops[leg].x-3,map),target=raceSwitch(leg);
        const endpoint=sim.findPath(origin,target,C.player.radius).at(-1);
        assert(endpoint && Math.hypot(endpoint.x-target.x,endpoint.z-target.z) <= RACE.switchRadius);
      }
    }
  }
  for(const [index,stop] of RACE.stops.entries())assert(stop.x-(RACE.stops[index-1]?.x??RACE.start)>=90);
  for(const id of RACE_ROUTES.keys()){
    const map=id as Yard;
    for(const x of [-173,-77,32,139])for(let lane=0;lane<3;lane++){
      const spacing=railPoint(lane+1,x,map).z-railPoint(lane,x,map).z;
      assert(spacing>=7&&spacing<=9);
    }
    for(const {x} of RACE.stops)assert.equal(railPoint(3,x,map).z-railPoint(0,x,map).z,18);
  }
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
  ready(0,RACE.start+14.99);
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
  assert(player.tank.hp > 0);assert(player.shield>4.8);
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

test('in a solo time trial, holding a switch earns a shield only once per station',()=>{
  const {sim,players:[p],step,ready}=fixture(1);
  const slot=ready(0,RACE.stops[0].x);
  step();
  Object.assign(p.tank,raceSwitch(0));p.shield=0;
  step(RACE.holdTime);
  assert.equal(sim.race.stops[0].priority,slot);
  assert.equal(p.shield,RACE.soloShield);
  const hp=p.tank.hp;
  sim.damageTank(p.tank,10);
  assert.equal(p.tank.hp,hp);
  step(1);
  assert(Math.abs(p.shield-(RACE.soloShield-1))<1e-6);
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

test('one shared group per distance mark, no refills when stopped or crossed by a straggler',()=>{
  const {sim,players,step,ready}=fixture(4);
  for(const mark of AMBUSH_MARKS){
    for(let i=0;i<4;i++)ready(i,RACE.start+mark-.01-(i===3?3:0));
    step();
    const count=sim.portals.length;
    assert(count>=3&&count<=5);
    for(const p of players){p.tank.z=27;p.shield=60;}
    step(2);
    assert.equal(sim.enemies.length,count);
    for(const enemy of [...sim.enemies])sim.killEnemy(enemy);
    step(12);
    ready(3,RACE.start+mark-.01);step();
    assert.equal(sim.portals.length+sim.enemies.length,0);
  }
});

test('catch-up ramps with the leader gap, no advantage for the leader',()=>{
  assert.deepEqual([0,14,20,35,55].map(catchUp),[0,0,.15,.30,.50]);
  const {sim,step,ready}=fixture(2);
  const a=ready(0,RACE.start+55),b=ready(1,RACE.start);
  step();
  assert(Math.abs(sim.race.carts[a].x-RACE.start-55-RACE.speed*dt)<1e-6);
  assert(Math.abs(sim.race.carts[b].x-RACE.start-RACE.speed*1.5*dt)<1e-6);
});

test('only the first driver takes the central boost, including team races',()=>{
  for(const teams of [true,false]){
    const {sim,players,step,ready}=fixture(4);
    if(teams)sim.start(false,undefined,{map:0,blue:[-1,-3]});
    const p=racePrize(0,0);
    const a=ready(0,p.x),b=ready(1,p.x);
    Object.assign(players[0].tank,p);step();
    assert.equal(sim.race.prizes[0],a);
    assert(sim.race.carts[a].boostUntil>7);
    Object.assign(players[1].tank,p);step();
    assert.equal(sim.race.carts[b].boostUntil,0);
  }
});

test('a trailing driver sees the shared boss while escorting and can still find a lost cart',()=>{
  const {sim,players,step,ready}=fixture(2);
  const x=RACE.stops[0].x,driver=players[1];
  ready(0,x);ready(1,x-30);step();
  const boss=sim.race.stops[0].bossId;
  assert(boss!==null);
  const target=()=>stationBoss(sim.race,driver.id,driver.tank);
  assert.equal(target(),boss);
  driver.tank.x-=15;
  assert.equal(target(),null);
  ready(1,x);driver.tank.x-=15;
  assert.equal(target(),boss);
  sim.killEnemy(sim.enemies.find(e=>e.id===boss)!);
  assert.equal(target(),null);
});

test('after a boss, late carts get passage and a boost but nearby rivals still wait',()=>{
  const {sim,step,ready}=fixture(3);
  const x=RACE.stops[0].x;
  const first=ready(0,x),near=ready(1,x),late=ready(2,x-18);
  step();
  const stop=sim.race.stops[0];stop.priority=first;
  sim.killEnemy(sim.enemies.find(e=>e.id===stop.bossId)!);
  assert(gateOpen(stop,late,sim.elapsed)&&!gateOpen(stop,near,sim.elapsed));
  ready(2,x-RACE.switchApproach-.01);step();
  assert(sim.race.carts[late].boostUntil>sim.elapsed+7);
  assert.equal(sim.race.carts[near].boostUntil,0);
});

test('race charge comes from AI hits, including fatal hits, with no kill bonus',()=>{
  const {sim,players:[driver,rival]}=fixture();
  sim.obstacles=[];
  Object.assign(driver.tank,{x:-190,z:0});
  Object.assign(rival.tank,{x:-190,z:5});
  const fire=()=>{
    assert.equal(sim.shoot(driver.tank,'roma',25,false,'roma',Math.PI/2),1);
    sim.updateBullets(.35);
  };
  for(let i=0;i<5;i++){
    sim.enemies.push(sim.createEnemy('light',{x:-184,z:0}));
    fire();
  }
  assert.equal(driver.charge,5*C.power.hit);
  driver.charge=C.power.max-2;
  sim.enemies.push(sim.createEnemy('shooter',{x:-184,z:0}));
  fire();
  assert.equal(driver.charge,C.power.max-1);
  fire();
  assert.equal(driver.charge,C.power.max);
  assert.equal(rival.charge,0);
  const ready=sim.drainEvents().filter(e=>e.type==='ready');
  assert.equal(ready.length,1);
  assert.equal(ready[0].actorId,driver.id);

  driver.charge=0;
  rival.shield=0;
  Object.assign(rival.tank,{x:-184,z:0});
  fire();
  assert.equal(rival.tank.hp,75);
  assert.equal(driver.charge,0);

  const boss=sim.createEnemy('railShield',{x:-119,z:0});
  sim.race.stops[0].bossId=boss.id;
  sim.enemies.push(boss);
  sim.killEnemy(boss,'roma',driver.id);
  assert.equal(driver.charge,0);
  assert.equal(rival.charge,0);
});

test('a race host accepts SIX SEVEN once, preserves its timer on migration and protects only the activating driver',()=>{
  const players=[-1,-2].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment={matchId:'race-power',round:1,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'race' as const};
  const host=new HostSimulation();host.load(assignment);
  const sim=host.sim, driver=sim.members.get(-1)!, rival=sim.members.get(-2)!;
  driver.shield=rival.shield=0;
  driver.charge=C.power.max-1;
  const {x,z}=driver.tank;
  const frame=(seq:number,fire=false)=>({...host.context,playerId:driver.id,seq,controlEpoch:driver.tank.controlEpoch??0,
    input:{...emptyInput(),aim:{x:x-10,z},power:true,fire,shotId:'race-power-shot'}});
  const send=(seq:number,now:number,fire=false)=>host.accept({...host.context,kind:'input',frames:[frame(seq,fire)]},driver.id,now);
  assert(send(0,0));host.step(0);
  assert.equal(driver.powerTime,0);
  assert.equal(driver.charge,C.power.max-1);

  driver.charge=C.power.max;
  const prediction=new ClientPrediction();
  prediction.reconcile(sim.state(),driver.id,0,10);
  prediction.step(frame(1,true),10);
  assert.equal(prediction.bullets(10).filter(b=>b.power).length,2);
  assert(send(1,10,true));host.step(10);
  assert.equal(driver.charge,0);
  assert.equal(driver.powerTime,C.power.duration);
  assert.equal(sim.bullets.filter(b=>b.source===driver.id&&b.power).length,2);
  assert.equal(host.snapshot().events.filter(e=>e.type==='power'&&e.actorId===driver.id).length,1);
  assert(send(1,20,true));host.step(20);
  assert(driver.powerTime<C.power.duration);
  assert(!host.snapshot().events.some(e=>e.type==='power'));

  sim.damageTank(driver.tank,50,rival.id,'roma');
  sim.damageTank(rival.tank,25,driver.id,'roma');
  assert.equal(driver.tank.hp,100);
  assert.equal(rival.tank.hp,75);
  const target=sim.createEnemy('light',{x:x-5,z});
  sim.enemies.push(target);
  sim.killEnemy(target,'roma',driver.id);
  assert.equal(driver.charge,0,'kills during the boost do not refill it');

  const checkpoint=host.checkpoint(), resumed=new HostSimulation();
  assert(validCheckpoint(checkpoint,assignment));
  resumed.load({...assignment,checkpoint,host:-2,hostEpoch:2,nonce:'two'});
  const restored=resumed.sim.members.get(driver.id)!;
  assert.equal(restored.powerTime,driver.powerTime);
  for(let tick=0;tick<421;tick++)resumed.step(30+tick*1000*dt);
  assert.equal(restored.powerTime,0);
  resumed.sim.damageTank(restored.tank,25,rival.id,'roma');
  assert.equal(restored.tank.hp,75);
});

test('bosses gain health and stronger salvos as more drivers reach their checkpoint', () => {
  const {sim,step,ready}=fixture(4);
  const end=RACE.stops.at(-1)!;
  ready(0,end.x-1);
  step();
  const stop=sim.race.stops.at(-1)!, boss=sim.enemies.find(enemy=>enemy.id===stop.bossId)!;
  assert.equal(boss.maxHp,end.hp);
  boss.raceBoss!.specialAt=sim.elapsed;
  step();
  const soloSalvo=sim.hazards.filter(hazard=>hazard.source===boss.id).length;
  for(let player=1;player<4;player++)ready(player,end.x-1);
  boss.raceBoss!.specialAt=sim.elapsed;sim.hazards=[];
  step();
  assert.equal(stop.difficulty,4);
  assert(boss.maxHp>end.hp*2.7);
  assert(sim.hazards.filter(hazard=>hazard.source===boss.id).length>soloSalvo);
});

test('the first checkpoint boss fires recurring bursts with a reload between them',()=>{
  const {sim,players:[driver],step,ready}=fixture(1);
  ready(0,RACE.stops[0].x-1);
  const anchor=raceBossPoint(0);
  Object.assign(driver.tank,{x:anchor.x-13,z:0,hp:2000,maxHp:2000});
  step();
  const boss=sim.enemies.find(enemy=>enemy.kind==='railShield')!;
  boss.raceBoss!.moveAt=100;
  const shots:number[]=[];
  for(let i=0;i<60*7;i++){
    step();
    for(const event of sim.drainEvents())if(event.type==='shot'&&event.source===boss.id)shots.push(sim.elapsed);
  }
  assert(shots.length>=2*SHIELD_BURST.shots+1);
  for(let i=1;i<shots.length;i++){
    const expected=i%SHIELD_BURST.shots===0?C.enemy.railShield.cooldown:SHIELD_BURST.interval;
    const gap=shots[i]-shots[i-1];
    assert(gap>=expected-1e-8&&gap<=expected+dt+1e-8,`shot ${i+1} after ${gap} seconds`);
  }
});

test('all four checkpoint bosses alternate driving and resting while their weapons keep firing',()=>{
  for(const [index,definition] of RACE.stops.entries()){
    const {sim,players:[driver],step,ready}=fixture(1);
    ready(0,definition.x-1);
    const anchor=raceBossPoint(index);
    Object.assign(driver.tank,{x:anchor.x-13,z:0,hp:2000,maxHp:2000});
    step();
    const boss=sim.enemies.find(enemy=>enemy.kind===definition.kind)!;
    if(index===3)boss.raceBoss!.chargeAt=100;
    let firedWhileDriving=false, drove=0, rested=0;
    for(let i=0;i<60*8;i++){
      const before={x:boss.x,z:boss.z};
      step();
      const driving=Math.hypot(before.x-boss.x,before.z-boss.z)>.001;
      if(driving)drove++;else rested++;
      const events=sim.drainEvents();
      firedWhileDriving ||= driving&&events.some(e=>e.type==='shot'&&e.source===boss.id);
      assert(!sim.obstacles.some(obstacle=>boxesOverlap(raceBossHull(boss)!,obstacle)));
    }
    assert(drove>=30&&rested>=60,definition.kind);
    assert(firedWhileDriving,definition.kind);
  }
});

test('the final tank fires three mounts at drivers in different sectors and rockets from the rear rack',()=>{
  const {sim,players,step,ready}=fixture(3);
  const x=RACE.stops[3].x, anchor=raceBossPoint(3);
  const offsets=[[-8,0],[3,-10],[3,10]];
  players.forEach(({tank},i)=>{
    ready(i,x-1);
    Object.assign(tank,{x:anchor.x+offsets[i][0],z:offsets[i][1]});
  });
  step();
  const boss=sim.enemies.find(enemy=>enemy.kind==='railTitan')!, combat=boss.raceBoss!;
  combat.moveAt=100;
  step(.32);
  assert(sim.hazards.length===0);
  step(1.02);
  const shots=sim.drainEvents().filter(e=>e.type==='shot'&&e.source===boss.id).flatMap(e=>e.muzzles!);
  assert.deepEqual([...new Set(shots.map(m=>m.barrel))].sort(),[0,1,2]);
  assert(shots.find(m=>m.barrel===1)!.vz < -5);
  assert(shots.find(m=>m.barrel===2)!.vz > 5);
  assert(shots.every(m=>Math.abs(Math.hypot(m.vx,m.vz)-HEAVY_SHELL.speed)<1e-8));
  combat.specialAt=sim.elapsed;
  step();
  const rack=RACE_BOSSES.railTitan.rack, pivot=bodyPoint(boss,rack.x,rack.z);
  const rockets=sim.hazards.filter(h=>h.source===boss.id&&h.artillery?.style==='rocket');
  assert(rockets.length>=3);
  assert(rockets.every(h=>Math.hypot(h.artillery!.from.x-pivot.x,h.artillery!.from.z-pivot.z)<1.4));
  sim.killEnemy(boss);
  assert(rockets.every(h=>sim.hazards.includes(h)),'rockets already in flight still hit');
});

test('checkpoint guns from the second boss fire faster heavy rounds with twice the direct damage',()=>{
  const {sim,players:[driver]}=fixture(1);
  sim.obstacles=[];
  Object.assign(driver.tank,{x:10,z:0});
  for(const [index,stop] of RACE.stops.entries()){
    const boss=sim.createEnemy(stop.kind,{x:0,z:0});
    const damage=C.enemy[stop.kind].damage;
    driver.shield=0;
    driver.tank.hp=driver.tank.maxHp;
    sim.shoot(boss,'enemy',damage,false,stop.kind,Math.PI/2,undefined,{x:2,z:0,y:1.75,barrel:0});
    const shell=sim.bullets.at(-1)!;
    assert.equal(isHeavyShell(shell),index>0);
    assert.equal(shell.vx,index>0?HEAVY_SHELL.speed:15);
    assert.equal(shell.damage,damage*(index>0?2:1));
    sim.updateBullets(.6);
    assert.equal(driver.tank.hp,driver.tank.maxHp-shell.damage);
    const blasts=sim.drainEvents().filter(e=>e.type==='explode'&&e.source===boss.id);
    assert.equal(blasts.length,index>0?1:0);
    if(index>0)assert.equal(blasts[0].y,1.75);
  }
});

test('heavy rounds hit nearby tanks once and cover stops the blast',()=>{
  const {sim,players:[target,near]}=fixture();
  sim.obstacles=[];
  const boss=sim.createEnemy('railWrecker',{x:0,z:0});
  const fire=()=>sim.shoot(boss,'enemy',18,false,boss.kind,Math.PI/2,undefined,{x:2,z:0,y:1.75,barrel:0});
  Object.assign(target.tank,{x:10,z:0});
  Object.assign(near.tank,{x:10,z:1.24});
  target.shield=near.shield=0;
  assert.equal(fire(),1);
  sim.updateBullets(.5);
  sim.updateBullets(.5);
  assert.equal(target.tank.hp,64);
  assert.equal(near.tank.hp,91);
  assert.equal(sim.drainEvents().filter(e=>e.type==='explode'&&e.source===boss.id).length,1);

  Object.assign(target.tank,{hp:100,x:8.85,z:0});
  Object.assign(near.tank,{hp:100,x:7,z:1.28});
  sim.obstacles=[{id:600,kind:'cover',hp:Infinity,x:8,z:0,w:.5,d:4.5}];
  assert.equal(fire(),1);
  sim.updateBullets(.5);
  assert.equal(target.tank.hp,100);
  assert.equal(near.tank.hp,91);
  assert.equal(sim.drainEvents().filter(e=>e.type==='explode'&&e.source===boss.id).length,1);
});

test('the final tank telegraphs a ram, shoves the contacted tank and damages it once per charge',()=>{
  const {sim,players:[driver],step,ready}=fixture(1);
  ready(0,RACE.stops[3].x-1);
  const anchor=raceBossPoint(3);
  Object.assign(driver.tank,{x:anchor.x-9,z:0,hp:300,maxHp:300});
  driver.shield=0;
  step();
  const boss=sim.enemies.find(enemy=>enemy.kind==='railTitan')!, combat=boss.raceBoss!;
  combat.guns.forEach(gun=>gun.readyAt=100);
  combat.chargeAt=sim.elapsed;combat.specialAt=100;combat.moveAt=100;
  step(.65);
  assert.equal(boss.state,'windup');
  assert.equal(boss.x,anchor.x);
  assert.equal(driver.tank.hp,300);
  step(1.2);
  assert.equal(boss.state,'recover');
  assert(driver.tank.x<anchor.x-9);
  assert.equal(driver.tank.hp,251);
  assert(!sim.obstacles.some(obstacle=>boxesOverlap(raceBossHull(boss)!,obstacle)));
  const events=sim.drainEvents();
  assert.equal(events.filter(e=>e.type==='hit'&&e.source===boss.id).length,1);
  assert(events.some(e=>e.type==='knockback'&&e.source===boss.id&&e.target===driver.id));
});

test('four drivers can choose exact pairs or individual lanes and only rival fire hits', () => {
  const {sim,players,step}=fixture(4);
  assert.equal(new Set(Object.values(sim.race.lanes)).size,4);
  sim.start(false,undefined,{map:0,blue:[-1,-3]});
  assert.equal(sim.race.teams,true);
  assert.deepEqual(sim.race.lanes,{'-1':1,'-2':2,'-3':1,'-4':2});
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
  const boss=host.sim.enemies.find(enemy=>enemy.kind==='railWrecker')!;
  boss.raceBoss!.specialAt=host.sim.elapsed;
  host.step(1000/60);
  assert(host.sim.hazards.some(h=>h.artillery?.style==='shell'));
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
  assert.deepEqual(resumed.sim.hazards,host.sim.hazards);
});

test('Santa repairs living drivers once and the next visit has a different effect',()=>{
  const {sim,players:[a,b,dead],step}=fixture(3);
  assert(sim.holiday.nextAt>=HOLIDAY.first.min&&sim.holiday.nextAt<=HOLIDAY.first.max);
  a.tank.hp=50;b.tank.hp=90;dead.tank.hp=0;
  sim.santaRoll=0;
  step();
  assert.equal(sim.holiday.event,null);
  sim.elapsed=sim.holiday.nextAt;
  step();
  const holiday=sim.holiday, first=holiday.event!;
  assert.equal(first.effect,'repair');
  assert.equal(a.tank.hp,72);
  assert.equal(b.tank.hp,b.tank.maxHp);
  assert.equal(dead.tank.hp,0);
  assert.equal(holidayShield(first,sim.elapsed,a.tank),1);
  assert.equal(holidayShield(first,sim.elapsed,b.tank),1);
  assert.equal(holidayShield(first,sim.elapsed,dead.tank),0);
  assert.equal(sim.drainEvents().filter(e=>e.type==='holiday').length,1);
  step(.5);
  assert.equal(a.tank.hp,72);
  assert(!sim.drainEvents().some(e=>e.type==='holiday'));
  a.shield=0;
  sim.damageTank(a.tank,10);
  assert.equal(a.tank.hp,72);
  sim.elapsed=first.until-HOLIDAY.fade/2;
  sim.damageTank(a.tank,10);
  assert.equal(a.tank.hp,67);
  assert.equal(holidayShield(first,sim.elapsed,{...a.tank,controlEpoch:(a.tank.controlEpoch??0)+1}),0);
  sim.elapsed=first.until;
  sim.damageTank(a.tank,10);
  assert.equal(a.tank.hp,57);
  sim.elapsed=holiday.nextAt;
  step();
  assert.equal(holiday.event?.effect,'rapid');
  assert.equal(activeHoliday(holiday,holiday.event!.until),undefined);
});

test('holiday effects ease back to normal movement, fire rate and cart speed near the deadline',()=>{
  const {sim,players:[driver],step,ready}=fixture(1);
  const lane=ready(0,RACE.start+1),cart=sim.race.carts[lane];
  const start=cart.x;
  sim.holiday.nextAt=160;
  sim.holiday.event={effect:'express',from:0,until:HOLIDAY_EFFECTS.express.duration};
  step(.35);
  assert(Math.abs(cart.x-start-.35*RACE.speed*HOLIDAY.cartBoost)<1e-8);
  const boosted=cart.x;
  sim.elapsed=sim.holiday.event.until-HOLIDAY.fade/2-dt;
  step();
  assert(Math.abs(cart.x-boosted-dt*RACE.speed*(1+.5*(HOLIDAY.cartBoost-1)))<1e-8);
  sim.elapsed=sim.holiday.event.until;
  const after=cart.x;
  Object.assign(driver.tank,railPoint(lane,after-2.8));
  step(.35);
  assert(Math.abs(cart.x-after-.35*RACE.speed)<1e-8);

  Object.assign(driver.tank,{x:-205,z:0});
  const aim={x:-199,z:0}, fire={...emptyInput(),aim,fire:true}, move={...emptyInput(),aim,x:1};
  sim.holiday.event={effect:'rapid',from:sim.elapsed,until:sim.elapsed+HOLIDAY_EFFECTS.rapid.duration};
  sim.updateAll(dt,new Map([[driver.id,fire]]));
  assert.equal(driver.tank.cooldown,C.player.cooldown/2);
  sim.elapsed=sim.holiday.event.until-HOLIDAY.fade/2-dt;
  driver.tank.cooldown=0;
  sim.updateAll(dt,new Map([[driver.id,fire]]));
  assert(Math.abs(driver.tank.cooldown-C.player.cooldown/1.5)<1e-8);
  sim.holiday.event={effect:'blizzard',from:sim.elapsed,until:sim.elapsed+HOLIDAY_EFFECTS.blizzard.duration};
  const before=driver.tank.x;
  sim.updateAll(dt,new Map([[driver.id,move]]));
  assert(Math.abs(driver.tank.x-before-C.player.speed*HOLIDAY.snowSpeed*dt)<1e-8);
  const clearing=driver.tank.x;
  sim.elapsed=sim.holiday.event.until-HOLIDAY.fade/2-dt;
  sim.updateAll(dt,new Map([[driver.id,move]]));
  assert(Math.abs(driver.tank.x-clearing-C.player.speed*(1+.5*(HOLIDAY.snowSpeed-1))*dt)<1e-8);
  sim.elapsed=sim.holiday.event.until;
  const clear=driver.tank.x;
  sim.updateAll(dt,new Map([[driver.id,move]]));
  assert(Math.abs(driver.tank.x-clear-C.player.speed*dt)<1e-8);
});

test('active holiday events survive authority handoff and malformed effects are rejected',()=>{
  const players=[-1,-2].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment={matchId:'race-holiday',round:1,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'race' as const};
  const host=new HostSimulation();host.load(assignment);
  assert(host.sim instanceof RaceSimulation);
  host.sim.elapsed=host.sim.holiday.nextAt;
  host.step(10);
  const snapshot=host.snapshot(), checkpoint=host.checkpoint(), holiday=host.sim.holiday;
  assert(holiday.event);
  assert(snapshot.events.some(e=>e.type==='holiday'&&e.holiday===holiday.event?.effect));
  assert(validSnapshot(snapshot,assignment));
  assert(validCheckpoint(checkpoint,assignment));
  const forged=structuredClone(snapshot);
  forged.state.holiday.event!.until+=300;
  assert(!validSnapshot(forged,assignment));
  const forgedShield=structuredClone(snapshot);
  const timing=forgedShield.state.holiday.event!;
  forgedShield.state.holiday.event={effect:'repair',from:timing.from,until:timing.from+HOLIDAY_EFFECTS.repair.duration,shielded:{[-1]:0}};
  assert(validSnapshot(forgedShield,assignment));
  forgedShield.state.holiday.event.shielded[-1]=-4;
  assert(!validSnapshot(forgedShield,assignment));
  const resumed=new HostSimulation();resumed.load({...assignment,checkpoint,host:-2,hostEpoch:2,nonce:'two'});
  assert.deepEqual(resumed.sim.holiday,holiday);
  resumed.step(20);
  assert(!resumed.snapshot().events.some(e=>e.type==='holiday'));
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

test('one choice per crew and leg, repair shields both drivers and turbo actually expires',()=>{
  const {sim,players,step}=fixture(4);
  sim.start(false,undefined,{map:1,blue:[-1,-3]});
  const [a,b,mate]=players,blue=sim.race.carts[1],orange=sim.race.carts[2];
  for(const p of players){p.tank.hp=42;p.shield=0;}
  for(const cart of [blue,orange])cart.x=raceSupplyX(0);
  Object.assign(a.tank,raceSupply(sim.race,1,0,'repair'));
  Object.assign(b.tank,raceSupply(sim.race,2,0,'turbo'));
  step();
  assert.equal(blue.kits[0],'repair');
  assert.equal(orange.kits[0],'turbo');
  assert.equal(a.shield,5);
  assert.equal(mate.shield,5);
  assert.equal(mate.tank.hp,82);
  assert.equal(b.tank.hp,42);
  assert(Math.abs(orange.x-raceSupplyX(0)-RACE.speed*1.5*dt)<1e-6);
  Object.assign(mate.tank,raceSupply(sim.race,1,0,'turbo'));
  step();
  assert.equal(blue.boostUntil,0);
  assert.equal(a.tank.hp,82);
  sim.elapsed=orange.boostUntil;
  const before=orange.x;
  step();
  assert(Math.abs(orange.x-before-RACE.speed*dt)<1e-6);
});

test('each crossing triggers once, rocks telegraph danger, flankers come from behind and stopping breaks a streak',()=>{
  const {sim,players:[p],step}=fixture(1);
  function stage(map:Yard,at:number){
    sim.start(false,undefined,{map});
    const slot=sim.race.lanes[p.id]!,cart=sim.race.carts[slot];
    cart.x=RACE.start+at-.01;
    const follow=()=>Object.assign(p.tank,railPoint(slot,cart.x-3,map));
    follow();step();
    return {cart,slot,follow};
  }
  const fall=stage(2,34);
  assert.equal(sim.hazards.length,1);
  const h=sim.hazards[0];
  assert.equal(h.source,rockSource(fall.slot));
  assert(h.delay>1.5&&h.x>fall.cart.x&&!h.hit);
  Object.assign(p.tank,{x:h.x,z:h.z});
  step(1.5);assert.equal(p.tank.hp,100);
  step(.32);assert.equal(p.tank.hp,76);
  const raid=stage(3,38);
  step(.2);
  assert.equal(sim.portals.length,2);
  assert(sim.portals.every(q=>q.x<raid.cart.x&&q.kind==='flanker'&&q.lane===raid.slot));
  const express=stage(1,38);
  assert.equal(legBonus(sim.race,express.cart),.55);
  const chain=stage(4,33);
  sim.race.front=RACE.start+36; // Isolate the streak from the shared ambush.
  for(let i=0;i<241;i++){chain.follow();step();}
  assert.equal(legBonus(sim.race,chain.cart),.4);
  p.tank.z+=12;step();
  assert.equal(chain.cart.streak,0);
  assert.equal(legBonus(sim.race,chain.cart),0);
});

test('guardian and engineer benefits follow their own cart',()=>{
  const {sim,players:[p],step}=fixture(1);
  sim.race.roles[p.id]='guardian';p.shield=0;
  sim.damageTank(p.tank,20);assert.equal(p.tank.hp,83);
  p.tank.z+=13;sim.damageTank(p.tank,20);assert.equal(p.tank.hp,63);
  sim.race.roles[p.id]='engineer';
  sim.elapsed=6;
  step(.5);assert.equal(p.tank.hp,63);
  Object.assign(p.tank,railPoint(1,RACE.start-3));
  step(.5);assert(Math.abs(p.tank.hp-64.5)<1e-6);
});

test('the sprint compares precise crossing times within the last tick, including a dead heat',()=>{
  for(const tie of [false,true]){
    const {sim,ready,step}=fixture(2);
    const fast=ready(0,RACE.finish-.04);
    ready(1,RACE.finish-(tie?.04:.035));
    if(!tie)sim.race.carts[fast].boostUntil=1;
    step();
    assert.equal(sim.phase,'over');
    assert.equal(sim.race.winner,tie?null:fast);
  }
});

test('migration and late join retain an elected course, roles, kit and warning with matching geometry',()=>{
  const players=[-1,-2].map(id=>({id,name:'Рома',skin:0,connected:true,foreground:true,present:true,role:'scout' as const}));
  const assignment={matchId:'race',round:1,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'race' as const,yard:{map:2 as const}};
  const host=new HostSimulation();host.load(assignment);
  const race=host.sim.race!,slot=race.lanes[-1]!,cart=race.carts[slot];
  const driver=host.sim.members.get(-1)!.tank;
  cart.x=raceSupplyX(0);Object.assign(driver,raceSupply(race,slot,0,'turbo'));host.step(0);
  cart.x=RACE.start+33.99;Object.assign(driver,railPoint(slot,cart.x-3,race.map));host.step(17);
  assert.equal(cart.kits[0],'turbo');
  assert.equal(host.sim.hazards.length,1);
  players.push({...players[0],id:-3});host.syncMembers(players);
  assert.equal(race.field,3);
  assert.equal(race.roles[-3],'scout');
  Object.assign(driver,racePrize(race.map,0));host.step(34);
  assert.equal(race.prizes[0],slot);
  assert(race.front>RACE.start+34);
  const cp=host.checkpoint(),snapshot=host.snapshot();
  assert(validSnapshot(unpack(pack(snapshot)),assignment));
  assert(validCheckpoint(unpack(pack(cp)),assignment));
  for(const late of [[slot,slot],[4]]){
    const altered=structuredClone(snapshot);
    Object.assign(altered.state.race!.stops[0],{openAt:0,late});
    assert(!validSnapshot(altered,assignment));
  }
  for(const patch of [{map:3},{roles:{}},{field:0},{field:2},{front:RACE.finish+1},{prizes:[1]},{prizes:[-1,null,null,null]}]){
    const altered=structuredClone(cp);
    Object.assign(altered.simulation.race!,patch);
    assert(!validCheckpoint(altered,assignment));
  }
  for(const patch of [{boostUntil:123},{kits:['turbo']},{streak:8},{splits:[.02,.01]}]){
    const altered=structuredClone(snapshot);
    Object.assign(altered.state.race!.carts[slot],patch);
    assert(!validSnapshot(altered,assignment));
  }
  const resumed=new HostSimulation();resumed.load({...assignment,checkpoint:cp,host:-2,hostEpoch:2,nonce:'two'});
  assert.deepEqual(resumed.sim.race,race);
  assert.deepEqual(resumed.sim.hazards,host.sim.hazards);
  assert.deepEqual(resumed.sim.obstacles,host.sim.obstacles);
});

test('local bests keep only faster valid finishes per course and format with split deltas',()=>{
  let raw='';
  const backend={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s;}};
  const store=new GameStorage(backend);
  const result={ms:280000,splits:[54000,116000,172000,260000]};
  assert(store.saveRace(0,result));
  assert(!store.saveRace(0,{...result,ms:300000}));
  assert(!store.saveRace(0,{...result,splits:[54000,80000,79000,100000]}));
  assert(!store.saveRace(25,result));
  assert(store.saveRace(4,{...result,ms:300000}));
  assert(store.saveRace(5,{...result,ms:270000}));
  const best=new GameStorage(backend).raceBest;
  assert.equal(best[0].ms,280000);assert.equal(best[4].ms,300000);assert.equal(best[5].ms,270000);
  const {sim,ready}=fixture(1),slot=ready(0,RACE.stops[0].x+1);
  sim.race.carts[slot].splits=[53.5];
  assert.match(courseHint(sim.race,slot,54,true,best)[1],/Быстрее рекорда на 0.5/);
});
