import test from 'node:test';
import assert from 'node:assert/strict';
import type { CoopSimulation } from '../src/coop';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { hinge, interceptPad, type Batch } from '../src/factory-shape';
import { hitHinge } from '../src/factory';
import { workStrike } from '../src/works';
import { assignGuards } from '../src/foundry-guard';
import { millImpact } from '../src/foundry';
import { chassis, coil, cylinders, exitPoint, furnace, hatchTime, manifest, MILL, mounted, socket, trolley, upgrades } from '../src/foundry-shape';
import { zone } from '../src/foundry-attacks';
import { obstacleClearance } from '../src/tank-shape';
import { ticks } from '../src/operation';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const op=(s:CoopSimulation)=>s.expedition!.operation!;
const mill=(s:CoopSimulation)=>op(s).foundry!;
const batch=(s:CoopSimulation)=>op(s).production!.cycle as Batch;
const driver=(s:CoopSimulation)=>s.members.get(-1)!.tank;
const boss=(s:CoopSimulation)=>s.enemies.find(q=>q.kind==='factory')!;
function step(s:CoopSimulation,n=1){
  const empty=new Map();
  for(let i=0;i<n;i++)s.updateAll(1/60,empty);
}
function until(s:CoopSimulation,t:number){
  assert.ok(t>=op(s).tick);
  step(s,t-op(s).tick);
  assert.equal(op(s).tick,t);
}
function begin(n=1,seed?:number){
  const {sim:s}=practiceCampaign('assault',40);
  for(let i=1;i<n;i++)s.assignRole(s.addMember(-1-i,'Пилот'+i,i),'assault');
  // These fixtures hold position through multiple orders to isolate the machinery.
  for(const m of s.members.values())m.shield=120;
  const random=s.random;
  if(seed!==undefined)s.random=()=>seed/upgrades.length;
  step(s,95);s.random=random;
  assert.ok(boss(s));
  return s;
}
function phase(s:CoopSimulation,hp:number){
  const e=boss(s);
  e.hp=e.maxHp*hp;
  step(s);
}

test('foundry plans expose every weapon and vehicle, and reserve only the current crew’s lanes',()=>{
  const jobs=Array.from({length:10},(_,i)=>manifest(10,i,1,3,false,false,4)).flat();
  assert.deepEqual(new Set(jobs.filter(q=>q.upgrade).map(q=>q.upgrade)),new Set(upgrades));
  assert.deepEqual(new Set(jobs.filter(q=>!q.upgrade).map(q=>q.product)),
    new Set(['bastion','burner','recycler','dockBomb','dockRam','dockRiveter','dockWelder']));
  for(const n of [1,2,3,4]){
    const s=begin(n),first=batch(s);
    assert.equal(s.arenaBounds.halfWidth,29);
    assert.equal(first.lines.length,4);
    const hp=boss(s).maxHp;
    if(n===1){
      s.assignRole(s.addMember(-2,'Напарник',1),'guardian');
      assert.ok(boss(s).maxHp>hp);
      assert.equal(first.crew,1);
    }
    until(s,first.end);phase(s,.64);
    until(s,first.recover+1);
    assert.equal(batch(s).lines.length,4);
    assert.ok(batch(s).fast);
    assert.equal(batch(s).crew,s.peak);
    assert.equal(new Set(batch(s).lines.map(l=>l.lane)).size,batch(s).lines.length);
    assert.ok(s.enemies.every(q=>['factory','bastion','recycler','dockRam'].includes(q.kind)));
    packets(s);
  }
});

test('solo starts all four conveyors together and refills losses without exceeding eight tanks',()=>{
  const s=begin(),a=mill(s),f=op(s).production!;
  until(s,a.born+300);
  assert.equal(f.built.length,3);assert.ok(mounted(a.mounts[0],op(s).tick));
  until(s,a.born+540);assert.equal(f.built.length,6);
  until(s,a.born+1080);
  assert.equal(a.mounts.filter(m=>mounted(m,op(s).tick)).length,4);
  assert.equal(s.enemies.length-1,8);
  const h=transfer(s),built=f.built.length;
  for(const e of h.enemies.filter(e=>e.kind!=='factory').slice(0,3))h.killEnemy(e);
  for(let i=0;i<360;i++){
    step(h);
    assert.ok(h.enemies.length<=9);
  }
  assert.ok(op(h).production!.built.length>built);
  assert.equal(h.spawnIndex+h.remainingToSpawn,h.wavePlan.count);
  packets(h);
});

test('side workshops keep the escort coming after the first phase spends its stock',()=>{
  let s=begin();
  const clear=()=>{for(const q of [...s.enemies])if(q.kind!=='factory')s.killEnemy(q);};
  for(let i=0;i<55;i++){step(s,60);clear();}
  const held=s.remainingToSpawn,issued=s.spawnIndex;
  assert.equal(held,MILL.reserve+1);
  assert.equal(op(s).phase,1);
  for(let i=0;i<180&&!mill(s).hatch;i++)step(s);
  const order=mill(s).hatch!;
  assert.ok(order);
  s=transfer(s);until(s,order.at);
  const unit=s.enemies.find(q=>q.rebuilt)!;
  assert.equal(unit.kind,order.kind);
  const m=s.members.get(-1)!;
  const rewards=()=>[s.kills,s.score,m.kills,m.charge,s.regularKills,s.dropIndex];
  const before=rewards();
  s.hurtEnemy(unit,500,driver(s),'roma',m.tank.id,'arc',false);
  assert.deepEqual(rewards(),before);
  assert.ok(!mill(s).scrap.some(q=>q.id===unit.id));
  assert.ok(!s.enemies.includes(unit));
  step(s,60*12);
  assert.equal(s.remainingToSpawn,held);assert.equal(s.spawnIndex,issued);
  const built=s.enemies.filter(q=>q.rebuilt);
  assert.ok(built.length>=4&&built.length<=5);
  assert.ok(built.some(q=>q.kind==='bastion')&&built.some(q=>q.kind!=='bastion'));
  packets(s);
});

test('a moving foundry checks its exits, retries blocked doors and cancels the last launch on death',()=>{
  const s=begin();
  phase(s,.29);until(s,mill(s).free+MILL.breakout);
  const a=mill(s),e=boss(s);
  assert.ok(!batch(s)&&a.hatch);
  const door=a.hatch.port;
  until(s,a.hatch.at-1);
  Object.assign(driver(s),exitPoint(e,door));
  step(s);
  assert.equal(a.rebuilt,0);
  assert.equal(a.hatch,undefined);
  step(s,12);
  const pending=mill(s).hatch!;
  assert.ok(pending&&pending.port!==door);
  const h=transfer(s);
  until(h,pending.at);
  assert.equal(mill(h).rebuilt,1);
  assert.ok(h.enemies.some(q=>q.rebuilt));
  packets(h);
  for(let i=0;i<200&&!mill(h).hatch;i++)step(h);
  assert.ok(mill(h).hatch);
  h.killEnemy(boss(h));assert.equal(mill(h).hatch,undefined);
  const final=transfer(h);
  step(final,hatchTime);
  assert.equal(mill(final).rebuilt,1);
  for(const q of [...final.enemies])final.killEnemy(q);
  step(final,ticks(MILL.choice));
  assert.ok(final.breakTime>0);
  packets(final);
});

test('four guards intercept offset shots on every face even with just one driver',()=>{
  const s=begin(),e=boss(s);
  s.obstacles=[];s.bullets=[];
  Object.assign(e,{x:0,z:0,bodyAngle:0});
  Object.assign(driver(s),{x:-6,z:-18});
  const guards=[{x:-10,z:0},{x:10,z:0},{x:0,z:-8},{x:0,z:8}].map(p=>s.createEnemy('bastion',p));
  s.enemies.push(...guards);
  assignGuards(s,e,[driver(s)]);
  assert.equal(new Set(guards.map(g=>JSON.stringify(g.target))).size,4);
  for(const k of [-1,1]){
    const shot={owner:'roma' as const,source:-1,life:2,damage:25,power:false,pierce:true};
    s.bullets.push({...shot,id:s.nextId++,x:k*20,z:4,vx:-k*20,vz:0},
      {...shot,id:s.nextId++,x:4,z:k*18,vx:0,vz:-k*20});
  }
  const hp=e.hp;
  s.drainEvents();
  for(let i=0;i<48;i++){
    assignGuards(s,e,[driver(s)]);
    if(!i)assert.ok(guards.every(q=>q.attackHit));
    for(const q of guards){
      s.updateEnemy(q,1/60);
      assert.ok(obstacleClearance(q.x,q.z,chassis(e))>=.85);
    }
    s.updateBullets(1/60);
  }
  assert.equal(s.bullets.length,0);
  assert.equal(e.hp,hp);
  assert.ok(guards.every(q=>q.hp<q.maxHp&&q.hp>q.maxHp-12));
  assert.equal(s.drainEvents().filter(v=>v.type==='shield').length,4);
});

test('a shield catches a piercing round at its outer edge and leaves the rear exposed',()=>{
  const s=begin(),e=boss(s);
  s.obstacles=[];s.bullets=[];
  Object.assign(e,{x:0,z:0,bodyAngle:0});
  const guard=s.createEnemy('bastion',{x:10,z:0});
  guard.angle=Math.PI/2;
  s.enemies.push(guard);
  const shot={owner:'roma' as const,source:-1,life:2,damage:20,power:false,pierce:true,vz:0};
  const hp=e.hp;
  s.bullets.push({...shot,id:s.nextId++,x:14,z:1.85,vx:-20});
  s.updateBullets(.45);
  assert.equal(e.hp,hp);assert.equal(s.bullets.length,0);
  const front=guard.maxHp-guard.hp;
  assert.ok(front>0&&front<10);
  s.bullets.push({...shot,id:s.nextId++,x:8,z:0,vx:20});
  s.updateBullets(.3);
  assert.ok(guard.maxHp-guard.hp>front*3);
  assert.equal(s.bullets.length,1);
});

test('the trolley starts at the nearer end after 450 ms and crosses the track in 49 ticks',()=>{
  for(const x of [-16,16]){
    const s=begin(),p=driver(s);
    Object.assign(p,{x,z:-7});
    zone(s,op(s),'cart',boss(s),p);
    const z=mill(s).zones[0];
    assert.equal(z.fire-z.start,27);assert.equal(z.end-z.fire,49);
    assert.equal(trolley(z,z.fire).x,Math.sign(x)*28);
    assert.equal(trolley(z,z.end).x,-Math.sign(x)*28);
    until(s,z.fire-1);assert.deepEqual(z.hit,[]);
    s.members.get(-1)!.shield=0;
    step(s,14);assert.deepEqual(z.hit,[p.id]);assert.ok(p.hp<p.maxHp);
    const h=transfer(s);until(h,z.end);
    assert.equal(driver(h).hp,p.hp);
    packets(h);
  }
});

test('a nearly finished capture survives transfer and consumes one slot without a kill',()=>{
  const s=begin(),l=batch(s).lines[0],left=s.remainingToSpawn;
  until(s,l.start+l.frames!-MILL.hold-2);
  Object.assign(driver(s),interceptPad(l));step(s,MILL.hold-1);
  assert.equal(l.held,MILL.hold-1);
  const h=transfer(s);
  step(h);
  assert.equal(mill(h).captured,1);
  assert.equal(mill(h).allies[0].kind,'tank');
  // One outer tank and one module have already left their conveyors.
  assert.equal(h.remainingToSpawn,left-3);
  assert.equal(h.score,100);assert.equal(h.kills,0);
  assert.equal(batch(h).lines[0].result,'stopped');
  const hp=boss(h).hp;
  until(h,l.start+l.frames!);
  assert.ok(boss(h).hp<hp);
  assert.equal(h.score,100);assert.deepEqual(h.enemies.map(e=>e.kind),['factory','dockRam']);
  packets(h);
});

test('intercepting a module creates a short-lived benefit instead of arming the boss',()=>{
  for(const [seed,kind] of [[0,'turret'],[1,'cover'],[5,'clinic']] as const){
    const s=begin(1,seed),l=batch(s).lines[3];
    assert.equal(l.upgrade,upgrades[seed]);
    until(s,l.start+Math.ceil(l.frames!*.48)-1);
    Object.assign(driver(s),interceptPad(l));step(s,MILL.hold);
    const a=mill(s),prize=a.allies[0];
    assert.equal(prize.kind,kind);
    assert.equal(a.mounts.length,0);
    assert.equal(s.obstacles.some(o=>o.id===prize.id),kind==='cover');
    const h=transfer(s);
    if(kind==='clinic'){
      driver(h).hp-=10;const hp=driver(h).hp;
      step(h,30);assert.ok(driver(h).hp>hp);
    }
    Object.assign(driver(h),{x:7,z:-6});
    until(h,prize.until);
    assert.equal(mill(h).allies.length,0);
    assert.ok(!h.obstacles.some(o=>o.id===prize.id));
    packets(h);
  }
});

test('a solo rocket mount replaces a scheduled attack without stacking two warnings',()=>{
  const s=begin(1,2),a=mill(s),l=batch(s).lines[3];
  until(s,l.start+l.frames!);
  assert.equal(a.mounts[0].kind,'rocket');
  for(let i=0;i<900&&!a.zones.some(z=>z.kind==='rocket');i++){
    assert.ok(a.zones.length<=1);step(s);
  }
  assert.equal(a.zones.length,1);assert.equal(a.zones[0].kind,'rocket');
  packets(s);
});

test('a missed order becomes a destructible attachment and is carried into the chase',()=>{
  const s=begin(1,1),line=batch(s).lines[3];
  until(s,line.start+line.frames!);
  const e=boss(s),a=mill(s);
  assert.equal(line.result,'installed');assert.equal(a.mounts[0].kind,'plate');
  assert.equal(millImpact(s,op(s),e,e,1),1);
  step(s,MILL.fit-1);
  const lifting=transfer(s);step(lifting);
  assert.ok(millImpact(lifting,op(lifting),boss(lifting),boss(lifting),1)<1);
  step(s);assert.ok(millImpact(s,op(s),e,e,1)<1);
  assert.equal(millImpact(s,op(s),e,e,1,true),1.3);
  phase(s,.29);
  assert.equal(op(s).phase,3);assert.equal(batch(s),undefined);
  assert.ok(a.mounts[0].hp>0);
  const h=transfer(s),b=boss(h),before=b.z;
  step(h,MILL.breakout+40);
  assert.ok(b.z<before);
  assert.equal(millImpact(h,op(h),b,socket(b,0),300),1);
  assert.equal(mill(h).mounts[0].hp,0);
  assert.equal(millImpact(h,op(h),b,b,1),1);
  packets(h);
});

function salvagePair(){
  const s=begin();
  const outer=batch(s).lines[2],at=hinge(batch(s),outer);
  until(s,outer.start);hitHinge(s,at,0);hitHinge(s,at,0);
  until(s,batch(s).end);
  for(const unit of [...s.enemies])if(unit!==boss(s))s.killEnemy(unit);
  assert.equal(mill(s).scrap.length,2);
  phase(s,.64);assert.ok(mill(s).pull>op(s).tick);
  return s;
}
test('scrap can short the magnet or fuel a six-second heavy order with one collapse',()=>{
  const power=salvagePair();
  assert.ok(workStrike(power,coil));assert.ok(!workStrike(power,coil));
  assert.ok(mill(power).broken>op(power).tick);assert.equal(mill(power).pull,0);
  packets(power);
  const game=salvagePair(),a=mill(game),hp=boss(game).hp;
  assert.ok(workStrike(game,a.scrap[0]));
  assert.equal(a.pull,0);assert.ok(a.hot>op(game).tick);assert.ok(boss(game).hp<hp);
  packets(game);
  for(const sabotage of [true,false]){
    const s=salvagePair();
    until(s,batch(s).recover+1);
    const g=batch(s),l=g.lines[0];
    assert.ok(g.heavy);assert.equal(g.lines.length,1);
    assert.equal(l.frames,360);assert.equal(l.product,'juggernaut');
    until(s,l.start+10);
    const h=transfer(s),at=hinge(g,l),before=boss(h).hp;
    if(sabotage){
      assert.ok(hitHinge(h,at,0));assert.ok(hitHinge(h,at,0));
      assert.equal(hitHinge(h,at,0),false);
      assert.equal(before-boss(h).hp,380);
    }
    until(h,g.end);
    assert.equal(h.enemies.some(e=>e.kind==='juggernaut'),!sabotage);
    packets(h);
  }
});

test('a locked press cannot follow a later aim or hit a driver twice after transfer',()=>{
  const s=begin(),p=driver(s),e=boss(s);
  zone(s,op(s),'press',e,p);
  zone(s,op(s),'rocket',e,e);
  const z=mill(s).zones[0];assert.equal(mill(s).zones.length,1);
  until(s,z.fire-1);
  s.members.get(-1)!.shield=0;
  const hp=p.hp;
  step(s);assert.ok(p.hp<hp);assert.deepEqual(z.hit,[p.id]);
  const h=transfer(s);
  h.bullets=[];
  until(h,z.end);
  assert.equal(driver(h).hp,p.hp);
  assert.ok(!mill(h).zones.some(q=>q.start===z.start));
});

test('a missed press exposes its pistons for exactly one counterattack',()=>{
  const s=begin(),e=boss(s);
  zone(s,op(s),'press',e,{x:-6,z:-4});
  const a=mill(s),z=a.zones[0],[left,right]=cylinders(z);
  until(s,z.fire+13);
  assert.equal(workStrike(s,left),false);
  step(s);
  const h=transfer(s),hp=boss(h).hp;
  assert.ok(workStrike(h,right));assert.ok(!workStrike(h,left));
  assert.equal(hp-boss(h).hp,125);
  packets(h);
});

test('after the last fuse only one rebuilt kamikaze can be out in solo',()=>{
  const s=begin();
  phase(s,.29);
  s.spawnIndex+=s.remainingToSpawn-1;s.remainingToSpawn=1;
  step(s,MILL.breakout);phase(s,.09);
  const bomb=s.enemies.find(q=>q.kind==='dockBomb')!;
  assert.ok(bomb&&!bomb.rebuilt);
  assert.equal(s.remainingToSpawn,0);
  step(s,5);assert.ok(!mill(s).hatch);
  s.killEnemy(bomb);
  step(s);
  const h=transfer(s),order=mill(h).hatch!;
  assert.equal(order.kind,'dockBomb');
  until(h,order.at+10);
  const alive=h.enemies.filter(q=>q.kind==='dockBomb');
  assert.equal(alive.length,1);
  assert.ok(alive[0].rebuilt&&!mill(h).hatch);
  assert.equal(h.spawnIndex,h.wavePlan.count);
  packets(h);
});

test('self-smelting opens the core, releases a bomb and holds choices until the wreck is gone',()=>{
  const s=begin();
  phase(s,.29);
  step(s,MILL.breakout);phase(s,.09);
  assert.ok(mill(s).panic);assert.ok(s.enemies.some(e=>e.kind==='dockBomb'));
  assert.equal(millImpact(s,op(s),boss(s),furnace(boss(s)),1),3);
  const h=transfer(s);
  h.killEnemy(boss(h));
  assert.equal(h.remainingToSpawn,0);
  assert.equal(mill(h).zones.length,0);
  assert.equal(h.deliveries.filter(d=>d.source==='boss').length,1);
  for(const q of [...h.enemies])h.killEnemy(q);
  step(h,ticks(MILL.choice)-1);assert.equal(h.breakTime,0);
  const q=transfer(h);step(q);assert.ok(q.breakTime>0);
  assert.equal(q.deliveries.filter(d=>d.source==='boss').length,1);
  assert.equal(mill(q).scrap.length,0);
  packets(q);
});

test('the wire rejects an extra gun, forged order, orphaned steel and early capture',()=>{
  const s=begin();
  for(const change of [
    (v:any)=>v.foundry.guns.push({...v.foundry.guns[0]}),
    (v:any)=>v.production.cycle.lines[0].upgrade='plate',
    (v:any)=>v.foundry.steel=12,
    (v:any)=>v.foundry.hatch={kind:'bastion',port:0,at:v.tick+48},
    (v:any)=>v.foundry.rebuilt=20,
    (v:any)=>v.production.cycle.lines[0].held=36,
    (v:any)=>v.foundry.allies=[{kind:'turret',id:380,x:1,z:2,angle:0,until:400,shot:0}],
  ]){
    const {context,snap,cp}=packets(s);
    change(snap.state.expedition!.operation);change(cp.simulation.core.expedition!.operation);
    assert.equal(validSnapshot(snap,context),false);
    assert.equal(validCheckpoint(cp,context),false);
  }
});
