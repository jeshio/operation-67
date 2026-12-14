import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERCEPT } from '../src/intercept';
import { InterceptSimulation } from '../src/intercept-simulation';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { multiplayer } from './helpers/multiplayer';

const dt=1/60;
function match(count=2,seed=67) {
  const sim=new InterceptSimulation(seed);
  const players=Array.from({length:count},(_,i)=>sim.addMember(-i-1,`Игрок ${i+1}`,i));
  const [a,b]=players;
  sim.start();
  const step=(seconds=dt)=>{for(let i=0;i<Math.round(seconds/dt);i++)sim.updateAll(dt,new Map());};
  return {sim,a,b,players,step};
}
test('crate lands, projectile contact drops a rival cargo, and players respawn after five seconds',()=>{
  const {sim,a,b,step}=match();
  Object.assign(a.tank,INTERCEPT.drops[0]);
  step(2);
  assert.equal(sim.intercept.cargo.carrier,null);
  assert.equal(sim.deliveries[0].source,'intercept');
  step(1.1);
  assert.equal(sim.intercept.cargo.carrier,a.id);
  assert.equal(sim.hazards.length,0);
  Object.assign(b.tank,{x:0,z:-2.5});
  a.tank.hp=25;
  sim.bullets.push({id:900,x:0,z:-1.6,vx:0,vz:46,owner:'roma',life:2,damage:25,power:false,source:b.id});
  step(.15);
  assert.equal(a.tank.hp,0);
  assert.equal(sim.intercept.cargo.carrier,null);
  assert.equal(b.tank.hp,100);
  assert.equal(sim.intercept.deliveries[b.id],undefined);
  Object.assign(b.tank,INTERCEPT.drops[0]);step();
  assert.equal(sim.intercept.cargo.carrier,b.id);
  assert.equal(sim.hazards.length,0);
  step(4.5);
  assert.equal(a.tank.hp,0);
  step(.6);
  assert.equal(a.tank.hp,100);
  assert(sim.walkable(a.tank.x,a.tank.z,.64));
});

test('Bur patrols the landed cargo, approaches a nearby tank and prioritizes the carrier',()=>{
  const {sim,a,b,step}=match();
  step(INTERCEPT.dropTime-.1);
  assert.equal(sim.enemies.length,0);
  step(.2);
  const drill=sim.enemies[0];
  assert.equal(drill.kind,'drill');
  const start={x:drill.x,z:drill.z};
  step(2);
  assert.equal(drill.targetId,undefined);
  assert(Math.hypot(drill.x-start.x,drill.z-start.z)>1,'patrol moves around the cargo');
  assert(Math.hypot(drill.x,drill.z)<INTERCEPT.drill.patrolRadius+1);
  drill.cooldown=100;
  Object.assign(a.tank,{x:7,z:0});
  step();
  assert.equal(drill.targetId,a.id);
  Object.assign(b.tank,INTERCEPT.drops[0]);
  step();
  assert.equal(sim.intercept.cargo.carrier,b.id);
  Object.assign(b.tank,{x:25,z:0});
  step();
  assert.equal(drill.targetId,b.id,'a nearer player does not distract Bur from the carrier');
  b.connected=false;
  step();
  assert.equal(drill.targetId,undefined);
  assert.equal(sim.intercept.cargo.carrier,null);
  Object.assign(a.tank,{x:20,z:0});
  step();
  assert.equal(drill.targetId,a.id,'Bur defends the dropped cargo at its new location');
});

test('Bur uses its charge against players who enter the guard radius',()=>{
  const {sim,a,step}=match();
  step(INTERCEPT.dropTime+.05);
  const drill=sim.enemies[0];
  Object.assign(drill,{x:0,z:-5,cooldown:0});
  Object.assign(a.tank,INTERCEPT.drops[0]);
  step();
  assert.equal(drill.state,'windup');
  assert.equal(drill.targetId,a.id);
  step(1.3);
  assert(a.tank.hp<100,'the charge hits the player along its telegraphed direction');
});


test('Bur follows its carrier around a warehouse beyond the coop arena',()=>{
  const {sim,a,step}=match();
  Object.assign(a.tank,INTERCEPT.drops[0]);
  step(INTERCEPT.dropTime+.05);
  assert.equal(sim.intercept.cargo.carrier,a.id);
  const drill=sim.enemies[0];
  sim.intercept.nextSalvoAt=100;
  Object.assign(a.tank,{x:INTERCEPT.exits[0].x+3,z:0});
  Object.assign(drill,{x:-31,z:0,cooldown:100,pathTimer:0,path:[]});
  for(let i=0;i<240;i++){
    step();
    assert(sim.walkable(drill.x,drill.z,1.25),'Bur stays outside all cover while pursuing');
  }
  assert.equal(drill.targetId,a.id);
  assert(drill.x<-43,`Bur reached the far side of the cover at x=-42: ${drill.x}, ${drill.z}`);
});

test('respawn avoids a pad occupied by Bur',()=>{
  const {sim,a,b,step}=match();
  step(INTERCEPT.dropTime+.05);
  const drill=sim.enemies[0];
  Object.assign(b.tank,INTERCEPT.spawns[0]);
  Object.assign(drill,INTERCEPT.spawns[1]);
  assert(sim.spawn(a,100));
  assert(Math.hypot(a.tank.x-drill.x,a.tank.z-drill.z)>2);
});

test('shells hit the nearest tank or Bur, and a destroyed Bur returns with the next crate',()=>{
  const {sim,a,b,step}=match();
  step(INTERCEPT.dropTime+.1);
  const drill=sim.enemies[0];
  Object.assign(drill,{x:0,z:0,cooldown:100});
  Object.assign(a.tank,{x:0,z:-8});
  Object.assign(b.tank,{x:0,z:-2.2});
  const fire=()=>sim.shoot(a.tank,'roma',25,false,'roma',0);
  fire();step(.35);
  assert.equal(b.tank.hp,75);
  assert.equal(drill.hp,INTERCEPT.drill.hp);
  Object.assign(b.tank,{x:0,z:4});
  drill.hp=25;
  fire();step(.45);
  assert.equal(b.tank.hp,75);
  assert.equal(sim.enemies.length,0);
  assert.equal(sim.intercept.deliveries[a.id],undefined);
  Object.assign(a.tank,INTERCEPT.drops[0]);step();
  assert.equal(sim.intercept.cargo.carrier,a.id);
  Object.assign(a.tank,INTERCEPT.exits[0]);step();
  step(2);
  assert.equal(sim.enemies.length,0);
  step(1.05);
  assert.equal(sim.enemies[0].kind,'drill');
  assert.notEqual(sim.enemies[0].id,drill.id);
  assert.equal(sim.intercept.deliveries[a.id],1);
});

test('Grad fires on a random match timer before anyone takes the crate',()=>{
  const {sim,step}=match();
  const impacts:number[]=[];
  for(let i=0;i<Math.round(30/dt);i++){
    step();
    for(const event of sim.drainEvents()){
      assert.notEqual(event.type,'warning','the ground area alone warns of shelling');
      if(event.type==='explode'&&event.owner==='hazard')impacts.push(sim.elapsed);
    }
  }
  assert.equal(sim.intercept.cargo.carrier,null);
  assert(impacts.length>=2);
  assert(impacts[0]>=INTERCEPT.firstSalvo.min-dt&&impacts[0]<=INTERCEPT.firstSalvo.max+dt);
  for(let i=1;i<impacts.length;i++){
    const interval=impacts[i]-impacts[i-1];
    assert(interval>=INTERCEPT.salvoInterval.min-dt&&interval<=INTERCEPT.salvoInterval.max+dt,`interval ${interval}`);
  }
});

test('scoring while Grad is aiming preserves the salvo and its next tick time',()=>{
  const {sim,a,step}=match();
  sim.elapsed=sim.intercept.nextSalvoAt-INTERCEPT.warningTime;
  Object.assign(a.tank,INTERCEPT.drops[0]);
  step();
  assert.equal(sim.intercept.cargo.carrier,a.id);
  const next=sim.intercept.nextSalvoAt, hazard=sim.hazards[0];
  Object.assign(a.tank,INTERCEPT.exits[0]);
  step();
  assert.equal(sim.intercept.deliveries[a.id],1);
  assert.equal(sim.intercept.nextSalvoAt,next);
  assert.equal(sim.hazards[0],hazard);
});

test('three deliveries end the game, subsequent crates move and a late player enters at a delivery',()=>{
  const {sim,a,step}=match();
  const c=sim.addMember(-3,'В',2);
  assert.deepEqual(sim.intercept.waiting,[c.id]);
  assert.equal(c.tank.hp,0);
  for(let i=1;i<=3;i++){
    const drop=sim.intercept.dropIndex;
    Object.assign(a.tank,{x:sim.intercept.cargo.x,z:sim.intercept.cargo.z});
    step(INTERCEPT.dropTime+.05);
    assert.equal(sim.intercept.cargo.carrier,a.id);
    Object.assign(a.tank,INTERCEPT.exits[i%2]);
    step();
    assert.equal(sim.intercept.deliveries[a.id],i);
    if(i<3)assert.notEqual(sim.intercept.dropIndex,drop);
    assert.equal(c.tank.hp,100);
  }
  assert.equal(sim.phase,'over');
  assert.equal(sim.intercept.winner,a.id);
});

test('time limit crowns the leader or sends a tie to the next delivery',()=>{
  const lead=match();
  lead.sim.intercept.deliveries[lead.a.id]=1;
  lead.sim.elapsed=INTERCEPT.duration-dt;
  lead.step();
  assert.equal(lead.sim.intercept.winner,lead.a.id);
  const tie=match();
  tie.sim.elapsed=INTERCEPT.duration-dt;
  Object.assign(tie.b.tank,INTERCEPT.drops[0]);
  tie.step();
  assert(tie.sim.intercept.overtime);
  assert.equal(tie.sim.intercept.cargo.carrier,tie.b.id);
  Object.assign(tie.b.tank,INTERCEPT.exits[0]);tie.step();
  assert.equal(tie.sim.intercept.winner,tie.b.id);
});

test('checkpoint restores cargo, delivery counts, respawns and the active salvo on a new host',()=>{
  const host=new HostSimulation();
  const players=[-1,-2].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment={matchId:'Yard',round:2,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'intercept' as const};
  host.load(assignment);
  const sim=host.sim, player=sim.members.get(-1)!;
  sim.elapsed=sim.intercept!.nextSalvoAt-INTERCEPT.warningTime;
  Object.assign(player.tank,INTERCEPT.drops[0]);
  host.step(10);
  sim.intercept!.deliveries[-1]=1;
  const rival=sim.members.get(-2)!;rival.shield=0;sim.damageTank(rival.tank,100);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,assignment));
  assert(validSnapshot(host.snapshot(),assignment));
  assert(!validCheckpoint(cp,{...assignment,battleMode:'coop'}));
  const resumed=new HostSimulation();
  resumed.load({...assignment,checkpoint:cp,host:-2,hostEpoch:2,nonce:'two'});
  assert.deepEqual(resumed.sim.intercept,sim.intercept);
  assert.equal(resumed.sim.hazards.length,1);
  assert.deepEqual(resumed.sim.hazards,sim.hazards);
  assert.equal(resumed.sim.enemies[0].kind,'drill');
  assert.deepEqual(resumed.sim.enemies,sim.enemies);
  assert.equal(resumed.sim.intercept!.cargo.carrier,-1);
  assert(resumed.sim.intercept!.respawnAt[-2]>resumed.sim.elapsed);
});

test('four players default to pairs and can explicitly choose individual standings',()=>{
  for(const [count,seed] of [[2,7],[3,7]]){
    const {sim,players}=match(count,seed);
    assert.equal(sim.intercept.teams,null);
    assert(players.every(player=>player.tank.hp===100&&player.tank.maxHp===100));
  }
  const {sim,players}=match(4,7);
  const teams=sim.intercept.teams!;
  assert.equal(players.filter(p=>teams.sides[p.id]==='blue').length,2);
  assert.equal(players.filter(p=>teams.sides[p.id]==='orange').length,2);
  sim.start(false,players.map(p=>p.id),{map:2});
  assert.equal(sim.intercept.teams,null);
});

test('partners share deliveries and their shells pass through allies',()=>{
  const {sim,step,players}=match(4,7);
  const teams=sim.intercept.teams!;
  const [first,second]=players.filter(p=>teams.sides[p.id]==='blue');
  const [rival]=players.filter(p=>teams.sides[p.id]==='orange');
  step(INTERCEPT.dropTime+.05);
  sim.intercept.nextSalvoAt=1000;
  Object.assign(sim.enemies[0],{x:0,z:13,cooldown:1000});
  Object.assign(first.tank,{x:2.2,z:-8});
  Object.assign(second.tank,{x:2.2,z:-3});
  Object.assign(rival.tank,{x:2.2,z:0});
  sim.shoot(first.tank,'roma',25,false,'roma',0);
  step(.4);
  assert.equal(second.tank.hp,100);
  assert.equal(rival.tank.hp,75);
  Object.assign(rival.tank,INTERCEPT.spawns[2]);
  for(const [i,carrier] of [first,second,first].entries()){
    const cargo=sim.intercept.cargo;
    Object.assign(carrier.tank,{x:cargo.x,z:cargo.z});
    step(INTERCEPT.dropTime+.05);
    assert.equal(sim.intercept.cargo.carrier,carrier.id);
    Object.assign(carrier.tank,INTERCEPT.exits[0]);step();
    assert.equal(teams.scores.blue,i+1);
  }
  assert.equal(sim.intercept.deliveries[first.id],2);
  assert.equal(sim.intercept.deliveries[second.id],1);
  assert.equal(sim.phase,'over');
  assert.equal(teams.winner,'blue');
});

test('a late driver fills a vacant team seat and the tie is decided by one team delivery',()=>{
  const {sim,step,players}=match(4,7);
  const teams=sim.intercept.teams!;
  const leaving=players.find(p=>teams.sides[p.id]==='blue')!;
  leaving.present=false;leaving.connected=false;
  const late=sim.addMember(-5,'Гость',0);
  assert.equal(teams.sides[late.id],'blue');
  assert(sim.intercept.waiting.includes(late.id));
  const rider=players.find(p=>teams.sides[p.id]==='orange')!;
  Object.assign(rider.tank,INTERCEPT.drops[0]);
  step(INTERCEPT.dropTime+.05);
  Object.assign(rider.tank,INTERCEPT.exits[0]);step();
  assert(late.tank.hp>0);
  teams.scores.blue=teams.scores.orange=1;
  sim.elapsed=INTERCEPT.duration-dt;
  const {x,z}=sim.intercept.cargo;
  Object.assign(late.tank,{x,z});step();
  assert(sim.intercept.overtime);
  assert.equal(sim.intercept.cargo.carrier,late.id);
  Object.assign(late.tank,INTERCEPT.exits[1]);step();
  assert.equal(teams.winner,'blue');
  assert.equal(sim.phase,'over');
});

test('a new host keeps the drawn teams and their score',()=>{
  const players=[-1,-2,-3,-4].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment={matchId:'Yard',round:2,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'intercept' as const};
  const host=new HostSimulation();
  host.load({...assignment,players:players.map(p=>({...p,foreground:p.id!==-4}))});
  assert.equal(host.sim.intercept!.teams,null,'2×2 requires four active players');
  host.load(assignment);
  const teams=host.sim.intercept!.teams!;
  assert(teams);
  teams.scores.orange=2;
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,assignment));
  const resumed=new HostSimulation();
  resumed.load({...assignment,checkpoint:cp,host:-2,hostEpoch:2,nonce:'two'});
  assert.deepEqual(resumed.sim.intercept!.teams,teams);
  const snapshot=resumed.snapshot();
  assert(validSnapshot(snapshot,resumed.context));
  (snapshot.state.intercept!.teams!.sides as Record<number,unknown>)[-1]='bad';
  assert(!validSnapshot(snapshot,resumed.context));
});

test('room owner can queue Intercept at a wave boundary and return the room to coop',async()=>{
  const f=await multiplayer();
  try{
    await f.start();
    const [owner,guest]=f.clients;
    const init=owner.room!;
    guest.selectMode('intercept');
    await f.settle(.4);
    assert.equal(f.coordinator.info.nextMode,null);
    f.coordinator.selectMode(owner.id,{...f.coordinator.context,round:init.round-1,battleMode:'intercept'});
    assert.equal(f.coordinator.info.nextMode,null);
    owner.selectMode('intercept');
    await f.settle(.4);
    assert.equal(f.coordinator.info.nextMode,'intercept');
    assert.equal(f.coordinator.info.round,init.round);
    f.host().sim.finishWave();
    await f.settle(1.5);
    assert.equal(f.coordinator.info.round,init.round+1);
    assert.equal(f.coordinator.info.matchId,init.matchId);
    for(const client of f.clients){
      assert.equal(client.room?.battleMode,'intercept');
      assert(client.state?.intercept);
      assert.equal(client.view.arenaBounds.halfWidth,INTERCEPT.arena.halfWidth);
    }
    const pvp=f.host().sim;
    pvp.intercept!.deliveries[owner.id]=1;
    pvp.elapsed=INTERCEPT.duration;
    await f.settle(.5);
    assert.equal(owner.state?.intercept?.winner,owner.id);
    owner.start();
    await f.settle(4);
    assert.equal(owner.room?.round,init.round+2);
    assert.equal(owner.state?.intercept?.deliveries[owner.id],undefined);
    // A mode request delayed from a previous round cannot switch the rematch.
    f.coordinator.selectMode(owner.id,{...init,battleMode:'coop'});
    assert.equal(f.coordinator.info.nextMode,null);
    f.host().sim.phase='over';
    await f.settle(.5);
    owner.selectMode('coop');
    await f.settle(4);
    assert.equal(owner.room?.battleMode,'coop');
    assert.equal(owner.room?.code,init.code);
    assert.equal(owner.state?.intercept,undefined);
  }finally{f.cleanup();}
});
