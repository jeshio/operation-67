import { enter } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameProfile } from '../src/profile';
import { JoinFlow } from '../src/join-flow';
import { BattleCoordinator } from '../server/coordinator';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { tankStats } from '../src/modules';
import { rolesThrough, powerEffect, TALENTS, type Role } from '../src/roles';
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
  const p=new GameProfile(storage);assert.equal(p.role,'recruit');p.useCampaign({clearedWave:30,unlockedRoles:rolesThrough(30)});p.selectRole('engineer');
  const q=new GameProfile(storage);assert.equal(q.role,'engineer');assert.equal(q.skin,2);
  let picked:Role|undefined;
  const flow=new JoinFlow(q,r=>picked=r.role,()=>{});
  flow.request({mode:'quick'});flow.confirm('Тест');assert.equal(picked,'engineer');
});
test('lobby accepts duplicate roles for own seat only and locks them on start and reconnect',()=>{
  let now=0;
  let assignment!:HostAssignment;
  const c=new BattleCoordinator('match','1234',false,{send:(_,type,data)=>{if(type==='prepare')assignment=data as HostAssignment;},broadcast(){},changed(){},closed(){}},()=>now);
  const a=c.join('a','А',1,true,'aa','scout',rolesThrough(40)),b=c.join('b','Б',0,true,'bb','assault',rolesThrough(55));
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
test('Fury fires twin shots while Fortress stops firing and protects only nearby allies',()=>{
  const {s,members:[a,b,c,d]}=crew();
  a.charge=b.charge=67;
  const input={...emptyInput(),aim:{x:1,z:10},power:true,fire:true};
  s.updateAll(dt,new Map([[a.id,input],[b.id,input]]));
  assert.equal(s.bullets.filter(p=>p.source===a.id&&p.splash&&p.power).length,2);
  assert(!s.bullets.some(p=>p.source===b.id));
  s.damageTank(c.tank,10);assert.equal(c.tank.hp,90);
  d.tank.x=10;s.damageTank(d.tank,10);assert.equal(d.tank.hp,70);
  b.powerTime=0;s.damageTank(c.tank,10);assert.equal(c.tank.hp,81.5);
});
test('repair needs proximity, accelerates after three quiet seconds, never stacks, rescue is once per wave',()=>{
  const {s,members:[a,b,c,d]}=crew(['assault','engineer','engineer','scout']);
  s.damageTank(a.tank,50);d.tank.x=15;s.damageTank(d.tank,10);
  s.updateAll(dt,new Map());assert.equal(a.tank.hp,50+dt);
  s.elapsed=4;s.updateAll(dt,new Map());assert(Math.abs(a.tank.hp-50-3*dt)<1e-6);assert.equal(d.tank.hp,70);
  s.damageTank(d.tank,500);b.charge=67;
  s.updateAll(dt,new Map([[b.id,{...emptyInput(),power:true}]]));
  assert.equal(d.tank.hp,RESCUE.hp);assert.equal(b.rescues,1);assert.equal(d.rescuedWave,s.wave);
  assert(Math.abs(a.tank.hp-75-5*dt)<1e-6);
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
test('last two picks rotate, permanent talents and choices persist across migration',()=>{
  const {host,assignment,s,members:[a]}=crew();
  const pick={...emptyInput(),tactic:{wave:5,slot:2,talent:true} as const};
  assert(validInput(pick));assert(!validInput({...pick,tactic:{wave:4,slot:2,talent:true}}));
  enter(s,5);s.finishWave();const offer=a.offer!;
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
  assert.deepEqual(a.tank.talents,[second,third]);assert(a.tank.kit!.learned.includes(offer[2]));assert(validSnapshot(host.snapshot(),host.context));
  a.tank.talents=['canopy'];assert(!validSnapshot(host.snapshot(),host.context));
  s.start();assert.equal(a.tank.talents,undefined);
});
test('upgraded abilities show the same radius and repair amount that the host applies',()=>{
  const {s,members:[a,b,c,d]}=crew();
  b.tank.talents=['canopy','anchor'];c.tank.talents=['reboot','patch'];
  assert.match(powerEffect(b.tank),/9 м на 7 с/);assert.match(powerEffect(c.tank),/45 брони/);
  d.tank.x=8;a.tank.hp=10;b.charge=c.charge=67;
  const power={...emptyInput(),power:true};
  s.updateAll(dt,new Map([[b.id,power],[c.id,power]]));
  assert.equal(b.powerTime,7);assert.equal(a.tank.hp,55+2*dt);
  s.damageTank(d.tank,10);assert.equal(d.tank.hp,80);
  assert.equal(d.reserve?.hp,20);
  d.tank.x=11.1;s.damageTank(d.tank,30);assert.equal(d.tank.hp,70);
  assert.equal(d.reserve,undefined);
});

test('overlapping Fortresses protect an ally but slow reloading by 20% only once',()=>{
  const {s,members:[a,b,c]}=crew(['assault','guardian','guardian']);
  s.damageTank(a.tank,20);s.damageTank(a.tank,20);
  assert.equal(a.tank.hp,66);assert.equal(b.charge,1);assert.equal(c.charge,0);
  s.elapsed=1;s.damageTank(a.tank,20);assert.equal(b.charge,2);
  b.powerTime=c.powerTime=2;
  s.damageTank(a.tank,10);assert.equal(a.tank.hp,49);
  const input={...emptyInput(),fire:true};
  s.updateAll(dt,new Map([[a.id,input]]));
  const base=tankStats(a.tank).cooldown;
  assert.equal(a.tank.cooldown,base);
  s.updateAll(dt,new Map());
  assert.equal(a.tank.cooldown,base-dt*.8);
  a.tank.x=11.1;
  s.updateAll(dt,new Map());
  assert.equal(a.tank.cooldown,base-dt*.8-dt);
  a.tank.x=0;c.connected=false;b.away=true;
  s.damageTank(a.tank,10);assert.equal(a.tank.hp,39);
});

test('dome penalty applies mid-reload to guns and artillery, including at the edge, and ends with the dome',()=>{
  for(const role of ['assault','artillery','engineer','scout','guardian'] as const){
    const {s,members:[gunner,guard]}=crew([role,'guardian']);
    const t=gunner.tank;
    s.updateAll(dt,new Map([[gunner.id,{...emptyInput(),fire:true,aim:{x:8,z:0}}]]));
    assert.equal(gunner.fired,1);
    const step=(rate:number)=>{
      const before=t.cooldown;
      assert(before>dt);
      s.updateAll(dt,new Map());
      assert(Math.abs(t.cooldown-(before-dt*rate))<1e-9,role);
    };
    step(1); // Passive protection.
    guard.powerTime=2;
    t.x=guard.tank.x+7;step(.8);
    t.x+=.01;step(1);
    guard.tank.talents=['canopy'];step(.8);
    guard.powerTime=0;step(1);
  }
});

test('the host and the predicting client apply the same dome penalty during Fury',()=>{
  const {s,members:[gunner,guard]}=crew(['assault','guardian']);
  guard.powerTime=3;gunner.powerTime=2;
  const client=new ClientPrediction();
  client.reconcile(s.state(),gunner.id,0,0);
  const input={...emptyInput(),fire:true,aim:{x:8,z:0}};
  for(let seq=1;seq<=13;seq++){
    client.step({matchId:'roles',round:1,hostEpoch:1,playerId:gunner.id,controlEpoch:0,seq,input},seq*dt*1000);
    s.updateAll(dt,new Map([[gunner.id,input]]));
    assert.equal(client.member!.tank.cooldown,gunner.tank.cooldown);
    // Fury reloads in .15 s. Under the dome it takes .1875 s, or 12 ticks.
    assert.equal(gunner.fired,seq<13?1:2);
  }
});
test('two to four overlapping Fortresses protect allies while each active owner takes damage and charges its own core',()=>{
  for(const count of [2,3,4]){
    const {s,members}=crew(Array.from({length:4},(_,i)=>i<count?'guardian':'assault'));
    for(const m of members.slice(0,count))m.powerTime=3;
    for(const m of members)s.damageTank(m.tank,100);
    for(const m of members.slice(0,count))assert.equal(m.tank.hp,150);
    for(const m of members.slice(count))assert.equal(m.tank.hp,m.tank.maxHp);
    // With no other allies taking hits, each owner absorbs only its own 90%.
    if(count===4)for(const m of members)assert.equal(m.tank.kit?.core?.energy,90);
  }
});

test('another dome protects a Guardian again only after retraction finishes',()=>{
  const {s,members:[a,b]}=crew(['guardian','guardian']);
  a.powerTime=dt;b.powerTime=5;
  s.damageTank(a.tank,100);
  assert.equal(a.tank.hp,150);
  s.updateAll(dt,new Map());
  assert.equal(a.powerTime,0);
  s.damageTank(a.tank,100);
  assert.equal(a.tank.hp,150);
  assert.equal(b.tank.kit?.core?.energy,100);
  // The ordinary passive reduction still applies to the remaining owner.
  s.damageTank(b.tank,100);
  assert.equal(b.tank.hp,151.5);
});

test('engineer rescue prioritizes a specialist and takes 1.6 seconds with any number of helpers',()=>{
  const {s,members:[a,b,c,d]}=crew(['assault','engineer','engineer','scout']);
  a.tank.x=-2;b.tank.x=2;c.tank.x=0;c.tank.z=2;d.tank.x=0;
  s.damageTank(d.tank,100);
  for(let i=0;i<95;i++)s.updateAll(dt,new Map());
  assert.equal(d.tank.hp,0);
  s.updateAll(dt,new Map());
  assert.equal(d.tank.hp,RESCUE.hp);
  assert.equal(b.rescues,1);assert.equal(c.rescues,undefined);assert.equal(a.rescues,undefined);
});
test('overheal uses only the actual surplus, expires, and cannot be stockpiled',()=>{
  const {s,members:[a,b,c]}=crew(['assault','engineer','engineer']);
  const power={...emptyInput(),power:true};
  a.tank.hp=85;b.charge=c.charge=67;
  s.updateAll(dt,new Map([[b.id,power],[c.id,power]]));
  assert.equal(a.tank.hp,100);assert.equal(a.reserve?.hp,10);assert.equal(b.reserve?.hp,20);
  s.damageTank(a.tank,6);assert.equal(a.tank.hp,100);assert.equal(a.reserve?.hp,4);
  s.elapsed+=8;s.updateAll(dt,new Map());
  assert.equal(a.reserve,undefined);s.damageTank(a.tank,8);assert.equal(a.tank.hp,92);
  s.start();assert.equal(a.repairingUntil,undefined);assert.equal(b.reserve,undefined);
  const solo=crew(['engineer']);solo.members[0].charge=67;
  solo.s.updateAll(dt,new Map([[-1,power]]));assert.equal(solo.members[0].reserve,undefined);
});
test('only direct scout hits move focus, allies gain 20% once for three seconds',()=>{
  const {s,members:[a,b,c]}=crew(['assault','scout','scout']);
  const e=s.createEnemy('drill',{x:0,z:-5}),other=s.createEnemy('drill',{x:3,z:-5});
  s.enemies=[e,other];
  const hit=(m:typeof a,t=e,direct=true)=>{
    const hp=t.hp;
    s.hurtEnemy(t,10,m.tank,'roma',m.id,'roma',direct);
    return hp-t.hp;
  };
  assert.equal(hit(b),10);assert.equal(hit(b),10);assert.equal(hit(a),12);
  assert.equal(hit(c),12);assert.equal(hit(a),12);
  hit(b,other,false);assert.equal(hit(a,other),10);
  hit(b,other);assert.equal(hit(a,other),12);
  c.away=true;assert.equal(hit(a),10);
  s.elapsed+=3;assert.equal(hit(a,other),10);
  s.damageTank(b.tank,200);assert.equal(b.focusMark,undefined);
});
test('Ghost scan respects cover, survives a new focus and host migration, rejects invalid support state',()=>{
  const {host,assignment,s,members:[a,b,c,d]}=crew();
  enter(s,5);s.spawnTimer=999;
  const e=s.createEnemy('drill',{x:6,z:-5}),other=s.createEnemy('shooter',{x:10,z:-5});
  const hidden=s.createEnemy('shooter',{x:6,z:7});
  s.enemies=[e,other,hidden];s.obstacles=[{id:1000,kind:'cover',x:6,z:4,w:2,d:1,hp:Infinity}];
  s.damageTank(a.tank,10);
  c.charge=d.charge=67;
  const power={...emptyInput(),power:true};
  s.updateAll(dt,new Map([[c.id,power],[d.id,power]]));
  assert.deepEqual(d.scan?.ids,[e.id,other.id]);
  s.hurtEnemy(other,10,d.tank,'roma',d.id,'roma',true);
  assert.equal(d.focusMark?.id,other.id);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));assert(validSnapshot(host.snapshot(),assignment));
  const next=new HostSimulation();next.load({...assignment,hostEpoch:2,checkpoint:cp});
  const target=next.sim.enemies[0],hp=target.hp;
  next.sim.hurtEnemy(target,10,a.tank,'roma',a.id,'roma',true);
  assert.equal(target.hp,hp-12);
  assert.deepEqual(next.sim.members.get(a.id)?.reserve,a.reserve);
  assert.equal(next.sim.members.get(b.id)?.guardReadyAt,b.guardReadyAt);
  for(const invalid of [{scan:{ids:[-1],until:1}},{scan:{ids:[e.id,e.id],until:1}},
    {focusMark:{id:e.id,until:20}},{guardReadyAt:1},{reserve:{hp:21,until:1}},{repairingUntil:Infinity}]){
    const packet=host.snapshot();Object.assign(packet.state.players[3],invalid);
    assert(!validSnapshot(packet,assignment));
  }
  cp.simulation.coop.members[0].focusMark={id:e.id,until:2};assert(!validCheckpoint(cp,assignment));
});

test('editing name or paint leaves the first role choice open, explicit assault is remembered',()=>{
  const db=new Map<string,string>();
  const storage={getItem:(k:string)=>db.get(k)??null,setItem:(k:string,v:string)=>db.set(k,v)};
  const p=new GameProfile(storage);
  p.select(2);p.rename('Игрок');
  assert.equal(new GameProfile(storage).roleChosen,false);
  p.useCampaign({clearedWave:5,unlockedRoles:['assault']});p.selectRole('assault');
  assert.equal(new GameProfile(storage).roleChosen,true);
  assert.equal(new GameProfile(storage).role,'assault');
});
