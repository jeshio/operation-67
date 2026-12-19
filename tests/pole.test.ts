import test from 'node:test';
import assert from 'node:assert/strict';
import type { CoopSimulation } from '../src/coop';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { packets, transfer } from './campaign-packets';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { hitPole } from '../src/pole';
import { FLARE, flareDelay, dazzled, clearView, cloudsAt, combined, consoles, jammed, lockTime, packStep, ORBIT, POLE, poleSalvo,
  reactor, protectedAt, wallBurns, wallGap } from '../src/pole-shape';
import { interceptSeeker } from '../src/hurricane';
import { canIntercept, lowFlight, relative, seekerY } from '../src/hurricane-shape';
import { emptyInput } from '../src/simulation';
import { buildGunner } from '../src/ranged-model';
import { PolarView } from '../src/polar-view';
import { RangedWarning } from '../src/ranged-warning';

function setup(phase:1|2|3=1,series=0,n=1){
  const {sim:s,driver}=practiceCampaign('assault',50);
  const op=s.expedition!.operation!,p=op.pole!,w=op.polar!;
  for(let j=1;j<n;j++){
    const other=s.addMember(-1-j,'Друг '+j,j);s.assignRole(other,'scout');
  }
  s.spawnTimer=999;s.obstacles=[];
  for(const [j,m] of [...s.members.values()].entries()){
    m.shield=99;Object.assign(m.tank,{x:j*3,z:9});
  }
  const e=s.createEnemy('hail',{x:0,z:-12});e.bodyAngle=e.angle=0;
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  if(phase!==1){op.phase=phase;e.hp=e.maxHp*(phase===2?.5:.24);e.enraged=true;}
  if(series){w.series=series;w.stage=phase;}
  s.drainEvents();return {s,e,op,p,w,driver};
}
function step(s:CoopSimulation,n=1){for(let i=0;i<n;i++)s.updateAll(1/60,new Map());}
function until(s:CoopSimulation,t:number){step(s,t-s.expedition!.operation!.tick);}
test('Pole · actual attacks and origins survive snapshots and a new host in all three phases',()=>{
  for(const [phase,series,n] of [[1,1,4],[1,3,1],[2,1,3],[2,3,4],[2,4,2],[2,5,1],[3,0,4],[3,1,1],[3,2,4]] as const){
    const {s,p,op}=setup(phase,series,n);
    step(s,12);const g=poleSalvo(op)!;
    assert.ok(g);const action=p.order!.action;
    const view=new PolarView(),warning=new RangedWarning(),machine=buildGunner('hail',3);
    const draw=()=>{view.update(s,false,false);warning.update(s);machine.update(s.enemies[0],op,false);};
    draw();until(s,g.fire-1);
    const next=transfer(s);
    for(const tick of [g.fire,g.fire+59,g.fire+66,g.fire+99,g.end-1]){
      if(tick<=op.tick||!p.order)continue;
      until(s,tick);until(next,tick);draw();packets(s);
      assert.deepEqual(next.expedition!.operation,s.expedition!.operation,action);
      assert.deepEqual(next.hazards,s.hazards,action);
    }
    until(s,g.recover);packets(s);
    if(phase>1)assert.ok(p.travel>0,action);
  }
});
test('Pole · solo keeps a past position, pairs track two drivers, group size sets lock time',()=>{
  for(const n of [1,2,3,4]){
    const {s,op,driver}=setup(2,0,n);
    step(s);const g=poleSalvo(op)!;
    assert.equal(g.fire-g.start,lockTime(n)+ORBIT.lift);
    const saved={...g.orbital!.second!};
    driver.tank.x=-9;step(s);
    assert.equal(g.center.x,-9);
    assert.equal(g.orbital!.second!.x,n===1?0:3);assert.deepEqual(g.orbital!.second,saved);
    assert.equal(combined(g),false);packets(s);
  }
});
test('Pole · overlapped designators create one heavy strike without a second centre hit',()=>{
  const {s,op,p,driver}=setup(2);step(s);
  const g=poleSalvo(op)!;
  until(s,g.fire);assert.equal(combined(g),true);
  assert.equal(s.hazards.filter(h=>h.pole==='merged').length,1);
  assert.equal(s.hazards.filter(h=>h.pole==='orbit').length,0);
  driver.shield=0;delete driver.tank.tactic;const before=driver.tank.hp;
  until(s,g.end);assert.equal(before-driver.tank.hp,75);assert.equal(p.craters.length,1);
});
test('Pole · one station budget, eight seconds of suppression, dome covers only its radius and expires',()=>{
  for(const i of [1,2]){
    const {s,p,w,op,driver}=setup();Object.assign(driver.tank,consoles[i]);step(s,POLE.hold);
    assert.equal(p.lastPanel,i);assert.equal(p.energy,POLE.hold+POLE.recharge);
    assert.equal(jammed(op),i===1);assert.equal(protectedAt(op,driver.tank),i===2);
    if(i===2)assert.equal(protectedAt(op,relative(driver.tank,0,0,5.6)),false);
    Object.assign(driver.tank,consoles[0]);step(s,POLE.hold);assert.equal(w.ready,0);
    const next=transfer(s),n=next.expedition!.operation!;
    until(next,POLE.hold+(i===1?POLE.suppress:POLE.dome));
    assert.equal(protectedAt(n,consoles[2]),false);assert.equal(jammed(n),false);
    if(i===1)assert.equal(next.hazards.some(h=>h.pole==='orbit'),false);
  }
});
test('Pole · a guided salvo assigns each driver a missile, armour faces forward and ally saves charge mode 67',()=>{
  for(const n of [1,2,3,4]){
    const {s,p,op}=setup(2,5,n);step(s);
    const g=poleSalvo(op)!;
    for(let i=0;i<=n;i++){
      until(s,g.fire+i*packStep(n));
      const j=p.guided.findIndex(q=>q.slot===i),q=p.guided[j];assert.ok(q);
      assert.equal(q.target,-1-i%n);assert.equal(q.armor,Math.min(3,n));
      if(i<n)assert.equal(q.mode,'chase');else assert.notEqual(q.mode,'chase');
      packets(s);
      if(n===1){interceptSeeker(s,j,-1,relative(q,q.angle,0,2));assert.ok(!p.guided.length);continue;}
      const m=s.members.get(q.target===-1?-2:-1)!;
      const charge=m.charge;
      interceptSeeker(s,j,m.id,relative(q,q.angle,0,2));assert.equal(q.armor,Math.min(3,n)-1);
      assert.equal(m.charge,charge);assert.ok(p.guided.includes(q));
      interceptSeeker(s,j,m.id,relative(q,q.angle,2,0));assert.ok(!p.guided.includes(q));
      assert.equal(m.charge,charge+7);
    }
  }
});
test('Pole · hit locations rotate with the hull, repair can be interrupted and the reactor opens',()=>{
  const {s,e,p,op}=setup();step(s);
  const hit=(x:number,z:number)=>hitPole(s,op,e,relative(e,e.bodyAngle,x,z),500,true);
  hit(-3,4);assert.equal(p.hp[0],0);step(s);assert.equal(p.fixing,0);packets(s);
  assert.equal(hit(-3,4),1);assert.equal(p.fixing,0);assert.equal(hit(3,4),2);assert.equal(p.fixing,-1);assert.ok(reactor(op));
  assert.equal(hit(0,6),2.5);step(s,POLE.opening);assert.equal(p.fixing,0);
  assert.equal(reactor(op),false);hit(0,6);assert.ok(jammed(op));
  e.bodyAngle=1.12;
  hit(-4,0);hit(4,0);assert.equal(p.hp[5]+p.hp[6],0);assert.ok(reactor(op));
  hit(-3,-5);hit(3,-5);assert.equal(hit(3,5),2);hit(3,5);assert.ok(p.hp.every(n=>n===0));
});
test('Pole · thermal gaps overlap for 12 ticks, then the old crossing starts to burn',()=>{
  const {s,p,op}=setup(2,3);step(s);const g=poleSalvo(op)!;until(s,g.fire);
  const w=p.wall!,at=(age:number)=>relative(w,w.angle,wallGap(age),0);
  assert.equal(wallBurns(w,at(0),w.start+71),false);
  assert.equal(wallBurns(w,at(0),w.start+72),true);
  assert.equal(wallBurns(w,at(60),w.start+72),false);
  until(s,w.start+POLE.wall);assert.equal(p.wall,undefined);
});
test('Pole · clouds obscure long lines of sight but retain the close silhouette',()=>{
  const {op}=setup();const cells=cloudsAt(0,1);assert.equal(cells.length,3);assert.equal(cloudsAt(0,4).length,5);
  const c=cells[1];
  assert.equal(clearView(op,{x:c.x-9,z:c.z},{x:c.x+9,z:c.z}),false);
  assert.equal(clearView(op,c,{x:c.x+4,z:c.z}),true);
  assert.notDeepEqual(c,cloudsAt(300,1)[1]);
});
test('Pole · host migration rejects inflated parts, an invented launch mode and extra bodies',()=>{
  const {s,op}=setup(3,0,3);step(s);until(s,poleSalvo(op)!.fire);
  for(const forge of [(p:typeof op.pole)=>p!.hp[0]++,(p:typeof op.pole)=>p!.guided[0].mode='lead',
    (p:typeof op.pole)=>p!.guided.push({...p!.guided[0]})]){
    const {cp,snap,context}=packets(s);
    forge(cp.simulation.core.expedition!.operation!.pole);forge(snap.state.expedition!.operation!.pole);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});

test('Pole · falling below 30% interrupts a live pack and transfers the final state through the wreck',()=>{
  const {s,p,e,op}=setup(2,5,2);step(s);until(s,poleSalvo(op)!.fire+1);
  assert.ok(p.guided.length);
  e.hp=e.maxHp*.29;step(s);
  assert.equal(op.pending,3);assert.equal(p.guided.length,0);assert.equal(p.order,undefined);packets(s);
  until(s,op.changingUntil!);
  assert.equal(op.phase,3);assert.ok(reactor(op));assert.equal(op.pole!.order!.action,'fall');
  assert.equal(p.fixing,-1);packets(s);
  p.hits=[{id:-1,until:op.tick+8}];
  s.killEnemy(e);step(s);const next=transfer(s);
  step(next,235);packets(next);
  assert.equal(next.expedition!.operation!.pole!.hits.length,0);
  assert.equal(next.breakTime,0);assert.ok(!next.members.get(-1)!.offer);
  const view=new PolarView();view.update(next,false,false);
  step(next,100);packets(next);
});
test('Pole · an interrupted uplink changes attack promptly and a shot at the antenna cannot stall repairs',()=>{
  const {s,p,e,op}=setup();
  step(s,120);
  hitPole(s,op,e,relative(e,0,0,6),500,true);step(s);
  const g=poleSalvo(op)!;assert.ok(p.order?.muted);
  assert.equal(g.recover-op.tick,54);
  const q=transfer(s);
  for(const sim of [s,q]){
    step(sim,79);
    const state=sim.expedition!.operation!;
    assert.equal(state.pole!.order?.action,'trace');
    assert.equal(state.pole!.fixing,4);
    for(let i=0;i<12;i++){
      hitPole(sim,state,sim.enemies[0],relative(sim.enemies[0],0,0,6),20,true);step(sim,20);
      assert.equal(state.pole!.fixing,4);assert.equal(reactor(state),false);
    }
    until(sim,state.pole!.repairAt);assert.equal(state.pole!.hp[4],POLE.hp[4]);packets(sim);
  }
});
test('Pole · a dormant station gets targeted, a dome takes the blow and an unshielded station goes offline',()=>{
  for(const i of [1,2]){
    const {s,p,op,driver}=setup(2,4);
    p.lastPanel=i;Object.assign(driver.tank,consoles[i]);step(s,145);
    const strike=s.hazards.find(h=>h.pole==='panel');assert.ok(strike);
    assert.equal(strike.x,consoles[i].x);
    const q=transfer(s);until(q,235);
    assert.equal(q.expedition!.operation!.pole!.disabled[i]>op.tick,i===1);packets(q);
  }
});
test('Pole · the tracking beam follows the driver without showing the predicted strike until lock',()=>{
  const {s,driver,op}=setup();step(s);
  const g=poleSalvo(op)!,warning=new RangedWarning();
  until(s,g.fire-ORBIT.lift-50);
  let x=g.center.x;
  for(let i=0;i<49;i++){
    driver.tank.x+=i<9?-.1:.1;step(s);
    warning.update(s);
    assert.equal(warning.marks.count,0);
    assert.ok(Math.abs(g.center.x-x)<=.101);
    assert.ok(Math.abs(g.center.x-driver.tank.x)<.5);
    x=g.center.x;
  }
  driver.tank.x+=.1;step(s);warning.update(s);
  assert.ok(warning.marks.count>0);
  assert.ok(g.center.x>driver.tank.x+5);
  const lock=op.tick,at={...g.center};driver.tank.x-=.3;
  until(s,g.fire);assert.deepEqual(g.center,at);
  assert.equal(op.tick-lock+s.hazards.find(h=>h.pole==='orbit')!.delay*60,57);
});
test('Pole · flares blind only exposed drivers before launching a pair, including on a new host',()=>{
  const {s,p,driver,op}=setup(1,0,4);
  Object.assign(driver.tank,{x:0,z:-2});
  Object.assign(s.members.get(-2)!.tank,{x:9,z:-12});
  Object.assign(s.members.get(-3)!.tank,{x:-9,z:-12});
  until(s,FLARE.ready);const f=p.flare!;
  assert.ok(f);assert.deepEqual(f.targets,[]);
  // The second driver gets cover after ejection, the third backs away.
  s.obstacles=[{id:712,x:7,z:-12,w:1,d:3,hp:220,kind:'crate'}];
  s.members.get(-3)!.tank.x=-15;
  until(s,f.start+FLARE.burst-1);
  const next=transfer(s);
  for(const sim of [s,next]){
    const o=sim.expedition!.operation!,b=o.pole!;
    assert.equal(dazzled(b,o.tick,-1),false);
    step(sim);assert.deepEqual(b.flare!.targets,[-1]);
    assert.ok(dazzled(b,o.tick,-1));
    for(const id of [-2,-3,-4])assert.equal(dazzled(b,o.tick,id),false);
    until(sim,f.start+FLARE.launch-1);assert.ok(!b.guided.length);
    const view=new PolarView();view.update(sim,false,false);
    for(let i=0;i<2;i++){
      until(sim,f.start+flareDelay(1,i));assert.ok(dazzled(b,o.tick,-1));
      const q=b.guided.find(q=>q.slot===FLARE.firstSlot+i)!;
      assert.equal(q.target,-1);assert.equal(q.mode,'chase');assert.equal(q.start,o.tick);
      view.update(sim,true,true);packets(sim);
    }
    until(sim,f.start+FLARE.burst+143);assert.ok(dazzled(b,o.tick,-1));
    step(sim);assert.equal(dazzled(b,o.tick,-1),false);
    assert.equal(b.flare!.start,f.start);
  }
  assert.deepEqual(p.guided,next.expedition!.operation!.pole!.guided);
  assert.equal(s.drainEvents().filter(q=>q.weapon==='seek').length,2);
});
test('Pole · a close driver can clear the burst, and the satellite warning never gets flashed out',()=>{
  const {s,p,driver}=setup();
  driver.tank.z=-2;until(s,FLARE.ready+3);
  const f=p.flare!;
  s.updateAll(1/60,new Map([[-1,{...emptyInput(),z:1,dash:true}]]));
  until(s,f.start+FLARE.launch+40);
  assert.deepEqual(f.targets,[]);assert.equal(p.guided.length,0);
  const other=setup();step(other.s);
  const g=poleSalvo(other.op)!;
  until(other.s,g.fire-ORBIT.lift-50);
  other.driver.tank.z=-2;until(other.s,g.end-1);
  assert.ok(!other.p.flare);
});
test('Pole · defensive rockets keep their own timing through reload and reject false launches',()=>{
  const {s,p,op,driver}=setup(1,0,2);
  step(s);const g=poleSalvo(op)!;
  until(s,g.end+38);driver.tank.z=-2;
  Object.assign(s.members.get(-2)!.tank,{x:9,z:-12});step(s);
  const f=p.flare!;assert.ok(f);
  until(s,g.recover);
  assert.ok(!p.order);assert.deepEqual(p.guided.map(q=>q.target),[-1,-2]);
  const next=transfer(s);
  for(const forge of [(p:typeof op.pole)=>p!.guided[0].start++,(p:typeof op.pole)=>p!.flare!.targets[1]=-1,
    (p:typeof op.pole)=>p!.guided[1].target=-1,(p:typeof op.pole)=>delete p!.flare]){
    const {cp,snap,context}=packets(s);
    forge(cp.simulation.core.expedition!.operation!.pole);forge(snap.state.expedition!.operation!.pole);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
  const before=p.guided[0].z;
  step(s,24);step(next,24);assert.notEqual(p.guided[0].z,before);
  assert.deepEqual(p.guided,next.expedition!.operation!.pole!.guided);
  s.killEnemy(s.enemies[0]);assert.ok(!p.flare&&!p.guided.length);packets(s);
});
test('Pole · orbital lock leads sustained driving, then keeps the marked impact when the tank turns',()=>{
  const {s,op,driver}=setup();step(s);
  const g=poleSalvo(op)!;
  until(s,g.fire-ORBIT.lift-42);
  for(let i=0;i<42;i++){driver.tank.x+=.1;step(s);}
  const lock={...g.center};
  assert.ok(Math.abs(lock.x-driver.tank.x-6*(ORBIT.flight+ORBIT.lift)/60)<.02);
  const next=transfer(s);
  for(const sim of [s,next]){
    for(let j=0;j<ORBIT.lift;j++){sim.members.get(-1)!.tank.x-=.1;step(sim);}
    assert.deepEqual(poleSalvo(sim.expedition!.operation!)!.center,lock);
    assert.equal(sim.hazards.find(h=>h.pole==='orbit')!.x,lock.x);
  }
});
test('Pole · the real perimeter loop gets hit on analog and keyboard, reversing after lock still evades',()=>{
  for(const keys of [false,true])for(const dir of [-1,1]){
    const {sim:s,driver}=practiceCampaign('assault',50);
    const op=s.expedition!.operation!;
    for(let i=0;i<300&&!s.enemies.some(e=>e.kind==='hail');i++)step(s);
    s.spawnTimer=999;driver.shield=0;
    // An inscribed octagon with 170 ticks per side fits outside all seven shelters.
    const speed=7.7/60,period=170,angle=keys?-dir*Math.PI/8:0;
    const r=keys?period*speed/(2*Math.sin(Math.PI/8)):26;
    Object.assign(driver.tank,{x:Math.sin(angle)*r,z:Math.cos(angle)*r});
    const drive=(sim:CoopSimulation,i:number,sign=dir)=>{
      const a=dir*(keys?Math.floor(i/period)*Math.PI/4:(i+.5)*speed/r);
      sim.updateAll(1/60,new Map([[-1,{...emptyInput(),x:sign*Math.cos(a),z:-sign*Math.sin(a)}]]));
    };
    let i=0;
    do{drive(s,i++);}while(i<600&&op.tick<poleSalvo(op)!.fire-ORBIT.lift);
    const g=poleSalvo(op)!,lock={...g.center};
    assert.equal(op.tick,g.fire-ORBIT.lift);
    if(keys)assert.equal(op.pole!.motion[0].corner?.period,period);
    const escape=transfer(s);
    for(;op.tick<g.fire+ORBIT.flight+2;i++){
      drive(s,i);drive(escape,i,-dir);
    }
    assert.deepEqual(poleSalvo(escape.expedition!.operation!)!.center,lock);
    const hit=(sim:CoopSimulation)=>sim.drainEvents().find(e=>e.type==='hit'&&e.target===-1&&e.weapon==='orbital');
    assert.ok((hit(s)?.damage??0)>25);
    assert.equal(hit(escape),undefined);
  }
});
test('Pole · the curtain closes the straight lane and reacquires the second salvo after a turn',()=>{
  const {s,op,driver,p}=setup(1,3);driver.tank.x=-8;step(s);
  const g=poleSalvo(op)!;
  until(s,g.fire-POLE.curtainLock-40);
  for(let i=0;i<40;i++){driver.tank.x+=.1;step(s);}
  assert.ok(Math.abs(g.center.x-driver.tank.x-7)<.02);
  assert.ok(p.order!.bank&&p.order!.gap);
  const gap=relative(g.center,Math.PI/2,p.order!.gap,0);
  for(let i=0;i<POLE.curtainLock;i++){driver.tank.x+=.1;step(s);}
  assert.ok(s.hazards.some(h=>Math.abs(h.x-g.center.x)<.01&&Math.abs(h.z-9)<.01));
  assert.ok(s.hazards.every(h=>Math.hypot(h.x-gap.x,h.z-gap.z)>h.radius));
  const next=transfer(s);
  for(const sim of [s,next]){
    const tank=sim.members.get(-1)!.tank;
    for(let i=0;i<POLE.secondShot;i++){tank.z-=.1;step(sim);}
    const q=sim.expedition!.operation!.pole!.order!.follow!;
    assert.ok(q.z<tank.z-4);
    assert.ok(sim.hazards.some(h=>h.x===q.x&&h.z===q.z));packets(sim);
  }
  assert.deepEqual(s.hazards,next.hazards);
});
test('Pole · the first trace also launches a hunt and a broken dish leaves autonomous pursuit',()=>{
  const {s,op,p,driver}=setup(1,1);
  p.hp[4]=0;step(s);const g=poleSalvo(op)!;
  until(s,g.fire);const q=p.guided[0];
  assert.ok(q&&q.mode==='chase');
  assert.equal(canIntercept(q,op.tick),false);
  const initial=q.angle;
  for(let j=0;j<52;j++){driver.tank.x+=.102;step(s);}
  assert.ok(q.aim.x>=driver.tank.x);
  assert.ok(Math.abs(q.angle-initial)>.4);
  const angle=q.angle;p.suppress=op.tick+90;step(s,10);
  assert.equal(q.angle,angle);
  assert.equal(canIntercept(q,q.start+q.dive-1),true);
  assert.equal(lowFlight(q,q.start+q.dive-1),false);
  assert.equal(lowFlight(q,q.start+q.dive),true);
  assert.ok(Math.abs(seekerY(q.dive,q)-1.1)<1e-7);
});
test('Pole · the same missile banks back for another pass after a real dash, including through migration',()=>{
  const {s,op,p,driver}=setup(2,5);step(s);
  const g=poleSalvo(op)!;until(s,g.fire);
  const q=p.guided[0],gap=()=>Math.hypot(q.x-driver.tank.x,q.z-driver.tank.z);
  while(op.tick<g.fire+190&&gap()>2.5)step(s);
  assert.ok(gap()<=2.5&&p.guided.includes(q));
  const angle=q.angle;
  s.updateAll(1/60,new Map([[-1,{...emptyInput(),x:-1,z:-.48,dash:true}]]));
  step(s,14);assert.ok(gap()>3.5&&p.guided.includes(q));
  const migrated=transfer(s);let turn=0,near=Infinity;
  for(let i=0;i<120&&p.guided.includes(q);i++){
    step(s);step(migrated);
    turn=Math.max(turn,Math.abs(Math.atan2(Math.sin(q.angle-angle),Math.cos(q.angle-angle))));
    near=Math.min(near,gap());
  }
  assert.ok(turn>Math.PI*.83);assert.ok(near<1.1);
  assert.deepEqual(migrated.expedition!.operation!.pole!.guided,p.guided);
});
test('Pole · a quick first phase goes into pursuit instead of a second satellite countdown',()=>{
  const {s,e,p,op}=setup();
  step(s,60);assert.equal(p.order?.action,'orbit');
  e.hp=e.maxHp*.6;
  for(let i=0;i<900&&op.phase===1;i++)step(s);
  assert.equal(op.phase,2);assert.equal(p.order?.action,'curtain');
  const g=poleSalvo(op)!;
  until(s,g.fire+packStep(1));
  assert.ok(p.guided.some(q=>q.mode==='lead'));packets(s);
});
test('Pole · the first trail rocket demolishes a station wall or an outer shelter on impact',()=>{
  for(const id of [407,420]){
    const {s,driver,op}=setup(1,1);
    s.obstacles=practiceCampaign('assault',50).sim.obstacles;
    const wall=s.obstacles.find(o=>o.id===id)!;
    Object.assign(driver.tank,{x:wall.x,z:wall.z-wall.d/2-1.2});
    step(s);const g=poleSalvo(op)!;
    until(s,g.fire+59);
    assert.equal(wall.hp,id===407?235:310);
    const next=transfer(s);
    for(const sim of [s,next]){
      sim.drainEvents();step(sim);
      assert.ok(!sim.obstacles.some(o=>o.id===id));
      assert.equal(sim.drainEvents().filter(e=>e.type==='crate'&&e.target===id).length,1);
      packets(sim);
    }
    assert.deepEqual(s.obstacles,next.obstacles);
  }
});
test('Pole · gunfire can intercept a descending hunter and close cover stops a low one',()=>{
  for(const shot of [true,false]){
    const {s,p,op,driver}=setup(2,5);
    if(shot)driver.tank.z=13; // Let the descending rocket clear the hull before firing.
    step(s);until(s,poleSalvo(op)!.fire);
    const q=p.guided[0];
    if(shot){
      until(s,q.start+q.dive-1);
      assert.ok(!lowFlight(q,op.tick)&&canIntercept(q,op.tick));
      s.bullets=[{id:888,owner:'roma',source:-1,x:q.x,z:q.z+1.2,vx:0,vz:-120,damage:10,life:1,power:false}];
      s.updateBullets(1/60);
      assert.ok(s.drainEvents().some(e=>e.weapon==='intercept'));
    }else{
      until(s,q.start+q.dive);
      Object.assign(q,{x:0,z:6.23,angle:0});
      const wall={id:712,x:0,z:7,w:3,d:1,hp:220,kind:'crate' as const};
      s.obstacles=[wall];step(s);
      assert.equal(wall.hp,0);assert.ok(!s.obstacles.includes(wall));
      assert.equal(s.drainEvents().filter(e=>e.type==='crate'&&e.target===wall.id).length,1);
    }
    assert.ok(!p.guided.includes(q));
  }
});
test('Pole · motion estimates and the descent timer are bounded on the wire',()=>{
  const {s,op}=setup(2,5);step(s);until(s,poleSalvo(op)!.fire);
  for(const forge of [(p:typeof op.pole)=>p!.motion[0].vx=24,(p:typeof op.pole)=>p!.motion[0].turn=8,
    (p:typeof op.pole)=>p!.motion[0].corner={age:15,period:15,angle:1},(p:typeof op.pole)=>p!.motion.push({...p!.motion[0]}),
    (p:typeof op.pole)=>p!.guided[0].dive=POLE.maxDive+1]){
    const {cp,snap,context}=packets(s);
    forge(cp.simulation.core.expedition!.operation!.pole);forge(snap.state.expedition!.operation!.pole);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});
