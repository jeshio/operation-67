import test from 'node:test';
import assert from 'node:assert/strict';
import { darkness, FIRST_DARK, INTRO, PULSE, MIRRORS, COUNTDOWN, arrivals, seconds, stage, clockText, infect, updateShade, type Shade, shadeKind } from '../src/eclipse';
import { moduleEffect } from '../src/modules';
import { powerDuration } from '../src/roles';
import { battleTrack } from '../src/music';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { pack,unpack } from '../src/net/codec';
import { emptyInput } from '../src/simulation';
import { type HostAssignment } from '../src/protocol';
import { GameStorage } from '../src/storage';
import { BattleRecords } from '../src/records';

const roles=['guardian','engineer','scout','assault'] as const;
function setup(n=4){
  const assignment:HostAssignment={matchId:'night',round:1,host:-1,hostEpoch:1,checkpoint:null,nonce:'n',battleMode:'coop',
    players:roles.slice(0,n).map((role,i)=>({id:-i-1,name:'Танк '+i,skin:i,role,present:true,foreground:true,connected:true}))};
  const h=new HostSimulation();h.load(assignment);
  const s=h.sim;const a=s.members.get(-1)!;
  a.tank.modules=['loader','repair'];a.tank.talents=['canopy'];a.charge=47;
  s.wave=67;s.finishWave();
  for(const m of s.members.values())m.vote=1;
  s.advanceBreak(s.breakTime);
  return {assignment,h,s,a,run:s.expedition!.eclipse!};
}
test('opening blocks movement, clocks and spawns for 12 seconds and keeps builds',()=>{
  const {s,a,run,h,assignment}=setup(1);
  const x=a.tank.x;
  assert.equal(seconds(run),-INTRO);assert(s.opening);
  const move=new Map([[a.id,{...emptyInput(),x:1,fire:true}]]);
  for(let i=0;i<720;i++)s.updateAll(1/60,move);
  assert.equal(a.tank.x,x);assert.equal(a.charge,47);assert.equal(run.ticks,0);
  assert.equal(s.bullets.length+s.portals.length,0);assert(!s.opening);
  assert.deepEqual(a.tank.modules,['loader','repair']);assert.deepEqual(a.tank.talents,['canopy']);
  assert(validCheckpoint(h.checkpoint(),assignment));
  s.updateAll(1/60,move);assert.equal(s.portals.length,1);assert.equal(s.portals[0].shade,undefined);
  s.finishWave();assert.equal(s.breakTime,0);
  s.start();assert(!s.expedition?.eclipse);assert.equal(s.wave,1);
});
test('367 seconds brings one protected mirror per player with an independent copy of the build',()=>{
  for(const n of [1,2,3,4]){
    const {s,a,h,assignment,run}=setup(n);
    run.ticks=MIRRORS*60-1;h.step(1);
    const echoes=s.enemies.filter(e=>e.shade?.type==='echo');
    assert.equal(echoes.length,n);
    for(const echo of echoes){
      const t=s.members.get(echo.shade!.original!)!.tank;
      assert.equal(t.role,echo.role);assert.equal(t.skin,echo.skin);assert.deepEqual(t.modules,echo.modules);
      assert.equal(Math.ceil(echo.stateTime),COUNTDOWN);assert(s.walkable(echo.x,echo.z,.65));
    }
    const e=echoes[0];assert.notEqual(e.modules,a.tank.modules);
    assert(!s.hurtEnemy(e,10,a.tank,'roma',a.id,'test',false));
    const cp=unpack<ReturnType<HostSimulation['checkpoint']>>(pack(h.checkpoint()));
    assert(validCheckpoint(cp,assignment));
    const other=new HostSimulation();other.load({...assignment,hostEpoch:2,checkpoint:cp});
    for(let i=1;i<=425;i++){h.step(i+1);other.step(i+1);}
    assert.deepEqual(pack(s.state()),pack(other.sim.state()));assert.equal(e.state,'move');
    assert(validSnapshot(other.snapshot(),other.context));
    assert(s.hurtEnemy(e,10,a.tank,'roma',a.id,'test',false));
  }
});
test('survival stays one wave, with escalating formations, supplies and bounded active objects through minute 12',()=>{
  const {s,run,assignment,h}=setup();
  let deliveries=0;
  run.ticks=0;
  for(let i=1;i<=720*60;i++){
    // Drones can free slots between pulses. Already-open reinforcement
    // portals may then precede the formation scheduled on this exact tick.
    const prior=i%(PULSE*60)===0?new Set(s.portals.map(p=>p.id)):undefined;
    for(const m of s.members.values())m.shield=10;
    s.updateAll(1/60,new Map());
    deliveries+=s.drainEvents().filter(e=>e.type==='supply').length;
    assert.equal(s.wave,68);assert.equal(s.breakTime,0);assert.equal(s.capture,null);
    assert(s.enemies.length+s.portals.length<=12&&s.bullets.length<=160&&s.hazards.length<=36);
    if(prior&&stage(run)>1){
      assert.deepEqual(s.portals.filter(p=>!prior.has(p.id)).map(p=>p.shade).slice(0,arrivals(stage(run)).length),arrivals(stage(run)));
    }
    if(i%300===0)assert(validCheckpoint(h.checkpoint(),assignment),'invalid at '+i/60);
  }
  assert(deliveries>=5&&deliveries<=9);assert.equal(clockText(seconds(run)),'12:00');
  assert.equal(run.ticks,43200);assert(s.expedition!.won);
});
test('loss freezes the timer and victory remains; rescues require help and are counted separately',()=>{
  const {a,s,run}=setup(2);run.ticks=90;const b=s.members.get(-2)!;
  a.shield=b.shield=0;s.damageTank(a.tank,999);
  b.tank.x=a.tank.x;b.tank.z=a.tank.z;
  for(let i=0;i<146;i++)s.updateAll(1/60,new Map());
  assert(a.tank.hp>0);assert.equal(run.saves,1);
  a.shield=b.shield=0;s.damageTank(a.tank,999);s.damageTank(b.tank,999);
  s.updateAll(1/60,new Map());const last=run.ticks;
  for(let i=0;i<100;i++)s.updateAll(1/60,new Map());
  assert.equal(s.phase,'over');assert(s.expedition!.won);assert.equal(run.ticks,last);
});
test('shade specials mark, blink, consume, ring and spawn without leaking ordinary boss loot',()=>{
  const {a,s,run}=setup(2);s.obstacles=[];run.ticks=400*60;
  const spawn=(type:Shade)=>{
    const e=s.createEnemy(shadeKind(type),{x:a.tank.x,z:a.tank.z-4});
    infect(s,e,type);s.enemies.push(e);e.shade!.special=0;updateShade(s,e,1/60,s.targetPlayers());return e;
  };
  spawn('watcher');assert(run.marked);
  const ghost=spawn('phantom');assert(ghost.shade!.destination);
  const maw=spawn('maw'),hive=spawn('hive');s.killEnemy(hive);
  assert.equal(s.enemies.filter(e=>e.shade?.type==='spawn').length,3);assert.equal(maw.shade!.growth,1);
  const bell=spawn('bell');const ring=s.hazards.find(h=>h.ring)!;
  assert(ring);s.updateHazards(1.39);assert.equal(ring.radius,1.4);
  s.updateHazards(.02);assert(ring.radius>1.4);
  s.killEnemy(bell);assert.equal(run.bosses,1);assert.equal(run.kills,2);assert.equal(s.lootBatch,null);
  assert.equal(s.deliveries.length,0);
});
test('malformed clocks, crews, eclipse-only enemies, rings and stale authority are refused',()=>{
  const {h,s,run,assignment}=setup();run.ticks=MIRRORS*60-1;h.step(1);
  const snap=h.snapshot();assert(validSnapshot(snap,assignment));
  assert(!validSnapshot(snap,{...assignment,hostEpoch:3}));
  for(const patch of [{ticks:-721},{ticks:NaN},{size:5},{kills:-1},{marked:{id:5,until:1}}]){
    const cp=h.checkpoint();Object.assign(cp.simulation.core.expedition!.eclipse!,patch);
    assert(!validCheckpoint(cp,assignment));
  }
  const cp=h.checkpoint();cp.simulation.core.enemies[0].shade!.type='constructor' as Shade;
  assert(!validCheckpoint(cp,assignment));
  const other=h.checkpoint();delete other.simulation.core.expedition!.eclipse;assert(!validCheckpoint(other,assignment));
  s.start();const e=s.createEnemy('light',aPoint);s.addHazard(e,e,1,1,1);s.hazards[0].ring=true;
  assert(!validSnapshot(h.snapshot(),assignment));
});
const aPoint={x:2,z:2};
test('records are durable per crew size, only on confirmed results, and cannot replace the campaign record',()=>{
  let raw='';const backend={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s;}};
  const records=new BattleRecords(new GameStorage(backend));
  for(let size=1;size<=4;size++){
    records.survival('round',{size,ticks:900},'playing');
    records.survival('round',{size,ticks:60*size},'over');
    records.survival('other',{size,ticks:1},'over');
  }
  assert.equal(records.eclipseWinner,'round');
  assert.deepEqual(new GameStorage(backend).eclipseBest,[60,120,180,240]);
  assert.equal(records.storage.record.wave,0);
});

test('a late join immediately changes the record category, leaving never lowers it',()=>{
  const {s,h,assignment,run}=setup(1);
  const added=s.addMember(-2,'Помощник',1);
  assert.equal(run.size,2);assert(validCheckpoint(h.checkpoint(),assignment));
  added.present=false;
  s.updateAll(1/60,new Map());assert.equal(run.size,2);
  const forged=h.checkpoint();forged.simulation.core.expedition!.eclipse!.size=1;
  assert(!validCheckpoint(forged,assignment));
});
test('survivors transform with their remaining armor and can move again after a ram',()=>{
  const {s,a,run}=setup(1);s.obstacles=[];run.ticks=3*PULSE*60-1;
  const e=s.createEnemy('medic',{x:0,z:0});e.hp=e.maxHp/2;s.enemies.push(e);
  a.tank.x=0;a.tank.z=7;
  s.updateAll(1/60,new Map());assert.equal(e.shade?.type,'maw');assert.equal(e.hp,e.maxHp/2);
  const start=e.z;
  s.pushTank(a.tank,e,{x:0,z:-1},'ram');
  for(let i=0;i<20;i++)updateShade(s,e,1/60,[a.tank]);
  assert(!e.knockback);assert(e.z<start);
  const pushed=e.z;
  for(let i=0;i<30;i++)updateShade(s,e,1/60,[a.tank]);
  assert(e.z>pushed);
});
test('a bell front hits each driver once, can be dodged and leaves its center clear',()=>{
  const {a,s,run}=setup(3);s.obstacles=[];run.ticks=3*PULSE*60;
  const b=s.members.get(-2)!,c=s.members.get(-3)!;
  for(const [i,m] of [a,b,c].entries()){
    m.tank.x=[5,-5,0][i];m.tank.z=0;m.shield=0;
  }
  b.dashTime=.2;
  const bell=s.createEnemy('drill',{x:0,z:0});infect(s,bell,'bell');bell.shade!.special=0;
  updateShade(s,bell,1/60,s.targetPlayers());
  assert(s.drainEvents().some(e=>e.type==='warning'&&e.weapon==='bell'));
  for(let i=0;i<200;i++)s.updateHazards(1/60);
  assert(a.tank.hp<a.tank.maxHp);assert.equal(c.tank.hp,c.tank.maxHp);
  assert.equal(b.tank.hp,b.tank.maxHp);
  assert.equal(s.drainEvents().filter(e=>e.type==='hit'&&e.target===a.id).length,1);
});
test('music leaves room for the opening and the last tank heartbeat',()=>{
  const {s,a,run}=setup(2);assert.equal(battleTrack(s),undefined);
  run.ticks=0;s.allies=[a.tank];assert.equal(battleTrack(s),'eclipse');
  a.tank.adrenaline=true;assert.equal(battleTrack(s),undefined);
  s.phase='over';assert.equal(battleTrack(s),undefined);
});

test('Eclipse awards 4 per kill and 2 for the capacitor only to the finisher, then restores campaign rates',()=>{
  const {s,a,run}=setup(2),b=s.members.get(-2)!;
  run.ticks=0;
  function check(base:number,bonus:number){
    a.charge=b.charge=0;
    a.tank.modules=[];b.tank.modules=['capacitor'];
    for(const m of [a,b]){
      const e=s.createEnemy('light',{x:0,z:0});
      s.enemies.push(e);s.killEnemy(e,'roma',m.id);
    }
    assert.equal(a.charge,base);assert.equal(b.charge,base+bonus);
    assert.equal(moduleEffect('capacitor',!!s.expedition?.eclipse),'+'+bonus+' заряда за уничтожение');
  }
  check(4,2);
  s.start(false);
  check(10,3);
});

for(const size of [1,4])test('Eclipse hit and evade rewards, 67 cap and no charge during the role power, crew '+size,()=>{
  const {s,run}=setup(size),m=s.members.get(-size)!;
  m.charge=0;
  run.ticks=0;s.obstacles=[];m.shield=0;
  m.tank.modules=['capacitor'];m.tank.x=m.tank.z=0;
  const hit=()=>{
    const e=s.createEnemy('shooter',{x:0,z:4});
    s.enemies.push(e);
    s.shoot(m.tank,'roma',1,false,'roma',0);s.updateBullets(.2);
    assert.equal(e.hp,e.maxHp-(m.tank.role==='assault'?1.3:1));
    s.killEnemy(e,'roma',m.id);
  };
  hit();assert.equal(m.charge,size===4?8:7); // 1 hit + 4 kill + 2 module, plus 15% for four roles
  assert.equal(m.tank.kit!.hundredths,size===4?5:0);
  s.inPlayer(m,()=>assert(s.activateDash({...emptyInput(),z:1})));
  s.damageTank(m.tank,10);s.damageTank(m.tank,10);
  assert.equal(m.charge,size===4?16:14);
  assert.equal(m.tank.kit!.hundredths,size===4?10:0);
  m.charge=65;hit();assert.equal(m.charge,67);
  s.inPlayer(m,()=>assert(s.activatePower()));
  assert.equal(m.powerTime,powerDuration(m.tank));hit();assert.equal(m.charge,0);
});

test('one blackout plan survives serialization, host migration and the next draw',()=>{
  const {s,run,h,assignment}=setup();
  run.ticks=FIRST_DARK*60-2;
  for(const m of s.members.values())m.shield=40;
  h.step(1);assert(!run.blackout);
  h.step(2);const plan=run.blackout!;
  assert(plan.at>FIRST_DARK&&!darkness(run));
  run.ticks=(plan.at+2)*60;
  const cp=unpack<ReturnType<HostSimulation['checkpoint']>>(pack(h.checkpoint()));
  assert(validCheckpoint(cp,assignment));
  const other=new HostSimulation();other.load({...assignment,hostEpoch:2,checkpoint:cp});
  assert.deepEqual(darkness(other.sim.expedition!.eclipse!),darkness(run));
  for(const invalid of [{duration:4},{duration:8},{whisper:1},{at:plan.at+.5},{at:0},{at:plan.at+105}]){
    const snapshot=structuredClone(h.snapshot());
    Object.assign(snapshot.state.expedition!.eclipse!.blackout!,invalid);
    assert(!validSnapshot(snapshot,assignment),JSON.stringify(invalid));
  }
  for(let i=3;i<3+60*(plan.duration+1);i++){h.step(i);other.step(i);}
  assert(!darkness(run));assert(run.blackout!.at>plan.at);
  assert.deepEqual(run.blackout,other.sim.expedition!.eclipse!.blackout);
  assert(validSnapshot(other.snapshot(),other.context));
});
