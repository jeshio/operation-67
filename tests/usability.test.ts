import { PROTOCOL } from '../src/protocol';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, emptyInput, type GameEvent } from '../src/simulation';
import { CoopSimulation } from '../src/coop';
import { reduction } from '../src/campaign';
import { planWave, wavePacing } from '../src/waves';
import { Tutorial } from '../src/tutorial';
import { SkillGesture, TouchState } from '../src/touch-state';
import { GUN, muzzles } from '../src/weapons';
import { OwnShots } from '../src/own-shots';
import { AnnouncerGate } from '../src/announcer';
import { BattleCoordinator } from '../server/coordinator';


test('first ten waves have progressive totals, caps and pacing for every team size', () => {
  const counts=[2,4,4,6,8,10,12,15,18,22], caps=[2,2,3,4,5,6,7,8,10,12];
  for(let n=1;n<=4;n++)for(let w=1;w<=67;w++){
    const s=new CoopSimulation();for(let id=1;id<=n;id++)s.addMember(-id,`Игрок ${id}`,id-1);s.start(false);s.wave=w-1;s.beginWave();s.obstacles=[];
    const cap=w<6?24:[18,24,28,32][n-1];
    assert.equal(s.remainingToSpawn,w===67?1:w===66?4+2*n:w===40?[53,61,69,77][n-1]:Math.min(cap,Math.ceil((counts[w-1]??24)*(1+.5*(n-1))))-reduction(w));
    assert.equal(s.pacing().maxActive,Math.min(12,(caps[w-1]??12)+(n>=3?1:0)));
    for(let i=0;i<40;i++)s.queueEnemy();
    assert(s.enemies.length+s.portals.length<=s.pacing().maxActive);
    assert.deepEqual(s.portals.slice(0,planWave(w).bosses.length).map(p=>p.kind),planWave(w).bosses);
    const old=s.peak;s.members.get(-n)!.present=false;assert.equal(s.peak,old);
  }
  assert.equal(wavePacing(1).spawnInterval,2.5);assert.equal(wavePacing(10).spawnInterval,1);
  assert.equal(wavePacing(2).captureInterval,3.5);assert.equal(wavePacing(10).captureInterval,1.8);
});

test('second-wave reinforcements are bounded, infinite and can charge 67 before capture',()=>{
  const s=new Simulation();s.start(false);s.beginWave();s.obstacles=[];s.remainingToSpawn=0;s.spawnTimer=0;s.player.x=s.player.z=0;s.lev.x=17;s.lev.z=13;
  for(let i=0;i<800;i++){s.player.hp=100;s.update(1/60,emptyInput());s.drainEvents();assert(s.enemies.length+s.portals.length<=2);}
  assert.equal(s.wave,2);assert.equal(s.capture?.progress,0);
  // Clear each real reinforcement with normal projectiles; no charge or kill shortcut.
  s.enemies=[];s.portals=[];
  for(let i=0;i<8;i++){
    s.queueEnemy();const portal=s.portals.shift()!;const e=s.createEnemy(portal.kind,{x:0,z:-5},portal.id);s.enemies=[e];
    while(e.hp>0){s.player.angle=Math.PI;s.shoot(s.player,'roma',25);s.updateBullets(.3);}
  }
  assert.equal(s.charge,67);assert.equal(s.wave,2);
});

test('stick deflection survives release for one step, cancellation clears it and aim ownership is exclusive',()=>{
  const t=new TouchState();t.begin('move',1);t.begin('aim',2);t.update(2,56,0,56);assert(!t.begin('aim',3));t.update(3,0,56,56);assert.deepEqual(t.lastAim,{x:1,y:0});
  t.end(2);assert(!t.aiming);assert(t.consume().firePressed);assert(!t.consume().firePressed);assert.equal(t.action(1),'move');
  t.begin('aim',4);t.update(4,0,56,56);t.end(4,true);assert(!t.consume().firePressed);t.begin('power',5);t.end(5,true);assert(!t.consume().power);
  const s=new Simulation();s.start(false);s.obstacles=[];s.updateControlled(1/60,{...emptyInput(),firePressed:true});assert.equal(s.fired,1);
  s.updateControlled(1/60,{...emptyInput(),firePressed:true});assert.equal(s.fired,1);s.updateControlled(1,emptyInput());assert.equal(s.fired,1);
});

test('lessons use active game time, power priority, confirmations and separate persistent input modes',()=>{
  let stored='{}';const storage={getItem:()=>stored,setItem:(_k:string,v:string)=>{stored=v;}};
  const t=new Tutorial(storage);assert.equal(t.update(.4,true,true,false),undefined);assert.equal(t.update(.1,true,true,false),'fire');
  assert.equal(t.update(100,false,true,true),undefined);assert.equal(t.update(.1,true,true,false),'fire');
  assert.equal(t.update(.1,true,true,true),'power');
  const event=(type:GameEvent['type'],actorId=-1):GameEvent=>({type,actorId,x:0,z:0,owner:'roma'});
  t.confirm([event('power',-2)],-1,true);assert(!t.knows('power'));t.confirm([event('power')],-1,true);assert(t.knows('power'));
  t.confirm([event('shot'),event('dash')],-1,true);assert(t.knows('fire')&&t.knows('dash'));
  const restored=new Tutorial(storage);assert(restored.knows('power'));restored.touch=false;assert(!restored.knows('power'));restored.touch=true;restored.repeat();assert(!restored.knows('power'));
  const failing=new Tutorial({getItem(){throw Error();},setItem(){throw Error();}});assert.doesNotThrow(()=>failing.confirm([event('shot')],-1,true));assert(failing.knows('fire'));
  const repeat=new Tutorial(null);assert.equal(repeat.update(.5,true,false,false),'fire');assert.equal(repeat.update(3,true,false,false),undefined);assert.equal(repeat.update(8.9,true,false,false),undefined);assert.equal(repeat.update(.1,true,false,false),'fire');
});

test('friendly projectiles and flash origins use rendered muzzle height, dual offsets, recoil and companion scale',()=>{
  const s=new Simulation();s.start(false);s.obstacles=[];s.player.x=s.player.z=0;
  for(const power of [false,true])for(const owner of ['roma','lev'] as const)for(let i=0;i<8;i++){
    s.bullets=[];s.drainEvents();s.player.angle=i*Math.PI/4;s.shoot(s.player,owner,25,power);
    const tips=muzzles(s.player,power,owner==='lev'?GUN.levScale:1),event=s.drainEvents().find(e=>e.type==='shot')!;
    assert.equal(s.bullets.length,power?2:1);
    s.bullets.forEach((b,i)=>{assert(Math.hypot(b.x-tips[i].x,b.z-tips[i].z)<1e-10);assert.equal(b.y,tips[i].y);assert.equal(event.muzzles![i].bulletId,b.id);});
  }
  s.bullets=[];s.drainEvents();s.player.angle=0;s.obstacles=[{id:99,x:0,z:1,w:4,d:.2,kind:'cover',hp:Infinity}];s.shoot(s.player,'roma',25,true);
  assert.equal(s.bullets.length,0);assert(!s.drainEvents().some(e=>e.type==='shot'));
});

test('own shell birth agrees with visible muzzle then joins authority in 80ms without following tank or duplicating',()=>{
  const s=new Simulation();s.start(false);s.obstacles=[];s.player.x=s.player.z=0;s.shoot(s.player,'roma',25,true);const events=s.drainEvents();s.updateBullets(.05);
  const view=new OwnShots();view.confirm(events,0);const tank={...s.player,x:2,z:1};const rendered=view.present(s.bullets,tank,1000),tip=muzzles(tank,true);
  assert.equal(rendered.length,2);assert.equal(rendered[0].x,tip[0].x);assert(Math.abs(rendered[0].z-tip[0].z)<1e-10);
  view.confirm(events,0);const unchanged=view.present(s.bullets,{...tank,x:10,z:10},1000);assert.deepEqual(unchanged,rendered);
  assert.deepEqual(view.present(s.bullets,tank,1080),s.bullets);
  assert.deepEqual(view.present([],tank,1090),[]);view.reset();assert.deepEqual(view.present(s.bullets,tank,1100),s.bullets);
});

test('last survivor fires once after damage resolution, never on a wipe or departure, re-arms next wave',()=>{
  const make=(count:number)=>{const s=new CoopSimulation();for(let i=1;i<=count;i++)s.addMember(-i,`Танк ${i}`,0);s.start(false);s.spawnTimer=99999;s.remainingToSpawn=1;s.drainEvents();for(const m of s.members.values())m.shield=0;return s;};
  for(const count of [2,3,4]){
    const s=make(count);for(let i=2;i<=count;i++)s.damageTank(s.members.get(-i)!.tank,1000);s.updateAll(1/60,new Map());
    const events=s.drainEvents().filter(e=>e.type==='lastStand');assert.equal(events.length,1);assert.equal(events[0].actorId,-1);
    s.updateAll(1/60,new Map());assert(!s.drainEvents().some(e=>e.type==='lastStand'));
    s.finishWave();s.beginWave();for(let i=2;i<=count;i++){s.members.get(-i)!.shield=0;s.damageTank(s.members.get(-i)!.tank,1000);}s.updateAll(1/60,new Map());assert.equal(s.drainEvents().filter(e=>e.type==='lastStand').length,1);
  }
  const wipe=make(2);for(const m of wipe.members.values())wipe.damageTank(m.tank,1000);wipe.updateAll(1/60,new Map());assert(!wipe.drainEvents().some(e=>e.type==='lastStand'));
  const left=make(2);left.members.get(-2)!.present=false;left.updateAll(1/60,new Map());assert(!left.drainEvents().some(e=>e.type==='lastStand'));
  const gate=new AnnouncerGate();assert.equal(gate.choose(['lastStand','legend'],0),'lastStand');gate.reset();assert.equal(gate.choose(['lastStand','power'],0),'power');assert.equal(gate.choose(['lastStand'],1),undefined);
});

test('presence distinguishes join, loss, restoration and final exit; owner transfers independently',()=>{
 let now=10000;const events:string[]=[];const c=new BattleCoordinator('m','ABCDEF',false,{send(){},broadcast(type,data:any){if(type==='presence')events.push(data.kind);},changed(){},closed(){}},()=>now);
 const a=c.join('a','Рома',0),b=c.join('b','Лев',1);assert.deepEqual(events,['joined','joined']);
 c.disconnect(b);assert.equal(events.at(-1),'lost');c.join('b','Лев',1);assert.equal(events.at(-1),'returned');c.disconnect(b,true);assert.equal(events.at(-1),'left');
 c.join('b','Лев',1);c.disconnect(b);now+=30001;c.tick();assert.equal(events.at(-1),'left');c.join('c','Друг',2);c.disconnect(a,true);assert.equal(c.info.owner,-3);
});

test('skill gesture distinguishes taps, deliberate drags and release back at the origin',()=>{
  const g=new SkillGesture(4,100,200);
  g.update(106,198);assert(!g.cancelled&&!g.offset);
  g.update(100,160);assert(g.offset!.y<0&&g.offset!.y>-1);
  g.update(300,200);assert.deepEqual(g.offset,{x:1,y:0});
  g.update(100,200);assert(g.cancelled&&!g.offset);
  g.update(100,300);assert(!g.cancelled&&g.offset!.y===1);
  const edge=new SkillGesture(5,80,200,100,200);
  edge.update(80,140);edge.update(100,200);
  assert(edge.cancelled);
});

test('campaign guidance teaches skills on wave 2, dash on wave 3 and remembers successful casts per role',()=>{
  let saved='{}';
  const storage={getItem:()=>saved,setItem:(_key:string,s:string)=>{saved=s;}};
  const t=new Tutorial(storage);
  t.confirm([{type:'shot',actorId:-1,x:0,z:0}],-1,true);
  assert.equal(t.update(6,true,true,false,{wave:1,ready:'guardian'}),undefined);
  assert.equal(t.update(1,true,true,false,{wave:2,ready:'guardian'}),'guardian');
  const event={type:'scenery' as const,weapon:'guardian',x:0,z:0,actorId:-2};
  t.confirm([event],-1,true);assert(!t.knows('guardian'));
  t.confirm([{...event,actorId:-1}],-1,true);assert(!t.current);
  const next=new Tutorial(storage);
  assert(next.knows('guardian')&&!next.knows('engineer'));
  assert.equal(next.update(7,true,true,false,{wave:2,ready:'guardian'}),undefined);
  assert.equal(next.update(1,true,true,false,{wave:3,ready:'guardian'}),'dash');
  next.touch=false;assert(!next.knows('guardian'));
  next.touch=true;next.repeat();assert(!next.knows('guardian'));
});
