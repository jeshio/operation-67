import test from 'node:test';
import assert from 'node:assert/strict';
import { GameProfile } from '../src/profile';
import { JoinFlow } from '../src/join-flow';
import { BattleCoordinator } from '../server/coordinator';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { tankStats } from '../src/modules';
import { powerEffect, TALENTS, type Role } from '../src/roles';
import { validInput, type HostAssignment } from '../src/protocol';
import { emptyInput } from '../src/simulation';
import { RESCUE } from '../src/tactics';

const roles:Role[]=['assault','guardian','engineer','scout'];
const dt=1/60;
function crew(picks=roles){
  const host=new HostSimulation();
  const assignment:HostAssignment={matchId:'roles',round:1,hostEpoch:1,host:-1,nonce:'n',checkpoint:null,battleMode:'coop',
    players:picks.map((role,i)=>({id:-1-i,name:'Игрок '+i,skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(assignment);
  const s=host.sim;
  s.obstacles=[];s.spawnTimer=999;
  const members=[...s.members.values()];
  members.forEach((m,i)=>{m.shield=0;Object.assign(m.tank,{x:i*2,z:0});});
  return {s,host,assignment,members};
}
test('roles persist independently of paint, ignore corrupt saves, and pass through the name gate',()=>{
  let raw=JSON.stringify({role:'toString',skin:2});
  const storage={getItem:()=>raw,setItem:(_:string,v:string)=>{raw=v;}};
  const p=new GameProfile(storage);assert.equal(p.role,'assault');p.selectRole('engineer');
  const q=new GameProfile(storage);assert.equal(q.role,'engineer');assert.equal(q.skin,2);
  let picked:Role|undefined;
  const flow=new JoinFlow(q,r=>picked=r.role,()=>{});
  flow.request({mode:'quick'});flow.confirm('Тест');assert.equal(picked,'engineer');
});
test('lobby accepts duplicate roles for own seat only and locks them on start and reconnect',()=>{
  let now=0;
  let assignment!:HostAssignment;
  const c=new BattleCoordinator('match','1234',false,{send:(_,type,data)=>{if(type==='prepare')assignment=data as HostAssignment;},broadcast(){},changed(){},closed(){}},()=>now);
  const a=c.join('a','А',1,true,'aa','scout'),b=c.join('b','Б',0);
  c.tick();c.ready(c.info.host,assignment.nonce);c.renew(c.info.host,{...c.context,nonce:1});
  const role=(id:number)=>c.info.players.find(p=>p.id===id)!.role;
  c.selectRole(b,{...c.context,role:'engineer',hostEpoch:0});
  c.selectRole(b,{...c.context,role:'constructor'});assert.equal(role(b),'assault');
  c.selectRole(b,{...c.context,role:'guardian',id:a});assert.equal(role(b),'guardian');assert.equal(role(a),'scout');
  c.selectRole(b,{...c.context,role:'scout'});assert.equal(role(b),'scout');
  c.start(a);
  for(let i=0;i<4;i++){now+=1000;c.renew(c.info.host,{...c.context,nonce:i+2});c.tick();}
  if(c.info.stage==='handoff'){
    const h=new HostSimulation();h.load(assignment);c.checkpoint(c.info.host,h.checkpoint(),true);
  }
  c.ready(c.info.host,assignment.nonce);assert.equal(c.info.round,1);
  c.selectRole(b,{...c.context,role:'guardian'});assert.equal(role(b),'scout');
  c.join('b','Б',0,true,'bbb','assault');assert.equal(role(b),'scout');
});
test('four roles use distinct base stats, late join receives full armor and PvP stays neutral',()=>{
  const {s,members,assignment,host}=crew();
  assert.deepEqual(members.map(m=>m.tank.hp),[100,160,90,80]);
  const [a,b,,d]=members;
  assert.equal(tankStats(a.tank).damage,30);assert.equal(tankStats(b.tank).speed,7*.85);assert.equal(tankStats(d.tank).speed,7*1.3);
  b.tank.hp=41;host.syncMembers(assignment.players);assert.equal(b.tank.hp,41);
  s.start();assert.equal(b.tank.hp,160);
  const other=new HostSimulation();other.load({...assignment,players:assignment.players.slice(0,1)});
  other.syncMembers(assignment.players);assert.equal(other.sim.members.get(-2)?.tank.hp,160);
  for(const battleMode of ['intercept','sector','race'] as const){
    other.load({...assignment,battleMode});
    assert([...other.sim.members.values()].every(m=>!m.tank.role));
  }
});
test('Fury gains explosive twin shots, Bastion blocks within its radius only',()=>{
  const {s,members:[a,b,c,d]}=crew();
  a.charge=b.charge=67;
  const input={...emptyInput(),aim:{x:1,z:10},power:true,fire:true};
  s.updateAll(dt,new Map([[a.id,input],[b.id,input]]));
  assert.equal(s.bullets.filter(p=>p.source===a.id&&p.splash&&p.power).length,2);
  assert.equal(s.bullets.filter(p=>p.source===b.id&&!p.power).length,1);
  s.damageTank(c.tank,10);assert.equal(c.tank.hp,90);
  d.tank.x=10;s.damageTank(d.tank,10);assert.equal(d.tank.hp,70);
  b.powerTime=0;s.damageTank(c.tank,10);assert.equal(c.tank.hp,80);
});
test('repair needs proximity and a damage-free interval, never stacks, rescue is once per wave',()=>{
  const {s,members:[a,b,c,d]}=crew(['assault','engineer','engineer','scout']);
  s.damageTank(a.tank,50);d.tank.x=15;s.damageTank(d.tank,10);
  s.updateAll(dt,new Map());assert.equal(a.tank.hp,50);
  s.elapsed=4;s.updateAll(dt,new Map());assert.equal(a.tank.hp,50+2*dt);assert.equal(d.tank.hp,70);
  s.damageTank(d.tank,500);b.charge=67;
  s.updateAll(dt,new Map([[b.id,{...emptyInput(),power:true}]]));
  assert.equal(d.tank.hp,RESCUE.hp);assert.equal(b.rescues,1);assert.equal(d.rescuedWave,s.wave);
  assert(Math.abs(a.tank.hp-75-4*dt)<1e-6);
  d.shield=0;s.damageTank(d.tank,200);c.charge=67;
  s.updateAll(dt,new Map([[c.id,{...emptyInput(),power:true}]]));
  assert.equal(d.tank.hp,0);assert.equal(c.rescues,undefined);
});
test('scout has exactly two dashes per cooldown and cannot be newly targeted during Ghost',()=>{
  const {s,members:[a,d]}=crew(['assault','scout']);
  const dash={...emptyInput(),x:1,dash:true};
  s.updateAll(dt,new Map([[d.id,dash]]));assert.equal(d.tank.extraDash,true);
  for(let i=0;i<14;i++)s.updateAll(dt,new Map());
  s.updateAll(dt,new Map([[d.id,dash]]));assert.equal(d.tank.extraDash,false);assert(d.dashCooldown<4);
  for(let i=0;i<14;i++)s.updateAll(dt,new Map());
  d.charge=67;s.updateAll(dt,new Map([[d.id,{...dash,power:true}]]));assert.equal(d.dashTime,0);
  Object.assign(d.tank,{x:2,z:0});Object.assign(a.tank,{x:-3,z:0});
  const e=s.createEnemy('shooter',{x:2,z:4});e.cooldown=0;
  s.updateEnemy(e,dt);assert.equal(e.targetId,a.id);
});
test('talents last ten waves, share a break with tactics and preserve choices across migration',()=>{
  const {host,assignment,s,members:[a]}=crew();
  const pick={...emptyInput(),tactic:{wave:5,slot:2,talent:true} as const};
  assert(validInput(pick));assert(!validInput({...pick,tactic:{wave:4,slot:2,talent:true}}));
  s.wave=5;s.finishWave();const offer=a.offer!;
  assert.equal(new Set(offer).size,3);
  assert.deepEqual(offer.map(id=>TALENTS[id].role),['assault','assault',null]);
  s.updateAll(dt,new Map([[a.id,pick]]));
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const swapped=structuredClone(cp);
  swapped.simulation.coop.members[0].tank.role='scout';
  delete swapped.simulation.coop.members[0].offer;delete swapped.simulation.coop.members[0].nextTalent;
  assert(!validCheckpoint(swapped,assignment));
  assert(!validSnapshot(host.snapshot(),{...assignment,battleMode:'race'}));
  const other=new HostSimulation();other.load({...assignment,hostEpoch:2,checkpoint:cp});
  const old=other.sim.members.get(a.id)!;assert.equal(old.nextTalent,2);
  other.sim.beginWave();assert.deepEqual(old.tank.talents,[offer[2]]);
  s.beginWave();s.wave=10;s.finishWave();
  const second=a.offer![1];
  s.updateAll(dt,new Map([[a.id,{...pick,tactic:{wave:10,slot:1,talent:true}}]]));
  s.breakTime=5;s.updateAll(dt,new Map([[a.id,{...pick,tactic:{wave:10,slot:1}}]]));
  s.beginWave();assert.deepEqual(a.tank.talents,[offer[2],second]);assert.equal(a.tank.tactic,'mobility');
  s.wave=15;s.finishWave();const third=a.offer![0];s.beginWave();
  assert.deepEqual(a.tank.talents,[second,third]);assert(validSnapshot(host.snapshot(),host.context));
  a.tank.talents=['canopy'];assert(!validSnapshot(host.snapshot(),host.context));
  s.start();assert.equal(a.tank.talents,undefined);
});
test('upgraded abilities show the same radius and repair amount that the host applies',()=>{
  const {s,members:[a,b,c,d]}=crew();
  b.tank.talents=['canopy','anchor'];c.tank.talents=['reboot','patch'];
  assert.match(powerEffect(b.tank),/7 м/);assert.match(powerEffect(c.tank),/45 брони/);
  d.tank.x=8;a.tank.hp=10;b.charge=c.charge=67;
  const power={...emptyInput(),power:true};
  s.updateAll(dt,new Map([[b.id,power],[c.id,power]]));
  assert.equal(b.powerTime,8);assert.equal(a.tank.hp,55);
  s.damageTank(d.tank,10);assert.equal(d.tank.hp,80);
  d.tank.x=10;s.damageTank(d.tank,10);assert.equal(d.tank.hp,70);
});
