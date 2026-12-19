import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCK, dockHull, fixtures, gunBase } from '../src/arsenal-shape';
import { strikeArsenal } from '../src/arsenal';
import type { CoopSimulation } from '../src/coop';
import { emptyInput } from '../src/simulation';
import { bay, exposed, hinge, type Batch } from '../src/factory-shape';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { groundFire } from '../src/skills';
import { obstacleClearance } from '../src/tank-shape';
import { packets, transfer } from './campaign-packets';

function advance(s:CoopSimulation,frames:number){
  for(let i=0;i<frames;i++)s.updateAll(1/60,new Map());
}
function start(age=209){
  const {sim:s,driver}=practiceCampaign('assault',30);
  driver.shield=100;
  advance(s,age);
  const op=s.expedition!.operation!,a=op.arsenal!;
  const e=s.enemies.find(q=>q.kind==='factory')!;
  return {s,op,a,e,p:driver.tank,g:op.production!.cycle as Batch};
}

test('the crane lifts one real obstacle while the carrier moves, builds and fires',()=>{
  const {s,a,e,op,g}=start();
  const m=a.load!;
  assert.equal(m.mode,'throw');
  assert.ok(m.cargo&&!s.obstacles.some(o=>o.id===m.cargo!.id));
  assert.ok(a.travel>3&&a.guns.some(gun=>gun.fired>0));
  assert.equal(g.mobile,true);assert.ok(g.lines.some(l=>l.start<op.tick&&l.result==='pending'));
  assert.equal(a.parts[4].hp,0);
  const next=transfer(s),remaining=m.end-op.tick;
  for(const sim of [s,next]){
    advance(sim,remaining);
    assert.equal(sim.expedition!.operation!.arsenal!.load,undefined);
    assert.ok(sim.obstacles.filter(o=>o.id===m.cargo!.id).length<=1);
    packets(sim);
  }
  assert.deepEqual(next.obstacles,s.obstacles);
  assert.equal(next.enemies[0].hp,e.hp);
});
test('a thrown container deals 55 once on impact and a severed load still deals 38',()=>{
  for(const cut of [false,true]){
    const {s,e,a,op,p}=start(cut?152:265),m=a.load!;
    if(cut){
      const hook=fixtures(op,e).find(q=>q.kind==='rope'&&!('y' in q.p))!;
      assert.ok(strikeArsenal(s,op,e,hook.p,0,p.id,25));
    }
    advance(s,m.end-op.tick-1);
    const next=transfer(s);
    for(const sim of [s,next]){
      const at=m.cut??m.target,driver=sim.members.get(p.id)!;
      driver.shield=0;Object.assign(driver.tank,{x:at.x,z:at.z});
      // The default practice build starts with Guard. Check both base and mitigated hits.
      if(sim===s)delete driver.tank.tactic;
      else assert.equal(driver.tank.tactic,'guard');
      sim.bullets=[];sim.drainEvents();advance(sim,2);
      const hits=sim.drainEvents().filter(v=>v.type==='hit'&&v.target===p.id&&v.weapon==='factory');
      assert.equal(hits.length,1);
      assert.equal(hits[0].damage,(cut?38:55)*(sim===s?1:.8));
    }
  }
});
test('a real shot at the release drops the load once, stalls both guns and doubles follow-up damage',()=>{
  const {s,op,e,p,a}=start();
  const hook=fixtures(op,e).find(q=>q.kind==='rope'&&!('y' in q.p))!;
  const hp=e.hp;
  s.shoot(p,'roma',21,false,'roma',e.angle+Math.PI);
  const b=s.bullets.find(q=>q.owner==='roma')!;
  Object.assign(b,{x:hook.p.x,z:hook.p.z});
  advance(s,1);
  assert.ok(a.load?.cut);assert.equal(a.load.cut.by,p.id);
  assert.equal(e.hp,hp);
  const next=transfer(s);
  for(const sim of [s,next]){
    advance(sim,DOCK.drop);
    const stage=sim.expedition!.operation!,rig=stage.arsenal!,carrier=sim.enemies.find(q=>q.kind==='factory')!;
    assert.equal(rig.hot,stage.tick+DOCK.hot);assert.equal(carrier.hp,hp-260);
    assert.equal(rig.load,undefined);
    const shots=rig.guns.map(g=>g.fired);
    sim.hurtEnemy(carrier,12,sim.player,'roma',p.id,'arc',false);
    assert.equal(carrier.hp,hp-284);
    advance(sim,DOCK.hot-1);assert.deepEqual(rig.guns.map(g=>g.fired),shots);
    packets(sim);
  }
});
test('the front turrets do not shield the yellow joints from aimed shots on the real pier',()=>{
  const {s,g,p,op}=start(119);
  for(let i=op.tick;i<g.end;i++){
    const l=g.lines.find(q=>exposed(q,op.tick));
    const input=l?{...emptyInput(),fire:true,aim:hinge(g,l)}:emptyInput();
    s.updateAll(1/60,new Map([[p.id,input]]));
  }
  assert.equal(op.production!.stopped,2);
  assert.deepEqual(g.lines.map(l=>l.hits),[2,2]);
  assert.equal(s.score,200);packets(s);
});
test('a near-ready tank can explode only once and spends just its own wave slot',()=>{
  const {s,op,g,e,p}=start(226);
  const spot=bay(g,g.lines[0]),before=s.remainingToSpawn,hp=e.hp;
  assert.ok(strikeArsenal(s,op,e,spot,0,p.id,10));
  assert.equal(e.hp,hp-152);assert.equal(s.score,100);assert.equal(s.kills,0);
  assert.equal(strikeArsenal(s,op,e,spot,0,p.id,10),false);
  assert.equal(s.remainingToSpawn,before-1);assert.equal(g.lines[1].result,'pending');
  assert.equal(transfer(s).expedition!.operation!.production!.stopped,1);
});
test('the two front guns and tracks can be disabled and the roof gun is completed in battle',()=>{
  const {s,a,e,op,p}=start(106);
  const x=gunBase(e,0);
  strikeArsenal(s,op,e,x,0,p.id,100);
  for(const q of fixtures(op,e))if(q.kind==='part'&&[2,3].includes(q.index))
    strikeArsenal(s,op,e,q.p,0,p.id,150);
  const next=transfer(s),rig=next.expedition!.operation!.arsenal!;
  advance(next,60);const travelled=rig.travel;
  advance(next,DOCK.repair-61);
  assert.equal(rig.travel,travelled);assert.equal(rig.guns[0].fired,0);
  assert.equal(rig.parts[0].hp,0);assert.ok(rig.guns[1].fired);
  advance(next,1);assert.equal(rig.parts[0].hp,DOCK.armour[0]);
  advance(next,a.parts[4].until-next.expedition!.operation!.tick-1);
  assert.equal(rig.parts[4].hp,0);advance(next,1);assert.equal(rig.parts[4].hp,DOCK.armour[4]);
  packets(next);
});
test('phase changes preserve a committed throw, speed up new orders and unlock the swinging container',()=>{
  const {s,a,e,op,g}=start();
  const m=a.load!;
  e.hp=e.maxHp*.64;advance(s,1);
  assert.equal(op.phase,2);assert.equal(a.load,m);assert.equal(g.lines[0].frames,120);
  advance(s,g.recover-op.tick+1);
  assert.equal((op.production!.cycle as Batch).lines[0].frames,60);
  e.hp=e.maxHp*.29;advance(s,1);assert.equal(op.phase,3);
  for(let i=0;i<160&&a.load?.mode!=='swing';i++)advance(s,1);
  assert.equal(a.load?.mode,'swing');
  const next=transfer(s);advance(next,100);packets(next);
});
test('the ram stops at the tank instead of driving through it and hitting twice',()=>{
  const {s,p,e,a}=start(95);
  s.obstacles=[];Object.assign(e,{x:0,z:0,angle:0,bodyAngle:0,hp:e.maxHp*.6});
  Object.assign(p,{x:0,z:10});a.next=96;advance(s,1);
  const m=a.load!;assert.equal(m.mode,'ram');
  advance(s,m.end-m.start-1);
  assert.deepEqual(m.victims,[p.id]);
  assert.ok(obstacleClearance(p.x,p.z,dockHull(e))>.5);
  assert.equal(a.speed,0);packets(s);
});
test('artillery hits the wide deck even where the centre is outside the blast',()=>{
  const {sim:s,driver}=practiceCampaign('artillery',30);
  advance(s,106);
  const e=s.enemies.find(q=>q.kind==='factory')!,p=driver.tank,hp=e.hp;
  const at=gunBase(e,0);
  p.cast={...at,r:1,damage:95,until:s.elapsed,from:{x:p.x,z:p.z,y:1}};
  groundFire(s,p);
  assert.equal(e.hp,hp-95);assert.equal(s.expedition!.operation!.arsenal!.parts[0].hp,0);
});
test('both wire formats reject extra guns, duplicate cargo, impossible drops and invalid repairs',()=>{
  const {s}=start();
  for(const mutate of [
    (a:any)=>a.guns.push(a.guns[0]),(a:any)=>a.parts[0].hp=10000,
    (a:any)=>a.parts[0].until=500,(a:any)=>a.load.fire++,
    (a:any)=>a.load.cargo.id=s.obstacles.find(o=>o.id>=500&&o.id<512)!.id,
    (a:any)=>a.load.cut={at:200,x:0,z:0,y:50,by:-1},(a:any)=>a.load.victims=[-1,-1],
  ]){
    const {snap,cp,context}=packets(s);
    mutate(snap.state.expedition!.operation!.arsenal);
    mutate(cp.simulation.core.expedition!.operation!.arsenal);
    assert.ok(!validSnapshot(snap,context));assert.ok(!validCheckpoint(cp,context));
  }
});
