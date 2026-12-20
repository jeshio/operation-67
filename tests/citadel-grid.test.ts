import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign, type Rehearsal } from '../src/qa-eclipse-scenario';
import type { CoopSimulation } from '../src/coop';
import { emptyInput, type Point } from '../src/simulation';
import { BAY, gunCenter, repairStatus, shieldCenter, siegeStatus, SIEGE } from '../src/siege-shape';
import { arcClock, at, beamDamage, beamOff, chassisHeight, cylinder, duration, generators, GRID, lostBanks,
  lostLegs, moveDuration, overheat, plateAt, repairPoint, safeGap, stepDamage, strideLength, transformers, WALK } from '../src/walker-shape';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const setup=(mode:Rehearsal='walk')=>practiceCampaign('guardian',67,undefined,0,mode).sim;
const state=(s:CoopSimulation)=>s.expedition!.operation!;
const siege=(s:CoopSimulation)=>state(s).siege!;
const walk=(s:CoopSimulation)=>siege(s).walk!;
const member=(s:CoopSimulation)=>s.members.get(-1)!;
const boss=(s:CoopSimulation)=>s.enemies.find(e=>e.kind==='citadel')!;
const hit=(s:CoopSimulation,p:Point,n=1e5)=>s.hurtEnemy(boss(s),n,p,'roma',-1,'roma',true);
const start=SIEGE.entry+duration.rise;
function until(s:CoopSimulation,t:number,aim?:Point){
  const commands=aim?new Map([[-1,{...emptyInput(),fire:true,aim}]]):new Map();
  while(state(s).tick<t&&s.phase==='playing'){
    s.updateAll(1/60,commands);s.drainEvents();
  }
  assert.equal(state(s).tick,t);
}
const next=(s:CoopSimulation)=>until(s,walk(s).since+moveDuration(walk(s)));

test('the garage drone switches from standby to flight, then repairs the gun and hull together',()=>{
  const s=setup('ground'),t=BAY.first+BAY.open;
  until(s,t);
  const v=siege(s),d=v.drone!;
  const base=repairStatus(v,t)!;
  assert.equal(base.working,false);
  assert.match(siegeStatus(v,t),/в резерве/);
  hit(s,gunCenter(2),100);
  until(s,t+1);
  assert.equal(d.gun,2);
  assert.deepEqual(repairStatus(v,t+1)!.p,base.p);
  until(s,t+20);
  const flight=repairStatus(v,t+20)!;
  assert.ok(!flight.working);
  assert.notDeepEqual(flight.p,base.p);
  const intercept=transfer(s);
  hit(intercept,flight.p,85);
  assert.equal(siege(intercept).drone,undefined);
  const {cp,context}=packets(s);
  cp.simulation.core.expedition!.operation!.siege!.drone!.flight!.from=2;
  assert.equal(validCheckpoint(cp,context),false);
  const arrival=t+1+SIEGE.flight;
  until(s,arrival);
  const job=repairStatus(v,arrival,boss(s))!;
  assert.ok(job.working&&job.gun&&job.hull&&!job.leg);
  assert.deepEqual(job.q,gunCenter(2));
  assert.equal(job.progress,(v.hp-100)/v.hp);
  assert.match(siegeStatus(v,arrival,job),/пушку и корпус/);
  const copy=transfer(s);
  until(copy,t+60);
  assert.equal(siege(copy).units[2].hp,v.hp-38);
  assert.equal(boss(copy).hp,boss(copy).maxHp);
  until(copy,t+120);
  assert.equal(repairStatus(siege(copy),t+120,boss(copy))?.working,false);
  packets(copy);
});

test('garage pulses restore one percent of the crew-scaled hull, stop at five and never replay on handover',()=>{
  const t=BAY.first+BAY.open;
  for(const size of [1,4]){
    const s=setup('ground');
    for(let i=1;i<size;i++)s.assignRole(s.addMember(-1-i,'Танк '+i,i),'assault');
    for(const m of s.members.values())m.shield=40;
    until(s,t);
    const e=boss(s),v=siege(s);
    hit(s,e,e.maxHp/7);
    const before=e.hp;
    const job=repairStatus(v,t,e)!;
    assert.ok(job.working&&job.hull&&!job.gun);
    assert.equal(v.kits,3);
    until(s,t+59);
    assert.equal(e.hp,before);
    const intercepted=transfer(s);
    hit(intercepted,job.p,80);
    until(intercepted,t+302);
    assert.equal(boss(intercepted).hp,before);
    assert.equal(siege(intercepted).kits,3);
    until(s,t+60);
    assert.ok(Math.abs(e.hp-before-e.maxHp*.01)<1e-6);
    const copy=transfer(s);
    until(copy,t+301);
    assert.equal(siege(copy).drone,undefined);
    assert.ok(Math.abs(boss(copy).hp-before-e.maxHp*.05)<1e-6);
    packets(copy);
  }
});

test('the workshop runs out of hull kits even if all four drones are intercepted',()=>{
  const s=setup('ground');
  member(s).shield=60;
  for(let i=0;i<5;i++){
    until(s,BAY.first+BAY.open+i*BAY.period);
    const v=siege(s);
    assert.equal(v.kits,Math.max(0,3-i));
    assert.equal(!!v.drone,i<4);
    if(v.drone)hit(s,repairStatus(v,state(s).tick,boss(s))!.p,80);
    // Clear the escort so the next column can leave the garage.
    until(s,state(s).tick+220);
    s.enemies=[boss(s)];
  }
  packets(s);
});

test('a completed strut weld restores up to five percent once, with a hard ceiling at the phase boundary',()=>{
  for(const damage of [0,1800]){
    const s=setup();
    until(s,start);
    const e=boss(s);
    if(damage)hit(s,e,damage);
    hit(s,cylinder(walk(s)),100);
    const before=e.hp;
    until(s,walk(s).since+duration.fault-1);
    assert.equal(e.hp,before);
    const copy=transfer(s);
    next(copy);
    assert.equal(boss(copy).hp,Math.min(e.maxHp*.65,before+e.maxHp*.05));
    assert.equal(siege(copy).kits,3);
    const restored=transfer(copy);
    until(restored,state(copy).tick+1);
    assert.equal(boss(restored).hp,boss(copy).hp);
  }
});

test('after four strut repairs the next drone can still save the leg but has no hull kit',()=>{
  let s=setup();
  member(s).shield=60;
  until(s,start);
  for(let i=0;i<5;i++){
    const w=walk(s),e=boss(s);
    assert.equal(w.move,'stride');
    hit(s,e,1600);
    hit(s,cylinder(w),100);
    const before=e.hp;
    until(s,w.since+GRID.deploy);
    const job=repairStatus(siege(s),state(s).tick,e)!;
    assert.ok(job.leg&&job.working);
    assert.equal(job.hull,i<4);
    s=transfer(s);
    next(s);
    assert.equal(boss(s).hp,before+(i<4?e.maxHp*.05:0));
    assert.equal(lostLegs(walk(s)),0);
    next(s);
  }
  assert.equal(siege(s).kits,0);
  packets(s);
});

test('gunfire and artillery can switch from a loaded ram to the repair drone outside the hull',()=>{
  for(const role of ['assault','artillery'] as const){
    const {sim:s}=practiceCampaign(role,67,undefined,0,'walk');
    until(s,start);
    const w=walk(s);
    const aim=cylinder(w);
    while(w.move==='stride'&&state(s).tick<start+WALK.stomp)until(s,state(s).tick+1,aim);
    assert.equal(w.move,'fault');
    until(s,w.since+GRID.deploy-1);
    assert.equal(repairStatus(siege(s),state(s).tick),undefined);
    until(s,w.since+GRID.deploy);
    const job=repairStatus(siege(s),state(s).tick)!;
    assert.ok(job.working&&job.leg);
    assert.equal(job.progress,0);
    assert.deepEqual(job.p,repairPoint(w));
    assert.match(siegeStatus(siege(s),state(s).tick),/чинит опору/);
    const copy=transfer(s);
    until(copy,w.since+duration.fault-1,job.p);
    assert.equal(walk(copy).repair,0);
    assert.equal(repairStatus(siege(copy),state(copy).tick),undefined);
    assert.ok(walk(copy).grid.legs[w.leg]);
    const restored=transfer(copy);
    const hp=boss(restored).hp;
    next(restored);
    assert.equal(boss(restored).hp,hp);
    assert.equal(siege(restored).kits,3);
    assert.equal(lostLegs(walk(restored)),1);
    assert.ok(strideLength(walk(restored))<WALK.travel);
    assert.equal(walk(restored).move,'low');
    packets(restored);
  }
});

test('a hull burst doubles damage but leaves the drone alive to bring the leg back',()=>{
  const s=setup();
  until(s,start+40);
  const w=walk(s);
  hit(s,cylinder(w),100);
  until(s,w.since+94);
  const hp=boss(s).hp;
  hit(s,at(w.origin,w.angle,10.5),35);
  assert.equal(boss(s).hp,hp-70);
  const job=repairStatus(siege(s),state(s).tick)!;
  assert.ok(job.progress>.5&&job.progress<1&&job.health===1);
  const copy=transfer(s);
  next(copy);
  assert.equal(lostLegs(walk(copy)),0);
  assert.ok(!repairStatus(siege(copy),state(copy).tick));
  hit(s,boss(s));
  assert.equal(walk(s).move,'shed');
  assert.equal(lostLegs(walk(s)),1);
  packets(s);
});

test('a teammate can bait a stomp, leave after lock and permanently cut the shield. A live cable still hurts',()=>{
  const s=setup(),ally=s.addMember(-2,'Ведомый',1);
  Object.assign(ally.tank,generators[1]);
  member(s).shield=ally.shield=50;
  until(s,start);
  const w=walk(s);
  assert.equal(w.target,ally.id);
  assert.equal(plateAt(w),1);
  Object.assign(ally.tank,transformers[1]);
  const t=start+WALK.stomp;
  until(s,t);
  assert.equal(w.grid.cuts[1],t);
  assert.equal(w.grid.legs[w.leg],t);
  assert.equal(w.halt,t);
  assert.equal(siege(s).units[1].shield,0);
  assert.ok(!w.hit.includes(ally.id));
  const a=transfer(s),arc=t+GRID.first;
  until(a,arc-1);
  assert.equal(arcClock(t,arc),0);
  const m=member(a);
  m.shield=0;Object.assign(m.tank,generators[1]);
  const hp=m.tank.hp;
  until(a,arc);
  assert.ok(m.tank.hp<hp);
  m.shield=50;
  const e=boss(a),before=e.hp;
  hit(a,shieldCenter(1),25);
  assert.equal(before-e.hp,25);
  until(a,t+SIEGE.recharge+1);
  assert.equal(siege(a).units[1].shield,0);
  assert.equal(siege(a).units[1].recharge,0);
  packets(a);
});

test('every class can reach the first plate, dash clear and charge the next coil using driving controls',()=>{
  for(const role of ['assault','guardian','scout','engineer','artillery'] as const){
    const {sim:s,driver}=practiceCampaign(role,67,undefined,0,'walk');
    for(let t=0;t<start+duration.stride+140;t++){
      const q=t<start?generators[0]:transformers[0],p=driver.tank;
      const x=q.x-p.x,z=q.z-p.z,d=Math.max(.2,Math.hypot(x,z));
      s.updateAll(1/60,new Map([[-1,{...emptyInput(),x:x/d,z:z/d,dash:t===start+2}]]));
      s.drainEvents();
      if(t===start+WALK.stomp)assert.equal(walk(s).hit.length,0,role);
    }
    assert.equal(walk(s).grid.cuts[0],start+WALK.stomp,role);
    assert.equal(walk(s).grid.coils[0].bank,0,role);
    packets(s);
  }
});

test('a drive-over attracts a low beam after leaving. An uncharged coil does not stop the same beam',()=>{
  for(const prime of [false,true]){
    const s=setup(),m=member(s);
    m.shield=50;
    const low=start+duration.stride;
    until(s,low-22);
    if(prime)Object.assign(m.tank,transformers[0]);
    until(s,low-4);
    Object.assign(m.tank,{x:0,z:19});
    until(s,low);
    const copy=transfer(s);
    assert.equal(walk(copy).grid.coils[0].until,prime?low-4+GRID.charge:0);
    until(copy,low+135);
    const w=walk(copy);
    assert.equal(lostBanks(w),prime?1:0);
    assert.equal(beamOff(w,0),prime);
    assert.equal(beamDamage(w),prime?30:28);
    if(prime){
      assert.equal(w.grid.coils[0].until,0);
      assert.equal(w.grid.coils[0].bank,0);
      assert.match(siegeStatus(siege(copy),state(copy).tick),/выгорел/);
    }
    packets(copy);
  }
});

test('four deliberate shorts ground the walker and open emergency lanes without stopping the silos',()=>{
  let s=setup();
  member(s).shield=55;
  for(let i=0;i<4;i++){
    Object.assign(member(s).tank,generators[i]);
    next(s);
    const w=walk(s);
    assert.equal(w.move,'stride');
    assert.equal(plateAt(w),i);
    assert.equal(stepDamage(w,true),52+i*5);
    until(s,w.since+WALK.stomp);
    assert.equal(lostLegs(w),i+1);
    assert.equal(w.grid.cuts[i],state(s).tick);
    Object.assign(member(s).tank,transformers[i]);
    next(s);
    const laser=walk(s);
    assert.equal(laser.move,i%2?'high':'low');
    assert.equal(moveDuration(laser),duration[laser.move]+(i?29:0));
    until(s,laser.since+133);
    assert.equal(lostBanks(laser),i+1);
    s=transfer(s);
  }
  assert.equal(strideLength(walk(s)),0);
  assert.ok(chassisHeight(walk(s),state(s).tick)<.2);
  assert.ok(overheat(walk(s),state(s).tick));
  const hp=boss(s).hp;
  hit(s,boss(s),40);
  assert.equal(boss(s).hp,hp-60);
  next(s);
  assert.equal(walk(s).move,'reserve');
  until(s,walk(s).since+32);
  assert.ok(s.hazards.some(h=>h.artillery?.style==='rocket'));
  next(s);
  assert.equal(walk(s).move,'low');
  assert.ok(overheat(walk(s),state(s).tick));
  for(const u of siege(s).units)u.hp=0;
  hit(s,boss(s));
  assert.equal(walk(s).move,'shed');
  s=transfer(s);
  next(s);
  assert.equal(walk(s).move,'out');
  assert.ok(walk(s).gaps.length>=4);
  for(const p of generators)assert.ok(safeGap(walk(s),p));
  s=transfer(s);
  next(s);
  assert.equal(walk(s).spacing,13);
  assert.equal(moveDuration(walk(s)),duration.barrage+4*23);
  until(s,walk(s).since+49);
  assert.ok(s.hazards.some(h=>h.artillery?.style==='rocket'));
  until(s,walk(s).since+159);
  assert.ok(overheat(walk(s),state(s).tick));
  packets(s);
});

test('on pulse nine a destroyed battery exposes the reactor without cancelling the corridor or next attack',()=>{
  const s=setup('emergency');
  member(s).shield=80;
  const strike=(game:CoopSimulation)=>{
    const e=boss(game),hp=e.hp;
    hit(game,e,100);
    return hp-e.hp;
  };
  for(let i=0;i<17;i++)next(s);
  assert.equal(walk(s).move,'out');
  assert.equal(walk(s).cycle,17);
  const gaps=walk(s).gaps;
  for(const u of siege(s).units.slice(1))u.hp=0;
  assert.equal(strike(s),35);
  siege(s).units[0].hp=0;
  const copy=transfer(s);
  assert.deepEqual(walk(copy).gaps,gaps);
  assert.match(siegeStatus(siege(copy),state(copy).tick),/Реактор открыт/);
  assert.equal(strike(copy),150);
  next(copy);
  assert.equal(walk(copy).move,'barrage');
  assert.equal(strike(copy),35);
  until(copy,walk(copy).since+28);
  assert.ok(copy.hazards.some(h=>h.artillery?.style==='rocket'));
  next(copy);
  assert.equal(walk(copy).move,'back');
  assert.equal(strike(copy),150);
});

test('the emergency cross locks, strikes once, then overheats even with all four banks online',()=>{
  const s=setup('emergency');
  member(s).shield=50;
  next(s);next(s);
  const w=walk(s);
  assert.equal(w.move,'barrage');
  until(s,w.since+112);
  member(s).shield=0;
  Object.assign(member(s).tank,at(w.origin,w.angle,16));
  until(s,w.since+113);
  const hp=member(s).tank.hp;
  assert.ok(hp<member(s).tank.maxHp);
  assert.deepEqual(w.hit,[-1]);
  const copy=transfer(s);
  until(copy,w.since+127);
  assert.equal(member(copy).tank.hp,hp);
  assert.ok(overheat(walk(copy),state(copy).tick));
  packets(copy);
});

test('both network formats reject impossible grid, repair and attack states',()=>{
  const s=setup();
  Object.assign(member(s).tank,generators[0]);
  member(s).shield=50;
  until(s,start+WALK.stomp+20);
  const {snap,cp,context}=packets(s);
  const grid=walk(s).grid,t=state(s).tick,a=t-20;
  const coil={until:0,trip:t,bank:0},rest=grid.coils.slice(2);
  for(const patch of [{grid:null},{repair:1},{leg:{toString:null}},{spacing:14},{halt:t},
    {grid:{...grid,legs:[0,0,0,0]}},{grid:{...grid,legs:[a,a,0,0]}},{grid:{...grid,cuts:[a,a,0,0]}},
    {grid:{...grid,coils:[coil,coil,...rest]}},{grid:{...grid,coils:[{...coil,until:t+1},...grid.coils.slice(1)]}},
    {grid:{...grid,coils:grid.coils.map(r=>({...r,until:t+GRID.charge+1}))}}]){
    const first=structuredClone(snap),second=structuredClone(cp);
    Object.assign(first.state.expedition!.operation!.siege!.walk!,patch);
    Object.assign(second.simulation.core.expedition!.operation!.siege!.walk!,patch);
    assert.equal(validSnapshot(first,context),false,JSON.stringify(patch));
    assert.equal(validCheckpoint(second,context),false,JSON.stringify(patch));
  }
});
