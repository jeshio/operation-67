import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG as C } from '../src/config';
import { SectorSimulation } from '../src/sector-simulation';
import { SECTOR, STATION_STRUCTURES } from '../src/sector';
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
  assert.equal(sim.obstacles.length,STATION_STRUCTURES.length);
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
  Object.assign(a.tank,SECTOR.sites[match.site]);
  step(SECTOR.rotationTime-.1);
  const lastSite=match.nextSite;
  step(.15);
  Object.assign(a.tank,SECTOR.sites[lastSite]);
  step(16);
  assert.equal(match.winner,a.id);
  assert.equal(sim.phase,'over');
});

test('timeout decides a lead, while a tie needs a continuous second on the point',()=>{
  const leader=fixture();
  leader.sim.sector.control[leader.a.id]=12;
  leader.sim.elapsed=SECTOR.duration;
  leader.step();
  assert.equal(leader.sim.sector.winner,leader.a.id);

  const {sim,a,b,step}=fixture(), match=sim.sector;
  sim.elapsed=SECTOR.duration;
  match.switchAt=SECTOR.duration+SECTOR.rotationTime;
  const capture=SECTOR.sites[match.site];
  Object.assign(a.tank,capture);
  step(.7);
  assert(match.overtime);
  Object.assign(b.tank,capture);step();
  assert.equal(match.overtimeHold,0);
  Object.assign(b.tank,SECTOR.spawns[2]);
  step(.7);
  assert.equal(match.winner,null);
  step(.35);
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
