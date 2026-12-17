import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaIds, onLand, type ArenaId } from '../src/arenas';
import { CONFIG } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { eclipse } from '../src/eclipse';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { pack,unpack } from '../src/net/codec';
import type { HostAssignment } from '../src/protocol';
import { InstancedMesh, Matrix4 } from 'three';
import { StreetView } from '../src/street-view';
import { emptyInput } from '../src/simulation';
import { aliveWorld, animateDistrict, damageGate, incident, terrainSpeed, worldHint } from '../src/living-world';
import { nearBlock, streetPlan, PANEL_TIME } from '../src/world-layout';
import { RACE, railPoint } from '../src/race';
import { raceSnapshotCover } from '../src/race-map';
import { type Yard } from '../src/intercept';

const dt=1/60;
function crew(id:ArenaId=0){
  const sim=new CoopSimulation(3,3,id);
  const a=sim.addMember(-1,'Танк',0);
  sim.start(false);sim.player=a.tank;
  return sim;
}
function hostFor(battleMode:NonNullable<HostAssignment['battleMode']>,map:Yard=0){
  const players=[-1,-2,-3,-4].map(id=>({id,name:'Танк',skin:0,connected:true,foreground:true,present:true}));
  const assignment:HostAssignment={matchId:'gates',host:-1,hostEpoch:1,round:1,checkpoint:null,nonce:'n',players,battleMode,
    ...(battleMode==='coop'?{}:{yard:{map}})};
  const h=new HostSimulation();h.load(assignment);
  return {h,s:h.sim,assignment};
}

test('Fortress sweeps scenery from a fixed centre across host migration without premature debris',()=>{
  const {h,s,assignment}=hostFor('coop');
  const m=s.members.get(-1)!;
  s.assignRole(m,'guardian');m.charge=67;
  Object.assign(m.tank,{x:3,z:3.4});
  s.spawnTimer=999;
  const near=streetPlan(0).props.findIndex(p=>Math.hypot(p.x-3,p.z-3.4)<5.6);
  assert(near>=0);
  s.inPlayer(m,()=>s.activatePower());
  assert(!s.life!.fallen.includes(near));
  assert(!s.events.some(e=>e.type==='crate'||e.owner==='prop'));
  for(let i=0;i<12;i++)h.step(i*1000/60);
  const intact=(sim:CoopSimulation)=>sim.obstacles.filter(o=>o.x===3&&o.kind==='crate').length;
  assert.equal(intact(s),2);
  const packet=h.snapshot(),cp=h.checkpoint();
  assert(validSnapshot(packet,assignment));assert(validCheckpoint(cp,assignment));
  const front=packet.state.life!.fronts![0];
  assert.equal(front.peak,80);
  front.peak=500;
  assert(!validSnapshot(packet,assignment));
  front.peak=80;
  packet.state.life!.fronts![0].reach=100;
  assert(!validSnapshot(packet,assignment));
  const copy=new CoopSimulation();copy.importCheckpoint(cp.simulation);
  copy.members.get(-1)!.tank.x=12;
  // On tick 25 the crest is at 4.67 m, just short of the first edge at 4.75 m.
  for(let i=0;i<13;i++)copy.updateAll(dt,new Map());
  assert.equal(intact(copy),2);
  copy.updateAll(dt,new Map());
  assert.equal(intact(copy),1);
  for(let i=0;i<40;i++)copy.updateAll(dt,new Map());
  assert.equal(intact(copy),0);
  assert(copy.life!.fallen.includes(near));
  assert.equal(copy.drainEvents().filter(e=>e.type==='crate'&&e.x===3).length,2);
});

test('all 24 fields retain the permanent cover and have reachable controls clear of the tracks',()=>{
  for(let key=0;key<24;key++){
    const map=(key-9)%5 as Yard;
    const s=key<9?crew(key as ArenaId):hostFor(key>=19?'race':key>=14?'sector':'intercept',map).s;
    assert.equal(s.life!.key,key);
    const plan=streetPlan(key);
    assert(plan.blocks.length>=7);
    assert.equal(plan.gates.length,s.obstacles.filter(o=>o.kind==='crate').length);
    for(const gate of plan.gates){
      if(gate.id>=3000||s.sector)assert(plan.panels.some(t=>t.gate===gate.id));
      if(s.race)for(let slot=0;slot<RACE.lanes.length;slot++)
        assert(!nearBlock(railPoint(slot,gate.x,map),gate,3));
    }
    for(const t of plan.panels)assert(s.walkable(t.x,t.z,CONFIG.player.radius),'panel on field '+key);
    for(const block of s.obstacles)damageGate(s,block,100000);
    assert.equal(s.obstacles.filter(o=>o.kind==='crate').length,0);
    for(const b of plan.blocks){
      assert.equal(s.obstacles.find(o=>o.id===b.id)?.hp,Infinity);
      assert(!s.walkable(b.x,b.z,.64));
      assert(!s.lineOfSight({x:b.x-b.w/2-1,z:b.z},{x:b.x+b.w/2+1,z:b.z}));
    }
    if(s.race)assert(!raceSnapshotCover(s.race,s.elapsed).some(o=>o.kind==='crate'));
  }
});

test('one continuous hold opens the passage once for everyone, no damage, drops or resealing',()=>{
  const s=crew(5),l=s.life!,p=streetPlan(l.key).panels[0];
  const gate=s.obstacles.find(o=>o.id===p.gate)!;
  const n=s.pickups.length;
  Object.assign(s.player,{x:p.x,z:p.z});
  for(let i=0;i<60;i++)animateDistrict(s,[s.player],dt);
  assert.match(worldHint(s),/откроется/);
  animateDistrict(s,[],dt);assert.equal(l.holds.length,0);
  for(let i=1;i<PANEL_TIME*60;i++)animateDistrict(s,[s.player],dt);
  assert(s.obstacles.includes(gate));
  animateDistrict(s,[s.player],dt);
  assert(!s.obstacles.includes(gate));
  assert.deepEqual(l.opened,[gate.id]);
  assert.equal(s.pickups.length,n);
  assert(s.walkable(gate.x,gate.z,.64));
  assert.equal(s.events.filter(e=>e.owner==='gate').length,1);
  s.beginWave();assert(!s.obstacles.includes(gate));
  s.start(false);assert(s.obstacles.some(o=>o.id===gate.id));assert(!s.life!.opened.length);
});

test('battle damage never removes a facade, produces bounded persistent traces and clears a wrecked control',()=>{
  const s=crew(1),l=s.life!,plan=streetPlan(l.key);
  const block=plan.blocks[0],p=plan.panels[0],gate=s.obstacles.find(o=>o.id===p.gate)!;
  Object.assign(s.player,{x:p.x,z:p.z});animateDistrict(s,[s.player],dt);
  damageGate(s,gate,25);assert.equal(gate.hp,50);
  damageGate(s,gate,50);assert.equal(l.holds.length,0);
  assert(!l.opened.includes(gate.id));
  s.emit('power',plan.props[0]);assert(l.fallen.includes(0));
  for(let j=0;j<20;j++)s.emit('explode',block,undefined,'enemy',{target:j+1,tier:'regular'});
  assert.equal(l.traces.length,14);
  assert(l.damaged.includes(block.id));
  assert.equal(s.obstacles.find(o=>o.id===block.id)?.hp,Infinity);
  assert.equal(new Set(l.fallen).size,l.fallen.length);
  assert.equal(s.events.filter(e=>e.owner==='facade'&&e.target===block.id).length,1);
});

test('each district has three distinct events, a four-second warning, local effects and a quiet interval',()=>{
  const kinds=new Set();
  for(const key of arenaIds){
    const l=aliveWorld(key,2);
    for(let i=0;i<3;i++){
      l.age=i*34+11;
      const warning=incident(l)!;
      assert.equal(warning.phase,-4);
      assert.equal(warning.sites.length,2);
      for(const p of warning.sites){
        assert(onLand(key,p.x,p.z,.8));
        assert.equal(terrainSpeed(l,p),1);
      }
      l.age+=4;
      const a=incident(l)!;
      assert.equal(warning.kind,a.kind);kinds.add(a.kind);
      for(const p of a.sites)assert.equal(terrainSpeed(l,p),a.effect==='slow' ? .74 : 1.27);
      assert.equal(terrainSpeed(l,{x:0,z:0}),1);
      l.age+=11;assert.equal(incident(l),undefined);
    }
  }
  assert.equal(kinds.size,27);
  for(let key=9;key<24;key++){
    const l=aliveWorld(key,3);l.age=16;
    if(key>=19){assert.equal(incident(l),undefined);continue;}
    const [a,b]=incident(l)!.sites;
    assert.equal(a.x,-b.x);assert.equal(a.z,b.z);
  }
});

test('passage event opens only intact shortcuts, stays paused during breaks and is suppressed in Eclipse',()=>{
  for(const night of [true,false]){
    const s=crew(5),l=s.life!;
    l.seed=0;l.age=15-dt/2;
    const first=s.obstacles.find(o=>o.id===3000)!;
    damageGate(s,first,first.hp);
    s.breakTime=1;animateDistrict(s,[],dt);assert(l.age<15);
    s.breakTime=0;
    if(night)s.expedition!.eclipse={...eclipse(1),ticks:2};
    for(let i=0;i<3;i++)animateDistrict(s,[],dt);
    assert.deepEqual(l.opened,night?[]:[3001]);
    assert.equal(s.events.filter(e=>e.owner==='event').length,night?0:1);
    assert.equal(s.obstacles.filter(o=>o.id>=3000).length,night?1:0);
  }
});

test('migration preserves an in-progress control, a missing gate and effects across every game mode',()=>{
  for(const mode of ['coop','sector','intercept','race'] as const){
    const {h,s,assignment}=hostFor(mode,3);
    const l=s.life!,plan=streetPlan(l.key),p=plan.panels[0];
    const tank=s.members.get(-1)!.tank;
    Object.assign(tank,{x:p.x,z:p.z});
    damageGate(s,s.obstacles.find(o=>o.kind==='crate'&&o.id!==p.gate)!,100);
    s.emit('explode',plan.props[0],undefined,'enemy',{target:9,tier:'regular'});
    for(let j=0;j<32;j++)h.step(j*1000/60);
    assert.equal(l.holds.length,1);
    const cp=unpack<ReturnType<typeof h.checkpoint>>(pack(h.checkpoint()));
    const snap=unpack<ReturnType<typeof h.snapshot>>(pack(h.snapshot()));
    assert(validCheckpoint(cp,assignment),mode);assert(validSnapshot(snap,assignment),mode);
    const next=new HostSimulation();next.load({...assignment,checkpoint:cp,host:-2,hostEpoch:2,nonce:'n2'});
    assert.deepEqual(next.sim.life,l);
    for(let j=32;j<96;j++)next.step(j*1000/60);
    assert(next.sim.life!.opened.includes(p.gate),mode);
    assert(!next.sim.obstacles.some(o=>o.id===p.gate));
    cp.simulation.core.life!.fallen.push(1e9);assert(!validCheckpoint(cp,assignment));
    snap.state.life!.key=1000;assert(!validSnapshot(snap,assignment));
  }
});

test('predictor agrees on the speed of a player in a local event',()=>{
  const {h,s}=hostFor('coop'),l=s.life!;
  l.age=s.elapsed=18;
  const site=incident(l)!.sites[0],m=s.members.get(-1)!;
  Object.assign(m.tank,site);
  const prediction=new ClientPrediction();
  prediction.reconcile(s.state(),m.id,0,50);
  const input={...emptyInput(),x:1,aim:{x:site.x+4,z:site.z}};
  prediction.step({...h.context,seq:1,playerId:m.id,controlEpoch:m.tank.controlEpoch??0,input},50);
  s.inPlayer(m,()=>s.updateControlled(dt,input));
  assert(m.tank.x>site.x);
  assert.equal(prediction.member?.tank.x,m.tank.x);
});

test('after all shutters are destroyed a driver behind a permanent wall still takes no direct damage',()=>{
  const s=crew(1),m=s.members.get(-1)!;
  for(const block of s.obstacles)damageGate(s,block,100000);
  const wall=s.obstacles.find(o=>o.x===-5&&o.z===-6)!;
  m.shield=0;
  Object.assign(m.tank,{x:-5,z:-2});
  const hp=m.tank.hp;
  const shot=()=>{s.bullets.push({id:9000,owner:'enemy',x:-5,z:-11,vx:0,vz:100,life:1,damage:20,power:false});
    s.updateBullets(.1);};
  shot();
  assert.equal(m.tank.hp,hp);
  assert(s.life!.damaged.includes(wall.id));
  assert.equal(s.bullets.length,0);
  // Negative control for the test: without the wall the same hit registers.
  s.obstacles=s.obstacles.filter(o=>o.id!==wall.id);
  shot();assert(m.tank.hp<hp);
});

test('direct impacts knock loose props down once and stop at solid cover',()=>{
  const s=crew(1),l=s.life!,p=streetPlan(l.key).props[0];
  const clip=()=>{
    s.bullets.push({id:1,owner:'roma',x:p.x-.43,z:p.z,vx:16,vz:0,life:1,damage:25,power:false});
    s.updateBullets(.05);
  };
  clip();clip();
  assert(l.fallen.includes(0));assert.equal(s.events.filter(e=>e.owner==='prop'&&e.target===0).length,1);
  assert(s.bullets.some(b=>b.x>p.x));
});

test('travel resets damage on arrival and follows the fixed route',()=>{
  const s=crew(0);
  s.emit('explode',s.obstacles[1],undefined,'enemy',{target:9,tier:'regular'});
  const l=s.life!;assert(l.traces.length&&l.damaged.length);
  s.wave=5;s.finishWave();
  const next=1;
  s.advanceBreak(s.breakTime);
  assert.equal(s.life!.key,next);assert.notEqual(s.life,l);
  assert(!s.life!.traces.length&&!s.life!.damaged.length&&!s.life!.fallen.length);
});

test('the zoomed-out view draws each real barrier and drops destroyed ones even at the opposite edge',()=>{
  const view=new StreetView(),matrix=new Matrix4();
  const rendered=(x:number,z:number)=>{
    for(const mesh of view.root.children){
      if(!(mesh instanceof InstancedMesh)||!mesh.visible||!mesh.castShadow)continue;
      for(let j=0;j<mesh.count;j++){
        mesh.getMatrixAt(j,matrix);
        if(Math.abs(matrix.elements[12]-x)<.001&&Math.abs(matrix.elements[14]-z)<.001)return true;
      }
    }
    return false;
  };
  for(const s of [...arenaIds.map(crew),hostFor('intercept',4).s,hostFor('sector',4).s,hostFor('race',4).s]){
    s.life!.age=19;
    const focus={x:-s.arenaBounds.halfWidth,z:-s.arenaBounds.halfDepth};
    const gates=streetPlan(s.life!.key).gates;
    for(const still of [false,true]){
      view.update(s,dt,focus,still,still);
      for(const o of gates)assert(rendered(o.x,o.z),'missing gate '+o.id);
    }
    for(const o of s.obstacles)damageGate(s,o,9999);
    view.update(s,dt,focus,false,true);
    for(const o of gates)assert(!rendered(o.x,o.z),'phantom gate '+o.id);
    view.reset();
  }
});

test('world validation rejects a control supposedly opened while its barrier is still closed',()=>{
  for(const mode of ['coop','sector','intercept','race'] as const){
    const {h,s,assignment}=hostFor(mode);
    const snap=h.snapshot(),p=streetPlan(s.life!.key).panels[0];
    assert(validSnapshot(snap,assignment));
    snap.state.life!.opened.push(p.gate);
    assert(!validSnapshot(snap,assignment));
  }
});
