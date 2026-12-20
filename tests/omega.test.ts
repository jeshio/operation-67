import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoopSimulation } from '../src/coop';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput } from '../src/simulation';
import { CONFIG } from '../src/config';
import { launchField, onField } from '../src/arenas';
import { plinthId } from '../src/launch-table';
import { ORBIT } from '../src/orbit';
import { connector, PAIR, pairDuration, pairWalls, sucking, type PairMove } from '../src/omega-shape';
import { at, bearing, mix } from '../src/walker-shape';
import { enemyHitTime } from '../src/tank-shape';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const game=()=>practiceCampaign('assault',67,undefined,0,'pair').sim;
const op=(s:CoopSimulation)=>s.expedition!.operation!;
const bar=(s:CoopSimulation)=>op(s).siege!.omega!;
const pair=(s:CoopSimulation)=>bar(s).pair!;
const driver=(s:CoopSimulation)=>s.members.get(-1)!;
function run(s:CoopSimulation,ticks:number){
  for(let i=0;i<ticks;i++){
    s.updateAll(1/60,new Map());
    s.drainEvents();
    assert.equal(s.phase,'playing');
  }
}
function reach(s:CoopSimulation,move:PairMove,age:number){
  for(const m of s.members.values())m.shield=120;
  for(let i=0;i<1900&&pair(s).move!==move;i++)run(s,1);
  assert.equal(pair(s).move,move);
  run(s,age);
  assert.equal(op(s).tick-pair(s).since,age);
}
function hit(s:CoopSimulation,i:number,p=s.enemies[i],amount=1e6){
  s.hurtEnemy(s.enemies[i],amount,p,'roma',-1,'roma',true);
}
for(const n of [1,2])test('Ω preserves the crew, two hulls and actual damage on a host change, crew '+n,()=>{
  let s=practiceCampaign('assault',67,undefined,7,'orbit',n).sim;
  const hp=s.enemies[0].maxHp;
  run(s,ORBIT.ready);
  assert.equal(s.targetPlayers().length,n);
  s=transfer(s);
  run(s,1);
  assert.equal(s.enemies.length,2);
  assert.ok(s.obstacles.every(o=>o.id<plinthId));
  assert.equal(bar(s).maxHp,Math.round(hp*1.4));
  assert.equal(bar(s).hp,s.enemies[0].hp+s.enemies[1].hp);
  hit(s,0);
  assert.equal(bar(s).hp,bar(s).maxHp);
  run(s,pairDuration.deploy);
  hit(s,1,s.enemies[1],80);
  assert.equal(bar(s).hp,bar(s).maxHp-80);
  const before=s.enemies.map(({hp,maxHp,id})=>({hp,maxHp,id}));
  for(const m of s.members.values())s.addMember(m.id,m.name,m.skin);
  s.assignRole(s.addMember(-3,'Пилот 3',2),'scout');
  s=transfer(s);
  assert.deepEqual(s.enemies.map(({hp,maxHp,id})=>({hp,maxHp,id})),before);
  assert.equal(bar(s).crew,n);
});

test('Ω hover routes clear corners, survive host changes and retain their attack clock',()=>{
  let s=game();
  for(const [x,z] of [[0,19],[31,21],[-34,-14],[-9,26]]){
    Object.assign(driver(s).tank,{x,z});
    driver(s).shield=90;
    const seen=new Set<PairMove>();
    for(let i=0;i<2100;i++){
      run(s,1);
      for(const e of s.enemies)assert.ok(onField(launchField,e.x,e.z,PAIR.radius));
      seen.add(pair(s).move);
      if(i%149===0)s=transfer(s);
    }
    for(const name of ['chase','slam','link','scissors','transfer','vise'] as const)assert.ok(seen.has(name),name);
  }
});

test('Ω Alpha boosts for 0.6 s then holds range; Beta cannot snap away even when crowded',()=>{
  const s=game(),p=driver(s).tank,[a,b]=s.enemies;
  Object.assign(p,{x:0,z:0});
  run(s,pairDuration.deploy-1);
  Object.assign(a,{x:-23.5,z:0});
  Object.assign(b,{x:-25,z:0});
  for(let i=0;i<74;i++){
    const ax=a.x,bx=b.x,bz=b.z;
    run(s,1);
    assert.ok(Math.hypot(b.x-bx,b.z-bz)*60<=6.5+1e-6);
    if(i<58)assert.ok(Math.abs((a.x-ax)*60-(i<36?13:5.5))<1e-6);
  }
  assert.ok(Math.abs(Math.hypot(a.x-p.x,a.z-p.z)-13.5)<1e-6);
});

for(const [move,index,shot] of [['chase',0,149],['chase',1,227],['slam',1,38]] as const)
test('Ω plasma locks for 33 ticks even on host change, '+move+' gun '+index,()=>{
  let s=practiceCampaign('assault',67,undefined,0,'orbit',2).sim;
  run(s,ORBIT.ready+1);
  reach(s,move,shot-33);
  const {id,angle,state}=s.enemies[index];
  assert.equal(state,'windup');
  s=transfer(s);
  for(const t of s.targetPlayers())Object.assign(t,{x:22,z:-10});
  for(let i=1;i<=33;i++){
    s.updateAll(1/60,new Map());
    assert.equal(s.enemies[index].angle,angle);
    const volley=s.drainEvents().filter(e=>e.type==='shot'&&e.source===id).flatMap(e=>e.muzzles??[]);
    assert.equal(volley.length,i<33?0:2);
    for(const m of volley){
      assert.ok(Math.abs(Math.hypot(m.vx,m.vz)-22)<1e-6);
      const yaw=angle+(m.barrel?-.045:.045);
      assert.ok(Math.abs(m.vx-22*Math.sin(yaw))+Math.abs(m.vz-22*Math.cos(yaw))<1e-6);
    }
  }
});

test('Ω releases the crew before locking two volleys 1.3 s apart and braking for 0.65 s after each',()=>{
  let s=practiceCampaign('assault',67,undefined,0,'orbit',2).sim;
  run(s,ORBIT.ready+1);
  reach(s,'chase',0);
  const volleys:number[]=[],locks:number[]=[];
  let stopped:{x:number;z:number}|undefined;
  for(let age=1;age<pairDuration.chase;age++){
    if([82,109,158,240].includes(age))s=transfer(s);
    s.updateAll(1/60,new Map());
    const [a,b]=s.enemies,q=pair(s);
    assert.equal(sucking(q,age),age>=36&&age<104);
    if(a.state==='windup')locks.push(age);
    assert.equal(b.state,a.state);
    const shots=s.drainEvents().filter(e=>e.weapon==='omega-plasma'&&e.type==='shot');
    if(shots.length){
      assert.deepEqual(shots.map(e=>e.source),[a.id,a.id,b.id,b.id]);
      volleys.push(age);
      stopped={x:a.x,z:a.z};
      // Move the target out of range so standing still requires actual braking.
      Object.assign(driver(s).tank,{x:a.x<0?24:-24,z:0});
    }
    if(stopped){
      const distance=Math.hypot(a.x-stopped.x,a.z-stopped.z);
      if(age-volleys.at(-1)!<=39)assert.equal(distance,0);
      else {assert.ok(distance>0);stopped=undefined;}
    }
  }
  assert.deepEqual(volleys,[149,227]);
  assert.deepEqual(locks,volleys.flatMap(shot=>Array.from({length:33},(_,i)=>shot-33+i)));
  assert.equal(pairDuration.chase-1-volleys[1],39);
});

test('Ω a sideways turn after launch dodges the twin shot at cruising range without a dash',()=>{
  for(const dodge of [false,true]){
    const s=game(),p=driver(s).tank;
    reach(s,'chase',104);
    Object.assign(p,{x:0,z:0});
    Object.assign(s.enemies[0],{x:0,z:-13.5,angle:0,bodyAngle:0});
    op(s).siege!.tracks=[];
    run(s,45);
    assert.equal(s.bullets.filter(b=>b.weapon==='omega-plasma').length,2);
    driver(s).shield=0;
    const hp=p.hp;
    const input=new Map([[-1,{...emptyInput(),x:dodge?1:0}]]);
    for(let i=1;i<=30;i++){
      s.updateAll(1/60,input);
      if(i<=18||dodge)assert.equal(p.hp,hp);
    }
    if(!dodge)assert.ok(p.hp<hp);
  }
});

for(const move of ['link','transfer'] as const)test('Ω a single ordinary shot interrupts '+move+' and exposes both hulls',()=>{
  let s=game();
  reach(s,move,70);
  s=transfer(s);
  const b=s.enemies[1],node=connector(pair(s),b,true,70)!;
  const p=driver(s).tank;
  driver(s).dashCooldown=3;
  assert.ok(s.lineOfSight(p,node));
  assert.ok(enemyHitTime(p,b,b,op(s))!==undefined);
  assert.equal(s.shoot(p,'roma',10,false,'roma',bearing(p,node)),1);
  for(let i=0;i<30&&pair(s).move===move;i++)s.updateBullets(1/60);
  assert.equal(pair(s).move,'stun');
  assert.equal(driver(s).dashCooldown,0);
  const hp=bar(s).hp;
  for(const e of s.enemies)hit(s,s.enemies.indexOf(e),e,20);
  assert.equal(bar(s).hp,hp-80);
  assert.ok(bar(s).hp<bar(s).maxHp);
  s=transfer(s);
  run(s,pairDuration.stun);
  assert.notEqual(pair(s).move,'stun');
});

test('Ω a counter inside a driver step refreshes the entire living crew once, even across handover',()=>{
  let s=practiceCampaign('assault',67,undefined,0,'orbit',2).sim;
  run(s,ORBIT.ready+1);
  reach(s,'link',65);
  for(const m of s.members.values())m.dashCooldown=3;
  const a=s.enemies[0],node=connector(pair(s),a,false,65)!;
  s.inPlayer(driver(s),()=>s.hurtEnemy(a,10,node,'roma',-1,'breaker',false));
  for(const m of s.members.values())assert.equal(m.dashCooldown,0);
  s.updateAll(1/60,new Map([[-1,{...emptyInput(),x:1,dash:true}]]));
  assert.equal(driver(s).dashCooldown,4);
  s=transfer(s);
  run(s,20);
  assert.ok(driver(s).dashCooldown>3.6);
  assert.equal(s.members.get(-2)!.dashCooldown,0);
});

test('Ω scissors punish staying on the line once and reward a clean dodge',()=>{
  for(const dodge of [true,false]){
    const s=game();
    reach(s,'scissors',81);
    const q=pair(s),p=driver(s).tank;
    driver(s).shield=0;
    driver(s).dashCooldown=3;
    Object.assign(p,at(q.center,q.axis+Math.PI/2,dodge?6:0));
    run(s,38);
    assert.equal(q.move,dodge?'stun':'scissors');
    assert.equal(driver(s).dashCooldown===0,dodge);
    if(dodge)assert.equal(p.hp,p.maxHp);
    else {
      assert.ok(p.hp<p.maxHp&&p.hp>p.maxHp-60);
      assert.deepEqual(q.hit,[p.id]);
    }
    packets(s);
  }
});

test('Ω laser hits once, breaking either machine cancels the attack immediately',()=>{
  for(const i of [0,1]){
    let s=game();
    reach(s,'link',91);
    const [a,b]=s.enemies,p=driver(s).tank;
    Object.assign(p,mix(a,b,.5));
    driver(s).shield=0;
    run(s,4);
    assert.ok(p.hp<p.maxHp&&p.hp>p.maxHp-45);
    hit(s,i);
    const hp=bar(s).hp;
    assert.equal(hp,s.enemies[1-i].hp);
    assert.equal(pair(s).move,'stun');
    assert.equal(pairWalls(pair(s),op(s).tick,b).length,0);
    hit(s,i);
    assert.equal(bar(s).hp,hp);
    s=transfer(s);
    driver(s).shield=60;
    for(let j=0;j<560;j++){
      run(s,1);
      assert.ok(['stun','chase',i?'slam':'transfer'].includes(pair(s).move));
    }
    hit(s,1-i);
    assert.equal(bar(s).hp,0);
    assert.equal(pair(s).finished,op(s).tick);
    run(s,125);
    assert.equal(s.bullets.length+s.hazards.length+s.breakTime,0);
    assert.ok(!op(s).issued&&!op(s).settled&&!s.expedition!.won&&!s.expedition!.fork);
    packets(s);
  }
});

test('Ω solid vice plates stop the tank, each centre can be shot out and the ends stay open',()=>{
  const s=game();
  reach(s,'vise',52);
  const q=pair(s),b=s.enemies[1],p=driver(s).tank;
  q.axis=0;q.center={x:0,z:0};
  const drive=(x:number)=>{
    Object.assign(p,{x,z:7});
    for(let i=0;i<60;i++)s.move(p,0,.1,CONFIG.player.radius,false);
    return p.z;
  };
  assert.ok(drive(0)<10);
  assert.ok(drive(11)>12);
  const wall=pairWalls(q,op(s).tick,b).find(o=>o.id===1)!;
  const hp=bar(s).hp;
  driver(s).dashCooldown=3;
  hit(s,1,wall,PAIR.wall);
  assert.equal(driver(s).dashCooldown,0);
  assert.equal(bar(s).hp,hp);
  assert.deepEqual(q.panels,[PAIR.wall,0]);
  assert.ok(drive(0)>12);
  assert.ok(drive(6)<10);
  driver(s).dashCooldown=2;
  const second=pairWalls(q,op(s).tick,b).find(o=>o.id===0)!;
  hit(s,1,second,PAIR.wall);
  assert.equal(driver(s).dashCooldown,2);
  packets(s);
});

test('Ω Beta intercepts shots, pulls only in front and stops firing at the second driver after a loss',()=>{
  const s=practiceCampaign('assault',67,undefined,0,'orbit',2).sim;
  run(s,ORBIT.ready+1);
  reach(s,'chase',60);
  const q=pair(s),b=s.enemies[1],p=driver(s).tank,other=s.members.get(-2)!;
  const shield=pairWalls(q,op(s).tick,b)[0];
  const start=at(b,b.angle,6);
  const time=enemyHitTime(start,b,b,op(s))!;
  assert.ok(time<.34);
  hit(s,1,shield,30);
  assert.equal(q.panels[0],PAIR.guard-30);
  assert.equal(bar(s).hp,bar(s).maxHp);
  driver(s).dashCooldown=2;
  hit(s,1,shield,PAIR.guard);
  assert.equal(driver(s).dashCooldown,2);
  other.tank.hp=0;other.deadWave=67;
  run(s,20);
  Object.assign(b,{x:0,z:0,angle:0,bodyAngle:0});
  Object.assign(p,{x:0,z:-8});
  run(s,1);
  assert.equal(p.z,-8);
  Object.assign(p,{x:8,z:0});
  run(s,1);
  assert.equal(p.x,8);
  Object.assign(p,{x:0,z:8});
  run(s,1);
  assert.ok(p.z<8&&p.z>7.9);
  run(s,20);
  const z=p.z;
  run(s,12);
  assert.equal(p.z,z);
  for(let i=0;i<120;i++){
    s.updateAll(1/60,new Map());
    assert.ok(!s.drainEvents().some(e=>e.type==='shot'&&e.source===b.id));
  }
  assert.equal(bar(s).crew,2);
});

test('Ω rejects inconsistent health, forged clocks, extra bosses and invalid panels',()=>{
  const s=game();
  reach(s,'vise',90);
  for(const patch of [{move:'other'},{panels:[-1,0]},{lost:[0,op(s).tick]},{since:op(s).tick+1},{finished:op(s).tick},{axis:10}]){
    const {snap,cp,context}=packets(s);
    Object.assign(snap.state.expedition!.operation!.siege!.omega!.pair!,patch);
    Object.assign(cp.simulation.core.expedition!.operation!.siege!.omega!.pair!,patch);
    assert.equal(validSnapshot(snap,context),false);
    assert.equal(validCheckpoint(cp,context),false);
  }
  const {snap,cp,context}=packets(s);
  snap.state.enemies[0].hp--;
  cp.simulation.core.enemies.push({...s.enemies[0],id:99});
  assert.equal(validSnapshot(snap,context),false);
  assert.equal(validCheckpoint(cp,context),false);
});
