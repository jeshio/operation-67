import assert from 'node:assert/strict';
import test from 'node:test';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { CoopSimulation } from '../src/coop';
import { operation } from '../src/operation';
import { BASE, systems, shortcut, unlockedBase } from '../src/launch-shape';
import { systemStrike } from '../src/launch';
import { azimuth, beams, CORE, protection, ringTouches, safeGap, shieldActive, waveRadius } from '../src/citadel-shape';
import { offset } from '../src/melee-shape';
import { emptyInput } from '../src/simulation';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { battleTrack } from '../src/music';
import { vulnerability } from '../src/tactics';
import { isHeavyShell } from '../src/weapons';
import { packets, transfer } from './campaign-packets';

const step=(s:CoopSimulation,n=1)=>{for(let i=0;i<n;i++)s.updateAll(1/60,new Map());};
const current=(s:CoopSimulation)=>s.expedition!.operation!;
const tank=(s:CoopSimulation)=>s.members.get(-1)!.tank;
function squad(wave:number,n=1){
  const s=new CoopSimulation(6702,6702,8);
  for(let j=1;j<=n;j++)s.assignRole(s.addMember(-j,'Танк '+j,j-1),'assault');
  s.start(false);s.expedition!.operation=operation(wave);s.wave=wave-1;s.beginWave();
  s.spawnTimer=999;return s;
}
function deploy(s:CoopSimulation){
  Object.assign(tank(s),{x:0,z:8});
  const e=s.createEnemy('citadel',{x:0,z:0});
  s.enemies.push(e);s.remainingToSpawn=0;s.spawnIndex=1;
  return e;
}
function panel(s:CoopSimulation,i:number){
  Object.assign(tank(s),systems[i].panel);step(s,BASE.hold);
  assert.ok(unlockedBase(current(s),i));
}
test('scouting, service gate and shield demo cannot damage the systems',()=>{
  for(const wave of [61,62,63,64]){
    const s=squad(wave);
    if(wave===62)assert.equal(s.capture!.name,'Узел разведки');
    if(wave===63){
      Object.assign(tank(s),shortcut);step(s,95);
      const copy=transfer(s);step(copy);
      assert.ok(current(copy).base!.opened);
      assert.ok(!copy.obstacles.some(o=>o.id===850));packets(copy);
    }
    for(const q of systems){
      assert.ok(s.walkable(q.panel.x,q.panel.z,.65));
      assert.ok(s.lineOfSight(q.panel,q));assert.equal(systemStrike(s,q),false);
    }
    packets(s);
  }
});
test('panel hold, pause, 6 second window, partial hits, late join and starting crew size',()=>{
  for(let n=1;n<=4;n++)assert.equal(current(squad(65,n)).base!.hits,2+2*n);
  for(const role of ['assault','guardian','scout','artillery','engineer'] as const){
    let s=practiceCampaign(role,65).sim;s.spawnTimer=999;
    Object.assign(tank(s),systems[0].panel);
    step(s,95);assert.equal(current(s).objects[0].held,95);assert.equal(systemStrike(s,systems[0]),false);
    s.pause();step(s,120);assert.equal(current(s).tick,95);s.resume();
    s=transfer(s);step(s);
    assert.equal(current(s).objects[0].activeUntil,456);
    const p=tank(s);
    s.updateAll(1/60,new Map([[-1,{...emptyInput(),fire:true,aim:systems[0]}]]));
    step(s,70);
    assert.equal(current(s).objects[0].hp,3);
    Object.assign(p,{x:0,z:8});
    s.assignRole(s.addMember(-2,'Друг',1),'guardian');
    step(s,288);assert.ok(unlockedBase(current(s),0));step(s);
    assert.ok(!unlockedBase(current(s),0));assert.equal(systemStrike(s,systems[0]),false);
    s=transfer(s);panel(s,0);assert.equal(current(s).objects[0].hp,3);
  }
});
test('deadline includes the final projectile, death wins over closure, guard portals close before spawning',()=>{
  for(const lethal of [false,true]){
    const s=squad(65),op=current(s);
    s.expedition!.pressure=-2;
    step(s,BASE.limit-1-BASE.hold);panel(s,0);
    for(let i=0;i<3;i++)systemStrike(s,systems[0]);
    const p=tank(s),m=s.members.get(-1)!;
    s.shoot(p,'roma',1,false,'roma',-Math.PI/2);
    Object.assign(s.bullets[0],{x:-12,z:0});
    const guard=s.createEnemy('light',{x:0,z:13});
    s.enemies.push(guard);s.queueEnemy('light');s.portals[0].remaining=.001;
    if(lethal){
      p.hp=1;m.shield=0;
      s.shoot(guard,'enemy',1000,false,'light',0);
      Object.assign(s.bullets.at(-1)!,{x:p.x,z:p.z});
    }
    step(s);
    assert.equal(op.tick,2700);assert.equal(op.base!.down,1);
    assert.equal(op.base!.closed,lethal?0:2700);assert.equal(s.breakTime,0);
    if(lethal){assert.equal(s.phase,'dying');assert.equal(s.score,0);continue;}
    assert.equal(s.portals.length+s.remainingToSpawn,0);assert.equal(s.enemies.length,1);
    s.killEnemy(guard);step(s);assert.ok(s.breakTime);assert.equal(s.expedition!.pressure,-2);packets(s);
  }
});
test('all eight outcomes carry through the guard, vote, both exits and reset',()=>{
  for(let down=0;down<8;down++){
    let s=squad(65);
    for(const i of [2,0,1])if(down&1<<i){
      panel(s,i);
      for(let j=0;j<4;j++)assert.ok(systemStrike(s,systems[i]));
      step(s);
    }
    if(down<7)step(s,BASE.limit-current(s).tick);
    assert.equal(current(s).base!.down,down);assert.ok(s.members.get(-1)!.offer);
    assert.equal(s.score,3250);assert.equal(s.deliveries.filter(d=>d.source==='boss').length,1);
    const cargo=s.lootBatch!.id;
    assert.equal(current(s).base!.closed<BASE.limit,down===7);
    s=transfer(s);s.advanceBreak(s.breakTime);
    assert.equal(s.wave,66);assert.equal(s.remainingToSpawn,6);assert.equal(current(s).base!.down,down);
    s.remainingToSpawn=0;s.finishWave();s.advanceBreak(s.breakTime);
    assert.equal(s.wave,67);assert.equal(current(s).base!.down,down);
    assert.deepEqual(current(s).objects,current(practiceCampaign('assault',67,undefined,down).sim).objects);
    assert.equal(current(practiceCampaign('assault',65,undefined,down).sim).base!.down,0);
    const e=deploy(s),guard=s.createEnemy('light',{x:14,z:-4});
    s.enemies.push(guard);assert.equal(battleTrack(s),'citadel');
    const first=down%2?guard:e;s.killEnemy(first);step(s);
    assert.ok(!s.expedition!.won&&!s.expedition!.fork);
    if(first===e)assert.notEqual(battleTrack(s,'citadel'),'citadel');
    s.killEnemy(s.enemies[0]);step(s);
    assert.equal(battleTrack(s),'breather');assert.equal(s.breakTime,20);
    assert.ok(s.expedition!.won);assert.equal(s.state().expedition!.fork?.maps,null);assert.equal(s.lootBatch?.id,cargo);
    for(const slot of [0,1] as const){
      let copy=transfer(s);
      copy.updateAll(1/60,new Map([[-1,{...emptyInput(),tactic:{wave:67,slot,route:true}}]]));
      assert.ok(copy.breakTime>2.9&&copy.breakTime<=3);
      copy=transfer(copy);copy.advanceBreak(copy.breakTime);
      assert.ok(copy.expedition!.won);assert.ok(!copy.expedition!.operation);
      assert.equal(copy.phase,slot?'playing':'over');assert.equal(!!copy.expedition!.eclipse,!!slot);
      packets(copy);
      copy.start(false);assert.ok(!copy.expedition!.won&&!current(copy)?.base);
    }
  }
});
test('a tie or no vote returns the winning crew to base',()=>{
  for(const tie of [false,true]){
    const s=squad(67,2);s.killEnemy(deploy(s));step(s);
    if(tie){s.members.get(-1)!.vote=1;s.members.get(-2)!.vote=0;}
    s.advanceBreak(1);assert.equal(s.breakTime,tie?2:19);
    const h=transfer(s);h.advanceBreak(h.breakTime);assert.equal(h.phase,'over');assert.ok(h.expedition!.won);
  }
});

test('independent radar, side sectors, single guard batch and vulnerability across all presets',()=>{
  for(let mask=0;mask<8;mask++){
    let {sim:s,driver}=practiceCampaign('assault',67,undefined,mask);
    const e=deploy(s);driver.shield=50;step(s);
    let op=current(s);
    assert.equal(protection(op,e,{x:6,z:0}),mask&2?.8:.6);
    assert.equal(protection(op,e,{x:-6,z:0}),mask&2?.8:.6);
    assert.equal(protection(op,e,{x:0,z:6}),1);
    const a=op.attack!;
    assert.equal(a.kind,'cross');assert.equal(a.fire-a.lock,84);
    step(s,a.end-op.tick);
    assert.equal(shieldActive(op),false);assert.equal(vulnerability(e),1.5);
    step(s,98);assert.equal(e.state,'recover');step(s);
    assert.equal(vulnerability(e),1);assert.equal(s.hazards.length,mask&1?1:2);
    for(const h of s.hazards)assert.equal(h.artillery?.duration,mask&1?2.2:1.5);
    e.hp=e.maxHp*2/3;step(s);
    assert.equal(op.pending,2);assert.equal(op.changingUntil,undefined);
    s=transfer(s);op=current(s);step(s,op.next-op.tick);assert.ok(op.changingUntil);
    assert.equal(s.hazards.length,0);
    step(s,96);
    const turn=op.attack!;
    assert.equal(turn.kind,'turn');assert.equal(turn.fire-turn.lock,90);
    assert.equal(turn.end-turn.fire,150);assert.ok(shieldActive(op));
    step(s,119);assert.ok(shieldActive(op));step(s);assert.equal(shieldActive(op),!(mask&2));
    assert.ok(Math.abs(Math.abs(turn.sweep)-Math.PI/2)<1e-6);
    const before=azimuth(turn,op.tick);s=transfer(s);op=current(s);
    assert.equal(op.fort!.angle,before);step(s,turn.recover-op.tick);
    assert.equal(op.fort!.guards,mask&4?1:2);
    assert.deepEqual(s.portals.map(q=>q.kind),mask&4?['light']:['light','shooter']);
    assert.equal(s.hazards.length,0);s=transfer(s);op=current(s);
    s.enemies[0].hp=s.enemies[0].maxHp/3;
    step(s,op.next-op.tick+96);
    assert.equal(op.phase,3);assert.equal(op.attack!.kind,'ring');
    assert.equal(op.attack!.fire-op.attack!.lock,96);assert.equal(shieldActive(op),false);
    assert.equal(s.enemies.length+s.portals.length,mask&4?2:3);
    packets(s);
  }
});
test('sequential heavy shells leave all four aligned barrels once across a migration',()=>{
  let s=squad(67);deploy(s);s.members.get(-1)!.shield=30;
  step(s,217);step(s,current(s).next-current(s).tick);
  const a=current(s).attack!;assert.equal(a.kind,'salvo');
  s.drainEvents();
  for(let i=0;i<4;i++){
    step(s,a.fire+i*CORE.step-current(s).tick);
    const events=s.drainEvents().filter(q=>q.type==='shot'&&isHeavyShell(q));
    assert.equal(events.length,1);
    const tip=beams(s,a,current(s).tick)[i].tip;
    const muzzle=events[0].muzzles![0];
    assert.equal(muzzle.x,tip.x);assert.equal(muzzle.z,tip.z);assert.equal(muzzle.y,tip.y);
    if(i===1)s=transfer(s);
  }
  step(s,a.end-current(s).tick);assert.equal(s.enemies[0].state,'recover');
});
test('ring front only hurts on its edge and has a passable opening on the tight orbit',()=>{
  const s=squad(67),e=deploy(s),op=current(s);
  op.phase=3;e.hp=e.maxHp*.25;step(s,21);
  const a=op.attack!;
  for(let j=0;j<120;j++){
    const p=offset(e,j*Math.PI/60,6);
    assert.ok(s.walkable(p.x,p.z,.7));
  }
  const t=a.fire+8,d=waveRadius(a,t);
  assert.ok(safeGap(a,offset(e,a.angle,4.8),1.05));
  assert.ok(!ringTouches(a,t,offset(e,a.angle,d)));
  assert.ok(ringTouches(a,t,offset(e,a.angle+Math.PI,d)));
  assert.ok(!ringTouches(a,t+12,offset(e,a.angle+Math.PI,d)));
  const frozen=a.angle;Object.assign(tank(s),offset(e,frozen,6));s.members.get(-1)!.shield=0;
  step(s,t-op.tick);const moved=transfer(s);
  step(moved,a.recover-t);
  assert.equal(tank(moved).hp,100);assert.ok(!tank(moved).knockback);
});
test('reject stale rounds, invented effects, wrong launch layout, shield timers and attack pattern',()=>{
  for(const wave of [65,67]){
    const s=squad(wave);
    if(wave===65)panel(s,1);else{deploy(s);step(s,24);}
    const {snap,cp,context}=packets(s);
    for(const edit of [
      (o:any)=>o.base.round++,(o:any)=>o.base.down=8,(o:any)=>o.base.down=2,
      (o:any)=>o.objects[0].x++,(o:any)=>o.objects[0].held=96,(o:any)=>o.objects[0].activeUntil=o.tick+361,
      (o:any)=>o.base.closed=1,(o:any)=>o.base.hits=1,
      ...(wave===67?[(o:any)=>o.fort.angle+=1,(o:any)=>o.fort.guards=3,(o:any)=>o.attack.kind='turn'] : []),
    ]){
      const a=structuredClone(snap),b=structuredClone(cp);
      edit(a.state.expedition!.operation);edit(b.simulation.core.expedition!.operation);
      assert.equal(validSnapshot(a,context),false);assert.equal(validCheckpoint(b,context),false);
    }
  }
});

test('a slowed guardian can outrun the sweep at the inner radius without a dash',()=>{
  const {sim:s,driver}=practiceCampaign('guardian',67);
  const e=deploy(s),op=current(s),p=driver.tank;
  p.z=5.45;e.hp=e.maxHp*.5;op.phase=2;driver.shield=0;driver.powerTime=6;
  step(s,20);const a=op.attack!;
  const input=emptyInput();
  while(op.tick<a.end){
    const theta=Math.atan2(p.x,p.z);
    const margin=theta-azimuth(a,op.tick);
    input.x=margin<.68?Math.cos(theta):0;input.z=margin<.68?-Math.sin(theta):0;
    s.updateAll(1/60,new Map([[driver.id,input]]));
  }
  assert.ok(Math.atan2(p.x,p.z)>Math.PI/2);assert.deepEqual(a.hit,[]);
  assert.equal(driver.dashCooldown,0);
});
test('a lethal hit cancels pending stages and never starts another attack',()=>{
  const s=squad(67),e=deploy(s),op=current(s);
  step(s,25);
  s.hurtEnemy(e,e.hp+1,{x:0,z:6},'roma',-1,'roma',false);
  step(s);assert.ok(s.expedition!.won);assert.ok(!op.attack&&!op.changingUntil);
  assert.equal(op.fort!.guards,0);assert.equal(s.hazards.length,0);
  assert.equal(s.drainEvents().filter(q=>q.type==='phase').length,0);
});

test('a healthy radar reserves both missile circles before the first main signal',()=>{
  const s=squad(67),e=deploy(s),op=current(s);
  const add=()=>s.addHazard({...e,id:999},tank(s),1,12,1);
  for(let i=0;i<35;i++)add();
  step(s);assert.equal(e.attack,0);assert.equal(op.fort!.series,0);
  s.hazards.pop();step(s);assert.ok(op.attack);
  assert.equal(add(),undefined);
  step(s,op.attack.recover-op.tick);
  assert.equal(s.hazards.filter(h=>h.artillery).length,2);
});
