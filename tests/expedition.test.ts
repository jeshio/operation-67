import { enter, clearFixture } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaIds, arenaObstacles, arenaId, DISTRICTS, PAD_RADIUS, type ArenaId } from '../src/arenas';
import { evolution, patternName, windup } from '../src/boss-patterns';
import { CONFIG, FINALE, POINTS } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { result, voting, voterStatus, type Elite } from '../src/expedition';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { infect } from '../src/eclipse';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { validInput, type HostAssignment } from '../src/protocol';
import { emptyInput } from '../src/simulation';
import { vulnerability } from '../src/tactics';
import { planWave } from '../src/waves';

const dt=1/60;
function crew(n=4){
  const assignment:HostAssignment={matchId:'districts',round:1,host:-1,hostEpoch:1,checkpoint:null,nonce:'n',battleMode:'coop',
    players:Array.from({length:n},(_,i)=>({id:-i-1,name:'P'+i,skin:i,role:'engineer',present:true,foreground:true,connected:true}))};
  const host=new HostSimulation();host.load(assignment);
  return {assignment,host,s:host.sim,players:[...host.sim.members.values()]};
}
function game(id:ArenaId=0){
  const s=new CoopSimulation(47,47,id),a=s.addMember(-1,'Driver',1);
  s.start();s.spawnTimer=999;
  return {s,a};
}
const vote=(wave:number,slot:0|1)=>({...emptyInput(),tactic:{wave,slot,route:true as const}});

test('all nine districts have accessible objectives, pads and paths for large enemies',()=>{
  assert.equal(arenaIds.length,9);
  for(const id of arenaIds){
    const {s,a}=game(id);
    assert.equal(arenaId(s.obstacles),id);
    assert(s.walkable(a.tank.x,a.tank.z,CONFIG.player.radius));
    const {x,z}=DISTRICTS[id];
    for(const n of [-1,1])assert(s.walkable(x*n,z*n,PAD_RADIUS),'pad '+id);
    for(const site of POINTS){
      assert(s.walkable(site.x,site.z,2.6),'site '+id);
      for(const entry of [{x:-17,z:0},{x:17,z:0},{x:0,z:-13},{x:0,z:13}]){
        const p=s.findPath(entry,site,1.3).at(-1);
        assert(p&&Math.hypot(p.x-site.x,p.z-site.z)<2,'district '+id+' / '+site.name);
      }
    }
  }
});

test('host migration during skill selection preserves choices and unclaimed loot on the fixed route',()=>{
  const {s,host,assignment,players}=crew(),[a,b,c,d]=players;
  a.tank.modules=['cannon'];a.tank.hp=57;a.charge=34;
  enter(s,5);s.dropBossLoot({x:0,z:-5},'drill');s.finishWave();
  assert.equal(s.expedition!.fork,undefined);
  assert(!validInput(vote(5,1)));
  const input={...emptyInput(),tactic:{wave:5,slot:1 as const,talent:true as const}};
  const frame={...host.context,playerId:d.id,seq:1,controlEpoch:0,input};
  const batch={...host.context,kind:'input' as const,frames:[frame]};
  assert(!host.accept(batch,a.id,0));assert(!host.accept({...batch,round:2},d.id,0));
  assert(host.accept(batch,d.id,0));host.step(1);assert.equal(d.nextTalent,1);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const next=new HostSimulation();next.load({...assignment,host:-2,hostEpoch:2,checkpoint:cp});
  assert.deepEqual(next.sim.expedition,s.expedition);
  assert.equal(next.sim.breakTime,s.breakTime);
  for(const sim of [s,next.sim]){
    sim.breakTime=dt;sim.updateAll(dt,new Map());
    const driver=sim.members.get(-1)!;
    assert.equal(sim.wave,6);assert.equal(sim.expedition!.arena,1);
    assert.deepEqual(sim.obstacles,arenaObstacles(1));
    assert.equal(driver.tank.controlEpoch,1);assert.equal(driver.tank.hp,57);assert.equal(driver.charge,34);
    assert.deepEqual(driver.tank.modules,['cannon']);assert.equal(driver.vote,undefined);
    assert(sim.pickups.length>0&&sim.pickups.every(p=>p.kind==='module'&&!p.flight&&sim.walkable(p.x,p.z,.4)));
    for(const m of sim.members.values())assert(sim.walkable(m.tank.x,m.tank.z,.64));
  }
  assert.deepEqual(s.state(),next.sim.state());assert(validSnapshot(next.snapshot(),next.context));
});

test('voter badges match the tally when drivers switch tabs, reconnect or leave',()=>{
  const {s,players}=crew(),[a,b,c,d]=players;
  s.wave=FINALE;s.finishWave();
  const fork=s.expedition!.fork!;
  a.vote=0;b.vote=1;c.vote=1;c.away=true;d.connected=false;
  assert.deepEqual(players.map(voterStatus),['voted','voted','away','offline']);
  assert.deepEqual(result(fork,players).counts,[1,1]);
  assert.equal(result(fork,players).eligible,2);
  b.away=true;c.away=false;d.connected=true;
  assert.deepEqual(players.map(voterStatus),['voted','away','voted','waiting']);
  assert.deepEqual(result(fork,players).counts,[1,1]);
  assert.equal(result(fork,players).eligible,3);
  assert(!result(fork,players).allVoted);
  d.present=false;
  assert.equal(voterStatus(d),undefined);
  assert(result(fork,players).allVoted);
});

test('all 67 waves follow the same route across rooms and rematches, moving only at district boundaries',()=>{
  const {assignment}=crew();
  for(const [matchId,round] of [['one',1],['two',1],['two',2]] as const){
    const host=new HostSimulation();host.load({...assignment,matchId,round});
    const s=host.sim;
    const stops=new Map([[1,0],[6,1],[11,2],[16,6],[21,5],[31,3],[41,4],[51,7],[61,8]]);
    let arena=0;
    for(let wave=1;wave<=67;wave++){
      arena=stops.get(wave)??arena;
      assert.equal(s.wave,wave);
      assert.equal(s.expedition!.arena,arena);
      assert.equal(arenaId(s.obstacles),arena);
      const world=s.life;
      clearFixture(s);
      if(wave===FINALE){assert.equal(s.expedition!.fork?.maps,null);break;}
      assert.equal(s.expedition!.fork,undefined);
      assert(!validInput(vote(wave,0)));
      s.advanceBreak(s.breakTime);
      assert.equal(s.life!==world,stops.has(wave+1));
    }
  }
});

test('readiness ignores disconnected, absent and background players but requires an active voter',()=>{
  const {s,players:[a,b,c,d]}=crew();
  s.wave=FINALE;s.finishWave();
  b.connected=false;c.present=false;d.away=true;a.away=true;
  s.advanceBreak(1);assert.equal(s.breakTime,19);
  a.away=false;
  s.updateAll(dt,new Map([[a.id,vote(FINALE,0)]]));
  assert.equal(s.breakTime,3-dt);
  d.away=false;
  assert(!result(s.expedition!.fork!,s.members.values()).allVoted);
  s.advanceBreak(1);
  s.updateAll(dt,new Map([[d.id,vote(FINALE,1)]]));
  assert(Math.abs(s.breakTime-(2-2*dt))<1e-8);
});

test('solo final vote shortens the wait, while late votes never extend it and a tie still returns to base',()=>{
  const {s,players:[a]}=crew(1);
  s.wave=FINALE;s.finishWave();
  s.updateAll(dt,new Map([[a.id,vote(FINALE,1)]]));
  assert.equal(s.breakTime,3-dt);
  s.advanceBreak(s.breakTime);assert(s.expedition!.eclipse);
  const {s:two,players:[b,c]}=crew(2);
  two.wave=FINALE;two.finishWave();two.advanceBreak(19);
  two.updateAll(dt,new Map([[b.id,vote(FINALE,0)],[c.id,vote(FINALE,1)]]));
  assert.equal(two.breakTime,1-dt);
  two.advanceBreak(two.breakTime);
  assert.equal(two.phase,'over');assert(!two.expedition!.eclipse);
});

test('prediction shares read-only scenery but isolates a ram during live input and replay',()=>{
  const {s,host,players:[driver,ally]}=crew(3);
  Object.assign(driver.tank,{x:0,z:0,modules:['ram'],cooldown:0});
  Object.assign(ally.tank,{x:.4,z:1});
  s.obstacles=[];
  s.enemies=[s.createEnemy('shooter',{x:0,z:1.5})];
  const state=host.snapshot().state,before=structuredClone(state);
  const local=new ClientPrediction();
  const frame={...host.context,playerId:driver.id,controlEpoch:driver.tank.controlEpoch!,seq:1,
    input:{...emptyInput(),z:1,fire:true,aim:{x:0,z:5}}};
  local.reconcile(state,driver.id,0,0);
  local.step(frame,17);
  const world=(local as any).sim as CoopSimulation;
  assert.equal(world.enemies,state.enemies);
  assert.equal(world.obstacles,state.obstacles);
  assert.notEqual(local.member!.tank,state.players[0].tank);
  assert.deepEqual(state,before);
  local.step({...frame,seq:2,input:{...frame.input,dash:true}},34);
  assert.notEqual(world.enemies,state.enemies);
  assert(world.enemies[0].hp<state.enemies[0].hp);
  assert(world.members.get(ally.id)!.tank.knockback);
  const predicted=structuredClone(local.member);
  local.reconcile(state,driver.id,0,40);
  assert.deepEqual(local.member,predicted);
  assert.deepEqual(state,before);
});

test('port transition, remote driving, and Eclipse checkpoints share the same quays and open water',()=>{
  const {s,host,assignment,players}=crew(),[driver]=players;
  s.wave=20;s.finishWave();
  s.advanceBreak(s.breakTime);
  assert.equal(s.expedition!.arena,5);
  const local=new ClientPrediction();
  for(const [x,z] of [[22,0],[15,12]]){
    Object.assign(driver.tank,{x,z});
    local.reconcile(s.state(),driver.id,0,0);
    const input={...emptyInput(),x:1};
    for(let i=1;i<=24;i++){
      local.step({...host.context,playerId:driver.id,controlEpoch:driver.tank.controlEpoch!,seq:i,input},i*1000/60);
      s.inPlayer(driver,()=>s.updateControlled(dt,input));
    }
    assert.equal(local.member!.tank.x,driver.tank.x);
    if(z===0)assert(driver.tank.x>22);
    else assert(driver.tank.x<=16-CONFIG.player.radius);
    local.reset();
  }
  s.wave=FINALE;s.finishWave();
  for(const p of players)p.vote=1;
  s.advanceBreak(s.breakTime);
  assert.equal(s.expedition!.arena,5);
  const phantom=s.createEnemy('light',{x:3,z:-2});
  infect(s,phantom,'phantom');s.enemies.push(phantom);
  Object.assign(phantom.shade!,{vanish:1,destination:{x:24,z:0}});
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,assignment));assert(validSnapshot(host.snapshot(),host.context));
  const next=new HostSimulation();next.load({...assignment,host:-2,hostEpoch:2,checkpoint:cp});
  assert(next.sim.walkable(24,0,.7));assert(!next.sim.walkable(18,12,.7));
  for(const x of [18,33]){
    phantom.shade!.destination={x,z:12};
    assert(!validCheckpoint(host.checkpoint(),assignment));
    assert(!validSnapshot(host.snapshot(),host.context));
  }
});

test('skills lead directly into five seconds for tactics, stale map votes are ignored',()=>{
  const {s,players:[a,b]}=crew(2);
  assert(!validInput(vote(4,1)));assert(!validInput(vote(5,2 as 1)));
  assert(!validInput({...vote(5,1),tactic:{wave:5,slot:1,talent:true,route:true}}));
  s.wave=10;s.finishWave();
  assert.equal(s.breakTime,20);
  assert(!voting(10,15));assert(!voting(5,5));assert(voting(FINALE,20));
  const picked=a.offer![1],destination=2;
  s.updateAll(dt,new Map([[a.id,{...emptyInput(),tactic:{wave:10,slot:1,talent:true}}]]));
  s.breakTime=5+dt/2;s.updateAll(dt,new Map([[a.id,vote(10,1)]]));
  assert.equal(s.expedition!.fork,undefined);
  a.away=true;
  s.updateAll(dt,new Map([[a.id,vote(10,0)],[b.id,{...emptyInput(),tactic:{wave:10,slot:1}}]]));
  s.beginWave();assert.equal(s.expedition!.arena,destination);
  assert.deepEqual(a.tank.talents,[picked]);assert.equal(b.tank.tactic,'mobility');
  assert.deepEqual(planWave(45,0).bosses,planWave(45,1).bosses);
  assert.notDeepEqual(planWave(45,0).roster,planWave(45,1).roster);
  assert.notEqual(planWave(22,0).captureIndex,planWave(22,1).captureIndex);
});

test('invalid route, mode, pressure, vote, elite and round are rejected on the wire',()=>{
  const {host,s,assignment}=crew();
  enter(s,5);s.finishWave();s.breakTime=10;
  const snapshot=host.snapshot();assert(validSnapshot(snapshot,assignment));
  assert(!validSnapshot(snapshot,{...assignment,battleMode:'race'}));
  assert(!validSnapshot(snapshot,{...assignment,round:2}));
  for(const change of [{arena:11},{pressure:4},{recent:[]},{won:true},{fork:{wave:5,tie:0,maps:[3,3]}},{fork:{wave:10,tie:0,maps:[3,4]}}]){
    const cp=host.checkpoint();Object.assign(cp.simulation.core.expedition!,change);
    assert(!validCheckpoint(cp,assignment));
  }
  snapshot.state.players[0].vote=2 as 1;assert(!validSnapshot(snapshot,assignment));
  s.beginWave();s.enemies.push(s.createEnemy('light',{x:0,z:0}));
  s.enemies[0].elite='toString' as Elite;assert(!validSnapshot(host.snapshot(),assignment));
});

test('pressure reacts in both directions, scales by crew, and leaves room for elite counterplay',()=>{
  const {s,players}=crew();
  for(let i=3;i<=9;i++){s.wave=i;s.finishWave();s.beginWave();}
  assert.equal(s.expedition!.pressure,3);
  const fast=s.pacing().spawnInterval;
  assert(s.countFor(4)>s.countFor(2)&&s.countFor(2)>s.countFor(1));
  assert.equal(s.pacing().maxActive,12);
  for(const m of players)m.tank.hp=10;
  for(let i=0;i<6;i++){s.finishWave();s.beginWave();}
  assert.equal(s.expedition!.pressure,-2);assert(s.pacing().spawnInterval>fast);
  const elite=new Set<Elite>();
  for(let i=0;i<500;i++){
    const e=s.createEnemy('light',{x:0,z:0});
    if(!e.elite)continue;
    elite.add(e.elite);
    if(e.elite==='plated')assert(e.hp>CONFIG.enemy.light.hp*s.scale()*s.multiplier('light'));
    if(e.elite==='unstable'&&!s.hazards.length){s.enemies.push(e);s.killEnemy(e);assert(s.hazards[0].delay>=1);}
  }
  assert.equal(elite.size,3);assert.equal(s.createEnemy('drill',{x:2,z:0}).elite,undefined);
});

test('lone Engineer drone repairs and rescues once per map, Ghost repairs only a lone scout',()=>{
  const {host,s,assignment,players:[a]}=crew(1);
  a.shield=0;s.spawnTimer=999;s.damageTank(a.tank,30);
  for(let i=0;i<179;i++)s.updateAll(dt,new Map());
  assert.equal(a.tank.hp,60);
  for(let i=0;i<62;i++)s.updateAll(dt,new Map());
  assert(a.tank.hp>=62);assert((a.repairingUntil??0)>s.elapsed);
  s.damageTank(a.tank,999);assert.equal(a.tank.hp,35);assert(a.droneUsed);assert.equal(s.expedition!.downs,1);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const copy=new CoopSimulation();copy.importCheckpoint(cp.simulation);const driver=copy.members.get(a.id)!;
  driver.shield=0;copy.damageTank(driver.tank,999);assert.equal(driver.tank.hp,0);
  s.wave=5;s.finishWave();s.beginWave();assert.equal(a.droneUsed,undefined);
  const {s:multi,players:[m]}=crew(4);m.shield=0;multi.damageTank(m.tank,999);assert.equal(m.tank.hp,0);
  const solo=game();solo.s.assignRole(solo.a,'scout');solo.a.tank.hp=40;solo.a.charge=67;
  solo.s.inPlayer(solo.a,()=>solo.s.activatePower());assert.equal(solo.a.tank.hp,60);
});

test('solo Bastion restores a dash with Canopy, and a second player switches back to the dome',()=>{
  const {s,a}=game();s.assignRole(a,'guardian');a.tank.talents=['canopy'];a.dashCooldown=3;a.charge=67;
  s.inPlayer(a,()=>s.activatePower());assert.equal(a.dashCooldown,0);
  s.addMember(-2,'B',2);a.powerTime=0;a.dashCooldown=3;a.charge=67;
  s.inPlayer(a,()=>s.activatePower());assert.equal(a.dashCooldown,3);assert(!s.soloCrew);
});

test('all nine bonuses apply inside the marked pad only during combat',()=>{
  for(const id of arenaIds){
    const {s,a}=game(id),t=a.tank;
    const {x,z}=DISTRICTS[id];
    t.x=x;t.z=z;t.hp=50;a.shield=0;a.dashCooldown=3;
    assert.equal(s.districtBonus(t),id);
    s.elapsed=.5;
    s.inPlayer(a,()=>s.updateControlled(dt,{...emptyInput(),x:1,fire:true,aim:{x,z:z-5}}));
    if(id===0)assert(t.x-x>7*dt);
    if(id===1)assert(t.cooldown<.3);
    if(id===2||id===6){
      const e=s.createEnemy('light',{x:0,z:0});s.enemies.push(e);s.killEnemy(e,'roma',a.id);
      if(id===2)assert.equal(a.charge,15);else assert.equal(t.hp,56);
    }
    if(id===3)assert.equal(s.bullets[0].damage,31.25);
    if(id===4)assert(t.hp>50);
    if(id===5)assert(Math.abs(a.dashCooldown-(3-2*dt))<1e-8);
    if(id===7){s.damageTank(t,20);assert.equal(t.hp,35);}
    if(id===8)assert.equal(a.charge,1);
    s.breakTime=1;assert.equal(s.districtBonus(t),undefined);
    t.x=t.z=s.breakTime=0;assert.equal(s.districtBonus(t),undefined);
  }
});

test('six returning bosses telegraph additional attacks and the Citadel has three distinct phases',()=>{
  const {s}=game();s.obstacles=[];
  for(const kind of ['drill','hail','factory','saw','squall','barrier'] as const){
    const boss=s.createEnemy(kind,{x:1,z:0});boss.attack=1;s.hazards=[];
    s.wave=1;windup(s,boss,20);assert.equal(s.hazards.length,0);
    s.wave=16;windup(s,boss,20);assert(s.hazards.length>0);assert(patternName(s.wave,boss));
    s.wave=31;assert.equal(evolution(s.wave,boss),3);
  }
  s.wave=66;s.beginWave();assert.equal(s.remainingToSpawn,1);assert.equal(s.capture,null);
  for(const [i,ratio] of [1,.6,.3].entries()){
    const boss=s.createEnemy('citadel',{x:0,z:-5});boss.hp*=ratio;boss.cooldown=0;
    s.hazards=[];s.bullets=[];s.portals=[];
    s.updateEnemy(boss,dt);assert.equal(evolution(67,boss),i+1);
    assert(s.hazards.length&&s.hazards.every(h=>h.delay>=1.2));
    s.updateEnemy(boss,1.4);assert.equal(vulnerability(boss),1.5);
    assert.equal(s.bullets.length,i===2?14:8);assert.equal(s.portals.length,i);
  }
});

test('the 67th wave gives a win, ends by default or enters Eclipse and resets on replay',()=>{
  for(const more of [false,true]){
    const {s,host,assignment,players:[a]}=crew(1);
    s.wave=66;s.beginWave();assert(s.queueEnemy());
    assert.equal(s.portals[0].kind,'citadel');
    const portal=s.portals.pop()!,boss=s.createEnemy(portal.kind,portal,portal.id);
    s.enemies=[boss];assert(validSnapshot(host.snapshot(),assignment));
    s.killEnemy(boss,'roma',a.id);s.updateAll(dt,new Map());
    assert.equal(s.wave,FINALE);assert.equal(s.breakTime,20);assert(s.expedition!.won);
    assert(validCheckpoint(host.checkpoint(),assignment));
    if(more)s.updateAll(dt,new Map([[a.id,vote(67,1)]]));
    s.advanceBreak(s.breakTime);assert.equal(!!s.expedition!.eclipse,more);assert.equal(s.phase,more?'playing':'over');
    assert.equal(s.wave,more?68:67);assert(s.expedition!.won);
    assert(validSnapshot(host.snapshot(),assignment));
    s.start();assert.equal(s.wave,1);assert(!s.expedition!.won);assert.equal(s.expedition!.recent.length,1);
  }
});
