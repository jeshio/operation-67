import assert from 'node:assert/strict';
import test from 'node:test';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint,validSnapshot} from '../src/net/validation';
import {emptyInput} from '../src/simulation';
import {INTERCEPT, type Yard} from '../src/intercept';
import {SectorSimulation} from '../src/sector-simulation';
import {SECTOR,SECTORS} from '../src/sector';
import {RACE,railPoint,racePrize} from '../src/race';
import {pickupCaption} from '../src/phone-hud';

const players=[-1,-2,-3,-4].map((id,skin)=>({id,name:'Игрок '+skin,skin,
  connected:true,present:true,foreground:true,role:skin===0?'artillery' as const:'assault' as const}));
function match(battleMode:'intercept'|'sector'|'race'){
  const host=new HostSimulation();
  const assignment={matchId:'pvp',battleMode,round:1,host:-1,hostEpoch:1,nonce:'a',
    checkpoint:null,players:players.slice(0,2),yard:{map:0 as const}};
  host.load(assignment);
  const sim=host.sim;
  const step=(frames:number)=>{for(let i=0;i<frames;i++)sim.updateAll(1/60,new Map());};
  return {host,assignment,sim,step,a:sim.members.get(-1)!,b:sim.members.get(-2)!};
}

for(const mode of ['sector','race','intercept'] as const){
  test(mode+' resolves an in-flight cast on schedule even if the driver is down',()=>{
    const {sim,step,a,b}=match(mode);
    const x=sim.race?RACE.start+3:0,z=sim.sector?-7:-9;
    Object.assign(a.tank,{x,z});Object.assign(b.tank,{x:x+4,z});
    a.shield=b.shield=0;
    sim.updateAll(1/60,new Map([[a.id,{...emptyInput(),fire:true,aim:{x:x+4,z}}]]));
    sim.damageTank(a.tank,200,b.id);
    step(44);
    assert.equal(a.tank.hp,0);assert.equal(b.tank.hp,100);
    step(1);
    assert.equal(a.tank.cast,undefined);assert.equal(b.tank.hp,62);
    step(260);
    assert.equal(a.tank.hp,100);
    assert.equal(sim.drainEvents().filter(e=>e.type==='explode'&&e.weapon==='arc').length,1);
  });
}

test('late entry timer survives host transfer without a delivery',()=>{
  const {step,assignment,host}=match('intercept');
  step(240);
  assignment.players.push(players[2]);
  host.syncMembers(assignment.players);
  step(120);
  const checkpoint=host.checkpoint();
  assert(validCheckpoint(checkpoint,assignment));
  const next=new HostSimulation();
  next.load({...assignment,checkpoint,hostEpoch:2,host:-2,nonce:'b'});
  const newcomer=next.sim.members.get(-3)!;
  for(let i=0;i<179;i++)next.sim.updateAll(1/60,new Map());
  assert.equal(newcomer.tank.hp,0);
  next.sim.updateAll(1/60,new Map());
  assert.equal(newcomer.tank.hp,100);
  assert.deepEqual(next.sim.intercept!.waiting,[]);
  assert.deepEqual(next.sim.intercept!.deliveries,{});
});

test('a pursuer returns ahead of the cargo with space to react',()=>{
  const {sim,step,a,b}=match('intercept');
  Object.assign(a.tank,INTERCEPT.drops[0]);step(185);
  assert.equal(sim.intercept!.cargo.carrier,a.id);
  a.tank.x=20;step(1);
  assert(sim.spawn(b,100));
  assert(b.tank.x>a.tank.x&&b.tank.x<INTERCEPT.exits[1].x-4);
  assert(Math.hypot(b.tank.x-a.tank.x,b.tank.z-a.tank.z)>=8);
  a.away=true;step(2);
  assert.equal(sim.intercept!.cargo.carrier,null);
});

test('opening sector approaches are equally long, clear and score no free time',()=>{
  for(const map of SECTORS.keys())for(const count of [2,3,4]){
    const sim=new SectorSimulation(67);
    const crew=players.slice(0,count).map(p=>sim.addMember(p.id,p.name,p.skin));
    sim.start(false,undefined,{map:map as Yard});
    const site=sim.capture!;
    const lengths=crew.map(({tank:t})=>{
      assert(t.hp>0&&sim.canDrive(t,site,.68));
      return Math.hypot(t.x-site.x,t.z-site.z);
    });
    assert(Math.max(...lengths)-Math.min(...lengths)<1e-6);
    for(let i=0;i<160;i++){
      sim.updateAll(1/60,new Map(crew.map(({id,tank:t})=>
        [id,{...emptyInput(),x:site.x-t.x,z:site.z-t.z}])));
    }
    assert.equal(site.status,'contested');
    assert.deepEqual(sim.sector.control,{});
    const driver=crew[0];
    assert(sim.spawn(driver,100));
    const distance=Math.hypot(driver.tank.x-site.x,driver.tank.z-site.z);
    assert(distance>SECTOR.radius&&distance<=15.01);
  }
});

test('a new lane joins the pack without borrowing splits and can finish after migration',()=>{
  const {sim,host,assignment,step}=match('race');
  const race=sim.race!;
  sim.elapsed=180;
  for(const stop of race.stops)stop.openAt=150;
  for(const cart of race.carts)if(cart.active)cart.x=RACE.finish-5;
  step(1);
  assignment.players.push(players[2]);host.syncMembers(assignment.players);
  const slot=race.lanes[-3]!,cart=race.carts[slot];
  assert.equal(cart.x,RACE.finish-5-RACE.joinGap);
  assert.equal(cart.startX,cart.x);assert.deepEqual(cart.splits,[]);
  const checkpoint=host.checkpoint();
  assert(validCheckpoint(checkpoint,assignment));
  const next=new HostSimulation();
  const resumed={...assignment,checkpoint,hostEpoch:2,host:-2,nonce:'b'};
  next.load(resumed);
  const driver=next.sim.members.get(-3)!;
  const joined=next.sim.race!.carts[slot];
  joined.x=RACE.finish-.01;
  Object.assign(driver.tank,railPoint(slot,joined.x-3));
  next.sim.updateAll(1/60,new Map());
  assert.equal(next.sim.race!.winner,slot);
  assert(validSnapshot(next.snapshot(),resumed));
  const bad=next.checkpoint();
  assert(validCheckpoint(bad,resumed));
  bad.simulation.race!.carts[slot].startX=RACE.start;
  assert(!validCheckpoint(bad,resumed));
});

test('a shared boost names its actual effect on mobile',()=>{
  const {sim,a,step}=match('race'),race=sim.race!,p=racePrize(0,0);
  race.carts[race.lanes[a.id]!].x=p.x;
  Object.assign(a.tank,p);step(1);
  const pickup=sim.drainEvents().find(e=>e.type==='pickup')!;
  assert.equal(pickupCaption(pickup,a.id,true),'Общий форсаж · 8 с');
  assert.equal(pickupCaption(pickup,-2,true),'');
});
