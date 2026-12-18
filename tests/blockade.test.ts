import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { barrierSize } from '../src/boss-size';
import { coreOpen, cannon, chaseCannon, isStroke, viseSpec, VISE, wing } from '../src/vise-shape';
import { GRID, MINE, mineHint, partition, pulseLeft, relays } from '../src/mine-shape';
import { reservedShells } from '../src/attack-capacity';
import { RangedWarning } from '../src/ranged-warning';
import { localPoint } from '../src/ranged-shape';
import { mineStrike } from '../src/mine';
import { buildGunner } from '../src/ranged-model';
import { panelHit, viseJaws } from '../src/tank-shape';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const state=(s:CoopSimulation)=>s.expedition!.operation!;
function until(s:CoopSimulation,t:number){
  for(let i=state(s).tick;i<t;i++)s.updateAll(1/60,new Map());
  assert.equal(state(s).tick,t);
}
function start(attack=0){
  const {sim:s,driver}=practiceCampaign('assault',55);
  s.spawnTimer=999;driver.shield=90;
  const op=state(s),v=op.vise!,p=driver.tank;
  Object.assign(p,{x:0,z:10});
  const e=s.createEnemy('barrier',{x:0,z:1});
  e.attack=attack;
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  until(s,1);
  const g=op.ranged;
  assert.ok(isStroke(g)&&g.press.variant===3);
  return {s,driver,p,e,op,g,v};
}

test('the mine rig, jaws and muzzles use a common scale and a separate crew health curve',()=>{
  const {s,e,g,op}=start(1);
  const spec=viseSpec(3);
  assert.equal(e.maxHp,4510);
  s.addMember(-2,'Два',1);
  assert.ok(Math.abs(e.maxHp-7687.5)<1e-8);
  until(s,53);
  assert.equal(g.press.action,'clamp');
  assert.equal(viseJaws(op)?.length,2);
  const rig=buildGunner('barrier',3);
  rig.update(e,op,true);
  assert.equal(rig.body.scale.x,spec.scale);
  for(const side of [-1,1]){
    const jaw=wing(g,side,op.tick);
    assert.equal(jaw.box.w,4.5*spec.scale);
    assert.equal(jaw.z,g.press.reach);
    const {root,tip}=cannon(g,side);
    assert.ok(Math.abs(Math.hypot(tip.x-root.x,tip.z-root.z)-spec.barrel)<1e-8);
    assert.equal(tip.speed,20);
  }
  assert.equal(buildGunner('barrier',2).body.scale.x,1);
});

test('the third attack leaves an open shot through the middle, either live side can strike once',()=>{
  for(const x of [0,-4,4]){
    const {s,g,v,e,p,op,driver}=start(2);
    assert.equal(g.press.action,'discharge');
    until(s,g.fire-1);
    assert.equal(panelHit(p,e,g,op.tick,v),undefined);
    p.x=x;driver.shield=0;
    if(x)assert.notEqual(panelHit(p,e,g,op.tick,v),undefined);
    const next=transfer(s);
    until(s,g.end);until(next,g.end);
    assert.deepEqual(g.press.hit,x?[p.id]:[]);
    assert.equal(p.hp<p.maxHp,!!x);
    assert.deepEqual(state(next),op);
    assert.ok(coreOpen(g,op.tick));
    assert.equal(g.recover-g.end,105);
  }
});

test('mine plates stow along the tracks and match their contact boxes on every active tick',()=>{
  const rig=buildGunner('barrier',3),scale=viseSpec(3).scale;
  for(const attack of [0,1,2]){
    const {s,e,g,op}=start(attack);
    for(let t=g.start;t<=g.recover;t++){
      until(s,t);
      rig.update(e,op,false);
      for(const side of [-1,1]){
        const hinge=rig.body.getObjectByName('blockade/'+side+'/hinge')!;
        const pose=wing(g,side,t);
        if(pose.active){
          assert.ok(Math.abs(hinge.position.x*scale-pose.x)<1e-8);
          assert.ok(Math.abs(hinge.position.z*scale-pose.z)<1e-8);
          assert.ok(hinge.rotation.y===pose.yaw);
        }else if(t===g.start||t===g.recover){
          assert.equal(hinge.rotation.y,side*Math.PI/2);
          assert.ok(hinge.position.z<1.1);
        }
      }
    }
  }
});

test('destroying one emitter during the split discharge removes its sector only',()=>{
  for(const x of [-4,4]){
    const {s,p,g,op,e,v}=start(2);
    until(s,g.fire-2);
    const edge=wing(g,-1,op.tick).box;
    s.hurtEnemy(e,VISE.drive,{x:edge.x-2,z:edge.z},'roma',-1,'breaker',false);
    assert.equal(v.arms[0].hp,0);
    assert.ok(v.arms[1].hp);
    p.x=x;
    until(s,g.fire);
    assert.deepEqual(g.press.hit,x<0?[]:[p.id]);
    packets(s);
  }
});

test('a relay cut interrupts any attack, cancels its wall and empties the shield through host transfer',()=>{
  for(const attack of [0,1,2]){
    const {s,e,g,op,v}=start(attack);
    until(s,31);
    v.charge=75;
    assert.ok(mineStrike(s,relays[0],-1));
    assert.equal(op.mine!.lines[0],-1);
    assert.equal(v.charge,0);
    assert.equal(v.arms[0].hp,0);
    assert.equal(v.arms[1].hp,VISE.drive);
    assert.ok(coreOpen(g,op.tick));
    const hp=e.hp;
    s.hurtEnemy(e,20,e,'roma',-1,'breaker',false);
    assert.equal(e.hp,hp-40);
    const next=transfer(s);
    until(next,g.recover-1);
    assert.ok(!next.drainEvents().some(a=>a.type==='shot'||a.weapon==='wall-on'));
    until(next,v.arms[0].repair);
    assert.equal(state(next).vise!.arms[0].hp,VISE.drive);
    assert.equal(state(next).mine!.lines[0],-1);
  }
});

test('a wall fires once on both faces, the pillar and side lanes shelter drivers across a handoff',()=>{
  for(const [x,z,hit] of [[0,5,true],[0,-4,true],[0,-10,false],[3.4,5,false],[0,12,false]] as const){
    const {sim:s,driver}=practiceCampaign('assault',55);
    driver.shield=90;
    until(s,2+MINE.warning+GRID.charge-1);
    const op=state(s);
    assert.equal(pulseLeft(op,0),1);
    Object.assign(driver.tank,{x,z});driver.shield=0;
    assert.equal(mineHint(s,op,driver.tank).includes('РАЗРЯД СТЕНЫ'),hit);
    const next=transfer(s);
    until(next,op.tick+1);
    const events=next.drainEvents();
    assert.equal(events.filter(a=>a.weapon==='grid-pulse').length,1);
    assert.equal(next.members.get(-1)!.tank.hp<driver.tank.hp,hit);
    const after=transfer(next);
    until(after,op.tick+10);
    assert.ok(!after.drainEvents().some(a=>a.weapon==='grid-pulse'));
  }
});

test('both outer lanes fit the full Blockade hull for every combination of live walls',()=>{
  const {sim:s}=practiceCampaign('assault',55);
  const r=barrierSize(3).radius+.03;
  const north={x:0,z:-13},south={x:0,z:13};
  for(const mask of [0,1,2,3]){
    const walls=s.obstacles.filter(o=>o.kind==='cover');
    for(const i of [0,1])if(mask&(1<<i))walls.push(partition(i));
    for(const x of [-16,16]){
      const side={x,z:0};
      for(const goal of [north,south]){
        const route=s.findPath(side,goal,r,Infinity,walls,q=>q.x===goal.x&&q.z===goal.z,1);
        assert.deepEqual(route.at(-1),goal);
        let from=side;
        for(const q of route){
          assert.ok(s.canDrive(from,q,r,walls));
          from=q;
        }
      }
    }
  }
});

function pursuit(x:number,z:number,px:number,pz:number){
  const {sim:s,driver}=practiceCampaign('assault',55);
  driver.shield=90;s.spawnTimer=999;
  Object.assign(driver.tank,{x:px,z:pz});
  const e=s.createEnemy('barrier',{x,z});
  e.hp=e.maxHp*.45;e.enraged=true;state(s).phase=2;
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  return s;
}

test('both guns fire from moving mounts before a stroke, including across a handoff',()=>{
  const s=pursuit(-16,1,6,1),warning=new RangedWarning();
  until(s,10);
  const op=state(s),shot=op.vise!.chase!;
  assert.equal(shot.fire,1+VISE.gunLock);
  assert.equal(reservedShells(op,-1),1);
  assert.equal(reservedShells(op,shot.source),0);
  warning.update(s);
  assert.ok(warning.root.visible&&warning.marks.count>2);
  const next=transfer(s);
  for(const sim of [s,next]){
    const e=sim.enemies[0],start=e.x;
    until(sim,shot.fire);
    const ray=chaseCannon(e,shot),round=sim.bullets[0];
    assert.ok(e.x>start+.8&&round.source===e.id);
    assert.ok(Math.abs(round.x-round.vx/60-ray.tip.x)<1e-6);
    assert.ok(Math.abs(round.z-round.vz/60-ray.tip.z)<1e-6);
    assert.equal(round.damage,12);
    warning.update(sim);
    assert.ok(!warning.root.visible);
    until(sim,58);
    const fired=sim.drainEvents().filter(a=>a.type==='shot'&&a.weapon==='barrier');
    assert.deepEqual(fired.map(a=>a.muzzles![0].barrel),[1,0]);
    assert.equal(sim.bullets[1].damage,10);
    assert.ok(!state(sim).ranged&&e.attack===0);
  }
  assert.deepEqual(next.bullets,s.bullets);
});

test('a rising partition clips the moving sight and catches the actual shell',()=>{
  const s=pursuit(-16,0,6,1),warning=new RangedWarning();
  until(s,10);
  const shot=state(s).vise!.chase!;
  warning.update(s);
  assert.ok(warning.marks.count>2);
  s.obstacles.push(partition(0));
  warning.update(s);
  assert.equal(warning.marks.count,2);
  until(s,shot.fire);
  const bullet=s.bullets[0];
  assert.ok(bullet.x< -3);
  until(s,shot.fire+40);
  assert.ok(!s.bullets.includes(bullet)&&bullet.x<3);
  assert.ok(!s.drainEvents().some(a=>a.type==='shield'&&a.weapon==='barrier'));
});

test('a running gun leads a crossing tank and keeps the marked point through a reversal',()=>{
  const s=pursuit(-16,0,6,-4),op=state(s),p=s.members.get(-1)!.tank;
  until(s,31);
  for(let t=32;t<=36;t++){p.z+=.08;until(s,t);}
  const lock=op.vise!.chase!;
  assert.ok(lock.z>p.z+4&&lock.fire===op.tick+VISE.gunLock);
  const point={...lock};
  while(op.tick<lock.fire){p.z-=.08;until(s,op.tick+1);}
  assert.deepEqual(op.vise!.chase,point);
  const round=s.bullets.at(-1)!;
  const travel=(point.x-round.x)/round.vx;
  assert.ok(travel>0&&Math.abs(round.z+round.vz*travel-point.z)<1e-6);
});

test('the unobstructed mount peeks past the rock and a destroyed gun loses its lock',()=>{
  const s=pursuit(-15,-5,5,-5),e=s.enemies[0],op=state(s);
  until(s,1);
  const shot=op.vise!.chase!;
  assert.ok(!s.lineOfSight(e,shot)&&s.lineOfSight(chaseCannon(e,shot).tip,shot));
  assert.equal(shot.side,-1);
  s.hurtEnemy(e,VISE.gun,localPoint(e,e.angle,-2.8,.2),'roma',-1,'breaker',false);
  assert.equal(op.vise!.chase,undefined);
  assert.equal(reservedShells(op,-1),0);
  until(s,shot.fire);
  assert.ok(!s.drainEvents().some(a=>a.type==='shot'));
  until(s,110);
  const shots=s.drainEvents().filter(a=>a.type==='shot');
  assert.ok(shots.length&&shots.every(a=>a.muzzles![0].barrel===1));
  packets(s);
});

test('the Blockade keeps firing and commits to strokes against a driver circling the east rock',()=>{
  for(const phase of [1,2] as const){
    const s=pursuit(-14,0,4,8),op=state(s),e=s.enemies[0],p=s.members.get(-1)!.tank;
    op.phase=phase;e.enraged=phase===2;e.hp=e.maxHp*(phase===2?.45:1);
    const loop=[[13,8],[13,1],[4,1],[4,8]];
    let turns=0,shots=0;
    for(let i=0;i<1200;i++){
      const [x,z]=loop[turns%loop.length],d=Math.hypot(x-p.x,z-p.z);
      if(d<.55)turns++;
      const input={...emptyInput(),x:(x-p.x)/Math.max(d,1),z:(z-p.z)/Math.max(d,1)};
      s.updateAll(1/60,new Map([[p.id,input]]));
      const events=s.drainEvents();
      if(!op.ranged&&events.some(a=>a.type==='shot'&&a.weapon==='barrier'))shots++;
      assert.ok(s.walkable(e.x,e.z,barrierSize(3).radius));
    }
    assert.ok(turns>=4&&shots>=3&&e.attack>=2,JSON.stringify({phase,turns,shots,attacks:e.attack}));
  }
});

test('invalid pursuit clocks, mount, source and intercept positions are rejected',()=>{
  const s=pursuit(-16,1,6,1);
  until(s,10);
  for(const change of [{side:0},{fire:99},{source:101},{x:35}]){
    const {context,snap,cp}=packets(s);
    for(const state of [snap.state,cp.simulation.core])
      Object.assign(state.expedition!.operation!.vise!.chase!,change);
    assert.equal(validSnapshot(snap,context),false);
    assert.equal(validCheckpoint(cp,context),false);
  }
});

test('the Blockade rounds the rock with both walls up and keeps its route through a host transfer',()=>{
  const s=pursuit(0,-13,0,6);
  until(s,225);
  assert.ok(s.obstacles.some(o=>o.id===750)&&s.obstacles.some(o=>o.id===751));
  assert.ok(s.enemies[0].path.length);
  const next=transfer(s);
  for(const sim of [s,next]){
    const op=state(sim),e=sim.enemies[0];
    let outside=false;
    while(!op.ranged&&op.tick<510){
      until(sim,op.tick+1);
      assert.ok(sim.walkable(e.x,e.z,barrierSize(3).radius));
      if(Math.abs(e.x)>=13.9)outside=true;
    }
    assert.ok(outside&&e.z>0);
    const g=op.ranged;
    assert.ok(isStroke(g));
    until(sim,g.end);
    assert.ok(!g.press.jam&&g.press.hit.includes(-1));
  }
  assert.deepEqual(state(next),state(s));
});

test('a visible driver beside the rock makes the Blockade line up the full width of the shield',()=>{
  const s=pursuit(8,13,0,4),op=state(s),e=s.enemies[0];
  assert.ok(s.lineOfSight(e,s.members.get(-1)!.tank));
  until(s,20);
  assert.ok(!op.ranged&&e.x<7);
  until(s,70);
  const g=op.ranged;
  assert.ok(isStroke(g)&&g.press.action==='press');
  until(s,g.end);
  assert.equal(g.press.jam,undefined);
  assert.deepEqual(g.press.hit,[-1]);
});

test('the hull can leave the tight corner between the north pillar and a powered wall',()=>{
  const s=pursuit(0,-13,0,6);
  until(s,225);
  const e=s.enemies[0],op=state(s);
  Object.assign(e,{x:4.44,z:-3.47,path:[],pathTimer:0});
  Object.assign(s.members.get(-1)!.tank,{x:17.65,z:5.58});
  assert.ok(s.walkable(e.x,e.z,barrierSize(3).radius));
  until(s,270);
  assert.ok(e.x>7);
  until(s,370);
  assert.ok(isStroke(op.ranged));
  packets(s);
});

test('the return to wave 56 never reinstates a wall under the tank',()=>{
  const {sim:s,driver}=practiceCampaign('assault',55);
  const has=(id:number)=>s.obstacles.some(o=>o.id===id);
  assert.ok(has(702)&&!has(703)&&!has(704)&&!has(707)&&!has(708));
  assert.ok(!has(705)&&!has(706));
  Object.assign(driver.tank,{x:-4,z:1});
  const other=s.addMember(-2,'Два',1);
  Object.assign(other.tank,{x:-10,z:7});
  s.beginWave();
  assert.equal(s.wave,56);
  assert.ok(!has(703)&&has(704)&&has(707)&&has(708));
  assert.ok(!has(705)&&has(706)&&s.walkable(-10,7,.64));
  assert.ok(s.walkable(-4,1,.64));
  packets(s);
});

test('a host cannot substitute the smaller rig or a short stroke in the mine',()=>{
  const {s}=start();
  for(const mutate of [
    (op:any)=>op.ranged.press.variant=2,(op:any)=>op.ranged.press.reach=7,
    (op:any)=>delete op.vise,(op:any)=>delete op.ranged.press,
  ]){
    const {context,snap,cp}=packets(s);
    mutate(snap.state.expedition!.operation);mutate(cp.simulation.core.expedition!.operation);
    assert.equal(validSnapshot(snap,context),false);
    assert.equal(validCheckpoint(cp,context),false);
  }
});
