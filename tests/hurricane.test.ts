import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { onLand } from '../src/arenas';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput } from '../src/simulation';
import { HURRICANE as H, barrage, bank, tube, muzzle, ignition, targetAt, airtime, partHP, payload, inFuel, hurricaneHint, overheated } from '../src/hurricane-shape';
import { advancePrincipal } from '../src/operation';
import { reservedZones } from '../src/attack-capacity';
import { buildGunner } from '../src/ranged-model';
import { enemyHitTime } from '../src/tank-shape';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { pack,unpack } from '../src/net/codec';
import { GUN } from '../src/weapons';
import type { CoopSimulation } from '../src/coop';

const context={matchId:'hurricane',round:1,hostEpoch:1,battleMode:'coop' as const,
  players:[{id:-1,name:'Рома',role:'assault' as const,skin:0,present:true,connected:true,foreground:true}]};
function setup(phase=1,d=12,role:Parameters<typeof practiceCampaign>[0]='assault'){
  const {sim:s,driver}=practiceCampaign(role,25);
  const op=s.expedition!.operation!,h=op.hurricane!,p=driver.tank;
  s.spawnTimer=999;s.obstacles=[];driver.shield=0;
  Object.assign(p,{x:0,z:d-4});
  const e=s.createEnemy('hail',{x:0,z:-4});
  e.angle=e.bodyAngle=0;s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  if(phase>1){op.phase=2;e.hp=e.maxHp*(phase===2?.45:.19);e.enraged=true;}
  s.drainEvents();return {s,e,op,p,driver,h};
}
function step(s:CoopSimulation,n=1){for(let i=0;i<n;i++)s.updateAll(1/60,new Map());}
function until(s:CoopSimulation,t:number){step(s,t-s.expedition!.operation!.tick);}
function host(s:CoopSimulation){
  const h=new HostSimulation();h.context={matchId:context.matchId,round:1,hostEpoch:1};h.sim=s;h.tick=s.tick;return h;
}
function transfer(s:CoopSimulation,room=context){
  const h=host(s),snap=unpack(pack(h.snapshot())),cp=unpack(pack(h.checkpoint()));
  assert.ok(validSnapshot(snap,room),'snapshot '+s.tick);
  assert.ok(validCheckpoint(cp,room),'checkpoint '+s.tick);
  const next=new HostSimulation();
  next.load({...room,hostEpoch:2,host:-1,checkpoint:cp,nonce:'next'});
  return next.sim;
}
test('rack programmes fire from individual tubes, land before reload and survive handoff',()=>{
  for(const [phase,sequence,pattern,total,damage] of [[1,0,'track',12,28],[1,2,'cluster',1,28],[1,3,'front',12,28],
    [2,0,'cross',20,34],[2,3,'track',12,34],[2,2,'front',12,34],[3,0,'panic',24,40]] as const){
    const {s,e,op,h,driver}=setup(phase);
    driver.shield=20;h.sequence=sequence;
    step(s);const g=barrage(op)!;
    assert.equal(g.battery.pattern,pattern);assert.equal(g.battery.count,total);
    const rig=buildGunner('hail',2),origins=new Set<string>();
    const shots=new Map<number,number>();
    let migrated:CoopSimulation|undefined;
    for(let i=0;i<total;i++){
      const tick=g.fire+ignition(g.battery,i);
      until(s,tick);
      const last=s.hazards.at(-1)!;
      const origin=muzzle(g,i);
      const cluster=payload(g.battery,i)==='cluster';
      assert.deepEqual(last.artillery?.from,origin);assert.equal(last.damage,cluster?0:damage);
      assert.equal(last.radius,cluster?H.clusterRadius:1.9);
      if(!cluster)assert.ok(last.delay>=.8-1e-8&&last.delay<=1+1e-8);
      assert.ok(Math.abs(last.delay-airtime(g.battery,i)/60)<.00001);
      origins.add(JSON.stringify(origin));shots.set(last.id,tick+airtime(g.battery,i)+(cluster?H.fall:0));
      rig.update(e,op,false);rig.body.rotation.y=e.bodyAngle;rig.body.position.set(e.x,GUN.rootY,e.z);rig.body.updateMatrixWorld();
      const pack=rig.body.getObjectByName(bank(g.battery,i)<0?'port-bank':'starboard-bank')!;
      const tip=pack.children[1+tube(g.battery,i)];
      assert.equal(tip.visible,false);
      const mouth=tip.localToWorld(new Vector3(0,0,.02));
      assert.ok(mouth.distanceTo(new Vector3(origin.x,origin.y,origin.z))<.00001,pattern+' '+i);
      if(i===Math.min(5,total-1))migrated=transfer(s);
    }
    assert.equal(origins.size,total);
    const next=migrated!;
    until(next,g.end);until(s,g.end);
    assert.deepEqual(s.hazards,next.hazards);assert.deepEqual(op,next.expedition!.operation);
    const impacts=Math.max(...shots.values());
    assert.equal(g.recover-g.end,phase===1?180:phase===2?120:150);
    assert.equal(impacts,g.end);
    assert.equal(h.guided.length,0);
    assert.ok(s.hazards.every(q=>q.delay<=0));
    const splits=pattern==='cluster'||phase===3||pattern==='front'&&phase===2?1:0;
    const events=s.drainEvents();
    assert.equal(events.filter(q=>q.type==='launch').length,total+splits*H.petals);
    assert.equal(events.filter(q=>q.weapon==='split').length,splits);
    const landed=events.filter(q=>q.type==='explode'&&q.weapon==='circle'&&q.artillery==='rocket'||q.weapon==='splash').length;
    assert.equal(landed+s.hazards.filter(q=>q.delay>0).length,total+splits*(H.petals-1));
    assert.equal(e.state,phase===3?'windup':'recover');transfer(s);
  }
});
test('a driver hugging the hull gets a close ring during the second-phase tracking salvo, never during reload',()=>{
  const {s,e,op,p,h}=setup(2,5.8);h.sequence=3;step(s);
  const g=barrage(op)!;assert.equal(g.battery.pattern,'track');
  assert.equal(reservedZones(op,-1),18);
  until(s,g.fire);
  assert.equal(s.hazards.length,7);assert.equal(h.guided.length,0);
  assert.equal(s.hazards.filter(z=>z.damage===28).length,6);
  until(s,g.fire+H.guardFlight-1);assert.equal(p.hp,100);transfer(s);step(s);
  assert.ok(p.hp<100);assert.equal(g,barrage(op));assert.ok(g.end>op.tick);
  assert.ok(p.hp>=100-28*.8-1);
  until(s,g.recover-1);assert.equal(s.drainEvents().filter(q=>q.type==='launch').length,18);
  assert.ok(enemyHitTime({x:3.42,z:3},{x:3.42,z:0},e,op)!<1);
  const z=p.z;s.move(p,0,-1,.64);assert.equal(p.z,z);
  transfer(s);
});
test('even in a tight lane the crossing batteries leave a moving exit and never home after launch',()=>{
  const {s,op,p,h}=setup(2);
  s.obstacles=[-1,1].map((side,i)=>({id:701+i,x:side*5,z:p.z,w:1.1,d:6,kind:'cover',hp:Infinity}));
  step(s);const g=barrage(op)!;until(s,g.fire);
  assert.equal(g.battery.sweep,0);
  const lock=structuredClone(s.hazards[0]);
  for(let pair=0;pair<10;pair++){
    const a=targetAt(g,pair*2,h),b=targetAt(g,pair*2+1,h);
    assert.ok(Math.abs(a.x-b.x)>2*H.radius+3);
  }
  p.x=3;step(s,15);assert.equal(s.hazards[0].x,lock.x);
  assert.equal(s.hazards[0].z,lock.z);transfer(s);
});
test('radar loss disables prediction, severing a rack cancels pending launches only, feeds take double damage',()=>{
  const {s,e,op,h,driver}=setup();driver.shield=20;
  step(s);const g=barrage(op)!;until(s,g.fire);
  const cmd=emptyInput();cmd.x=1;
  for(let i=0;i<13;i++)s.updateAll(1/60,new Map([[-1,cmd]]));
  const before=targetAt(g,6,h);
  const hit=(x:number,amount:number)=>s.hurtEnemy(e,amount,{x,z:e.z+4},'roma',-1,'breaker',false);
  hit(0,H.radarHP);assert.equal(h.parts[1].hp,0);
  assert.ok(before.x-targetAt(g,6,h).x>4);
  hit(-2,H.rackHP);assert.equal(h.parts[0].hp,0);
  const n=s.hazards.length;transfer(s);until(s,g.end);
  assert.equal(s.drainEvents().filter(q=>q.type==='launch').length,n+6); // The other bank still fires.
  const health=e.hp;hit(2,25);assert.equal(health-e.hp,50);
  until(s,h.parts[1].until);assert.deepEqual(h.parts.map(q=>q.hp),[0,1,2].map(partHP));
});
test('the main battery waits for a bounded hazard budget, surviving rockets outlive the launcher',()=>{
  const {s,e,op,driver}=setup(2,6);driver.shield=20;
  for(let i=0;i<17;i++)s.addHazard({...e,id:99},{x:23,z:8},1,10,0);
  advancePrincipal(s,e,op,1/60);assert.equal(op.ranged,undefined);assert.equal(e.attack,0);
  s.hazards=[];step(s);const g=barrage(op)!;
  assert.equal(reservedZones(op,-1),20);
  until(s,g.fire+21);
  s.remainingToSpawn=0;s.killEnemy(e);const count=s.hazards.filter(q=>q.delay>0).length;
  assert.ok(count);assert.ok(!op.ranged&&op.wreck);
  s.drainEvents();const next=transfer(s);
  step(s,120);step(next,120);
  const events=s.drainEvents();
  assert.equal(events.filter(q=>q.type==='explode'&&q.artillery==='rocket').length,count);
  assert.equal(events.filter(q=>q.type==='launch').length,0);
  assert.deepEqual(pack(next.pickups),pack(s.pickups));
  assert.ok(s.pickups.every(p=>p.flight!.delay!>0));
  until(s,op.wreck.start+H.clear*60-1);assert.equal(s.breakTime,0);transfer(s);
  until(s,op.wreck.start+H.choice*60-1);assert.equal(s.breakTime,0);
  assert.equal(s.deliveries.filter(d=>d.source==='boss').length,1);
  step(s);assert.ok(s.breakTime>0);assert.ok(driver.offer);transfer(s);
});
test('cargo requires three impacts, water splashes, and overlapping hits share one damage window',()=>{
  const {s,e,p,op}=setup();
  const freight={id:500,x:1,z:8,w:2,d:4,kind:'crate' as const,hp:210};
  const crate={id:522,x:0,z:8,w:1,d:1,kind:'crate' as const,hp:50};
  s.obstacles=[freight,crate];
  const shoot=(x:number,z:number)=>s.launchArtillery(e.id,{x:e.x,z:e.z,y:3},{x,z},{style:'rocket',damage:38,radius:H.radius,duration:1/60});
  shoot(0,8);shoot(0,8);shoot(18,12);s.updateHazards(1/60);
  assert.deepEqual(s.obstacles,[freight]);assert.equal(freight.hp,46);assert.equal(p.hp,69.6);
  assert.equal(s.drainEvents().filter(q=>q.weapon==='splash').length,1);
  shoot(0,8);s.updateHazards(1/60);assert.equal(s.obstacles.length,0);assert.equal(p.hp,69.6);
  assert.ok(op.hurricane!.burns.every(f=>f.x!==18));
});
test('emergency interrupts only unsent launches, forged schedules and damaged parts are rejected',()=>{
  const {s,e,op,driver}=setup(2);driver.shield=10;step(s);
  until(s,barrage(op)!.fire+6);const id=s.hazards[0].id;
  e.hp=e.maxHp*.19;step(s);
  assert.ok(!barrage(op));assert.ok(s.hazards.some(q=>q.id===id));
  transfer(s);step(s,54);
  assert.equal(barrage(op)?.battery.pattern,'panic');transfer(s);
  for(const change of [(o:any)=>o.ranged.battery.sweep=22,(o:any)=>o.ranged.battery.count++,(o:any)=>o.ranged.fire++,
    (o:any)=>o.hurricane.parts[0].hp=-5,(o:any)=>o.hurricane.motion.vx=42,
    (o:any)=>o.hurricane.hits.push({id:-9,until:o.tick+30}),(o:any)=>o.hurricane.guard=o.tick+1,
    (o:any)=>delete o.hurricane]){
    const q=host(s),snap=q.snapshot(),cp=q.checkpoint();
    change(snap.state.expedition!.operation);change(cp.simulation.core.expedition!.operation);
    assert.ok(!validSnapshot(snap,context));assert.ok(!validCheckpoint(cp,context));
  }
});
test('the real harbour opening punishes a straight run but all five tanks can evade by changing course after launch',()=>{
  for(const role of ['assault','guardian','scout','engineer','artillery'] as const){
    for(const shuffle of [false,true]){
      const {sim:s,driver}=practiceCampaign(role,25);
      const op=s.expedition!.operation!;
      for(let i=0;i<300;i++){
        const cmd=emptyInput(),g=barrage(op);
        if(g&&op.tick>=g.fire&&op.tick<g.fire+145){
          if(shuffle&&op.tick>=g.fire+66)cmd.z=1;
          else cmd.x=1;
        }
        s.updateAll(1/60,new Map([[driver.id,cmd]]));
      }
      const events=s.drainEvents();
      assert.equal(events.filter(e=>e.type==='launch'&&e.artillery==='rocket').length,12);
      assert.equal(driver.tank.hp===driver.tank.maxHp,shuffle,role);
    }
  }
});
test('the harbour stays open under a parked driver on wave 26 and old rocket hardware is gone',()=>{
  const {sim:s,driver}=practiceCampaign('assault',25);
  assert.ok(!s.obstacles.some(o=>o.id===502||o.id===503));
  s.obstacles=s.obstacles.filter(o=>o.id!==500);
  Object.assign(driver.tank,{x:-4,z:6});
  s.beginWave();
  assert.equal(s.wave,26);assert.ok(!s.expedition!.operation!.hurricane);
  assert.ok(!s.obstacles.some(o=>o.id===502||o.id===500));
  assert.equal(s.obstacles.find(o=>o.id===501)?.kind,'cover');
  assert.ok(s.walkable(-4,6,.64));transfer(s);
});

test('the first bank freezes its pattern, the delayed bank leads an actual dodge and can be tricked',()=>{
  const {s,op,h,driver}=setup();driver.shield=20;
  step(s);const g=barrage(op)!;
  until(s,g.fire);
  const initial=structuredClone(s.hazards[0]);
  assert.equal(bank(g.battery,0),-bank(g.battery,6));
  const cmd=emptyInput();cmd.x=1;
  for(let i=0;i<ignition(g.battery,6);i++)s.updateAll(1/60,new Map([[-1,cmd]]));
  const follow=s.hazards.at(-1)!;
  assert.ok(follow.x>driver.tank.x+4);
  assert.equal(s.hazards[0].x,initial.x);
  assert.equal(new Set(s.hazards.slice(0,6).map(q=>q.x+','+q.z)).size,6);
  const frozen=follow.x;
  cmd.x=-1;
  for(let i=0;i<12;i++)s.updateAll(1/60,new Map([[-1,cmd]]));
  assert.equal(follow.x,frozen);
  assert.ok(targetAt(g,9,h).x<driver.tank.x-3);
});

test('a carrier splits aloft into seven separated charges exactly 39 ticks before impact across handoff',()=>{
  const {s,op,h,driver}=setup();driver.shield=20;h.sequence=2;
  step(s);const g=barrage(op)!;
  const split=g.fire+ignition(g.battery,0)+airtime(g.battery,0);
  until(s,split-1);
  const shell=s.hazards.find(q=>q.artillery?.payload==='cluster')!;
  assert.equal(shell.damage,0);
  assert.equal(reservedZones(op,-1,s.hazards),6);
  const next=transfer(s);
  step(s);step(next);
  assert.deepEqual(next.hazards,s.hazards);
  assert.ok(!s.hazards.includes(shell));
  const pieces=s.hazards.filter(q=>q.artillery?.payload==='bomblet');
  assert.equal(pieces.length,7);
  for(const a of pieces){
    assert.ok(Math.abs(a.delay-.65)<1e-8);
    assert.deepEqual(a.artillery?.from,{x:shell.x,z:shell.z,y:H.splitHeight});
    for(const b of pieces)if(b!==a)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>a.radius+b.radius+1.3);
  }
  transfer(s);
  s.drainEvents();step(s,H.fall-1);
  assert.ok(!pieces.some(a=>a.hit));step(s);
  assert.ok(pieces.every(a=>a.hit));
  assert.equal(s.drainEvents().filter(q=>q.type==='explode'&&q.blastRadius===H.petalRadius).length,7);
});

test('a marked fuel strip damages along its full length for four seconds and leaves its sides open',()=>{
  const {s,op,h,p,driver}=setup();driver.shield=20;h.sequence=3;
  step(s);const g=barrage(op)!;
  until(s,g.fire+ignition(g.battery,9));
  const mark=s.hazards.find(q=>q.artillery?.payload==='fuel')!;
  assert.ok(mark.length>4);transfer(s);
  until(s,g.end);
  const strip=h.burns[0];
  assert.equal(strip.half,mark.length/2);
  assert.equal(strip.until-op.tick,240);
  assert.ok(!inFuel({x:strip.x+H.fireRadius+.05,z:strip.z},strip));
  Object.assign(p,{x:strip.x,z:strip.z-strip.half+.1});
  assert.ok(inFuel(p,strip));
  driver.shield=0;h.hits=[];s.drainEvents();
  const next=transfer(s);step(s,30);step(next,30);
  assert.equal(s.drainEvents().filter(q=>q.type==='hit'&&q.weapon==='fire').length,1);
  assert.deepEqual(h.burns,next.expedition!.operation!.hurricane!.burns);
  driver.shield=20;
  until(s,strip.until-1);assert.ok(h.burns.includes(strip));step(s);
  assert.ok(!h.burns.includes(strip));
});

test('a pair of low rockets tracks through handoff, flies straight without radar and can be shot or screened',()=>{
  const {s,op,e,h,driver}=setup();driver.shield=20;
  h.sequence=1;
  step(s);until(s,barrage(op)!.fire+H.stagger);
  s.player.z+=6;
  assert.equal(h.guided.length,2);
  const next=transfer(s),before=h.guided[0].angle;
  step(s,11);step(next,11);
  assert.deepEqual(h.guided,next.expedition!.operation!.hurricane!.guided);
  assert.notEqual(h.guided[0].angle,before);
  s.hurtEnemy(e,H.radarHP,{x:e.x,z:e.z+4},'roma',-1,'breaker',false);
  const locked=h.guided.map(q=>q.angle);step(s,4);
  assert.deepEqual(h.guided.map(q=>q.angle),locked);
  const [a,b]=h.guided;
  const shot={id:888,owner:'roma' as const,source:-1,x:a.x,z:a.z+1.2,vx:0,vz:-120,damage:10,life:1,power:false};
  const wall={id:500,x:a.x,z:a.z+.88,w:1,d:.14,kind:'crate' as const,hp:210};
  s.obstacles=[wall];s.bullets=[{...shot}];s.updateBullets(1/60);
  assert.equal(h.guided.length,2);assert.equal(wall.hp,200);
  s.obstacles=[];s.bullets=[shot];s.updateBullets(1/60);
  assert.deepEqual(h.guided,[b]);assert.ok(!s.bullets.length);
  assert.ok(s.drainEvents().some(q=>q.weapon==='intercept'));
  until(s,b.start+H.low);
  Object.assign(wall,{x:b.x,z:b.z+1,w:3});s.obstacles=[wall];
  step(s,6);
  assert.equal(wall.hp,118);assert.equal(h.guided.length,0);
  assert.ok(!s.drainEvents().some(q=>q.weapon==='seeker'&&q.type==='hit'));
});

test('four seconds of launches end in a full 2.5 second overheat, including after handoff',()=>{
  const {s,op,h,e,driver}=setup();driver.shield=60;
  step(s);until(s,barrage(op)!.end);
  e.hp=e.maxHp*.2;step(s);
  const g=barrage(op)!;
  assert.equal(g.battery.pattern,'panic');assert.equal(op.phase,2);
  assert.equal(ignition(g.battery,23)+1,240);
  Object.assign(h.parts[1-g.battery.first],{hp:0,until:op.tick+H.rackRepair});
  transfer(s);s.drainEvents();
  until(s,g.end-1);
  assert.equal(overheated(op),false);
  s.hurtEnemy(e,H.radarHP,e,'roma',-1,'breaker',false);
  step(s);
  const events=s.drainEvents();
  assert.equal(events.filter(q=>q.weapon==='misfire').length,3);
  assert.equal(events.filter(q=>q.type==='launch').length,15);
  assert.equal(events.filter(q=>q.weapon==='overheat').length,1);
  assert.ok(s.hazards.every(q=>q.delay<=0));
  assert.equal(overheated(op),true);
  assert.match(hurricaneHint(op),/ПЕРЕГРЕВ ×2 · 2,5/);
  const rig=buildGunner('hail',2);
  rig.update(e,op,false);
  assert.equal(rig.body.getObjectByName('hurricane-heat')!.visible,true);
  for(const x of [0,2]){
    const before=e.hp;
    s.hurtEnemy(e,25,{x,z:e.z+4},'roma',-1,'breaker',false);
    assert.equal(before-e.hp,50);
  }
  const next=transfer(s);
  for(let i=0;i<149;i++){
    assert.ok(overheated(op));step(s);step(next);
    assert.deepEqual(op,next.expedition!.operation);
    assert.ok(!s.hazards.some(q=>q.delay>0)&&!h.guided.length);
  }
  assert.ok(!s.drainEvents().some(q=>q.type==='launch'));
  step(s);assert.equal(overheated(op),false);
  rig.update(e,op,true);assert.equal(rig.body.getObjectByName('hurricane-heat')!.visible,false);
  step(s);assert.equal(barrage(op)?.battery.pattern,'panic');
});

test('network rejects forged seekers, modified submunition damage and invalid fuel geometry in both packets',()=>{
  for(const [sequence,age,key] of [[1,4,'guided'],[2,22,'cluster'],[2,53,'bomblet'],[3,124,'fuel']] as const){
    const {s,h,op,driver}=setup();h.sequence=sequence;driver.shield=20;
    step(s);until(s,barrage(op)!.fire+age);transfer(s);
    const q=host(s),snap=q.snapshot(),cp=q.checkpoint();
    for(const world of [snap.state,cp.simulation.core]){
      const state=world.expedition!.operation!.hurricane!;
      if(key==='guided')state.guided[0].target=-44;
      else if(key==='fuel')state.burns[0].half=300;
      else world.hazards.find(z=>z.artillery?.payload===key)!.damage=600;
    }
    assert.ok(!validSnapshot(snap,context));assert.ok(!validCheckpoint(cp,context));
  }
});

test('a low rocket hits a parked tank but loses a sharp turn, a dash or a direct gunshot',()=>{
  for(const [action,role] of [['park','assault'],['turn','guardian'],['turn','assault'],['turn','artillery'],
    ['turn','scout'],['turn','engineer'],['dash','assault'],['fire','assault']] as const){
    const {s,e,p,op,h}=setup(1,12,role);h.sequence=1;
    step(s);until(s,barrage(op)!.fire+H.low);
    Object.assign(h.guided[0],{x:p.x,z:p.z-4.5,angle:0});
    for(let i=0;i<29;i++){
      const cmd=emptyInput();
      if(action==='turn')cmd.x=1;
      if(action==='dash'){cmd.z=-1;cmd.dash=i===0;}
      if(action==='fire'){cmd.aim={x:0,z:0};cmd.fire=i===0;}
      s.updateAll(1/60,new Map([[-1,cmd]]));
    }
    const events=s.drainEvents();
    assert.equal(p.hp<p.maxHp,action==='park',action+' '+role);
    if(action==='fire')assert.ok(events.some(q=>q.weapon==='intercept'));
    if(action==='dash')assert.ok(events.some(q=>q.type==='dash'));
  }
});

test('phase one keeps the four threats separate, phase two pairs only two, and every order leaves a full opening',()=>{
  for(const phase of [1,2]){
    const {s,op,h,driver,e,p}=setup(phase);driver.shield=60;
    const cycle=phase===1?['track','hunt','cluster','front']:['cross','hunt','front','track'];
    for(const pattern of cycle){
      step(s);
      const g=barrage(op)!;
      assert.equal(g.battery.pattern,pattern);
      until(s,g.fire);
      assert.equal(h.guided.length,pattern==='hunt'?1:0);
      assert.equal(s.hazards.length,pattern==='hunt'?0:1);
      while(op.tick<g.end)step(s);
      const events=s.drainEvents();
      assert.equal(events.some(q=>q.weapon==='split'),pattern==='cluster'||phase===2&&pattern==='front');
      assert.equal(events.some(q=>q.weapon==='ignite'),pattern==='front');
      assert.equal(events.some(q=>q.weapon==='seek'),pattern==='hunt');
      assert.ok(!h.guided.length&&!s.hazards.some(q=>q.delay>0));
      assert.equal(g.recover-op.tick,phase===1||pattern==='hunt'?180:120);
      assert.match(hurricaneHint(op),/БОРТА ×2/);
      transfer(s);
      // Closing in during the opening must not trip an independent mortar.
      p.z=e.z+6;
      until(s,g.recover-1);
      assert.equal(e.state,'recover');
      assert.ok(!s.drainEvents().some(q=>q.type==='launch'||q.weapon==='defence'||q.weapon==='seek'));
      step(s);assert.ok(!op.ranged);
      p.z=e.z+12;
    }
  }
});

test('blast protection expires on the sixtieth tick and is preserved on host transfer',()=>{
  const {s,op,p,e}=setup();op.next=160;
  const hit=()=>{
    s.launchArtillery(e.id,{x:e.x,z:e.z,y:3},p,{style:'rocket',damage:28,radius:H.radius,duration:1/60});
    step(s);
  };
  hit();const hp=p.hp;assert.ok(hp<100);
  step(s,58);hit();assert.equal(p.hp,hp);
  const next=transfer(s);hit();assert.ok(p.hp<hp);
  const migrated=next.expedition!.operation!.hurricane!;
  assert.equal(migrated.hits[0].until,61);
  step(next);assert.equal(migrated.hits.length,0);
});

test('hunt protects the chassis while aiming, leaves the radar exposed and launches each slot once',()=>{
  const {s,op,e,h}=setup(1,16);h.sequence=1;step(s);
  const g=barrage(op)!;
  assert.equal(g.fire-g.start,90);assert.match(hurricaneHint(op),/РАКЕТНЫЙ ЗАХВАТ/);
  function hit(x:number,weapon='breaker'){
    const initial=e.hp;
    s.hurtEnemy(e,40,{x:e.x+x,z:e.z+4},'roma',-1,weapon,false);
    return initial-e.hp;
  }
  assert.equal(hit(-2),24);assert.equal(hit(2,'splash'),24);
  assert.equal(h.parts[0].hp,H.rackHP);
  assert.equal(hit(0),40);assert.equal(h.parts[1].hp,H.radarHP-40);
  until(s,g.fire);assert.equal(hit(2),30);
  const rig=buildGunner('hail',2);
  rig.update(e,op,false);assert.ok(rig.body.getObjectByName('armoured-shutter')!.visible);
  const shoot=()=>{
    const q=h.guided[0];
    s.bullets=[{id:888,owner:'roma',source:-1,x:q.x,z:q.z+1,vx:0,vz:-120,damage:10,life:1,power:false}];
    s.updateBullets(1/60);s.bullets=[];
  };
  until(s,g.fire+30);shoot();assert.equal(h.guided.length,1);
  until(s,g.fire+48);
  assert.deepEqual(h.guided.map(q=>q.start),[g.fire,g.fire+48]);
  shoot();assert.equal(h.guided[0].slot,1);transfer(s);
  until(s,g.fire+96);shoot();step(s);assert.equal(e.state,'recover');
  assert.equal(g.recover-op.tick,180);
  assert.equal(hit(-2),80);assert.equal(hit(0),40);
  assert.ok(!s.drainEvents().some(q=>q.type==='launch'));
  transfer(s);
});

test('seekers deal 45 base damage and two close hits share the one second grace period',()=>{
  const {s,h,p,op}=setup(1,16);h.sequence=1;step(s);
  const g=barrage(op)!;until(s,g.fire);
  const raw:number[]=[],apply=s.damageTank.bind(s);
  s.damageTank=(...args)=>{raw.push(args[1]);return apply(...args);};
  while(op.tick<g.end)step(s);
  assert.equal(s.drainEvents().filter(q=>q.type==='explode'&&q.weapon==='seeker').length,2);
  assert.deepEqual(raw,[45]);assert.equal(p.hp,64);
});

test('baiting a seeker disables one bank and the radar, stuns the whole hull and survives handoff',()=>{
  const {s,e,op,h,driver}=setup(1,14);h.sequence=1;step(s);
  const g=barrage(op)!;until(s,g.fire);
  for(let i=0;i<100;i++)s.updateAll(1/60,new Map([[-1,{...emptyInput(),z:-1}]]));
  while(op.tick<g.end)step(s);
  assert.equal(e.maxHp-e.hp,150);assert.equal(driver.damage,150);
  assert.equal(h.stunUntil,op.tick+180);assert.match(hurricaneHint(op),/ОГЛУШЁН/);
  assert.equal(h.guided.length,0);assert.equal(h.parts[1].hp,0);
  assert.equal(h.parts.filter(q=>!q.hp).length,2);
  const before=e.hp;s.hurtEnemy(e,20,e,'roma',-1,'breaker',false);
  assert.equal(before-e.hp,40);
  const next=transfer(s);until(s,g.recover);until(next,g.recover);
  assert.deepEqual(op,next.expedition!.operation);assert.equal(h.stunUntil,0);
  assert.ok(!op.ranged);
});

test('a fatal return goes through the wreck sequence once and cancels pending launches',()=>{
  const {s,e,op,h}=setup();h.sequence=1;step(s);
  const g=barrage(op)!;until(s,g.fire+H.low);
  Object.assign(h.guided[0],{x:e.x,z:e.z+5.2,angle:Math.PI,armed:true});
  e.hp=100;step(s);
  assert.equal(e.hp,0);assert.ok(op.issued&&op.wreck);
  assert.equal(h.guided.length,0);assert.ok(!op.ranged);
  assert.equal(s.drainEvents().filter(q=>q.type==='hit'&&q.weapon==='backfire'&&q.damage===100).length,1);
  assert.equal(s.breakTime,0);transfer(s);
});

test('an emergency with a working radar sends three flanking rockets before overheat',()=>{
  const {s,op,h,driver}=setup(3,16);driver.shield=60;step(s);
  const panic=barrage(op)!;until(s,panic.end);
  const g=barrage(op)!;assert.equal(g.battery.pattern,'lastHunt');transfer(s);
  until(s,g.fire);
  const {angle:left,x:port}=h.guided[0];
  until(s,g.fire+H.stagger);
  assert.ok(left<-.5&&h.guided[1].angle>.5);
  assert.ok(h.guided[0].angle>left&&h.guided[0].x<port);
  until(s,g.fire+2*H.stagger);
  assert.deepEqual(h.guided.map(q=>q.slot),[0,1,2]);
  const next=transfer(s);
  while(op.tick<g.end){
    assert.ok(!overheated(op));assert.ok(!s.hazards.length);
    step(s);step(next);
  }
  assert.deepEqual(op,next.expedition!.operation);
  assert.ok(overheated(op));assert.equal(g.recover-g.end,150);transfer(s);
});

test('the chassis turns gradually across the angle seam and keeps its movement through host migration',()=>{
  const {s,op,h,p,e}=setup(1,16);h.sequence=1;
  e.angle=e.bodyAngle=Math.PI-.015;
  p.x=-9;p.z=-13;
  let previous=e.bodyAngle;
  for(let i=0;i<90;i++){
    step(s);
    const change=e.bodyAngle-previous;
    assert.ok(Math.abs(Math.atan2(Math.sin(change),Math.cos(change)))<=H.turn+1e-9);
    previous=e.bodyAngle;
  }
  const g=barrage(op)!;until(s,g.fire+30);
  assert.ok(h.travel>0);assert.equal(g.angle,e.bodyAngle);
  const next=transfer(s);step(s,40);step(next,40);
  assert.deepEqual(op,next.expedition!.operation);
});

test('both rockets descend into the starting lane of the real port and can be intercepted',()=>{
  const {sim:s,driver}=practiceCampaign('assault',25);
  driver.shield=30;
  const op=s.expedition!.operation!,h=op.hurricane!;
  for(let i=0;i<900&&h.sequence<2;i++)step(s);
  const g=barrage(op)!;
  assert.equal(g.battery.pattern,'hunt');
  for(const slot of [0,1]){
    until(s,g.fire+slot*H.stagger+H.low+2);
    assert.ok(h.guided.some(q=>q.slot===slot&&q.armed));
    transfer(s);
  }
});

test('the network rejects duplicate or early launches, impossible movement and fake stuns',()=>{
  const {s,op,h}=setup(1,16);h.sequence=1;step(s);
  until(s,barrage(op)!.fire+H.stagger);transfer(s);
  for(const change of [
    (o:any)=>o.hurricane.guided.push({...o.hurricane.guided[1]}),
    (o:any)=>o.hurricane.guided[0].start--,
    (o:any)=>o.hurricane.guided[1].armed=true,
    (o:any)=>o.hurricane.guided[1].slot=2,
    (o:any)=>o.hurricane.turn=1,
    (o:any)=>o.hurricane.speed=21,
    (o:any)=>o.ranged.battery.aim=4,
    (o:any)=>o.hurricane.stunUntil=o.ranged.recover,
    (o:any)=>delete o.ranged.origin,
  ]){
    const q=host(s),snap=q.snapshot(),cp=q.checkpoint();
    change(snap.state.expedition!.operation);change(cp.simulation.core.expedition!.operation);
    assert.ok(!validSnapshot(snap,context));assert.ok(!validCheckpoint(cp,context));
  }
});
function squadHunt(count:number,emergency=false){
  const {s,op,h,e}=setup(emergency?3:1);
  const players=Array.from({length:count},(_,i)=>({...context.players[0],id:-1-i,name:'Танк '+i}));
  Object.assign(e,{x:-17,z:0,bodyAngle:Math.PI/2,angle:Math.PI/2});
  for(const [i,q] of players.entries()){
    const m=s.addMember(q.id,q.name,q.skin);
    s.assignRole(m,q.role);m.shield=100;
    Object.assign(m.tank,{x:14,z:(i-(count-1)/2)*4});
  }
  h.sequence=1;
  return {s,op,h,room:{...context,players}};
}

test('a hunt launches at each crew member, distributing extras in order even across migration',()=>{
  for(const count of [2,3,4])for(const emergency of [false,true]){
    const {s,op,h,room}=squadHunt(count,emergency);
    step(s);if(emergency)until(s,barrage(op)!.end);
    const g=barrage(op)!,ids=room.players.map(p=>p.id),expected=[...ids,...ids.slice(0,emergency?2:1)];
    assert.deepEqual(g.battery.locks,ids);
    for(const id of ids)assert.match(hurricaneHint(op,id),expected.filter(q=>q===id).length===2?/2 РАКЕТЫ/:/1 РАКЕТА/);
    until(s,g.fire+24);
    const next=transfer(s,room);
    until(s,g.fire+(expected.length-1)*24);until(next,op.tick);
    assert.deepEqual(h.guided.map(q=>q.target),expected);
    assert.deepEqual(op,next.expedition!.operation);
    transfer(s,room);
    while(op.tick<g.end)step(s);
    transfer(s,room);
    if(!emergency){
      for(let i=0;i<2000&&h.hunts===1;i++)step(s);
      assert.equal(h.hunts,2);assert.equal(barrage(op)!.battery.locks![0],-2);
    }
  }
});

test('fallen drivers are skipped and a departure cannot redirect assigned missiles to a teammate',()=>{
  const {s,op,h,room}=squadHunt(4);
  const out=s.members.get(-4)!;
  out.shield=0;s.damageTank(out.tank,500);
  step(s);const g=barrage(op)!;
  assert.deepEqual(g.battery.locks,[-1,-2,-3]);
  until(s,g.fire+25);
  const server=host(s);
  room.players[0].present=false;
  server.syncMembers(room.players);
  assert.deepEqual(g.battery.locks,[null,-2,-3]);
  until(s,g.fire+80);
  assert.deepEqual(h.guided.map(q=>q.target),[-2,-3]);
  assert.ok(validSnapshot(server.snapshot(),room));
});

test('the dive clears the launch lane, turns back toward the driver and crosses harbour water',()=>{
  for(const [x,z] of [[0,7],[4,-13],[25,13]]){
    const {s,op,h,e,p,driver}=setup(2);
    s.obstacles=practiceCampaign('assault',25).sim.obstacles;
    Object.assign(e,{x:16.705,z:2.238});Object.assign(p,{x,z});
    e.angle=e.bodyAngle=Math.atan2(p.x-e.x,p.z-e.z);
    h.sequence=1;driver.shield=10;
    step(s);const g=barrage(op)!;until(s,g.fire);
    const q=h.guided[0],distance=()=>Math.hypot(q.x-p.x,q.z-p.z);
    const start=distance(),dot=(p.x-q.x)*Math.sin(q.angle)+(p.z-q.z)*Math.cos(q.angle);
    assert.ok(dot>start*.55,'launched away from player');
    until(s,g.fire+H.low);
    if(x===25)assert.ok(!onLand(5,q.x,q.z),'the inlet is under the rocket');
    const next=transfer(s);
    step(s,21);step(next,21);
    assert.ok(h.guided.includes(q)&&distance()<start-4);
    assert.deepEqual(op,next.expedition!.operation);
  }
});

test('both packets reject forged lock orders, wrong pilots and seekers beyond the port',()=>{
  const {s,op,room}=squadHunt(3);step(s);until(s,barrage(op)!.fire+H.low);
  for(const change of [
    (o:any)=>o.ranged.battery.locks=[-1,-1,-3],
    (o:any)=>o.ranged.battery.locks=[-1,-2,-42],
    (o:any)=>o.hurricane.guided[0].target=-2,
    (o:any)=>o.hurricane.guided[0].z=16,
    (o:any)=>o.hurricane.hunts=-1,
  ]){
    const server=host(s),snap=server.snapshot(),cp=server.checkpoint();
    change(snap.state.expedition!.operation);change(cp.simulation.core.expedition!.operation);
    assert.ok(!validSnapshot(snap,room));assert.ok(!validCheckpoint(cp,room));
  }
});
