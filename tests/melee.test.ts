import test from 'node:test';
import assert from 'node:assert/strict';
import { borerShake } from '../src/borer-camera';
import { buildBorer } from '../src/borer-model';
import { CONFIG } from '../src/config';
import { millStacks, onLand } from '../src/arenas';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { CoopSimulation } from '../src/coop';
import { emptyInput, type Point } from '../src/simulation';
import { vulnerability } from '../src/tactics';
import { BORER, borerCues, breakerDeath, boreDelay, blade, DISC, drive, guiding, mountedBlade, RAM, returnAt, swingAt, wingStart, type Charge, type Sweep } from '../src/melee-shape';
import { enemyHitTime, obstacleClearance } from '../src/tank-shape';
import { HostSimulation } from '../src/net/host';
import { pack, unpack } from '../src/net/codec';
import { validCheckpoint, validSnapshot } from '../src/net/validation';

const context={matchId:'tools',round:1,hostEpoch:1,battleMode:'coop' as const,
  players:[{id:-1,name:'Рома',role:'assault' as const,skin:0,present:true,connected:true,foreground:true}]};
function setup(wave:number,d:number,second=false,role:'assault'|'guardian'='assault'){
  const {sim:s,driver}=practiceCampaign(role,wave);
  const op=s.expedition!.operation!;
  s.spawnTimer=999;s.obstacles=s.obstacles.filter(o=>wave===35&&(o.id===350||o.id===351));driver.shield=0;
  const p=driver.tank;Object.assign(p,{x:d/2,z:0});
  const e=s.createEnemy(s.wavePlan.bosses[0],{x:-d/2,z:0});
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  if(second){op.phase=2;e.hp=e.maxHp*.45;e.enraged=true;}
  s.drainEvents();
  return {s,e,op,p,driver};
}
function step(s:CoopSimulation,n=1,x=0,z=0){
  const input=new Map([[-1,{...emptyInput(),x,z}]]);
  for(let i=0;i<n;i++)s.updateAll(1/60,input);
}
const hits=(s:CoopSimulation)=>s.drainEvents().filter(e=>e.type==='hit'&&e.target===-1);
function until(s:CoopSimulation,t:number){step(s,t-s.expedition!.operation!.tick);}
function transfer(s:CoopSimulation){
  const h=new HostSimulation();h.context={matchId:context.matchId,round:1,hostEpoch:1};h.sim=s;h.tick=s.tick;
  const snapshot=unpack(pack(h.snapshot())),cp=unpack(pack(h.checkpoint()));
  assert.ok(validSnapshot(snapshot,context));assert.ok(validCheckpoint(cp,context));
  assert.deepEqual(snapshot.state.expedition!.operation,cp.simulation.core.expedition!.operation);
  const next=new HostSimulation();
  next.load({...context,hostEpoch:2,host:-1,checkpoint:cp,nonce:'next'});
  return next.sim;
}
test('a drill picks a clear run to another driver when the nearest approach is blocked',()=>{
  const {s,e,p,op}=setup(5,9);
  const ally=s.addMember(-2,'Союзник',1);
  s.assignRole(ally,'assault');
  Object.assign(e,{x:1,z:0});Object.assign(p,{x:7,z:0});Object.assign(ally.tank,{x:1,z:9});
  s.obstacles=[{id:742,x:5.2,z:0,w:1,d:1,hp:Infinity,kind:'cover'}];
  step(s);
  assert.equal(op.melee?.target,ally.id);
});
test('the first saw closes to throw or rush, and both machines hit an idle tank on the crossing',()=>{
  for(const [wave,d] of [[3,14],[3,7],[5,20],[5,9]]){
    const {s,e,p,op}=setup(wave,d);
    step(s);assert.equal(!!op.melee,d===7||d===9);
    for(let t=0;t<600&&!op.melee;t++)step(s);
    const m=op.melee!;
    assert.ok(m);
    if(m.kind==='saw'){
      assert.equal(m.mill.mode,d===7?'rush':'chain');
      assert.equal(m.fire-m.lock,d===7?31:33);
      assert.equal(m.repeat,false);
      assert.ok(Math.hypot(p.x-e.x,p.z-e.z)<=10.64);
    }else{
      assert.ok(Math.hypot(p.x-e.x,p.z-e.z)<=RAM.run+RAM.tip);
      assert.equal(m.fire-m.lock,72);
    }
    until(s,m.fire-1);
    assert.equal(p.hp,100);
    until(s,m.end);assert.equal(hits(s).length,1);
    assert.ok(p.hp<100);
    assert.equal(vulnerability(e),wave===3?1.5:1);
  }
});

test('disc contact follows the edge, not the whole sector, including through a reverse swing handoff',()=>{
  const {s,p,op,e}=setup(18,3.4,true);
  p.bodyAngle=-Math.PI/2; // Keep the exposed rear out of the lethal double cut.
  step(s);
  const m=op.melee as Sweep;
  assert.equal(m.length,4.2);assert.ok(m.repeat);
  assert.equal(m.end-m.fire,39*2+18);
  until(s,m.fire+4);
  assert.equal(p.hp,100);
  const edge=blade(m,swingAt(m,op.tick));
  assert.equal(enemyHitTime(edge,edge,e,op),0);
  until(s,m.fire+DISC.sweep);
  assert.equal(hits(s).length,1);assert.equal(vulnerability(e),1);
  until(s,returnAt(m)-1);
  assert.equal(hits(s).length,0);
  const next=transfer(s);
  until(next,returnAt(m)+25);
  assert.equal(hits(next).length,1);
  const final=transfer(next);
  until(final,m.end);
  assert.equal(hits(final).length,0);
  assert.equal(vulnerability(final.enemies[0]),1.5);
  until(final,m.recover-1);assert.equal(vulnerability(final.enemies[0]),1.5);
  step(final);assert.equal(vulnerability(final.enemies[0]),1);
});
test('walking is enough to escape both attacks, and a locked heading never follows the driver',()=>{
  for(const [wave,d] of [[3,3],[5,9],[18,3.4],[20,9]]){
    const {s,p,op,e}=setup(wave,d,wave>=18);
    step(s,20);
    const m=op.melee!,angle=m.angle;
    // Back out of the advancing second cut. The old lateral route meets the blade.
    if(wave===18)step(s,36,1,0);
    else step(s,36,0,1);
    until(s,m.end);
    assert.equal(m.angle,angle);assert.equal(p.hp,100);
    if(wave===20){
      // A clean miss now starts a second, independently telegraphed charge.
      assert.equal(vulnerability(e),1);assert.equal(m.recover-m.end,BORER.turn);
      until(s,m.recover);
      assert.equal(e.attack,2);assert.ok(op.melee!.repeat);
      assert.equal(op.melee!.start,m.recover);
      continue;
    }
    assert.equal(vulnerability(e),e.kind==='drill'?2:1.5);
    assert.equal(m.recover-m.end,e.kind==='drill'?108:72);
    assert.equal(s.hazards.length,0);
    until(s,m.recover-1);
    assert.ok(vulnerability(e)>1);
    step(s);assert.equal(vulnerability(e),1);assert.equal(op.melee,undefined);
    assert.equal(e.attack,1);
  }
});
test('a saw does not strike through a wall, outside the arc, or at the hub',()=>{
  for(const scenario of ['wall','outside','inside']){
    const {s,p,e,op}=setup(3,3);
    step(s,30);
    if(scenario==='wall')s.obstacles.push({x:0,z:0,w:.25,d:3,id:99,hp:Infinity,kind:'cover'});
    if(scenario==='outside')p.x=e.x+4.35;
    if(scenario==='inside')p.x=e.x+1.1;
    until(s,op.melee!.end);assert.equal(p.hp,100,scenario);
  }
});
test('drill clears light cover, stops at its advertised limit and terminates a chain at hard cover',()=>{
  const {s,p,op,e}=setup(20,6,true);
  const crate={id:100,x:1,z:0,w:1,d:1,hp:40,kind:'crate' as const};
  const wall={...crate,id:101,x:7,hp:Infinity,kind:'cover' as const};
  s.obstacles=[crate,wall];step(s,30);
  const m=op.melee as Charge;
  assert.ok(m.wall);assert.equal(m.wings.length,2);
  const stop=drive(m,wingStart(m));until(s,wingStart(m));
  assert.equal(e.x,stop.x);assert.equal(crate.hp,0);
  assert.equal(wall.hp,Infinity);assert.ok(obstacleClearance(e.x,e.z,wall)>=BORER.radius);
  assert.ok(p.hp<100);assert.equal(hits(s).length,1);
  until(s,m.recover);assert.equal(op.melee,undefined);
  assert.equal(e.attack,1);
});
test('the hull and bit respect water and the edge of the map',()=>{
  for(const [x,z,goal] of [[-16,-5,-11],[14,0,21]]){
    const {s,p,op,e}=setup(5,9);
    Object.assign(e,{x,z});Object.assign(p,{x:goal,z});
    step(s,30);const m=op.melee as Charge;
    assert.ok(m?.wall);
    while(op.tick<wingStart(m)){
      step(s);
      assert.ok(onLand(0,e.x,e.z,RAM.radius));
      assert.ok(onLand(0,e.x+RAM.tip,e.z,RAM.bit));
    }
  }
});
test('shield and dash absorb contact and leave a complete opening, even with another machine in the lane',()=>{
  for(const shield of [true,false]){
    const {s,e,op,p,driver}=setup(5,9);
    const ally=s.createEnemy('light',{x:0,z:0});s.enemies.push(ally);
    ally.cooldown=999;
    step(s,110);
    if(shield)driver.shield=1;else {driver.dashDirection={x:-1,z:0};driver.dashTime=.18;}
    const m=op.melee as Charge;
    until(s,m.end);
    assert.equal(p.hp,100);assert.equal(vulnerability(e),2);
    assert.equal(m.hit.filter(id=>id===p.id).length,1);
    assert.ok(s.drainEvents().some(q=>q.type==='knockback'&&q.target===ally.id));
    assert.equal(m.recover-m.end,108);
  }
});
test('second drill charge has a separate full warning, no third charge and no hit replay',()=>{
  const {s,op,e,p}=setup(20,9,true);
  p.maxHp=p.hp=300; // Stay alive for the second full-strength contact.
  step(s,120);
  assert.equal(hits(s).length,1);
  const first=op.melee as Charge;
  const next=transfer(s);
  until(next,first.recover);
  const m=next.expedition!.operation!.melee as Charge;
  assert.ok(m.repeat);assert.equal(m.fire-m.lock,boreDelay('ram',m.bore!.careful,m.length));
  assert.equal(m.start-first.end,BORER.turn);
  assert.equal(hits(next).length,0);
  until(next,m.end);assert.equal(hits(next).length,1);
  assert.equal(next.enemies[0].attack,2);
  until(next,m.recover);assert.equal(next.expedition!.operation!.melee,undefined);
  assert.equal(e.attack,1);
});
test('armour plate and exposed drive apply independently to one projectile',()=>{
  const {s,e,op,p}=setup(5,9);step(s,30);
  p.z=4;until(s,op.melee!.end);
  assert.equal(vulnerability(e),2);
  e.plate={side:2,at:s.elapsed,until:s.elapsed+3};
  const shoot=(from:Point)=>{
    const hp=e.hp;
    s.hurtEnemy(e,10,from,'roma',-1,'breaker',true);
    return Math.round(hp-e.hp);
  };
  assert.equal(shoot({x:e.x-6,z:e.z}),27);
  assert.equal(shoot({x:e.x+6,z:e.z}),20);
  until(s,op.melee!.recover);assert.equal(shoot({x:e.x-6,z:e.z}),14);
});
test('malformed tool packets cannot bypass campaign and roster constraints',()=>{
  for(const [w,d] of [[3,3],[20,9]]){
    const {s}=setup(w,d,w===20);step(s,30);
    const h=new HostSimulation();h.sim=s;h.context={matchId:context.matchId,round:1,hostEpoch:1};
    for(const change of [{angle:NaN},{source:-1},{target:-99},{lock:0},{hit:[-1,-1]},{length:200},
      w===3?{path:[1]}:{wings:[999,0]},w===3?{repeat:true}:{wall:true}]){
      const cp=h.checkpoint();
      Object.assign(cp.simulation.core.expedition!.operation!.melee!,change);
      assert.equal(validCheckpoint(cp,context),false,JSON.stringify(change));
    }
  }
});

test('recovery hands a pending phase to the next host without an empty transition tick',()=>{
  for(const [wave,d] of [[3,3],[20,9]]){
    const {s,e,op,p}=setup(wave,d);
    if(e.excavator)e.excavator.heat=2;
    step(s,34);p.z=4;e.hp=e.maxHp*.4;
    const recover=op.melee!.recover;
    until(s,recover-1);
    assert.equal(op.phase,1);assert.equal(op.pending,2);assert.ok(vulnerability(e)>1);
    const last=transfer(s);
    step(last);
    const changing=last.expedition!.operation!;
    assert.ok(changing.changingUntil);assert.equal(changing.melee,undefined);
    const next=transfer(last);
    until(next,changing.changingUntil!);
    assert.equal(next.expedition!.operation!.phase,2);
  }
});
test('the saw gets a walkable melee approach from its regular portal in the practice fixture',()=>{
  for(const wave of [3,18]){
    const {sim:s}=practiceCampaign('assault',wave);
    step(s);
    const gate=s.portals[0],p=s.targetPlayers()[0];
    assert.equal(gate.kind,'saw');
    assert.ok(Math.hypot(gate.x-p.x,gate.z-p.z)>6);
    assert.ok(s.canDrive(gate,p,.95));
    for(let i=0;i<240&&!s.expedition!.operation!.melee;i++)step(s);
    assert.equal(s.expedition!.operation!.melee?.kind,'saw');
  }
});

test('one drill passage contacts each crew member once and leaves space at the rear during side pushes',()=>{
  const {s,e,op}=setup(20,9,true);
  const ally=s.addMember(-2,'Союзник',1);
  s.assignRole(ally,'guardian');ally.shield=0;
  Object.assign(ally.tank,{x:1,z:0});
  step(s,30);
  const m=op.melee as Charge;
  until(s,wingStart(m));
  assert.equal(m.hit.filter(id=>id<0).length,2);
  assert.equal(new Set(m.hit).size,m.hit.length);
  const players=s.targetPlayers();
  for(const p of players)delete p.knockback;
  Object.assign(players[0],{x:e.x-2.5,z:e.z});
  Object.assign(players[1],{x:e.x,z:e.z+3});
  const before=players.map(t=>t.hp);
  until(s,m.end);
  assert.deepEqual(m.pushed,[-2]);
  assert.equal(players[0].knockback,undefined);
  assert.deepEqual(players.map(t=>t.hp),before);
});

test('death cancels the pending sweep and issues one mini repair or one module batch',()=>{
  for(const [wave,d] of [[18,3.4],[5,9],[20,9]]){
    const {s,e,op,p}=setup(wave,d,wave===18);
    step(s);assert.ok(op.melee);
    until(s,op.melee.fire-1);
    s.killEnemy(e);s.killEnemy(e);
    assert.ok(!op.melee&&op.issued);
    if(wave===18)assert.equal(s.pickups.filter(item=>item.reward==='mini').length,1);
    else assert.equal(s.deliveries.filter(item=>item.source==='boss').length,1);
    step(s,125);assert.equal(p.hp,100);assert.equal(hits(s).length,0);
  }
});

test('the first saw teaches single passes, the industrial saw adds a moving return and a full ring',()=>{
  for(const [wave,mode,d,warning,damage] of [
    [3,'cut',3.4,28,[32]],[3,'rush',7,31,[38]],[3,'chain',9.5,33,[27]],
    [35,'cut',3.4,14,[72,56]],[35,'rush',7,15,[76]],[35,'chain',12,16,[60,60]],[35,'circle',5,21,[88]]
  ] as const){
    const {s,op,p}=setup(wave,d,true,'guardian');
    delete p.tactic;
    step(s);
    const m=op.melee as Sweep;
    assert.equal(m.mill.mode,mode);
    assert.equal(m.fire-m.lock,warning);assert.equal(m.repeat,damage.length===2);
    until(s,m.fire);assert.equal(hits(s).length,0);
    until(s,m.end);assert.deepEqual(hits(s).map(event=>event.damage),damage);
    assert.deepEqual(mountedBlade(m,m.recover-1),mountedBlade(undefined,m.recover));
    if(wave===3){
      until(s,m.recover);assert.equal(hits(s).length,0);
      assert.equal(m.mill.redline,false);
    }
  }
});

test('the crossing stops the disc at the bank and keeps the whole run on the bridge',()=>{
  const {s,op,e,p}=setup(3,7);
  Object.assign(e,{x:-8,z:0});Object.assign(p,{x:-1,z:0});
  step(s);
  const m=op.melee as Sweep;
  assert.equal(m.mill.mode,'rush');
  assert.ok(m.path[0]<m.length-DISC.radius-.2);
  until(s,m.fire);
  while(op.tick<m.end){
    step(s);
    const tip=blade(m,swingAt(m,op.tick));
    assert.ok(onLand(0,e.x,e.z,1.65));
    assert.ok(onLand(0,tip.x,tip.z,DISC.radius));
  }
  transfer(s);
});

test('crew scaling keeps the phase boundary and remaining fraction on the first and third saws',()=>{
  for(const wave of [3,35]){
    const {s,e,op}=setup(wave,3.4);
    e.hp=e.maxHp*.6;
    step(s);
    assert.equal(op.changingUntil,op.tick+(wave===3?48:60));
    transfer(s);
    for(let n=2;n<=4;n++){
      const old=e.maxHp;
      s.addMember(-n,'Водитель '+n,n);
      assert.ok(e.maxHp>old);
      assert.ok(Math.abs(e.hp/e.maxHp-.6)<1e-6);
    }
  }
});

test('only the industrial saw follows a new course after firing, then commits to the finish',()=>{
  for(const wave of [3,18,35])for(const d of [3.5,7,12])for(const side of [-1,1]){
    if(wave===3&&d===12)continue;
    const {s,e,op,driver}=setup(wave,d);
    driver.shield=10;
    step(s);
    const m=op.melee as Sweep,angle=m.angle;
    until(s,m.fire);assert.equal(m.origin.z,0);
    step(s,6,0,side);assert.equal(m.angle,angle);
    if(wave!==35){
      assert.ok(Math.abs(e.z)<1e-6);assert.equal(m.mill.home,undefined);continue;
    }
    assert.ok(m.origin.z*side>.04);assert.ok(e.z*side>.04);
    assert.ok(guiding(m,op.tick));
    const b=blade(m,swingAt(m,op.tick));
    assert.equal(enemyHitTime(b,b,e,op),0);
    const resumed=transfer(s);
    step(s,24,0,-side);step(resumed,24,0,-side);
    assert.deepEqual(resumed.expedition!.operation!.melee,m);
    assert.equal(resumed.enemies[0].z,e.z);
    assert.equal(guiding(m,op.tick),false);
    const locked={...m.origin};
    step(s,7,0,side);assert.deepEqual(m.origin,locked);
    assert.ok(Math.hypot(locked.x-m.mill.home!.x,locked.z)<=2.4);
  }
});

test('the industrial saw strikes at a crate corner but leaves a diagonal exit from lock',()=>{
  for(const dodge of [false,true]){
    const {sim:s,driver}=practiceCampaign('assault',35);
    const op=s.expedition!.operation!,p=driver.tank;
    s.spawnTimer=999;driver.shield=0;
    Object.assign(p,{x:3.30,z:2.01});
    const e=s.createEnemy('saw',{x:2.53,z:5.01});
    e.attack=1;s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
    // The inflated box contains the start, but the round tank fits.
    assert.ok(s.walkable(p.x,p.z,.64));
    assert.ok(!s.canDrive(p,{x:1,z:1},.64));
    step(s);const m=op.melee as Sweep;
    assert.equal(m?.mill.mode,'cut');
    until(s,m.lock);
    if(dodge)step(s,m.end-m.lock,-1,-1);
    else until(s,m.end);
    assert.equal(hits(s).length,dodge?0:1);
  }
});

test('the industrial saw punishes sustained circling more often than the mill saw in both directions',()=>{
  function contacts(wave:number,side:number){
    const {s,e,p}=setup(wave,7);
    let count=0;
    for(let i=0;i<60*18;i++){
      const a=Math.atan2(p.x-e.x,p.z-e.z)+side*Math.PI/2;
      step(s,1,Math.sin(a),Math.cos(a));
      count+=hits(s).length;
      p.hp=p.maxHp; // Keep the same target for the entire measurement.
    }
    return count;
  }
  for(const side of [-1,1])assert.ok(contacts(35,side)>contacts(18,side));
});

test('a moving saw respects steel, and a guardian can dodge each industrial attack on foot',()=>{
  const {s,e,op}=setup(35,7);
  s.obstacles.push({x:0,z:2.6,w:13,d:1,kind:'cover',id:766,hp:Infinity});
  step(s);
  const m=op.melee as Sweep;
  assert.equal(m.mill.mode,'rush');
  until(s,m.fire);
  while(op.tick<m.end){
    step(s,1,0,1);
    assert.ok(s.walkable(e.x,e.z,1.65));
  }
  assert.ok(e.z>.1&&e.z<.46);
  transfer(s);
  for(const d of [3.4,5,7,12]){
    const {s,p,op}=setup(35,d,true,'guardian');
    step(s);const move=op.melee as Sweep,hp=p.hp;
    until(s,move.lock);
    step(s,move.end-op.tick,d>5?0:1,d>5?-1:0);
    assert.equal(p.hp,hp,move.mill.mode);
  }
});

test('a checkpoint cannot move the locked industrial origin, change the model or detach the hull',()=>{
  const {s,op}=setup(35,7);
  step(s);until(s,op.melee!.fire);step(s,5,0,1);
  const h=new HostSimulation();h.sim=s;h.context={matchId:context.matchId,round:1,hostEpoch:1};
  assert.ok(validCheckpoint(h.checkpoint(),context));
  for(const change of [{variant:1},{home:undefined},{home:{x:-3.5,z:1,gates:3}},{home:{x:-3.5,z:0,gates:0}}]){
    const cp=h.checkpoint(),m=cp.simulation.core.expedition!.operation!.melee as Sweep;
    Object.assign(m.mill,change);
    assert.equal(validCheckpoint(cp,context),false);
  }
  const cp=h.checkpoint();
  cp.simulation.core.enemies[0].z+=.2;
  assert.equal(validCheckpoint(cp,context),false);
});

test('wave 18 shortens the warning and deals the advertised damage on each pass before armour',()=>{
  for(const [mode,d,warning,damage] of [
    ['cut',3.4,15,[65,52]],['rush',7,16,[76]],['intercept',7,16,[69]],
    ['circle',5,24,[82]],['chain',12,18,[56,56]]
  ] as const){
    const {s,e,op,p}=setup(18,d,mode==='cut','guardian');
    delete p.tactic;
    if(mode==='intercept'){e.targetId=p.id;e.target={x:p.x,z:p.z-.08};}
    step(s);
    const m=op.melee as Sweep;
    assert.equal(m.mill?.mode,mode);
    assert.equal(m.lock-m.start,9);
    assert.equal(m.fire-m.lock,warning);
    until(s,m.fire);assert.equal(hits(s).length,0);
    until(s,m.end);
    assert.deepEqual(hits(s).map(event=>event.damage),damage,mode);
  }
});

test('a guardian can walk clear of the fast mill attacks from lock without a dash',()=>{
  for(const d of [3.4,5,7,12]){
    const {s,op,p}=setup(18,d,d===3.4,'guardian');
    step(s);
    const m=op.melee as Sweep;
    until(s,m.lock);
    const hp=p.hp;
    if(d>5)step(s,36,0,-1);
    else step(s,36,1,0);
    until(s,m.end);
    assert.equal(p.hp,hp,m.mill?.mode);
  }
});

test('sawmill rush, intercept, ring and tether keep the same disc and chassis across a host switch',()=>{
  for(const [mode,d] of [['rush',7],['intercept',7],['circle',5],['chain',12]] as const){
    const {s,e,p,op}=setup(18,d);
    if(mode==='intercept'){e.targetId=p.id;e.target={x:p.x,z:p.z-.08};}
    step(s);
    const m=op.melee as Sweep;
    assert.equal(m.mill?.mode,mode);
    if(mode==='intercept')assert.ok(m.angle<Math.PI/2);
    until(s,m.fire+12);
    const b=blade(m,swingAt(m,op.tick));
    assert.equal(enemyHitTime(b,b,e,op),0);
    if(mode==='rush'||mode==='intercept')assert.ok(e.x>m.origin.x);
    const next=transfer(s);
    until(next,m.end);until(s,m.end);
    assert.equal(next.targetPlayers()[0].hp,p.hp);
    assert.equal(next.enemies[0].x,e.x);
    assert.equal(next.enemies[0].z,e.z);
    assert.equal(hits(s).length,mode==='chain'?2:1);
    assert.equal(vulnerability(e),1.5);
    const atRest=mountedBlade(undefined,m.recover);
    const before=mountedBlade(m,m.recover-1);
    assert.deepEqual(before,atRest);
    assert.ok(Math.abs(mountedBlade(m,m.end+1).angle-mountedBlade(m,m.end).angle)<.02);
    for(let t=m.end;t<m.recover;t++){
      assert.ok(Math.abs(mountedBlade(m,t).angle-mountedBlade(m,t+1).angle)<.18);
    }
  }
});

test('the tether cuts through wood, ends at solid cover and can be sidestepped on foot',()=>{
  for(const wall of [true,false]){
    const {s,p,op}=setup(18,10);
    const wood={id:712,x:-1,z:0,w:1,d:2,hp:100,kind:'crate' as const};
    const steel={...wood,id:713,x:7,hp:Infinity,kind:'cover' as const};
    s.obstacles=[wood,steel];
    step(s,24);
    const m=op.melee as Sweep;
    assert.equal(m.mill?.mode,'chain');
    const tip=blade(m,1);
    assert.ok(tip.x>5&&tip.x+DISC.radius<6.5);
    if(wall)Object.assign(p,{x:9,z:0});
    else step(s,25,0,1);
    until(s,returnAt(m)-1);
    assert.ok(!s.obstacles.includes(wood));assert.ok(s.obstacles.includes(steel));
    const next=transfer(s);
    until(next,m.recover);
    assert.equal(next.targetPlayers()[0].hp,100);
  }
});

test('sawmill phase change starts at sixty percent and redline shortens the following opening',()=>{
  const {s,e,op}=setup(18,3.4);
  e.hp=e.maxHp*.6;
  step(s);
  assert.equal(op.changingUntil,op.tick+90);
  const next=transfer(s),after=next.expedition!.operation!;
  next.enemies[0].hp=e.maxHp*.2;
  until(next,op.changingUntil!);
  const m=after.melee as Sweep;
  assert.equal(after.phase,2);assert.equal(m.mill?.redline,true);
  assert.ok(m.repeat);assert.equal(m.recover-m.end,48);
  transfer(next);
});

test('the saw reaches stationary drivers in narrow mill pockets, without shrinking or crossing a wall',()=>{
  for(const [x,z] of [[0,-5],[1,1],[4,3],[-3,-3],[-14,-4],[-6,8]]){
    const {sim:s,driver}=practiceCampaign('assault',18);
    assert.ok(millStacks.every(stack=>s.obstacles.some(o=>o.id===stack.id&&o.kind==='crate')));
    for(let i=0;i<300&&!s.enemies.length;i++)step(s);
    const e=s.enemies[0],p=driver.tank;
    assert.ok(s.walkable(x,z,.64));
    Object.assign(p,{x,z});driver.shield=0;s.spawnTimer=999;
    for(let i=0;i<900&&p.hp===100;i++){
      step(s);
      assert.ok(s.walkable(e.x,e.z,1.65));
    }
    assert.ok(p.hp<100,`untouched in pocket ${x},${z}`);
  }
});

test('sawmill snapshots reject forged disc paths, attack modes, run lengths and return clocks',()=>{
  const {s}=setup(18,12);
  step(s,60);
  const h=new HostSimulation();h.sim=s;h.context={matchId:context.matchId,round:1,hostEpoch:1};
  assert.ok(validCheckpoint(h.checkpoint(),context));
  for(const change of [{mode:'unknown'},{travel:3},{side:0},{back:[NaN]},{redline:true}]){
    const cp=h.checkpoint();
    const m=cp.simulation.core.expedition!.operation!.melee as Sweep;
    Object.assign(m.mill!,change);
    assert.equal(validCheckpoint(cp,context),false);
  }
  const cp=h.checkpoint(),m=cp.simulation.core.expedition!.operation!.melee as Sweep;
  m.path[20]+=.3;assert.equal(validCheckpoint(cp,context),false);
});


test('mill escorts leave a way out, and a late join preserves the remaining boss health fraction',()=>{
  const {sim:s,driver}=practiceCampaign('assault',18);
  driver.shield=40;
  step(s,120);
  const saw=s.enemies.find(e=>e.kind==='saw')!;
  const solo=saw.maxHp;
  saw.hp=solo*.72;
  step(s,540);
  assert.equal(s.enemies.length+s.portals.length,2);
  const saved=transfer(s);
  assert.equal(saved.enemies.find(e=>e.id===saw.id)!.hp,saw.hp);
  for(let n=2;n<=4;n++){
    const before=saw.maxHp;
    s.addMember(-n,'Водитель '+n,n);
    assert.ok(saw.maxHp>before);
    assert.ok(Math.abs(saw.hp/saw.maxHp-.72)<1e-6);
  }
});

test('a cut in the mill stays open across the wave boundary',()=>{
  const {sim:s,driver}=practiceCampaign('assault',18);
  const [cut,intact]=millStacks;
  const block=s.obstacles.find(o=>o.id===cut.id)!;
  s.obstacles=s.obstacles.filter(o=>o!==block);
  Object.assign(driver.tank,{x:cut.x,z:cut.z});
  s.beginWave();
  assert.equal(s.wave,19);
  assert.ok(s.walkable(cut.x,cut.z,.64));
  assert.ok(s.obstacles.some(o=>o.id===intact.id&&o.kind==='cover'));
});

test('drill shake follows distance and impact size, falls silent between beats and honours reduced motion',()=>{
  const {s,e,op}=setup(20,16);e.attack=1;step(s);
  const charge=op.melee as Charge;
  const power=(m:Parameters<typeof borerShake>[0],distance=2)=>{
    const kick=borerShake(m,distance,false);
    assert.deepEqual(borerShake(m,distance,true),{x:0,y:0});
    return Math.hypot(kick.x,kick.y);
  };
  const landing=power({remaining:CONFIG.waves.warning*(1-borerCues.land)});
  const passing={charge,tick:charge.lock+12},impact=power({charge,tick:charge.fire});
  const blast={age:borerCues.rupture};
  assert.ok(power(passing)>0&&power(passing)<landing&&landing<impact&&impact<power(blast));
  assert.equal(power(passing,11),0);
  assert.ok(power(blast,16)<power(blast));
  assert.equal(power(blast,24),0);assert.equal(power({age:borerCues.clear}),0);
  assert.equal(power({charge,tick:charge.recover-1}),0);
  assert.ok(power({age:breakerDeath.rupture,final:true})>power(blast));
  assert.equal(power({age:breakerDeath.clear,final:true}),0);
});

test('the excavator rises during the portal and its wreck cannot extend the attack or repeat the loot',()=>{
  for(const wave of [5,20,60])for(const reduced of [false,true]){
    const {sim:s,driver}=practiceCampaign('guardian',wave);
    const op=s.expedition!.operation!,rig=buildBorer(op.variant);
    step(s);
    const portal=s.portals.find(p=>p.kind==='drill')!;
    assert.ok(portal);
    rig.enter(portal,op.tick,1,reduced);
    assert.equal(rig.hull.visible,false);
    step(s,Math.round(CONFIG.waves.warning*60*.65));
    assert.equal(s.enemies.length,0);
    rig.enter(s.portals[0],op.tick,1,reduced);
    if(!reduced)assert.ok(rig.hull.rotation.x<-.75);
    while(s.portals.some(p=>p.id===portal.id))step(s);
    const e=s.enemies.find(q=>q.id===portal.id)!;
    assert.ok(e.excavator);
    step(s,12);rig.update(e,op,reduced);
    assert.ok(rig.hull.visible&&op.melee);
    const hp=driver.tank.hp;
    s.hurtEnemy(e,e.maxHp*4,driver.tank,'roma',driver.id,'roma',true);
    assert.ok(op.issued&&!op.melee&&!s.enemies.includes(e));
    const count=rig.body.children.length;
    const death=wave===60?breakerDeath:borerCues;
    for(let frame=0;frame<death.clear*60;frame+=3){
      rig.retire(e,frame/60,reduced);
      if(wave===60&&frame===120)assert.ok(rig.hull.position.y> -1);
      rig.body.updateMatrixWorld(true);
      rig.body.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
    }
    assert.equal(rig.body.children.length>count,!reduced);
    assert.ok(rig.hull.position.y< -4);
    assert.equal(driver.tank.hp,hp);
    assert.equal(s.deliveries.filter(item=>item.source==='boss').length,1);
  }
});

test('the tail lifts before submerging and remains vulnerable through the last visible tick',()=>{
  const {s,e,p,op}=setup(20,16);e.attack=1;step(s);
  const m=op.melee as Charge,rig=buildBorer();
  until(s,m.start+Math.floor(BORER.dig*.65));rig.update(e,op,false);
  assert.ok(rig.hull.rotation.x>.8&&rig.hull.visible);
  until(s,m.start+BORER.dig-1);
  for(const sim of [s,transfer(s)]){
    const boss=sim.enemies[0],operation=sim.expedition!.operation!;
    const hit=()=>sim.hurtEnemy(boss,10,p,'roma',-1,'roma',true);
    const hp=boss.hp;hit();assert.equal(boss.hp,hp-10);
    step(sim);rig.update(boss,operation,false);
    assert.equal(rig.hull.visible,false);
    assert.deepEqual((operation.melee as Charge).bore!.crossings,[]);
    hit();assert.equal(boss.hp,hp-10);
  }
});

test('timber drill dives under a solid bed, uproots logs and surfaces once after a host transfer',()=>{
  const {s,e,op,p}=setup(20,16);
  e.attack=1;
  const bed={id:604,kind:'cover' as const,hp:Infinity,x:0,z:0,w:2,d:4};
  const log={id:601,kind:'crate' as const,hp:125,x:3.5,z:0,w:1.2,d:2};
  s.obstacles=[bed,log];step(s);
  const m=op.melee as Charge;
  assert.equal(m.bore!.mode,'hunt');
  const shoot=()=>s.hurtEnemy(e,10,p,'roma',-1,'roma',true);
  const hp=e.hp;shoot();assert.equal(e.hp,hp-10);
  until(s,m.lock+10);
  assert.ok(e.excavator!.buried);
  const at={x:e.x,z:e.z};
  assert.equal(enemyHitTime(at,p,e,op),undefined);
  shoot();assert.equal(e.hp,hp-10);
  const q=transfer(s);
  for(const sim of [s,q]){
    const boss=sim.enemies[0],a=sim.expedition!.operation!;
    until(sim,m.fire-1);
    assert.equal(sim.members.get(-1)!.tank.hp,100-BORER.passDamage);
    assert.equal((a.melee as Charge).bore!.crossings.length,1);
    step(sim);
    assert.equal(boss.excavator!.buried,false);
    assert.equal(vulnerability(boss),1.5);
    assert.ok(sim.walkable(boss.x,boss.z,BORER.radius));
    assert.ok(sim.obstacles.some(o=>o.id===604));
    assert.ok(!sim.obstacles.some(o=>o.id===601));
    assert.deepEqual(a.melee!.hit,[],'a late underground contact protects against instant eruption damage');
    assert.equal(hits(sim).length,1);
    const after=transfer(sim);
    until(after,m.recover);assert.equal(hits(after).length,0);
    assert.equal(vulnerability(after.enemies[0]),1);
  }
});

test('a timber drill can be baited into a wall or overheated, with double damage only from behind',()=>{
  for(const wall of [false,true]){
    const {s,e,op,p}=setup(20,9);
    if(wall)s.obstacles.push({id:604,x:11,z:0,w:2,d:4,kind:'cover',hp:Infinity});
    else e.excavator!.heat=2;
    step(s,20);
    const m=op.melee as Charge;
    assert.equal(m.wall,wall);
    step(s,48,0,1);until(s,m.end);
    assert.equal(p.hp,100);
    assert.equal(e.excavator!.vent,'engine');
    const hp=e.hp;
    s.hurtEnemy(e,10,{x:e.x+1,z:e.z},'roma',-1,'roma',true);
    assert.equal(e.hp,hp-10);
    s.hurtEnemy(e,10,{x:e.x-1,z:e.z},'roma',-1,'roma',true);
    assert.equal(e.hp,hp-30);
    const q=transfer(s);
    until(q,m.recover);
    assert.equal(q.enemies[0].excavator!.heat,0);
    assert.equal(vulnerability(q.enemies[0]),1);
  }
});

test('the slow guardian can walk out of a locked hunt, breach, flank and charge without dashing',()=>{
  for(const [gap,count,mode] of [[9,1,'hunt'],[9,3,'cutoff'],[9,2,'breach'],[4,0,'flank'],[9,0,'ram']] as const){
    const {s,op,p,e}=setup(20,gap,mode==='breach','guardian');
    e.attack=count;step(s);
    const m=op.melee as Charge;
    assert.equal(m.bore!.mode,mode);
    until(s,m.lock);
    const origin={...m.origin},hp=p.hp;
    step(s,m.end-m.lock,0,1);
    assert.deepEqual(m.origin,origin);
    assert.equal(p.hp,hp,mode);
    assert.equal(hits(s).length,0,mode);
  }
});

test('the moving crown knocks to either side once, including after migration, but the spent trail is safe',()=>{
  for(const side of [-1,1]){
    const {s,p,e,op}=setup(20,16);e.attack=1;
    step(s,1+BORER.dig+BORER.track);
    const m=op.melee as Charge;
    Object.assign(p,{x:0,z:side*.6});
    for(let n=0;n<42&&!p.knockback;n++)step(s);
    assert.ok(e.excavator!.buried);
    assert.equal(p.hp,80);
    assert.ok(p.knockback&&Math.abs(p.knockback.x)<1e-6&&p.knockback.z*side>0);
    assert.deepEqual(m.bore!.crossings,[{id:-1,tick:op.tick}]);
    const q=transfer(s),driver=q.members.get(-1)!.tank;
    step(q,18);
    assert.ok(driver.z*side>3.15&&driver.z*side<3.45);
    Object.assign(driver,{x:q.enemies[0].x,z:0});
    step(q);
    assert.equal(driver.hp,80);
    assert.equal(driver.knockback,undefined);
    Object.assign(driver,{x:0,z:0});
    until(q,m.recover);
    assert.equal(driver.hp,80);
  }
});
test('a single tunnel scatters two drivers independently and a third shielded tank holds position',()=>{
  const {s,p,e,op}=setup(20,16);e.attack=1;step(s,1+BORER.dig+BORER.track);
  const m=op.melee as Charge;
  const join=(id:number,z:number,shield:number)=>{
    const ally=s.addMember(id,'Союзник',1);
    s.assignRole(ally,'assault');ally.shield=shield;
    Object.assign(ally.tank,{x:0,z});
    return ally.tank;
  };
  Object.assign(p,{x:0,z:1.5});
  const other=join(-2,-1.5,0),protectedTank=join(-3,0,2);
  step(s,32);
  assert.equal(m.bore!.crossings.length,3);
  assert.equal(p.hp,80);assert.equal(other.hp,80);
  assert.ok(p.z>4&&other.z< -4);
  assert.equal(protectedTank.hp,100);
  assert.equal(protectedTank.z,0);assert.equal(protectedTank.knockback,undefined);
});

test('a dash clears the travelling mound without a delayed shove or repeat hit',()=>{
  const {s,p,e,driver,op}=setup(20,16);e.attack=1;step(s,1+BORER.dig+BORER.track);
  const m=op.melee as Charge;
  Object.assign(p,{x:e.x,z:0});driver.dashTime=.14;driver.dashDirection={x:1,z:0};
  step(s);
  assert.equal(p.hp,100);assert.equal(p.knockback,undefined);
  assert.equal(m.bore!.crossings.length,1);
  driver.dashTime=0;
  step(s,3);assert.equal(p.hp,100);assert.equal(p.knockback,undefined);
});

test('side drills damage the flank, while the emergence and charge share one hit per driver',()=>{
  for(const flank of [true,false]){
    const {s,e,p,op}=setup(20,flank?4:9,!flank);
    e.attack=flank?0:2;
    step(s);
    const m=op.melee as Charge;
    assert.equal(m.bore!.mode,flank?'flank':'breach');
    until(s,m.lock);
    // Stand inside the blast on the far side, outside the travelling mound.
    if(!flank)Object.assign(p,{x:m.origin.x+3,z:m.origin.z});
    until(s,m.end);
    assert.ok(p.hp<100);
    assert.equal(hits(s).length,1);
    assert.deepEqual(m.hit,[-1]);
    transfer(s);
  }
});

test('invalid tunnel positions, invulnerability, heat or warning clocks fail in both packet forms',()=>{
  const {s,e}=setup(20,9);e.attack=1;step(s,77);
  transfer(s);
  const h=new HostSimulation();h.sim=s;h.context={matchId:context.matchId,round:1,hostEpoch:1};h.tick=s.tick;
  for(const alter of [(v:any)=>v.enemies[0].excavator.buried=false,(v:any)=>v.enemies[0].excavator.heat=4,
    (v:any)=>v.enemies[0].x+=2,(v:any)=>v.expedition.operation.melee.bore.mode='rift',
    (v:any)=>v.expedition.operation.melee.bore.mode='fault',
    (v:any)=>v.expedition.operation.melee.bore.crossings=[{id:-1,tick:78}],
    (v:any)=>v.expedition.operation.melee.bore.crossings=[{id:-2,tick:76}],
    (v:any)=>v.expedition.operation.melee.bore.crossings=[{id:-1,tick:65},{id:-1,tick:75}],
    (v:any)=>v.expedition.operation.melee.origin.z+=1,(v:any)=>v.expedition.operation.melee.fire--]){
    const cp=unpack(pack(h.checkpoint())),snap=unpack(pack(h.snapshot()));
    alter(cp.simulation.core);alter(snap.state);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});

test('the full-size excavator can reach the western notch and an edge without trapping the driver',()=>{
  for(const [x,z] of [[-22,-8],[-22,-12],[22,8]]){
    const {sim:s,driver:d}=practiceCampaign('assault',20);
    for(let i=0;i<180&&!s.enemies.length;i++)step(s);
    const e=s.enemies[0];s.spawnTimer=999;d.shield=25;
    assert.equal(s.obstacles.some(o=>o.id===605),false);
    Object.assign(d.tank,{x,z});
    let hits=0,idle=0;
    for(let n=0;n<610;n++){
      step(s);
      const op=s.expedition!.operation!;
      idle=op.melee?0:idle+1;
      assert.ok(idle<130);
      if(!e.excavator!.buried)assert.ok(s.walkable(e.x,e.z,BORER.radius));
      if(op.melee?.hit.includes(d.id))hits++;
    }
    assert.ok(hits>0);
  }
});

test('the first drill opens with a run and finishes the move before changing phase at 65%',()=>{
  const {sim:s}=practiceCampaign('assault',5);
  const op=s.expedition!.operation!;
  while(!s.enemies.length)step(s);
  const e=s.enemies[0];
  s.spawnTimer=999;step(s);
  const m=op.melee as Charge;
  assert.equal(m.bore.mode,'ram');assert.equal(m.bore.variant,1);
  assert.equal(m.fire-m.lock,72);assert.deepEqual(m.wings,[]);
  e.hp=e.maxHp*.66;step(s);assert.equal(op.pending,undefined);
  e.hp=e.maxHp*.64;step(s);assert.equal(op.pending,2);
  until(s,m.end);
  const next=transfer(s);
  until(next,m.recover);
  const after=next.expedition!.operation!;
  assert.ok(after.changingUntil);
  until(next,after.changingUntil);assert.equal(after.phase,2);
  transfer(next);
});
test('a locked ford crosses water below the bridge, pushes once, then turns for a separate charge',()=>{
  const {s,p,e,op}=setup(5,9);
  Object.assign(e,{x:-15,z:-5,attack:1});Object.assign(p,{x:0,z:-5});
  step(s);
  const m=op.melee as Charge;
  assert.equal(m.bore.mode,'ford');
  assert.ok(m.lock<m.start+RAM.dig);
  until(s,m.lock);const end={...m.origin};
  until(s,70);
  assert.ok(e.excavator!.buried&&!onLand(0,e.x,e.z));
  const q=transfer(s),boss=q.enemies[0],state=q.expedition!.operation!;
  until(q,m.fire-1);
  const crossing=state.melee as Charge;
  assert.deepEqual(crossing.origin,end);
  assert.equal(crossing.bore.crossings.length,1);
  assert.equal(hits(q).length,1);assert.ok(q.members.get(-1)!.tank.z< -5);
  const resumed=transfer(q);
  until(resumed,m.fire);
  assert.ok(!resumed.enemies[0].excavator!.buried);
  assert.ok(onLand(0,end.x,end.z,RAM.radius));
  until(resumed,m.recover+20);
  const ram=resumed.expedition!.operation!.melee as Charge;
  assert.equal(ram.bore.mode,'ram');assert.equal(ram.fire-ram.lock,72);
  assert.equal(hits(resumed).length,0);assert.ok(boss.excavator!.buried);
});
test('side blades sweep after braking, only once per tank and never through the rear lane',()=>{
  for(const side of [true,false]){
    const {s,p,op}=setup(5,9,true);step(s);
    const m=op.melee as Charge;
    until(s,m.lock);assert.equal(m.fire-m.lock,50);
    assert.deepEqual(m.wings,[RAM.wing,RAM.wing]);
    p.z=6;
    until(s,wingStart(m));assert.equal(p.hp,100);
    const stop=drive(m,m.end);
    Object.assign(p,{x:stop.x-(side?0:3.6),z:side?4:0});
    const next=transfer(s);
    until(next,m.end);
    assert.equal(hits(next).length,side?1:0);
    const attack=next.expedition!.operation!.melee as Charge;
    assert.deepEqual(attack.pushed,side?[-1]:[]);
    assert.equal(attack.recover-attack.end,side?42:108);
    transfer(next);
  }
});
test('river drill packets reject later attacks and altered bridge endpoints',()=>{
  const {s,e}=setup(5,9);
  e.attack=1;step(s,52);
  const h=new HostSimulation();h.sim=s;h.context={matchId:context.matchId,round:1,hostEpoch:1};
  for(const mode of ['cutoff','flank','fault','breach']){
    const cp=h.checkpoint(),snap=h.snapshot();
    for(const state of [cp.simulation.core,snap.state]){
      const m=state.expedition!.operation!.melee as Charge;
      Object.assign(m.bore,{mode});
    }
    assert.ok(!validCheckpoint(cp,context)&&!validSnapshot(snap,context));
  }
  const cp=h.checkpoint();
  cp.simulation.core.expedition!.operation!.melee!.origin={x:-6,z:-5};
  assert.ok(!validCheckpoint(cp,context));
});

function onBridge(z:number,second=false){
  const fixture=setup(5,12,second);
  fixture.op.firstDone=true;
  Object.assign(fixture.p,{x:-6,z});
  Object.assign(fixture.e,{x:5,z});
  step(fixture.s);
  const move=fixture.op.melee as Charge;
  assert.equal(move.bore.mode,'bridge');
  assert.equal(move.fire-move.start,108);
  return {...fixture,move};
}

test('the drill locks one whole span, then hits once and shoves toward the nearest bank',()=>{
  for(const z of [-10,0,8])for(const side of [-1,1]){
    const {s,p,move,op}=onBridge(z);
    p.x+=side*.2;
    until(s,move.fire-1);
    assert.equal(p.hp,100);
    assert.equal(op.bridges,undefined);
    step(s);
    assert.equal(p.hp,76); // guard absorbs 20% of the 30 damage
    assert.equal(Math.sign(p.knockback!.x),side);
    assert.equal(p.knockback!.z,0);
    assert.ok(op.bridges);
    until(s,move.recover);
    assert.equal(hits(s).length,1);
    assert.ok(s.canDrive({x:-12,z},{x:0,z},.7));
  }
});

test('both exits work after lock, and a shield prevents bridge damage and launch',()=>{
  for(const side of [-1,1]){
    const {s,p,move}=onBridge(0);
    step(s,move.fire-move.start,side);
    assert.ok(side*(p.x+6)>4.85);
    assert.equal(p.hp,100);
    assert.equal(p.knockback,undefined);
  }
  const {s,p,driver,move}=onBridge(0);
  driver.shield=4;
  until(s,move.fire+1);
  assert.equal(p.hp,100);
  assert.equal(p.knockback,undefined);
});

test('second phase drops one bridge across host transfers, clears late arrivals and leaves shots and other routes open',()=>{
  const {s,move}=onBridge(0,true);
  until(s,move.fire-1);
  const next=transfer(s);
  until(next,move.fire+17);
  assert.equal(hits(next).length,1);
  const after=transfer(next);
  const tank=after.members.get(-1)!.tank;
  Object.assign(tank,{x:-6,z:0});delete tank.knockback;
  step(after);
  assert.ok(after.walkable(tank.x,tank.z,CONFIG.player.radius));
  assert.equal(tank.hp,76);
  assert.equal(after.expedition!.operation!.bridges?.broken,1);
  const resumed=transfer(after);
  assert.ok(!resumed.walkable(-6,0,.7));
  assert.ok(!resumed.canDrive({x:-12,z:0},{x:0,z:0},.7));
  assert.ok(resumed.lineOfSight({x:-12,z:0},{x:0,z:0}));
  assert.ok(resumed.findPath({x:-13,z:0},{x:2,z:0}).some(p=>Math.abs(p.z)>5));
  until(resumed,move.recover);
  Object.assign(resumed.members.get(-1)!.tank,{x:-6,z:-10});
  step(resumed,22);
  const op=resumed.expedition!.operation!,again=op.melee as Charge;
  assert.equal(again.bore.mode,'bridge');
  until(resumed,again.end);
  assert.equal(op.bridges?.broken,1);
  assert.equal(op.bridges?.damaged,3);
  for(const z of [-10,8])assert.ok(resumed.canDrive({x:-12,z},{x:0,z},.7));
  assert.ok(onLand(0,-6,0,.7));
  transfer(resumed);
});

test('the bridge index, timing and damaged spans are checked against the boss phase',()=>{
  const {s}=onBridge(0);
  const h=new HostSimulation();h.context={matchId:context.matchId,round:1,hostEpoch:1};h.sim=s;h.tick=s.tick;
  for(const change of [
    (op:any)=>op.melee.bore.deck=3,
    (op:any)=>op.melee.fire--,
    (op:any)=>op.melee.origin.x+=2,
    (op:any)=>op.bridges={damaged:2,broken:1},
    (op:any)=>op.bridges={damaged:8},
  ]){
    const cp=h.checkpoint(),snap=h.snapshot();
    change(cp.simulation.core.expedition!.operation);change(snap.state.expedition!.operation);
    assert.ok(!validSnapshot(snap,context)&&!validCheckpoint(cp,context));
  }
});

test('bridge impact respects a dash, hits only the marked span and never strands a second driver',()=>{
  const {s,move,driver,p,op}=onBridge(8,true);
  const ally=s.addMember(-2,'Друг',1);
  s.assignRole(ally,'assault');ally.shield=0;
  Object.assign(ally.tank,{x:-6,z:0});
  until(s,move.fire-1);
  driver.dashTime=.15;
  driver.dashDirection={x:1,z:0};
  step(s);
  assert.equal(p.hp,100);
  assert.equal(p.knockback,undefined);
  assert.equal(ally.tank.hp,100);
  assert.equal(ally.tank.knockback,undefined);
  until(s,move.fire+18);
  assert.equal(op.bridges?.broken,2);
  assert.ok(s.walkable(p.x,p.z,CONFIG.player.radius));
  assert.ok(s.walkable(ally.tank.x,ally.tank.z,CONFIG.player.radius));
  assert.equal(ally.tank.x,-6);
});

test('a ram after collapse cannot run across the missing deck',()=>{
  const {s,move,e,p,op}=onBridge(-10,true);
  until(s,move.recover);
  Object.assign(e,{x:-13,z:-10,attack:2});
  Object.assign(p,{x:0,z:-10});
  step(s,21);
  assert.ok(op.melee?.kind==='drill');
  assert.notEqual(op.melee.bore.mode,'ram');
  transfer(s);
});

test('a driver staying on the bridge after the opening charge triggers a dive from the deck',()=>{
  const {s,op,e,p}=setup(5,12,true);
  Object.assign(p,{x:-6,z:0});
  Object.assign(e,{x:6,z:0});
  step(s);
  const opener=op.melee as Charge;
  assert.equal(opener.bore.mode,'ram');
  until(s,opener.end); // a successful ram shortens the recovery
  until(s,opener.recover);
  Object.assign(p,{x:-9.45,z:0,hp:100});
  step(s,20);
  const dive=op.melee as Charge;
  assert.equal(dive.bore.mode,'bridge');
  assert.ok(Math.abs(dive.bore.from.x+6)<3.25);
  until(s,dive.fire+18);
  const next=transfer(s);
  until(next,dive.end);
  const boss=next.enemies[0];
  assert.ok(next.walkable(boss.x,boss.z,RAM.radius));
  assert.equal(next.expedition!.operation!.bridges?.broken,1);
  transfer(next);
});
