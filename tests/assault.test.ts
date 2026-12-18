import { enter } from './helpers/campaign';
import {strict as assert} from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import {HostSimulation} from '../src/net/host';
import {validSnapshot,validCheckpoint} from '../src/net/validation';
import type {HostAssignment} from '../src/protocol';
import {emptyInput,type Bullet,type Input} from '../src/simulation';
import type {Role} from '../src/roles';
import {flyDrones} from '../src/drones';
import {assaultShotFactor,hullFactor,ASSAULT,dashWait,stages,exposedSide,clearRange} from '../src/assault';
import {AssaultView} from '../src/assault-view';
import {rearThreat} from '../src/assault-warning';
import {GameAudio} from '../src/audio';

const dt=1/60,aim={x:10,z:0},skill={...emptyInput(),skill:true,aim},power={...emptyInput(),power:true};
const near=(x:number,y:number)=>assert(Math.abs(x-y)<1e-6,x+' vs '+y);
function setup(roles:Role[]=['assault']){
  const host=new HostSimulation();
  const context:HostAssignment={matchId:'rush',round:1,hostEpoch:1,host:-1,nonce:'r',checkpoint:null,battleMode:'coop',
    players:roles.map((role,i)=>({id:-1-i,name:'Рысь',skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(context);enter(host.sim,5);
  const s=host.sim,team=[...s.members.values()],m=team[0],t=m.tank,k=t.kit!;
  s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  for(const [i,q] of team.entries()){
    Object.assign(q.tank,{x:0,z:i*3,angle:Math.PI*.5,bodyAngle:Math.PI*.5});
    q.shield=0;
  }
  // Keep the drill in its approach cooldown for the plate measurements.
  s.expedition!.operation!.next=170;
  for(const q of team)delete q.tank.tactic;
  const boss=Object.assign(s.createEnemy('drill',aim),{state:'recover' as const,stateTime:15});
  s.enemies=[boss];
  const step=(frames:number,input?:Input)=>{for(let i=0;i<frames;i++)s.updateAll(dt,new Map(input?[[m.id,input]]:[]));};
  return {s,m,t,k,team,boss,step,host,context};
}

function dummy(s:HostSimulation['sim'],x:number){
  return Object.assign(s.createEnemy('shooter',{x,z:0}),{hp:400,maxHp:400,state:'recover' as const,stateTime:8});
}

test('manual release and automatic full charge fire once, without moving or spending dash',()=>{
  for(const ticks of [1,60,120]){
    const {s,t,k,m,step}=setup();
    const target=dummy(s,6);s.enemies=[target];
    step(1,skill);const next=k.next;near(next-k.last,10);
    step(ticks-1);assert(k.field&&!k.slug);assert.equal(target.hp,400);
    step(1,ticks===120?undefined:skill);
    assert(!k.field);assert.equal(target.hp,400);
    step(10,skill);
    near(k.slug!.charge,ticks/120);near(target.hp,400-55-125*ticks/120);
    near(t.x,0);near(m.dashCooldown,0);near(k.next,next);
    assert.equal(s.drainEvents().filter(e=>e.weapon==='breaker'&&e.type==='scenery').length,1);
  }
});

test('normal shots and dash work while charging, break and death cancel the charge',()=>{
  for(const death of [false,true]){
    const {s,t,k,m,step}=setup();
    step(1,skill);step(1,{...emptyInput(),fire:true,aim});
    assert.equal(m.fired,1);
    step(1,{...emptyInput(),dash:true,x:0,z:1,aim});
    assert(m.dashTime>0&&k.field);
    if(death){m.shield=0;m.dashTime=0;s.damageTank(t,1000,2,'circle');}
    else s.finishWave();
    assert(!k.field&&!k.slug);
  }
});

test('migration during charge and between penetrations preserves the trajectory, hit list and falloff',()=>{
  for(const spec of [0,1] as const){
    const {s,t,k,step,host,context}=setup();
    k.spec=spec;
    const first=dummy(s,4),second=dummy(s,11),last=dummy(s,18);
    s.enemies=[last,second,first];
    s.obstacles=[2,3000].map((id,i)=>({id,kind:'crate' as const,x:2+i*6,z:0,w:.8,d:1,hp:200}));
    s.obstacles.push({kind:'cover',x:14,z:0,w:1,d:2,hp:100,id:3});
    step(1,skill);step(59);
    const start=host.checkpoint();assert(validCheckpoint(start,context));
    const charging=new HostSimulation();charging.load({...context,hostEpoch:2,checkpoint:start});
    for(let i=0;i<64;i++)charging.sim.updateAll(dt,new Map());
    step(61);assert.equal(s.obstacles.length,3);
    step(3);assert.equal(s.obstacles.length,2);near(first.hp,220);near(second.hp,400);
    assert.deepEqual(charging.sim.members.get(t.id)!.tank.kit!.slug,k.slug);
    const cp=host.checkpoint();assert(validCheckpoint(cp,context));assert(validSnapshot(host.snapshot(),context));
    const copy=new HostSimulation();copy.load({...context,hostEpoch:2,checkpoint:cp});
    for(let i=0;i<10;i++)copy.sim.updateAll(dt,new Map());
    step(10);
    near(t.x,0);near(first.hp,220);near(second.hp,400-180*(spec?1:.85));near(last.hp,400);
    assert.deepEqual(k.slug!.hits,[first.id,second.id]);assert(k.slug!.stopped);
    assert.equal(s.obstacles.length,1);assert.deepEqual(copy.sim.enemies.map(e=>e.hp),s.enemies.map(e=>e.hp));
    const b=cp.simulation.coop.members[0].tank.kit!.slug!;
    const d=b.distance;b.distance=25;assert(!validCheckpoint(cp,context));b.distance=d;
    b.hits.push(first.id);assert(!validCheckpoint(cp,context));b.hits.pop();
    b.charge=1.01;assert(!validCheckpoint(cp,context));
    const snap=host.snapshot();snap.state.players[0].tank.role='engineer';assert(!validSnapshot(snap,context));
  }
});

test('a detached plate rotates with the hull and adds damage for allies only from the open side',()=>{
  const {s,step,boss,host,context,team}=setup(['assault','engineer']);
  boss.bodyAngle=0;boss.hp=boss.maxHp=4000;
  step(1,skill);step(59);step(1,skill);step(9);
  const p=boss.plate!;assert(p);near(p.until-p.at,3.5);
  const ally=team[1].tank;
  const hit=()=>{
    const before=boss.hp;s.hurtEnemy(boss,10,ally,'roma',ally.id,'roma',true);return before-boss.hp;
  };
  assert(exposedSide(boss,ally,s.elapsed));
  const damage=hit();boss.angle+=Math.PI;near(hit(),damage);
  boss.bodyAngle+=Math.PI;assert(!exposedSide(boss,ally,s.elapsed));near(hit()*1.35,damage);
  const snap=host.snapshot();assert(validSnapshot(snap,context));assert(validCheckpoint(host.checkpoint(),context));
  snap.state.enemies[0].plate!.side=4;assert(!validSnapshot(snap,context));
  boss.bodyAngle-=Math.PI;s.elapsed=p.until;near(hit()*1.35,damage);
});

test('a second assault cannot extend or move an active opening',()=>{
  const {s,step,boss,team}=setup(['assault','assault']);
  boss.hp=boss.maxHp=4000;
  step(1,skill);step(120);step(10);
  const p={...boss.plate!};near(p.until-p.at,5);
  const mate=team[1];Object.assign(mate.tank,{x:10,z:7});
  for(let i=0;i<20;i++)s.updateAll(dt,new Map([[mate.id,{...skill,skill:i===0||i===10}]]));
  assert(mate.tank.kit!.slug?.hits.includes(boss.id));assert.deepEqual(boss.plate,p);
});

test('overheat starts at release, slows driving and reload and survives migration',()=>{
  const {s,t,k,m,step,host,context}=setup();
  step(1,skill);step(23);assert.equal(k.overheatUntil,undefined);
  step(1,skill);near(k.overheatUntil!,s.elapsed+2);
  const drive={...emptyInput(),z:1,aim};
  const z=t.z,fired=m.fired;
  step(1,{...drive,fire:true});step(5,drive);
  near(t.z-z,.7*.75);assert.equal(m.fired,fired+1);
  near(t.cooldown,.3-5*dt*.7);
  step(40);assert(!k.slug);assert(k.overheatUntil!>s.elapsed);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const copy=new HostSimulation();copy.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<6;i++)copy.sim.updateAll(dt,new Map([[m.id,drive]]));
  near(copy.sim.members.get(m.id)!.tank.z-t.z,.7*.75);
  cp.simulation.coop.members[0].tank.kit!.overheatUntil=s.elapsed+2.1;
  assert(!validCheckpoint(cp,context));
  step(77);assert.equal(k.overheatUntil,undefined);
  const normal=t.z;step(6,drive);near(t.z-normal,.7);
});

test('personal recovery wins while boosts overlap, then falls back to the remaining allied boost',()=>{
  const {s,t,m,k,step}=setup();
  m.dashCooldown=4;k.sprintUntil=s.elapsed+1;k.rallyUntil=s.elapsed+3;
  near(dashWait(t,s.elapsed,4),1+2/1.5);
  near(dashWait(t,s.elapsed,1),.5);
  step(6);near(m.dashCooldown,3.8);
  k.sprintUntil=s.elapsed;k.rallyUntil=s.elapsed+1;
  near(dashWait(t,s.elapsed,4),3.5);
  step(6);near(m.dashCooldown,3.65);
});

test('Fury counts first direct hits of powered shots only and caps at three full bars',()=>{
  const {s,m,k,t,step}=setup();
  m.charge=67;step(1,power);
  const b:Bullet={id:1,x:0,z:0,vx:1,vz:0,life:1,damage:1,owner:'roma',power:true,weapon:'roma',source:t.id};
  for(const skip of [{power:false},{hitIds:[9]},{weapon:'copy'},{weapon:'splash'}])s.creditHit({...b,...skip},1);
  assert(!k.heat);
  for(let i=1;i<=26;i++){
    s.creditHit({...b,id:i},1);
    assert.equal(stages(t),i<4?0:i<12?1:i<24?2:3);
  }
  assert.equal(t.kit!.heat!.hits,24);
  assert.deepEqual(s.drainEvents().filter(e=>e.weapon==='heat').map(e=>e.amount),[1,2,3]);
  step(1,power);assert(m.powerTime>6);
  assert(t.kit!.heat!.spent&&t.kit!.sprintUntil);assert.equal(stages(t),0);
  s.creditHit(b,1);step(6,power);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='overdrive').length,1);
});

test('manual and automatic boosts use the available tiers, independent of roster order, with no stacking',()=>{
  for(const count of [3,4,12,24]){
    const {s,m,team,step}=setup(['assault','scout','assault','engineer']);
    const [,mate,other,away]=team;
    m.powerTime=.005;m.tank.kit!.heat={hits:count};
    other.powerTime=3;other.tank.kit!.heat={hits:count};
    away.away=true;mate.dashCooldown=4;
    s.updateAll(dt,new Map([[other.id,power]]));
    const duration=ASSAULT.thresholds.filter(n=>n<=count).length;
    assert.equal(mate.tank.kit!.rallyUntil,duration?s.elapsed+duration:undefined);
    assert(!away.tank.kit!.rallyUntil&&!mate.tank.kit!.sprintUntil);
    assert.equal(other.tank.kit!.sprintUntil,mate.tank.kit!.rallyUntil);
    assert(!m.tank.kit!.heat);
    const before=mate.dashCooldown;
    near(dashWait(mate.tank,s.elapsed,before),Math.max(before-duration*.5,before/1.5));
    step(12);near(mate.dashCooldown,before-(duration?1.5:1)*.2);
    const events=s.drainEvents().filter(e=>e.weapon==='overdrive');
    assert.equal(events.length,duration?2:0);
    step(184);assert(!mate.tank.kit!.rallyUntil);
  }
});

test('manual boost survives transfer without auto-triggering again, rejects invalid state and clears at a break',()=>{
  const {s,m,t,k,step,host,context}=setup(['assault','engineer']);
  m.powerTime=.5;k.heat={hits:12};step(1,power);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const other=new HostSimulation();other.load({...context,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<40;i++)other.sim.updateAll(dt,new Map());
  assert(!other.sim.drainEvents().some(e=>e.weapon==='overdrive'));
  assert.equal(other.sim.members.get(m.id)!.tank.kit!.sprintUntil,k.sprintUntil);
  const bad=cp.simulation.coop.members[0].tank.kit!;
  bad.heat!.hits=25;assert(!validCheckpoint(cp,context));
  bad.heat!.hits=2;assert(!validCheckpoint(cp,context));
  bad.heat!.hits=12;bad.rallyUntil=s.elapsed+4;assert(!validCheckpoint(cp,context));
  const before=t.x;step(6,{...emptyInput(),x:1});
  near(t.x-before,.7*1.2);
  s.finishWave();assert(!k.sprintUntil&&!k.rallyUntil&&!k.heat);
});

test('full squad effects reuse two batches and suppress moving trails under reduced motion',()=>{
  const {team}=setup(Array<Role>(4).fill('assault'));
  const scene=new THREE.Scene(),view=new AssaultView(scene);
  const crew=team.map(q=>q.tank);
  for(const t of crew){
    t.netPower=3;t.kit!.heat={hits:24,spent:true};
    t.kit!.rallyUntil=t.kit!.sprintUntil=4;
    t.kit!.field={...aim,r:3,until:2};
  }
  const count=(still:boolean)=>{
    view.update(crew,1.16,still,t=>t,1.16);
    let n=0;
    for(const mesh of scene.children){
      assert(mesh instanceof THREE.InstancedMesh&&mesh.visible);
      assert(mesh.count<=mesh.instanceMatrix.count);
      assert(mesh.instanceMatrix.array.every(Number.isFinite));n+=mesh.count;
    }
    return n;
  };
  assert(count(false)>count(true));assert.equal(scene.children.length,2);
  for(const t of crew){
    delete t.kit!.field;
    t.kit!.slug={x:0,z:0,at:1.06,angle:1,distance:9,power:1,hits:[],charge:1};
    t.kit!.overheatUntil=3.06;
  }
  assert(count(false)>count(true),'overlapping boost, impact, plates and trails fit in both batches');
  view.reset();assert(scene.children.every(c=>!c.visible));
});

test('direct shots scale smoothly at launch distance, including a piercing shell after host transfer',()=>{
  for(const [d,mult] of [[0,1.3],[5,1.3],[5.5,1.225],[6,1.15],[10,1.15],[11,1.05],[14,1.05],[15,1],[24,1]])
    near(assaultShotFactor(d),mult);
  const {s,t,host,context,step}=setup();
  const targets=[4,17].map(x=>Object.assign(s.createEnemy('shooter',{x,z:0}),{hp:200,maxHp:200,state:'recover' as const,stateTime:8}));
  t.modules=['pierce'];s.enemies=targets;
  step(1,{...emptyInput(),aim,fire:true});step(7);
  near(targets[0].hp,200-25*1.3);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const copy=new HostSimulation();copy.load({...context,hostEpoch:2,checkpoint:cp});
  t.x=15;t.z=3;
  step(50);for(let i=0;i<50;i++)copy.sim.updateAll(dt,new Map());
  near(targets[1].hp,200-25*.5);near(copy.sim.enemies[1].hp,targets[1].hp);
  const origin=cp.simulation.core.bullets[0].assaultOrigin!;
  origin.x=Number.NaN;assert(!validCheckpoint(cp,context));
});

test('front and rear follow the hull and the incoming projectile, not the turret or the shooter',()=>{
  for(const [angle,factor] of [[0,.9],[44,.9],[45,1],[90,1],[135,1],[136,1.3],[180,1.3],[-179,1.3],[-60,1]])
    near(hullFactor(0,Math.sin(angle*Math.PI/180),Math.cos(angle*Math.PI/180)),factor);
  for(const [x,z,factor] of [[1,0,.9],[0,1,1],[-1,0,1.3]]){
    const {s,t,boss}=setup();
    t.angle=-Math.PI/2;
    s.bullets=[{id:800,x:x*2,z:z*2,vx:-x*20,vz:-z*20,life:1,damage:20,power:false,source:boss.id,owner:'enemy'}];
    s.updateBullets(.1);near(t.hp,100-20*factor);
    const hp=t.hp;s.damageTank(t,10,boss.id,'circle');near(t.hp,hp-10);
  }
  const {s,t}=setup(['engineer']);
  const hp=t.hp;s.damageTank(t,10,4,'shot',{x:-1,z:0});near(t.hp,hp-10);
});

test('Fury replaces the normal directional factors and sends the struck panel to the crew',()=>{
  for(const [x,z,side,damage] of [[1,0,'front',8],[0,-1,'left',14],[0,1,'right',14],[-1,0,'rear',26]] as const){
    const {s,m,t,step,host,boss,context}=setup();
    m.charge=67;step(1,power);assert(m.powerTime>6);
    t.angle=-Math.PI/2;t.bodyAngle=Math.PI/2;
    s.bullets=[{id:800,x:x*2,z:z*2,vx:-x*20,vz:-z*20,life:1,damage:20,power:false,source:boss.id,owner:'enemy'}];
    s.updateBullets(.1);near(t.hp,100-damage);
    host.step(1);
    const snap=host.snapshot(),hit=snap.events.find(e=>e.type==='hit'&&e.target===t.id)!;
    assert.equal(hit.armorSide,side);near(hit.damage!,damage);
    assert(validSnapshot(snap,context));
    Object.assign(hit,{armorSide:'turret'});assert(!validSnapshot(snap,context));
  }
});

test('Fury leaves area damage intact, ends before residual boost and can be lethal from behind',()=>{
  const {s,t,m,k,step}=setup();
  m.powerTime=1;s.damageTank(t,20,8,'circle');near(t.hp,80);
  assert.equal(s.drainEvents().find(e=>e.type==='hit')?.armorSide,undefined);
  k.heat={hits:12};m.powerTime=.005;step(1);
  assert((k.sprintUntil??0)>s.elapsed);assert.equal(m.powerTime,0);
  s.damageTank(t,20,8,'shot',{x:1,z:0});near(t.hp,62);
  m.powerTime=2;s.damageTank(t,50,8,'shot',{x:-1,z:0});
  assert.equal(t.hp,0);assert.equal(m.powerTime,0);
});

test('dash, spawn protection, allied fortress and other roles retain their immunity',()=>{
  const {s,t,m,team}=setup(['assault','guardian']);
  const guard=team[1];m.powerTime=guard.powerTime=3;
  const hit=()=>s.damageTank(t,20,8,'shot',{x:-1,z:0});
  m.dashTime=.1;hit();m.dashTime=0;m.shield=.2;hit();m.shield=0;
  near(t.hp,100);near(guard.tank.kit!.core?.energy??0,0);
  hit();near(t.hp,100);near(guard.tank.kit!.core!.energy,20);
  guard.powerTime=0;hit();near(t.hp,100-26*.85);
  for(const role of ['engineer','scout','artillery'] as const){
    const q=setup([role]);q.m.powerTime=3;
    const hp=q.t.hp;q.s.damageTank(q.t,20,8,'shot',{x:-1,z:0});near(q.t.hp,hp);
  }
});

test('rear warning leads an incoming round, ignores misses and respects changing cover',()=>{
  const {s,t,boss,team}=setup(['assault','guardian']);
  s.localId=t.id;s.player=t;t.angle=-Math.PI/2;t.netPower=3;
  const ally=team[1].tank,warning=()=>rearThreat(s,[t,ally]);
  const b:Bullet={id:800,x:-6,z:0,vx:10,vz:0,life:1,damage:20,power:false,source:boss.id,owner:'enemy'};
  s.bullets=[b];assert(warning());near(t.hp,100);
  t.bodyAngle=0;assert(!warning());t.bodyAngle=Math.PI/2;
  b.z=1.1;assert(!warning());b.z=0;
  b.life=.2;assert(!warning());b.life=1;
  b.vx=-10;assert(!warning());b.vx=10;
  b.owner='roma';assert(!warning());b.owner='enemy';
  t.netShield=1;assert(!warning());t.netShield=0;
  ally.netPower=3;assert(!warning());ally.netPower=0;
  ally.kit!.mods[50]=0;
  ally.kit!.field={x:-3,z:0,r:3,until:s.elapsed+2,wall:{hp:200,angle:-Math.PI/2}};
  assert(!warning());ally.kit!.field.until=s.elapsed+.1;assert(warning());
  delete ally.kit!.field;
  s.obstacles=[{id:9,x:-3,z:0,w:1,d:2,kind:'cover',hp:Infinity}];assert(!warning());
  s.obstacles=[];assert(warning());
  s.bullets=[];assert(!warning());
  s.hazards=[{id:20,x:-5,z:0,angle:Math.PI/2,kind:'line',length:9,radius:.2,delay:.4,life:.1,hit:false,blockedByCover:true,source:boss.id,damage:10}];
  assert(warning());s.hazards[0].hitPlayers=[t.id];assert(!warning());
});

test('rear alert sounds twice per new threat, with a cooldown, and impacts distinguish front and rear',()=>{
  const {s}=setup();
  const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
  const ctx={state:'running',currentTime:1},sounds:string[]=[];
  Object.assign(audio,{ctx,buses:{},engine:{},weaponReport:(name:string)=>sounds.push(name),
    tone:(frequency:number)=>sounds.push(String(frequency)),burst:()=>sounds.push('burst')});
  audio.update(s,true);audio.update(s,true);
  ctx.currentTime+=.1;audio.update(s,false);audio.update(s,true);
  ctx.currentTime+=2;audio.update(s,true);
  assert.deepEqual(sounds,['865','1120']);
  audio.update(s,false);audio.update(s,true);assert.equal(sounds.length,4);
  sounds.length=0;
  const hit={type:'hit' as const,target:0,x:0,z:0,damage:8};
  audio.handle([{...hit,armorSide:'front'}],s);
  ctx.currentTime+=.2;
  audio.handle([{...hit,armorSide:'rear',damage:26}],s);
  assert.deepEqual(sounds,['deflect','1860','armor','142','burst']);
});

test('a piercing shot across two marks credits the pair once and halves heat across migration',()=>{
  const {s,team,k,step,host,context}=setup(['assault','scout']);
  step(1,skill);step(59);s.drainEvents();
  const [first,second,plain]=[3,8,12].map(x=>dummy(s,x));
  s.enemies=[first,second,plain];
  team[1].scan={ids:[first.id,second.id],until:s.elapsed+2};
  step(1,skill);step(3);
  near(first.hp,400-117.5*1.25*1.2);assert(k.slug?.precision);
  const cp=host.checkpoint();assert(validCheckpoint(cp,context));
  const copy=new HostSimulation();copy.load({...context,hostEpoch:2,checkpoint:cp});
  step(8);for(let i=0;i<8;i++)copy.sim.updateAll(dt,new Map());
  near(second.hp,400-117.5*.85*1.25*1.2);near(plain.hp,400-117.5*.85**2);
  near(k.overheatUntil!,k.slug.at+1);near(copy.sim.members.get(-1)!.tank.kit!.overheatUntil!,k.slug.at+1);
  for(const q of team)assert.equal(q.tank.kit!.pairCounts?.[8],1);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='pair'&&e.amount===8).length,1);
  assert(validSnapshot(host.snapshot(),context));
  step(61);assert.equal(k.overheatUntil,undefined);
});

test('expired marks give no bonus and frontal barriers stop the shot without consuming frost',()=>{
  for(const shield of [true,false]){
    const {s,team,k,step,boss}=setup(['assault','scout']);
    step(1,skill);step(59);
    const target=s.createEnemy(shield?'barrier':'shooter',{x:6,z:0});
    target.angle=target.bodyAngle=-Math.PI/2;target.hp=target.maxHp=200;
    if(shield)target.chilled=s.elapsed+1;
    team[1].focusMark={id:target.id,until:s.elapsed+(shield?2:0)};
    s.enemies=[target];
    if(shield){s.expedition!.operation!.next=0;step(13);assert.equal(s.expedition!.operation!.ranged?.kind,'barrier');}
    const range=clearRange(s,team[0].tank,Math.PI/2,true);
    assert(shield?range<6:range===24);
    step(1,skill);step(12);
    assert(!k.slug?.precision);assert(!k.pairCounts?.[8]);
    near(target.hp,shield?200:82.5);
    if(shield){
      assert(target.chilled&&!boss.plate&&k.slug!.stopped);
      near(k.slug!.distance,range);
    }
  }
});

test('a damaged ally takes priority over a healthy hot assault, then the next drone cycle vents it',()=>{
  const {s,team,k}=setup(['assault','engineer','scout']);
  const engineer=team[1],scout=team[2].tank;
  scout.hp=scout.maxHp-2;k.overheatUntil=s.elapsed+2;
  engineer.tank.kit!.flight={next:s.elapsed,beams:[],kills:0,blocks:0};
  flyDrones(s,engineer);
  assert.equal(scout.hp,scout.maxHp);assert(k.overheatUntil);
  s.elapsed+=1.2;flyDrones(s,engineer);
  assert.equal(k.overheatUntil,undefined);assert.equal(engineer.tank.kit!.repaired,2);
});

test('a repair drone vents a full-health ally within seven metres, behind cover it cannot',()=>{
  const {s,team,t,k,host,context,step}=setup(['assault','engineer']);
  const eng=team[1];step(1,skill);step(23);step(1,skill);step(11);
  assert(k.overheatUntil);
  const tick=()=>{eng.tank.kit!.flight!.next=s.elapsed;flyDrones(s,eng);};
  eng.tank.x=t.x;eng.tank.z=7.2;tick();assert(k.overheatUntil);
  eng.tank.z=6;
  s.obstacles=[{id:34,kind:'cover',x:t.x,z:3,w:1,d:1,hp:100}];
  tick();assert(k.overheatUntil);
  s.obstacles=[];tick();
  assert.equal(k.overheatUntil,undefined);assert.equal(k.cooledAt,s.elapsed);
  assert.equal(t.hp,t.maxHp);assert(!team[0].repairingUntil);assert.equal(eng.tank.kit!.repaired,0);
  assert.equal(eng.tank.kit!.flight!.beams[0].kind,'cool');
  assert(validCheckpoint(host.checkpoint(),context));assert(validSnapshot(host.snapshot(),context));
  const snap=host.snapshot();snap.state.players[0].tank.kit!.cooledAt=s.elapsed+.1;
  assert(!validSnapshot(snap,context));
  step(50);assert(!k.cooledAt);
});
