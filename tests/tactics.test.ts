import test from 'node:test';
import assert from 'node:assert/strict';
import { CoopSimulation } from '../src/coop';
import { SectorSimulation } from '../src/sector-simulation';
import { tankStats } from '../src/modules';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { validInput, type HostAssignment } from '../src/protocol';
import { emptyInput } from '../src/simulation';
import { RESCUE, offerAfter, lastTacticWave } from '../src/tactics';

const dt=1/60;
function pair(){
  const s=new CoopSimulation();
  const a=s.addMember(-1,'A',0),b=s.addMember(-2,'B',1);
  s.start();s.obstacles=[];s.spawnTimer=999;
  Object.assign(a.tank,{x:0,z:0});Object.assign(b.tank,{x:2,z:0});
  a.shield=b.shield=0;
  return {s,a,b};
}
function frames(s:CoopSimulation,count:number){
  for(let i=0;i<count;i++)s.updateAll(dt,new Map());
}
const assignment:HostAssignment={matchId:'test',round:1,hostEpoch:1,host:-1,nonce:'n',checkpoint:null,
  players:[-1,-2].map(id=>({id,name:'Player',skin:0,connected:true,present:true,foreground:true}))};

test('squad choices last three waves, have a default and can only be made in the correct break',()=>{
  const {s,a,b}=pair();
  const choose=(wave:number)=>s.updateAll(dt,new Map([[a.id,{...emptyInput(),tactic:{wave,slot:1}}]]));
  choose(1);assert.equal(a.nextTactic,undefined);
  s.finishWave();choose(4);assert.equal(a.nextTactic,undefined);
  choose(1);assert.equal(a.tank.tactic,undefined);assert.equal(a.nextTactic,1);
  for(const wave of [2,3,4]){
    s.beginWave();assert.equal(s.wave,wave);assert.equal(lastTacticWave(wave),4);
    assert.equal(a.tank.tactic,'mobility');assert.equal(b.tank.tactic,'tempo');
    assert.equal(tankStats(b.tank).cooldown,.25);assert.equal(tankStats(a.tank).speed,8.4);
    s.finishWave();
  }
  choose(4);s.beginWave();
  assert.equal(a.tank.tactic,'energy');assert.equal(b.tank.tactic,'guard');
  s.damageTank(b.tank,10);assert.equal(b.tank.hp,92);
  const foe=s.createEnemy('light',{x:0,z:4});s.enemies.push(foe);
  s.killEnemy(foe,'roma',a.id);assert.equal(a.charge,14);
  s.wave=7;s.finishWave();choose(7);s.beginWave();
  assert.equal(tankStats(a.tank).dashCooldown,3);assert.equal(b.tank.tactic,'salvage');
  const next=s.createEnemy('light',{x:0,z:4});s.enemies.push(next);
  s.killEnemy(next,'roma',b.id);assert.equal(b.tank.hp,96);
  s.start();assert.equal(a.tank.tactic,undefined);assert.equal(b.tank.tactic,undefined);
  assert.deepEqual(offerAfter(10),offerAfter(1));
});

test('host applies latest choice once across routes, rejects invalid slots and preserves it on migration',()=>{
  const h=new HostSimulation();h.load(assignment);h.sim.finishWave();
  const batch=(seq:number,slot:0|1)=>({...h.context,kind:'input' as const,frames:[{
    ...h.context,playerId:-1,seq,controlEpoch:0,input:{...emptyInput(),tactic:{wave:1,slot}},
  }]});
  for(const tactic of [true,{wave:3,slot:1},{wave:1,slot:4},{wave:1,slot:'1'},null])
    assert(!validInput({...emptyInput(),tactic}));
  assert(!h.accept(batch(1,1),-2,0));
  assert(h.accept(batch(2,1),-1,0));h.step(1);
  assert(h.accept(batch(1,0),-1,2));h.step(3);
  assert.equal(h.sim.members.get(-1)!.nextTactic,1);
  const cp=h.checkpoint();assert(validCheckpoint(cp,h.context));
  const other=new HostSimulation();other.load({...assignment,host:-2,hostEpoch:2,checkpoint:cp});
  other.sim.beginWave();assert.equal(other.sim.members.get(-1)!.tank.tactic,'mobility');
  assert(!other.accept(batch(3,0),-1,4));
  const snap=other.snapshot();assert(validSnapshot(snap,other.context));
  (snap.state.players[0].tank as any).tactic='bad';
  assert(!validSnapshot(snap,other.context));
  cp.simulation.coop.members[0].rescueProgress=100;
  assert(!validCheckpoint(cp,h.context));
});

test('rescue survives a checkpoint, resets controls, ends adrenaline and works once per player per wave',()=>{
  const {s,a,b}=pair();b.tank.modules=['armor'];b.tank.maxHp=130;
  s.damageTank(b.tank,140);frames(s,72);
  assert(a.tank.adrenaline);assert.equal(b.tank.hp,0);
  const restored=new CoopSimulation();restored.importCheckpoint(s.exportCheckpoint());
  frames(s,71);frames(restored,71);assert.equal(b.tank.hp,0);
  frames(s,1);frames(restored,1);assert.deepEqual(restored.state(),s.state());
  assert.equal(b.tank.hp,RESCUE.hp);assert.equal(b.shield,RESCUE.shield);
  assert.equal(b.tank.controlEpoch,2);assert.equal(b.deadWave,-1);
  assert.deepEqual(b.tank.modules,['armor']);assert.equal(a.rescues,1);assert(!a.tank.adrenaline);
  assert.equal(s.drainEvents().filter(e=>e.type==='rescue').length,1);
  b.shield=0;s.damageTank(b.tank,1000);frames(s,200);assert.equal(b.tank.hp,0);
  s.finishWave();assert.equal(b.tank.hp,50);
  s.beginWave();b.shield=0;s.damageTank(b.tank,500);assert.equal(b.rescueProgress,0);
  s.start();assert.equal(a.rescues,undefined);assert.equal(b.rescueProgress,undefined);
});

test('rescue requires a nearby active helper with line of sight, progress decays and extra helpers do not stack',()=>{
  const {s,a,b}=pair();s.damageTank(b.tank,120);
  s.obstacles=[{id:1,x:1,z:0,w:.4,d:2,hp:Infinity,kind:'cover'}];
  frames(s,160);assert.equal(b.rescueProgress,0);
  s.obstacles=[];a.away=true;frames(s,160);assert.equal(b.rescueProgress,0);
  a.away=false;a.connected=false;frames(s,160);assert.equal(b.rescueProgress,0);
  a.connected=true;frames(s,60);assert(b.rescueProgress!>.9);
  a.tank.x=10;frames(s,31);assert.equal(b.rescueProgress,0);
  a.tank.x=0;const c=s.addMember(-3,'C',2);Object.assign(c.tank,{x:2,z:1.9});
  frames(s,120);assert.equal(b.tank.hp,0);
  frames(s,24);assert.equal(b.tank.hp,35);assert.equal((a.rescues??0)+(c.rescues??0),1);
});

test('precise dash refunds cooldown and charge only once per dash and never on spawn or power protection',()=>{
  const {s,a}=pair();
  const dash=()=>s.inPlayer(a,()=>s.activateDash({...emptyInput(),x:1}));
  assert(dash());s.damageTank(a.tank,10);s.damageTank(a.tank,15);
  assert.equal(a.tank.hp,100);assert.equal(a.charge,7);assert.equal(a.dashCooldown,2.5);
  assert.equal(s.drainEvents().filter(e=>e.type==='evade').length,1);
  a.dashCooldown=0;assert(dash());a.shield=1;s.damageTank(a.tank,8);assert.equal(a.charge,7);
  a.shield=0;a.powerTime=1;s.damageTank(a.tank,8);assert.equal(a.dashCooldown,4);
  a.powerTime=0;a.charge=65;s.damageTank(a.tank,8);assert.equal(a.charge,67);assert.equal(a.dashCooldown,2.5);
});

test('sector combat keeps the normal dash and respawn rules',()=>{
  const s=new SectorSimulation();const a=s.addMember(-1,'A',0);s.addMember(-2,'B',1);s.start();
  a.shield=0;s.inPlayer(a,()=>s.activateDash({...emptyInput(),x:1}));s.damageTank(a.tank,12);
  assert.equal(a.charge,0);assert.equal(a.dashCooldown,4);
  a.dashTime=0;s.damageTank(a.tank,1000);assert.equal(a.rescueProgress,undefined);
  assert.equal(s.sector!.respawnAt[a.id],5);
});

test('different rounds vary entrances but replaying a round reproduces them',()=>{
  const entrances=(round:number)=>{
    const h=new HostSimulation();h.load({...assignment,round});h.step(0);
    return h.sim.portals.map(({x,z})=>[x,z]);
  };
  assert.deepEqual(entrances(1),entrances(1));assert.notDeepEqual(entrances(1),entrances(2));
});

test('Drill takes double damage during recovery only when its charge dealt no damage',()=>{
  for(const outcome of ['miss','hit','dash']){
    const {s,a,b}=pair();
    Object.assign(a.tank,{x:outcome==='miss'?8:0,z:0});b.tank.x=10;
    if(outcome==='dash')s.inPlayer(a,()=>s.activateDash({...emptyInput(),x:1}));
    const boss=s.createEnemy('drill',{x:0,z:-1.55});
    boss.angle=0;boss.state='execute';boss.stateTime=dt;s.enemies=[boss];
    s.updateEnemy(boss,dt);
    assert.equal(boss.state,'recover');
    assert.equal(boss.attackHit,outcome==='hit');
    assert.equal(boss.stateTime,outcome==='hit'?1.2:1.8);
    const hit=()=>s.hurtEnemy(boss,25,a.tank,'roma',a.id,'test',false);
    hit();assert.equal(boss.maxHp-boss.hp,outcome==='hit'?25:50);
    boss.state='move';const before=boss.hp;hit();assert.equal(before-boss.hp,25);
  }
});
