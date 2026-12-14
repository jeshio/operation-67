import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG as C } from '../src/config';
import { SectorSimulation } from '../src/sector-simulation';
import type { Yard } from '../src/intercept';
import { battleTrack } from '../src/music';
import { GameStorage } from '../src/storage';
import { ClientPrediction } from '../src/net/prediction';
import { emptyInput } from '../src/simulation';
import { crownWarning, SECTOR, SECTORS, secondSite, sectorRadius, sectorScore, sectorPoint, sectorWeather, STATION_STRUCTURES } from '../src/sector';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { multiplayer } from './helpers/multiplayer';

const dt=1/60;

function fixture() {
  const sim=new SectorSimulation(67);
  const a=sim.addMember(-1,'А',0), b=sim.addMember(-2,'Б',1);
  sim.start();
  const step=(seconds=dt)=>{for(let i=0;i<Math.round(seconds/dt);i++)sim.updateAll(dt,new Map());};
  return {sim,a,b,step};
}

test('the station has three walkable sites and a route to each from all four spawn pads',()=>{
  const {sim}=fixture();
  assert.equal(sim.obstacles.filter(o=>o.kind==='cover').length,STATION_STRUCTURES.length);
  for(const origin of SECTOR.spawns)for(const site of SECTOR.sites){
    assert(sim.walkable(origin.x,origin.z,C.player.radius));
    assert(sim.walkable(site.x,site.z,C.player.radius));
    if(sim.lineOfSight(origin,site,C.player.radius))continue;
    const target=sim.findPath(origin,site,C.player.radius+.04).at(-1);
    assert(target && Math.hypot(site.x-target.x,site.z-target.z)<SECTOR.radius);
  }
});

test('one occupant scores, a rival pauses the clock, and a new site carries cumulative scores',()=>{
  const {sim,a,b,step}=fixture(), match=sim.sector;
  const {site,nextSite}=match;
  Object.assign(a.tank,SECTOR.sites[site]);
  step(2);
  assert(Math.abs(match.control[a.id]-2)<1e-8);
  assert.equal(match.holder,a.id);
  Object.assign(b.tank,SECTOR.sites[site]);
  step(2);
  assert.equal(sim.capture?.status,'contested');
  assert(Math.abs(match.control[a.id]-2)<1e-8);
  Object.assign(a.tank,SECTOR.spawns[0]);
  Object.assign(b.tank,SECTOR.spawns[2]);
  step(SECTOR.rotationTime-4+.05);
  assert.equal(match.site,nextSite);
  assert.notEqual(match.nextSite,nextSite);
  assert.equal(match.holder,null);
  assert(Math.abs(match.control[a.id]-2)<1e-8);
  for(let n=0;n<16*60;n++){
    Object.assign(a.tank,sim.capture);
    step();
  }
  assert(secondSite(match));
  Object.assign(a.tank,sim.capture);
  for(let n=0;n<17*60&&match.finalAt===null;n++){
    Object.assign(a.tank,sim.capture);
    step();
  }
  assert.notEqual(match.finalAt,null);
  assert.equal(sim.capture?.name,'Корона');
  Object.assign(a.tank,SECTOR.relay);
  step(6.1);
  assert.equal(match.winner,a.id);
  assert.equal(sim.phase,'over');
});

test('timeout decides a lead, while a tie needs three continuous seconds on the crown',()=>{
  const leader=fixture();
  leader.sim.sector.control[leader.a.id]=12;
  leader.sim.elapsed=SECTOR.duration;
  leader.step();
  assert.equal(leader.sim.sector.winner,leader.a.id);

  const {sim,a,b,step}=fixture(), match=sim.sector;
  sim.elapsed=SECTOR.duration;
  match.switchAt=SECTOR.duration+SECTOR.rotationTime;
  const capture=SECTOR.relay;
  Object.assign(a.tank,capture);
  step(.7);
  assert(match.overtime);
  Object.assign(b.tank,capture);step();
  assert.equal(match.overtimeHold,0);
  Object.assign(b.tank,SECTOR.spawns[2]);
  step(.7);
  assert.equal(match.winner,null);
  step(2.35);
  assert.equal(match.winner,a.id);
});

test('the sector uses rival hits and five-second respawns through host transfer',()=>{
  const first=new HostSimulation();
  const players=[-1,-2].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment={matchId:'station',round:1,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'sector' as const};
  first.load(assignment);
  const sim=first.sim, a=sim.members.get(-1)!,b=sim.members.get(-2)!;
  sim.elapsed=2;
  for(const [tank,z] of [[a.tank,-5],[b.tank,1]] as const)Object.assign(tank,{x:0,z});
  b.shield=0;b.tank.hp=25;
  sim.shoot(a.tank,'roma',25,false,'roma',0);
  for(let n=0;n<40;n++)first.step(n);
  assert.equal(b.tank.hp,0);
  const cp=first.checkpoint();
  assert(validCheckpoint(cp,assignment));
  assert(validSnapshot(first.snapshot(),assignment));
  assert(!validCheckpoint(cp,{...assignment,battleMode:'intercept'}));
  const resumed=new HostSimulation();
  resumed.load({...assignment,checkpoint:cp,host:-2,hostEpoch:2,nonce:'two'});
  assert.deepEqual(resumed.sim.sector,sim.sector);
  assert.deepEqual(resumed.sim.capture,sim.capture);
  for(let n=0;n<200;n++)resumed.step(n);
  assert.equal(resumed.sim.members.get(-2)!.tank.hp,0);
  for(let n=0;n<120;n++)resumed.step(n+200);
  assert.equal(resumed.sim.members.get(-2)!.tank.hp,100);
});

test('the owner can switch an existing room to the station at a coop wave boundary',async()=>{
  const f=await multiplayer();
  try{
    await f.start();
    const [owner,guest]=f.clients;
    const old=owner.room!;
    owner.selectMode('sector');
    await f.settle(.4);
    assert.equal(owner.room?.nextMode,'sector');
    f.host().sim.finishWave();
    await f.settle(1.5);
    for(const client of [owner,guest]){
      assert.equal(client.room?.matchId,old.matchId);
      assert.equal(client.room?.battleMode,'sector');
      assert.equal(client.room?.round,old.round+1);
      assert(client.state?.sector);
      assert.equal(client.view.arenaBounds.halfWidth,SECTOR.arena.halfWidth);
    }
  }finally{f.cleanup();}
});

for(const [id,arena] of SECTORS.entries()){
  test(arena.name+' has safe starts, traversable moving zones and paths to the relay and all sites',()=>{
    const sim=new SectorSimulation(37);
    sim.start(false,[],{map:id as Yard});
    assert.equal(battleTrack(sim), ['sector', 'sectorCrossing', 'sectorDistrict', 'sectorCosmodrome', 'sectorPort'][id]);
    assert.equal(sim.obstacles.filter(o=>o.kind==='crate').length,6);
    for(const origin of SECTOR.spawns){
      assert(sim.walkable(origin.x,origin.z,C.player.radius));
      for(const p of [...arena.sites,SECTOR.relay]){
        if(sim.lineOfSight(origin,p,C.player.radius))continue;
        const end=sim.findPath(origin,p,C.player.radius+.04).at(-1);
        assert(end&&Math.hypot(end.x-p.x,end.z-p.z)<SECTOR.radius);
      }
    }
    for(const site of [0,1,2])for(let n=0;n<=32;n++){
      const p=sectorPoint({...sim.sector,site,round:1},n/4);
      assert(sim.walkable(p.x,p.z,C.player.radius),JSON.stringify(p));
    }
    assert.equal(sectorWeather(sim.sector,12),arena.weather);
  });
}

function pairs(){
  const sim=new SectorSimulation(6);
  const [a,b,c,d]=[-1,-2,-3,-4].map(id=>sim.addMember(id,'Игрок',0));
  sim.start(false,undefined,{map:1,blue:[a.id,d.id]});
  const step=(seconds=dt)=>{for(let n=0;n<Math.round(seconds/dt);n++)sim.updateAll(dt,new Map());};
  return {sim,m:sim.sector,a,b,c,d,step};
}

test('teammates share one clock per site, can split up and block each other’s rivals',()=>{
  const {sim,m,a,b,d,step}=pairs();
  assert(m.teams);
  Object.assign(a.tank,sim.capture);
  Object.assign(d.tank,sim.capture);
  step(2);
  assert(Math.abs(sectorScore(m,a.id)-2)<1e-8);
  assert(Math.abs(m.control[d.id]-2)<1e-8);
  Object.assign(b.tank,sim.capture);
  step(1);
  assert.equal(m.holder,null);
  b.away=true;
  step();
  assert.equal(m.holder,a.id);
  Object.assign(a.tank,SECTOR.spawns[0]);
  Object.assign(d.tank,SECTOR.spawns[2]);
  step(29);
  assert.equal(m.round,2);
  const second=secondSite(m)!;
  assert(second);
  Object.assign(a.tank,sim.capture);
  Object.assign(d.tank,second);
  const before=m.teams.scores.blue;
  step(2);
  assert(Math.abs(m.teams.scores.blue-before-4)<1e-8);
  b.away=false;
  Object.assign(b.tank,second);
  step(1);
  assert(m.secondContested);
  assert(Math.abs(m.teams.scores.blue-before-5)<1e-8);
  m.teams.scores.blue=34;
  step();
  assert(!secondSite(m));
  Object.assign(d.tank,SECTOR.relay);
  step(6.1);
  assert.equal(m.teams.winner,'blue');
  assert.equal(sim.phase,'over');
});

test('one relay charge per cooldown, contested progress resets and both partners get a temporary boost',()=>{
  const {sim,m,a,b,d,step}=pairs();
  Object.assign(a.tank,SECTOR.relay);
  step(1.6);
  Object.assign(b.tank,SECTOR.relay);
  step(.1);
  assert.equal(m.relayProgress,0);
  Object.assign(b.tank,SECTOR.spawns[1]);
  step(2);
  assert.equal(m.boosts[a.id],1);
  assert.equal(m.boostUntil[a.id],m.boostUntil[d.id]);
  assert(!m.boostUntil[b.id]);
  assert(m.boostUntil[a.id]>sim.elapsed);
  step(11);
  assert(m.boostUntil[a.id]<sim.elapsed);
  assert.equal(m.boosts[a.id],1);
});

test('the last zone shrinks and the team retains overtime when players hand off without a gap',()=>{
  const {sim,m,a,d,step}=pairs();
  sim.elapsed=SECTOR.duration-SECTOR.finalTime;
  step();
  const radius=sectorRadius(m,sim.elapsed);
  step(15);
  assert(sectorRadius(m,sim.elapsed)<radius);
  assert.equal(sectorRadius(m,sim.elapsed),SECTOR.finalRadius);
  sim.elapsed=SECTOR.duration;
  Object.assign(a.tank,SECTOR.relay);
  step(2);
  Object.assign(a.tank,SECTOR.spawns[0]);
  Object.assign(d.tank,SECTOR.relay);
  step(1);
  assert(m.overtime);
  assert.equal(m.teams?.winner,'blue');
});

test('solo format, relay record and arena geometry survive a host transfer, forged state is rejected',()=>{
  const players=[-1,-2,-3,-4].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true,role:'scout' as const}));
  const assignment={matchId:'sector-3',round:2,hostEpoch:1,host:-1,nonce:'one',checkpoint:null,players,battleMode:'sector' as const,yard:{map:3 as const}};
  const host=new HostSimulation();
  host.load(assignment);
  assert.equal(host.sim.sector!.teams,null);
  Object.assign(host.sim.members.get(-1)!.tank,SECTOR.relay);
  for(let i=0;i<130;i++)host.step(i);
  const cp=host.checkpoint();
  assert.equal(cp.simulation.sector!.boosts[-1],1);
  assert(validCheckpoint(cp,assignment));
  const next=new HostSimulation();
  next.load({...assignment,checkpoint:cp,hostEpoch:2,host:-2});
  assert.deepEqual(next.sim.sector,host.sim.sector);
  for(const bad of [{map:4},{roles:{'-1':'engineer'}},{relayProgress:999},{boostUntil:{'-1':1000}},{round:-1},{teams:{sides:{}}}]){
    const altered=structuredClone(cp);
    Object.assign(altered.simulation.sector!,bad);
    assert(!validCheckpoint(altered,assignment));
  }
  const snap=host.snapshot();
  snap.state.obstacles=snap.state.obstacles.filter(o=>o.kind!=='crate');
  assert(validSnapshot(snap,assignment));
  snap.state.obstacles.pop();
  assert(!validSnapshot(snap,assignment));
  let saved='';
  const backend={getItem:()=>saved,setItem:(_:string,s:string)=>{saved=s;}};
  const store=new GameStorage(backend);
  store.saveSector({tenths:178,boosts:2});
  store.saveSector({tenths:30,boosts:4});
  assert.deepEqual(new GameStorage(backend).sectorBest,{tenths:178,boosts:4});
});

test('paired shots pass through allies, guardians resist damage on the point and barricades open routes',()=>{
  const {sim,m,a,b,c,d,step}=pairs();
  for(const p of [a,b,c,d])p.shield=0;
  Object.assign(a.tank,{x:0,z:-5});
  Object.assign(d.tank,{x:0,z:-2});
  Object.assign(b.tank,{x:0,z:1});
  sim.shoot(a.tank,'roma',25,false,'roma',0);
  step(.45);
  assert.equal(d.tank.hp,100);
  assert.equal(b.tank.hp,75);
  m.roles[b.id]='guardian';
  Object.assign(b.tank,sim.capture);
  sim.damageTank(b.tank,20,a.id);
  assert.equal(b.tank.hp,58);
  const crate=sim.obstacles.find(o=>o.kind==='crate')!;
  Object.assign(a.tank,{x:crate.x,z:crate.z-4});
  for(let n=0;n<2;n++){
    sim.shoot(a.tank,'roma',25,false,'roma',0);
    step(.25);
  }
  assert(!sim.obstacles.includes(crate));
  assert.equal(sim.pickups.length,0);
  assert(sim.walkable(crate.x,crate.z,C.player.radius));
});

test('both previews become the advertised sites and the next arrival replaces a departed teammate',()=>{
  const {sim,m,a,d,step}=pairs();
  step(SECTOR.rotationTime*2-2);
  const sites=[m.nextSite,3-m.site-m.nextSite];
  d.present=d.connected=false;
  const fresh=sim.addMember(-5,'Новый',3);
  assert.equal(m.teams?.sides[fresh.id],m.teams?.sides[a.id]);
  step(2.1);
  assert.equal(m.site,sites[0]);
  assert.deepEqual(secondSite(m),SECTORS[m.map].sites[sites[1]]);
});

test('all three partner choices start with four live tanks on opposite diagonals',()=>{
  for(const partner of [-2,-3,-4]){
    const sim=new SectorSimulation(1);
    const members=[-1,-2,-3,-4].map(id=>sim.addMember(id,'Игрок',0));
    sim.start(false,undefined,{map:4,blue:[-1,partner]});
    for(const p of members){
      assert.equal(p.tank.hp,100);
      assert.equal(p.tank.x*p.tank.z>0,p.id===-1||p.id===partner);
    }
    assert.equal(new Set(members.map(p=>[p.tank.x,p.tank.z].join())).size,4);
    assert.deepEqual(sim.sector.respawnAt,{});
  }
});

test('the crown countdown considers the leading side and the time limit',()=>{
  const {sim,m,a}=pairs();
  const lineup=[...sim.members.values()];
  assert.equal(crownWarning(m,1,lineup),'');
  m.teams!.scores.orange=32;
  assert.equal(crownWarning(m,24,lineup),'До Короны · 2 с контроля');
  assert.equal(crownWarning(m,147,lineup),'Корона через 3 с');
  assert.equal(sectorScore(m,a.id),0);
});

test('sector roles and relay boost apply equally in prediction and on the host',()=>{
  const players=(['scout','guardian','engineer','assault'] as const).map((role,i)=>({
    id:-1-i,name:'Игрок',skin:i,role,connected:true,foreground:true,present:true,
  }));
  const host=new HostSimulation();
  host.load({matchId:'roles-sector',host:-1,nonce:'roles',hostEpoch:1,round:1,battleMode:'sector',players,checkpoint:null});
  const sim=host.sim;
  sim.elapsed=7;
  for(const p of sim.members.values()){
    const client=new ClientPrediction();
    Object.assign(p.tank,{x:0,z:0,hp:65});
    sim.sector!.boostUntil[p.id]=14;
    client.reconcile(sim.state(),p.id,-1,0);
    const input={...emptyInput(),x:1,fire:true};
    client.step({...host.context,playerId:p.id,seq:1,controlEpoch:0,input},1);
    sim.inPlayer(p,()=>sim.updateControlled(dt,input));
    const copy=client.member!.tank;
    assert.equal(p.tank.x,copy.x);assert.equal(p.tank.hp,copy.hp);assert.equal(p.tank.cooldown,copy.cooldown);
    assert.equal(p.tank.role,undefined);
    assert(Math.abs(p.tank.x-C.player.speed*1.18*(p.id===-1?1.12:1)*dt)<1e-8);
    assert(Math.abs(p.tank.cooldown-C.player.cooldown*.85*(p.id===-4?.9:1))<1e-8);
    assert.equal(p.tank.hp,p.id===-3?65+3*dt:65);
  }
});
