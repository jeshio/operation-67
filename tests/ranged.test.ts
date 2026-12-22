import { arenaObstacles } from '../src/arenas';
import { advancePrincipal } from '../src/operation';
import { campaign } from '../src/campaign';
import { sizes } from '../src/boss-size';
import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import type { CoopSimulation } from '../src/coop';
import { flyDrones } from '../src/drones';
import { HostSimulation } from '../src/net/host';
import { pack, unpack } from '../src/net/codec';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { rotorRay, volley, type Rotary } from '../src/squall-shape';
import { hitMine } from '../src/mine';
import { cannon, isStroke, wing, type Stroke } from '../src/vise-shape';
import { ORBIT } from '../src/pole-shape';
import { packets, transfer as transferCrew } from './campaign-packets';
import { HURRICANE } from '../src/hurricane-shape';
import { emptyInput } from '../src/simulation';
import { localPoint, RACK, rocket, pursuitStep, thunderBonus, thunderHint, type Salvo } from '../src/ranged-shape';
import { enemyHitTime, panelHit } from '../src/tank-shape';
import { clipped } from '../src/ranged-warning';

const context={matchId:'ranged',round:1,hostEpoch:1,battleMode:'coop' as const,
  players:[{id:-1,name:'Рома',role:'assault' as const,skin:0,present:true,connected:true,foreground:true}]};
function setup(wave:number,second=false,d=8){
  const {sim:s,driver}=practiceCampaign('assault',wave);
  const op=s.expedition!.operation!,p=driver.tank;
  s.spawnTimer=999;s.obstacles=[];driver.shield=0;
  Object.assign(p,{x:0,z:d-4});
  const e=s.createEnemy(s.wavePlan.bosses[0],{x:0,z:-4});
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  if(second){op.phase=2;e.hp=e.maxHp*.45;e.enraged=true;}
  s.drainEvents();
  return {s,e,op,p,driver};
}
function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function until(s:CoopSimulation,t:number){step(s,t-s.expedition!.operation!.tick);}
function host(s:CoopSimulation){
  const h=new HostSimulation();h.context={matchId:context.matchId,round:1,hostEpoch:1};h.sim=s;h.tick=s.tick;return h;
}
function transfer(s:CoopSimulation){
  const h=host(s),snap=unpack(pack(h.snapshot())),cp=unpack(pack(h.checkpoint()));
  assert.ok(validSnapshot(snap,context));assert.ok(validCheckpoint(cp,context));
  const next=new HostSimulation();
  next.load({...context,hostEpoch:2,host:-1,checkpoint:cp,nonce:'next'});
  return next.sim;
}
const wall=(x:number,z:number,w:number,d:number,id=201)=>({id,x,z,w,d,kind:'cover' as const,hp:Infinity});

test('street and polar batteries fire at the indicated angles and hold a gap for the driver',()=>{
  for(const wave of [6,45]){
    const {s,p,op,e,driver}=setup(wave);
    if(wave===6)e.attack=1;
    step(s);
    const g=op.ranged as Rotary;
    assert.equal(g.mode,wave===6?'split':'corridor');
    assert.equal(g.fire-g.start,wave===6?57:42);
    const shots=volley(g);
    // Follow the opening at the target range, including time of flight.
    for(let t=op.tick+1;t<g.end+16;t++){
      if(wave===45)p.x=g.side*(2*Math.min(1,Math.max(0,(t-g.fire-10)/(g.end-g.fire)))-1)*2.75;
      step(s);
      const index=shots.indexOf(t-g.fire);
      const tips=s.drainEvents().filter(event=>event.type==='shot').flatMap(event=>event.muzzles!);
      assert.equal(tips.length,index<0?0:1);
      if(index<0)continue;
      const {tip,angle}=rotorRay(g,index%2?1:-1,t);
      const {vx,vz,bulletId,...actual}=tips[0];
      assert.deepEqual(actual,tip);
      assert.ok(Math.abs(Math.hypot(vx,vz)-tip.speed)<1e-6&&Math.abs(Math.atan2(vx,vz)-angle)<1e-6);
    }
    assert.equal(driver.tank.hp,driver.tank.maxHp);
    until(s,g.recover);assert.equal(op.firstDone,true);
  }
});
test('squall backs out of point blank range and every round stops at solid cover',()=>{
  const near=setup(6,false,2);
  step(near.s,24);assert.equal((near.op.ranged as Rotary).mode,'escape');assert.ok(near.e.z< -4);
  const {s,e,p,op}=setup(6);
  s.obstacles.push(wall(0,0,10,.7));step(s);assert.ok(!s.expedition!.operation!.ranged);
  s.obstacles=[];e.x=0;e.z=-4;step(s);
  const g=op.ranged as Rotary;s.obstacles=[wall(0,0,14,.7)];
  const locked=g.angle;until(s,g.fire);p.x=4;until(s,g.recover);
  assert.equal(g.angle,locked);
  const impacts=s.drainEvents().filter(e=>e.type==='hit');
  assert.equal(impacts.length,volley(g).length);assert.equal(p.hp,100);
  for(const h of impacts)assert.ok(Math.abs(h.z+.47)<1e-6);
  const {tip,angle}=rotorRay(g,-1,g.fire);
  assert.ok(Math.abs(clipped(s,tip,angle,17).z-impacts[0].z)<1e-6);
});
test('shield blocks on its centreline in phase one and keeps the announced cannon bearings in both phases',()=>{
  for(const split of [false,true]){
    const {s,e,p,op}=setup(9,split);step(s,27);
    const g=op.ranged as Stroke;
    const first=cannon(g,1).angle;
    Object.assign(p,localPoint(e,g.angle,0,8));
    const edge=enemyHitTime(p,e,e,op)!;
    assert.equal(edge===panelHit(p,e,g,op.tick,op.vise),!split);
    const hp=e.hp;
    s.shoot(p,'roma',15,false,'roma',g.angle+Math.PI);step(s,24);
    assert.equal(e.hp<hp,split);
    const opening=s.drainEvents();
    assert.equal(opening.filter(e=>e.type==='shield').length,Number(!split));
    until(s,g.fire);
    assert.ok(!p.knockback);
    until(s,g.end);
    assert.equal(s.blocksHit(e,p),false);
    const events=s.drainEvents();
    assert.equal(events.filter(a=>a.type==='knockback').length,Number(!split));
    assert.equal(g.recover-g.end,84);
    const shots=[...opening,...events].filter(e=>e.type==='shot'&&e.source===g.source).map(e=>e.muzzles![0]);
    assert.deepEqual(shots.map(m=>m.barrel),[1,0]);
    assert.ok(Math.abs(Math.atan2(shots[0].vx,shots[0].vz)-first)<1e-6);
    assert.ok(Math.abs(Math.atan2(shots[1].vx,shots[1].vz)-cannon(g,-1).angle)<1e-6);
  }
});
test('the mine shutter deploys in sequence, a severed relay opens the core through handoff',()=>{
  const {s,op,e}=setup(55,true);step(s,17);
  const g=op.ranged as Stroke;
  assert.ok(isStroke(g));
  assert.ok(wing(g,g.first,op.tick).active);
  assert.ok(!wing(g,-g.first,op.tick).active);
  step(s,8);
  assert.equal(s.blocksHit(e,{x:5,z:e.z}),false);
  assert.ok(wing(g,-g.first,op.tick).active);
  hitMine(s,0,-1);
  assert.equal(g.press.jam,'drive');
  const next=transfer(s);
  until(next,g.recover-1);assert.equal(next.enemies[0].state,'recover');
});
test('pulse pushes only through open ground and stops before a wall',()=>{
  const {s,op,p}=setup(9);step(s);
  s.obstacles=[wall(0,6,8,.5)];until(s,op.ranged!.end);
  assert.ok(p.z>4&&p.z<=5.36);
  const q=setup(9);step(q.s);q.s.obstacles=[wall(0,0,8,.5)];
  until(q.s,q.op.ranged!.end);assert.equal(q.p.knockback,undefined);assert.equal(q.p.z,4);
});
test('one rocket per socket across cover, damage only on its exact landing tick and no ghost blast',()=>{
  for(const [wave,phase,rows] of [[10,1,1],[10,2,3],[50,2,2]]){
    const {s,p,op}=setup(wave,phase===2);
    s.obstacles=[wall(0,-2,8,.5)];
    step(s);const g=op.ranged as Salvo;
    until(s,g.fire);assert.equal(g.rows,rows);assert.equal(s.hazards.length,rows*3);
    const origins=new Set<string>();
    for(const [i,h] of s.hazards.entries()){
      const r=rocket(g,i);
      assert.deepEqual(h.artillery!.from,r.from);
      assert.equal(h.x,r.point.x);assert.equal(h.z,r.point.z);
      assert.equal(h.delay,r.delay/60);origins.add(JSON.stringify(r.from));
    }
    assert.equal(origins.size,3*rows);
    const timing=wave===50?ORBIT:RACK;
    until(s,g.fire+timing.flight-1);
    const next=transfer(s);
    assert.equal(p.hp,100);
    for(let row=0;row<rows;row++){
      const tick=g.fire+timing.flight+timing.step*row;
      until(s,tick);until(next,tick);
      const impacts=s.drainEvents().filter(ev=>ev.type==='explode'&&ev.artillery==='rocket');
      assert.equal(impacts.length,rows===2?(row?2:4):3);
      assert.deepEqual(next.hazards,s.hazards);
      assert.equal(next.targetPlayers()[0].hp,p.hp);
    }
    const hp=p.hp;if(rows!==2)assert.ok(hp<100);
    until(s,g.recover-1);assert.equal(p.hp,hp);assert.equal(g.recover-g.end,108);
  }
});
test('Thunder leads the driver up to ignition, then keeps the marks fixed through handoff',()=>{
  const {s,p,op}=setup(10);
  step(s);
  const g=op.ranged as Salvo;
  while(op.tick<g.fire-1){p.x+=.08;step(s);}
  const next=transfer(s);
  p.x+=.08;next.targetPlayers()[0].x=p.x;
  step(s);step(next);
  assert.ok(g.center.x>p.x+3.5);
  const locked={...g.center};
  assert.deepEqual(next.hazards,s.hazards);
  p.x-=2;until(s,g.end);
  assert.deepEqual(g.center,locked);
  assert.equal(thunderBonus(op),1.5);
  until(s,g.recover);assert.equal(op.firstDone,false);
  assert.equal(thunderBonus(op),1);
});
test('Thunder can turn and fire with a tank at its bumper, and limits the wave in a cul-de-sac',()=>{
  const {s,e,op}=setup(10,false,4.7);
  e.angle=e.bodyAngle=Math.PI;step(s,72);
  assert.ok(op.ranged);assert.equal(op.ranged.kind,'hail');
  until(s,op.ranged.fire);assert.equal(s.hazards.length,3);
  const blocked=setup(10,true);
  blocked.s.obstacles=[wall(0,7,12,.3),wall(0,1,12,.3,202)];
  step(blocked.s);const g=blocked.op.ranged as Salvo;
  assert.equal(g.rows,3);until(blocked.s,g.fire);
  assert.equal(g.rows,1);assert.equal(blocked.s.hazards.length,3);transfer(blocked.s);
});
test('Thunder assigns a seeker to each live driver, then one extra only in phase two',()=>{
  for(const n of [1,2,3,4])for(const second of [false,true]){
    const {s,op,e}=setup(10,second,16);
    for(let j=1;j<n;j++){
      const m=s.addMember(-1-j,'Танк '+j,0);
      s.assignRole(m,'assault');Object.assign(m.tank,{x:j*2,z:12});
    }
    e.attack=1;step(s);
    const g=op.ranged!,ids=Array.from({length:n},(_,i)=>-1-i);
    assert.deepEqual(op.thunder!.locks,ids);
    assert.match(thunderHint(op,-1),second?/2 РАКЕТЫ/:/1 РАКЕТА/);
    until(s,g.fire+2);
    const next=transferCrew(s);
    const launches=second?[...ids,-1]:ids;
    for(let k=1;k<launches.length;k++){
      const tick=g.fire+k*pursuitStep(n);
      until(s,tick);until(next,tick);
      assert.deepEqual(next.expedition!.operation!.thunder,op.thunder);
      assert.equal(op.thunder!.guided.at(-1)?.target,launches[k]);
    }
    packets(s);
  }
});
test('a departing driver does not pass a second Thunder rocket to the next crew member',()=>{
  const {s,op,e}=setup(10,true,16);
  const other=s.addMember(-2,'Лев',0);
  s.assignRole(other,'assault');Object.assign(other.tank,{x:2,z:12});
  e.attack=1;step(s);
  const g=op.ranged!;
  until(s,g.fire+4);
  const server=host(s),room={...context,players:packets(s).context.players};
  room.players[0].present=false;
  server.syncMembers(room.players);
  assert.deepEqual(op.thunder!.locks,[null,-2]);
  assert.equal(op.thunder!.guided.length,0);
  until(s,g.fire+2*pursuitStep(2)+1);
  assert.deepEqual(op.thunder!.guided.map(q=>[q.slot,q.target]),[[1,-2]]);
  assert.ok(validSnapshot(server.snapshot(),room));
});
test('a low Thunder rocket can be shot down, or returned for a stun instead of the ordinary reload',()=>{
  for(const backfire of [false,true]){
    const {s,op,e,p}=setup(10,false,backfire?12:16);
    e.attack=1;step(s);
    const g=op.ranged!,hp=e.hp;
    if(backfire){
      // Dodge across the front, then let the seeker complete its own turn.
      until(s,g.fire+42);
      for(let j=0;j<49;j++)s.updateAll(1/60,new Map([[-1,{...emptyInput(),x:-1,z:-.6,dash:j===0}]]));
      const next=transfer(s);
      while(op.tick<g.end&&op.tick<g.fire+RACK.life){step(s);step(next);}
      assert.deepEqual(next.expedition!.operation,op);
      assert.equal(next.enemies[0].hp,e.hp);
    }else{
      until(s,g.fire+HURRICANE.low+10);
      const q=op.thunder!.guided[0];
      assert.ok(q.armed);
      s.bullets=[{id:888,owner:'roma',source:-1,x:q.x,z:q.z+1.2,vx:0,vz:-120,damage:10,life:1,power:false}];
      s.updateBullets(1/60);
      assert.equal(s.bullets.length,0);
      step(s);
    }
    assert.equal(op.thunder!.guided.length,0);
    assert.equal(g.end,op.tick);
    assert.equal(e.hp,hp-(backfire?RACK.returnDamage:0));
    assert.equal(thunderBonus(op),backfire?2:1.5);
    assert.equal(g.recover-g.end,backfire?RACK.stun:RACK.cool);
    assert.equal(p.hp,p.maxHp);
    transfer(s);until(s,g.recover);assert.ok(op.firstDone);
  }
});
test('Thunder rejects extra launches, forged flight times and duplicate locks',()=>{
  const {s,e,op}=setup(10,true,16);e.attack=1;
  step(s);until(s,op.ranged!.fire+15);packets(s);
  for(const change of [{slot:2},{start:op.tick},{armed:true},{target:-2},{source:555},{angle:9}]){
    const snap=host(s).snapshot();
    Object.assign(snap.state.expedition!.operation!.thunder!.guided[0],change);
    assert.ok(!validSnapshot(snap,context));
  }
  const cp=host(s).checkpoint();
  cp.simulation.core.expedition!.operation!.thunder!.locks=[-1,-1];
  assert.ok(!validCheckpoint(cp,context));
});
test('blocked lateral routes reduce the polar barrage to one row',()=>{
  const {s,op}=setup(50,true);
  s.obstacles=[wall(-3.8,4,.4,6),wall(3.8,4,.4,6,202)];
  step(s);until(s,op.ranged!.fire);assert.equal((op.ranged as Salvo).rows,1);
  assert.equal(s.hazards.length,3);transfer(s);
});
test('engineer interception after wave 30 removes only the chosen airborne rocket',()=>{
  const {sim:s,driver}=practiceCampaign('engineer',50);
  s.spawnTimer=999;s.obstacles=[];Object.assign(driver.tank,{x:0,z:4});
  s.enemies=[s.createEnemy('hail',{x:0,z:-4})];s.spawnIndex=1;s.remainingToSpawn--;
  driver.tank.kit!.flight={next:10,kills:0,blocks:0,beams:[]};
  step(s);
  const salvo=s.expedition!.operation!.ranged as Salvo;
  until(s,salvo.fire+ORBIT.flight-10);const f=driver.tank.kit!.flight!;
  s.drainEvents(); // Count only the orbital impacts after the drone fires.
  const ids=s.hazards.map(h=>h.id);
  assert.equal(ids.length,3);f.next=0;flyDrones(s,driver);
  assert.equal(f.blocks,1);assert.equal(s.hazards.length,2);
  assert.ok(s.hazards.every(h=>ids.includes(h.id)));
  step(s,20);
  assert.equal(s.drainEvents().filter(e=>e.type==='explode'&&e.artillery==='rocket').length,2);
});
test('handoff preserves shots, delayed transitions and only allows a single verified attack',()=>{
  for(const wave of [6,9,10,24,25,27]){
    const {s,op,e,driver}=setup(wave);
    if(wave===27)driver.shield=10; // Survive the cannon burst and the ram for the handoff.
    step(s,28);
    const g=op.ranged!;
    for(const change of [{source:99},{angle:1},{fire:0},{recover:1},{target:-2},{kind:'saw'}]){
      const packet=host(s).snapshot();
      Object.assign(packet.state.expedition!.operation!.ranged!,change);
      assert.ok(!validSnapshot(packet,context));
    }
    e.hp=e.maxHp*.45;until(s,g.fire+1);
    assert.equal(op.pending,2);
    const next=transfer(s);until(next,g.recover);until(s,g.recover);
    assert.deepEqual(next.expedition!.operation,op);
    assert.deepEqual(next.bullets,s.bullets);assert.deepEqual(next.hazards,s.hazards);
    assert.ok(op.changingUntil);
    until(next,op.changingUntil);assert.equal(next.expedition!.operation!.phase,2);
    s.killEnemy(e);assert.ok(!op.ranged&&!op.pending&&!op.changingUntil);
  }
});

test('all 19 real portals have space for a large principal and a first attack without moving the driver',()=>{
  const types=new Set<string>();
  const encounters=campaign.filter(row=>!!row.boss);
  assert.equal(encounters.length,19);
  for(const row of encounters){
    const {sim:s}=practiceCampaign('assault',row.wave);
    const op=s.expedition!.operation!;
    step(s);
    const portal=s.portals[0],kind=row.boss!;
    assert.equal(portal.kind,kind);types.add(kind);
    assert.ok(sizes[kind].radius>=1.6);
    assert.ok(s.walkable(portal.x,portal.z,sizes[kind].radius),'portal '+row.wave);
    for(let i=0;i<480&&!op.attack&&!op.melee&&!op.ranged&&!op.production?.cycle;i++)step(s);
    assert.ok(op.attack||op.melee||op.ranged||op.production?.cycle,'unreachable driver on '+row.wave);
    const e=s.enemies[0];
    assert.ok(s.walkable(e.x,e.z,sizes[kind].radius),'armour at lock '+row.wave);
    transfer(s);
  }
  assert.equal(types.size,7);
  assert.ok(sizes.citadel.radius>4&&sizes.citadel.radius>sizes.factory.radius);
});

test('scaled armour blocks approaching tracks and rounds outside the old silhouette',()=>{
  for(const wave of [3,5,6,9,10,15,67]){
    const {s,p,e,op}=setup(wave);
    const radius=sizes[s.wavePlan.bosses[0] as keyof typeof sizes].radius;
    e.angle=e.bodyAngle=0;e.z=0;
    const left={x:-radius-1,z:e.z},right={x:-radius+.03,z:e.z};
    assert.ok(enemyHitTime(left,right,e,op)!<1,'missing plate on '+wave);
    assert.equal(enemyHitTime(left,right,e),undefined);
    Object.assign(p,{x:-radius-.65,z:e.z});
    s.move(p,.25,0,.64);assert.equal(p.x,-radius-.65);
    s.move(p,-.25,0,.64);assert.ok(p.x< -radius-.65);
  }
});

test('released shots and rocket marks survive destruction, the defeated source cannot fire again',()=>{
  for(const wave of [6,10]){
    const {s,e,op}=setup(wave);step(s);
    const g=op.ranged!;until(s,g.fire);
    const before=s.bullets.length+s.hazards.length;
    assert.equal(before,wave===6?1:3);
    s.killEnemy(e);assert.equal(op.ranged,undefined);
    assert.equal(s.bullets.length+s.hazards.length,before);
    s.drainEvents();step(s,32);
    assert.ok(!s.drainEvents().some(event=>event.type==='shot'||event.type==='launch'));
    s.finishWave();
    if(wave===10){
      assert.ok(op.wreck);assert.equal(s.hazards.length,3);
      assert.equal(s.breakTime,0);
      until(s,g.fire+RACK.flight+2);
      assert.equal(s.drainEvents().filter(e=>e.type==='explode'&&e.artillery==='rocket').length,3);
      until(s,op.wreck!.start+Math.round(RACK.choice*60));s.finishWave();
    }
    assert.equal(s.bullets.length+s.hazards.length,0);
  }
});

test('the whole rotary burst or rack waits for capacity before announcing, then keeps its slots',()=>{
  const {s,e,op,p}=setup(6,true);
  const {bullets}=s;
  s.shoot(e,'enemy',10);
  const control=setup(6,true);step(control.s);
  const limit=160-volley(control.op.ranged as Rotary).length;
  while(bullets.length<limit+1)bullets.push({...bullets[0],id:1000+bullets.length});
  const fire=()=>s.shoot(p,'roma',10);
  advancePrincipal(s,e,op,1/60);
  assert.equal(op.ranged,undefined);assert.equal(e.attack,0);
  bullets.pop();advancePrincipal(s,e,op,1/60);
  const g=op.ranged as unknown as Rotary;
  assert.equal(g.kind,'squall');assert.equal(fire(),0);
  op.tick=g.fire;advancePrincipal(s,e,op,1/60);assert.equal(bullets.length,limit+1);
  op.tick++;assert.equal(fire(),0);
  bullets.pop();assert.ok(fire());

  const r=setup(10,true);
  const add=()=>r.s.addHazard({...r.e,id:999},r.p,1,10,1);
  for(let i=0;i<28;i++)add();
  advancePrincipal(r.s,r.e,r.op,1/60);
  assert.equal(r.op.ranged,undefined);assert.equal(r.e.attack,0);
  r.s.hazards.pop();advancePrincipal(r.s,r.e,r.op,1/60);
  const rack=r.op.ranged as unknown as Salvo;
  assert.equal(rack.rows,3);assert.equal(add(),undefined);
  r.op.tick=rack.fire;advancePrincipal(r.s,r.e,r.op,1/60);
  assert.equal(r.s.hazards.filter(h=>h.artillery).length,9);
  assert.equal(r.s.hazards.length,36);
});

test('leaving a first district attack preserves its geometry and remaps its target in both packets',()=>{
  for(const wave of [5,6,10]){
    const {s,e,op}=setup(wave);
    step(s);
    const g=op.melee??op.ranged;
    assert.ok(g);assert.equal(g.target,-1);
    const h=new HostSimulation(),players=[{...context.players[0],id:-2}];
    const saved=structuredClone(g);
    h.load({...context,host:-1,nonce:'first',checkpoint:null});h.sim=s;h.tick=s.tick;
    h.syncMembers(players);
    assert.deepEqual(g,{...saved,target:-2});
    assert.equal(e.attack,1);
    assert.ok(validSnapshot(unpack(pack(h.snapshot())),{...context,players}));
    assert.ok(validCheckpoint(unpack(pack(h.checkpoint())),{...context,players}));
  }
});

test('a low seeker opens a real passage through a shop and leaves a solid rear wall after handoff',()=>{
  const {s,e,op}=setup(10,false,16);
  e.attack=1;
  const shop=arenaObstacles(1).find(o=>o.id===106)!;
  s.obstacles=arenaObstacles(1);
  const across=(z:number)=>s.canDrive({x:-2,z},{x:-10,z},.65);
  assert(!across(6));
  step(s);until(s,op.ranged!.fire+HURRICANE.low-1);
  const q=op.thunder!.guided[0];
  Object.assign(q,{x:-3.69,z:6,angle:-Math.PI/2});
  step(s);
  assert(!op.thunder!.guided.length);
  assert(across(6));
  assert(!across(8.35));
  assert(s.life!.damaged.includes(shop.id));
  assert.equal(s.drainEvents().filter(v=>v.weapon==='breach').length,1);
  const next=transferCrew(s);
  assert.deepEqual(next.obstacles,s.obstacles);
  assert(next.lineOfSight({x:-2,z:6},{x:-10,z:6}));
  assert(!next.lineOfSight({x:-2,z:8.35},{x:-10,z:8.35}));
  const {snap,cp,context}=packets(s);
  snap.state.obstacles.find(o=>o.id===shop.id)!.z+=.5;
  cp.simulation.core.obstacles.find(o=>o.id===shop.id)!.d=.25;
  assert(!validSnapshot(snap,context));
  assert(!validCheckpoint(cp,context));
});
