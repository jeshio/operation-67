import test from 'node:test';
import assert from 'node:assert/strict';
import { ChaseAwareness, soundPan } from '../src/chase-awareness';
import { Simulation, type GameEvent } from '../src/simulation';
import { SectorSimulation } from '../src/sector-simulation';
import { RaceSimulation } from '../src/race-simulation';
import { InterceptSimulation } from '../src/intercept-simulation';
import { HostSimulation } from '../src/net/host';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { practiceBattle } from '../src/qa-eclipse-scenario';

function field(){
  const s=new Simulation();
  s.start(false);s.obstacles=[];s.drainEvents();
  Object.assign(s.player,{x:0,z:0,bodyAngle:-1});
  return s;
}
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const hit:GameEvent={type:'hit',x:0,z:0,damage:10,target:0,incomingYaw:0};

test('only close opponents on several sides lift the camera, independent of turret heading',()=>{
  const s=field(),state=new ChaseAwareness();
  s.enemies=[-1,0,1].map(x=>s.createEnemy('light',{x,z:4}));
  state.update(s,0,0);
  close(state.surrounding,0);
  s.enemies[0].x=-4;s.enemies[0].z=0;
  s.enemies[2].x=4;s.enemies[2].z=0;
  for(const yaw of [0,2,-3]){
    state.update(s,yaw,.016);
    close(state.surrounding,1);
  }
  s.enemies[1].z=11;
  state.update(s,0,.016);
  close(state.surrounding,0);
  s.enemies[1].z=4;
  s.enemies[1].hp=0;
  state.update(s,0,.016);
  close(state.surrounding,0);
});

test('only large living bosses pull back the lens, with a gradual approach outside radar range',()=>{
  const s=field(),state=new ChaseAwareness();
  const boss=s.createEnemy('drill',{x:0,z:25});
  s.enemies=[boss,s.createEnemy('saw',{x:2,z:0})];
  for(const [distance,proximity] of [[25,0],[17,.5],[12,1],[4,1]]){
    boss.z=distance;
    state.update(s,.5,.016);
    close(state.bossProximity,proximity);
    assert.equal(state.contacts.some(c=>c.id===boss.id),distance<=15);
  }
  state.reset();
  close(state.bossProximity,0);
  boss.hp=0;
  state.update(s,0,.016);
  close(state.bossProximity,0);
});

test('a round from the right keeps its bearing when its shooter dies and the turret turns',()=>{
  const s=field(),state=new ChaseAwareness(),e=s.createEnemy('shooter',{x:6,z:0});
  s.shoot(e,'enemy',8,false,'shooter',-Math.PI/2);
  for(let i=0;i<60&&s.bullets.length;i++)s.updateBullets(1/60);
  state.handle(s.drainEvents(),s);
  state.update(s,Math.PI,.01);
  assert.equal(state.impacts.length,1);
  const contact=state.strikes[0].event.impacts?.[0];
  assert(contact&&contact.x>0&&contact.x<1);
  close(contact.z,0);
  assert.equal(state.strikes[0].damage,8);
  close(state.yaw!-state.impacts[0].bearing,Math.PI/2);
  state.update(s,Math.PI/2,.33);
  close(state.yaw!-state.impacts[0].bearing,0);
  state.update(s,0,.6);
  assert.equal(state.impacts.length,0);
  assert.equal(state.strikes.length,0);
});

test('piercing rounds keep distinct contact points on the near face of each hull',()=>{
  const s=field(),state=new ChaseAwareness();
  s.player.modules=['pierce'];
  s.enemies=[5,9].map(z=>s.createEnemy('shooter',{x:0,z}));
  s.shoot(s.player,'roma',20,false,'roma',0);
  for(let i=0;i<60&&s.bullets.length;i++)s.updateBullets(1/60);
  state.handle(s.drainEvents(),s);
  assert.deepEqual(state.strikes.map(s=>s.damage),[20,10]);
  for(const {event} of state.strikes){
    const at=event.impacts?.[0];
    assert(at&&at.z<event.z&&at.z>event.z-2);
    close(at.x,0);
    assert(event.y!>0);
  }
});

test('only confirmed damage produces numbers, with a single total for a double barrel',()=>{
  const s=field(),state=new ChaseAwareness();
  const ours:GameEvent={...hit,target:7,source:s.localId,owner:'roma',weapon:'roma'};
  state.handle([{...ours,type:'shield'},{...ours,target:undefined},{...ours,damage:0},{...ours,source:-2}],s);
  assert.equal(state.strikes.length,0);
  state.handle([ours,ours],s);
  assert.deepEqual(state.strikes.map(s=>s.damage),[20]);
  state.update(s,0,.2);
  state.handle([ours],s);
  assert.deepEqual(state.strikes.map(s=>s.damage),[10]);
  state.reset();
  assert.equal(state.strikes.length,0);
});

test('an incoming burst merges across ±π, separate flanks survive, unknown and blocked hits stay silent',()=>{
  const s=field(),state=new ChaseAwareness();
  state.handle([{...hit,target:-2},{...hit,type:'shield'},{...hit,damage:0},
    {...hit,incomingYaw:undefined},{...hit,source:0}],s);
  assert.equal(state.impacts.length,0);
  s.enemies=[s.createEnemy('light',{x:-4,z:0})];
  state.handle([{...hit,incomingYaw:Math.PI-.03},{...hit,incomingYaw:-Math.PI+.03},
    {...hit,incomingYaw:undefined,source:s.enemies[0].id}],s);
  assert.equal(state.impacts.length,2);
  close(state.impacts[1].bearing,-Math.PI/2);
  state.reset();
  assert.equal(state.impacts.length,0);
});

test('radar, rear warning and stereo orientation rotate with the turret independently of the hull',()=>{
  const s=field(),state=new ChaseAwareness();
  const enemy=s.createEnemy('light',{x:0,z:3});
  s.enemies=[enemy];
  for(const yaw of [Math.PI,Math.PI/2,0,-Math.PI/2]){
    state.update(s,yaw,.016);
    const dot=state.nearest!;
    close(dot.right,3*Math.sin(yaw));
    close(dot.forward,3*Math.cos(yaw));
    close(soundPan(0,3,yaw,16),dot.right/dot.distance);
    assert.equal(!!state.rear,yaw===Math.PI);
  }
  close(soundPan(1,2,undefined,16),(.76-2*.65)/16);
  state.update(s,Math.PI,.016);
  enemy.z=4.4;state.update(s,Math.PI,.016);
  assert.equal(state.rear?.id,enemy.id,'a small change in distance must not flicker');
  s.obstacles=[{x:0,z:2,w:2,d:1,hp:1,kind:'cover',id:99}];
  state.update(s,Math.PI,.016);
  assert(!state.rear,'no close-range warning through a wall');
  enemy.z=12;state.update(s,Math.PI,.016);
  assert(!state.nearest&&state.contacts.some(c=>c.id===enemy.id));
  enemy.z=16;state.update(s,Math.PI,.016);
  assert(!state.contacts.some(c=>c.id===enemy.id));
});

test('no contacts from allies as enemies, hidden enemies or blackout',()=>{
  const {sim,run,driver}=practiceBattle('guardian','dark');
  sim.player=driver.tank;sim.localId=driver.id;
  const state=new ChaseAwareness();
  const at={x:sim.player.x,z:sim.player.z+2};
  sim.allies=[driver.tank,{...driver.tank,id:-2,...at}];
  const enemy=sim.createEnemy('light',at);
  sim.enemies=[enemy];
  state.update(sim,Math.PI,.01);
  assert.equal(state.nearest?.id,enemy.id);
  run.ticks+=5*60;
  state.update(sim,Math.PI,.01);
  assert.deepEqual(state.contacts.map(c=>c.kind),['ally']);
  assert(!state.nearest&&!state.rear);
  delete run.blackout;
  Object.assign(enemy,{shade:{vanish:1}});
  state.update(sim,Math.PI,.01);
  assert(!state.nearest&&!state.rear);
});

for(const Mode of [SectorSimulation,InterceptSimulation,RaceSimulation]){
  test(Mode.name+' keeps a friendly tank off the warning and forwards the enemy projectile bearing',()=>{
    const s=new Mode(67),state=new ChaseAwareness();
    const party=[-1,-2,-3,-4].map(id=>s.addMember(id,'Игрок',0));
    s.start(false,undefined,{map:0,blue:[-1,-2]});
    const me=party[0];s.player=me.tank;s.localId=me.id;
    s.allies=party.map(m=>m.tank);
    party.forEach((m,i)=>Object.assign(m.tank,{x:0,z:i,hp:100}));
    state.update(s,Math.PI,.016);
    assert.equal(state.contacts.find(c=>c.id===-2)?.kind,'ally');
    assert.equal(state.nearest?.id,-3);
    me.shield=0;
    s.damageTank(me.tank,6,-3,'roma',{x:-1,z:0});
    close(s.drainEvents().find(e=>e.type==='hit')!.incomingYaw!,-Math.PI/2);
  });
}

test('host snapshots and checkpoints accept optional hit bearings and reject invalid directions',()=>{
  const host=new HostSimulation();
  host.load({matchId:'flank',round:1,hostEpoch:1,host:-1,nonce:'flank',checkpoint:null,
    players:[{id:-1,name:'Test',skin:0,present:true,connected:true,foreground:true}]});
  const m=host.sim.members.get(-1)!;m.shield=0;
  host.sim.damageTank(m.tank,5,42,'light',{x:0,z:-2,contact:{x:0,z:6.2},y:1});
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,host.context));
  host.step(17);
  const snap=host.snapshot(),event=snap.events.find(e=>e.type==='hit')!;
  assert.equal(event.incomingYaw,Math.PI);
  assert.deepEqual(event.impacts,[{x:0,z:6.2}]);
  assert.equal(event.y,1);
  assert(validSnapshot(snap,host.context));
  event.impacts![0].x=NaN;
  assert(!validSnapshot(snap,host.context));
  delete event.impacts;
  for(const bad of [Infinity,NaN,-4,4]){
    event.incomingYaw=bad;
    assert(!validSnapshot(snap,host.context));
  }
  delete event.incomingYaw;
  assert(validSnapshot(snap,host.context));
  cp.simulation.core.events[0].incomingYaw=9;
  assert(!validCheckpoint(cp,host.context));
});
