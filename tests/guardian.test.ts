import test from 'node:test';
import assert from 'node:assert/strict';
import {CoopSimulation} from '../src/coop';
import {emptyInput} from '../src/simulation';
import {fortressBlast} from '../src/roles';
import {fortressPhase,stowTurret} from '../src/fortress-view';
import {absorb,repel} from '../src/guardian';
import {ClientPrediction} from '../src/net/prediction';
import {advanceFortressFronts} from '../src/living-world';
import {NET} from '../src/net/config';
import {abilities} from '../src/skills';
function setup(){
  const s=new CoopSimulation();
  const m=s.addMember(-1,'G',0);s.assignRole(m,'guardian');s.start();
  s.obstacles=[];s.spawnTimer=999;m.shield=0;Object.assign(m.tank,{x:0,z:0});
  return {s,m,k:m.tank.kit!};
}
test('an absorbed hit arms one double shot, one push and a single wave in order',()=>{
  const {s,m,k}=setup();
  m.tank.angle=0;
  abilities(s,m,{skill:true,aim:{x:0,z:8}});
  s.bullets=[{id:34,owner:'enemy',x:0,z:6,vx:0,vz:-60,damage:50,life:5,power:false}];
  s.updateBullets(.1);assert.equal(k.field?.wall?.hp,150);
  assert.equal(m.tank.hp,160);assert(k.core?.shot);
  const fire={...emptyInput(),fire:true,aim:{x:0,z:10}};
  s.updateAll(1/60,new Map([[m.id,fire]]));
  assert.equal(s.bullets[0].damage,50);
  m.tank.cooldown=0;s.updateAll(1/60,new Map([[m.id,fire]]));
  assert.equal(s.bullets[1].damage,25);
  const foe=s.createEnemy('shooter',{x:3,z:0});
  s.enemies.push(foe);absorb(m,50);
  assert(k.core.dash);
  s.inPlayer(m,()=>s.activateDash({...emptyInput(),x:1}));
  assert(foe.knockback);assert(!k.core.dash);
  const copy=new CoopSimulation();copy.importCheckpoint(s.exportCheckpoint());
  const q=copy.members.get(m.id)!;
  absorb(q,50);repel(copy,q.tank,'wave');repel(copy,q.tank,'wave');
  assert.equal(copy.enemies[0].hp,2);
  assert.equal(q.tank.kit!.core!.energy,0);assert.equal(q.tank.kit!.core!.waves,1);
});
test('Fortress slows the drive and keeps aim live without firing on host or client',()=>{
  const {s,m}=setup(),normal=setup(),dt=1/NET.tickRate;
  m.charge=67;
  const client=new ClientPrediction();
  client.reconcile(s.state(),m.id,0,0);
  const drive={...emptyInput(),x:1,aim:{x:8,z:0}};
  for(let seq=1;seq<=4;seq++){
    const input={...drive,power:seq===1,fire:seq<=2,firePressed:seq===4,shotId:'g'+seq,
      aim:{x:seq<=2?8:-8,z:0}};
    client.step({matchId:'guardian',round:1,hostEpoch:1,playerId:m.id,controlEpoch:0,seq,input},seq*dt*1000);
    s.inPlayer(m,()=>s.updateControlled(dt,input));
    normal.s.inPlayer(normal.m,()=>normal.s.updateControlled(dt,drive));
    assert.equal(m.tank.angle,seq<=2?Math.PI/2:-Math.PI/2);
    assert.equal(client.member!.tank.angle,m.tank.angle);
    assert.equal(client.member!.tank.x,m.tank.x);
    assert(m.powerTime>0);
  }
  assert(m.tank.x>0&&Math.abs(m.tank.x-normal.m.tank.x*.6)<1e-8);
  assert.equal(m.fired,0);
  assert.equal(s.bullets.length,0);
  assert(!s.drainEvents().some(e=>e.type==='shot'));
  assert.equal(client.bullets(80).length,0);
  assert.equal(client.events.length,0);
});

test('Fortress holds the charged shot through a dash and releases one wave when the armour opens',()=>{
  const {s,m,k}=setup(),dt=1/60;
  m.powerTime=1;
  s.damageTank(m.tank,100);
  assert.equal(k.core?.energy,90);
  const fire={...emptyInput(),fire:true,aim:{x:0,z:10}};
  s.updateAll(dt,new Map([[m.id,{...fire,dash:true,z:1}]]));
  assert(m.dashTime>0&&k.core?.shot);
  assert.equal(s.bullets.length,0);
  m.dashTime=0;m.powerTime=fortressBlast.lead+dt*1.5;
  s.updateAll(dt,new Map([[m.id,fire]]));
  assert.equal(k.core.waves,0);
  s.updateAll(dt,new Map([[m.id,fire]]));
  assert(m.powerTime>0&&m.powerTime<=fortressBlast.lead);
  const phase=fortressPhase({...m.tank,netPower:m.powerTime},false);
  assert(phase<1&&stowTurret(phase)===1);
  assert.equal(k.core.waves,1);
  assert.equal(s.bullets.length,0);
  absorb(m,150);
  assert.equal(k.core.energy,0);
  m.powerTime=dt;
  s.updateAll(dt,new Map([[m.id,fire]]));
  assert.equal(m.powerTime,0);
  assert.equal(k.core.energy,0);assert.equal(k.core.waves,1);
  assert.equal(s.bullets.length,1);assert.equal(s.bullets[0].damage,50);
  assert(!k.core.shot);
  assert.equal(s.drainEvents().filter(e=>e.type==='scenery'&&e.weapon==='fortress'&&e.powered).length,1);
});

test('a second power press spends the current core once and restores fire after retraction',()=>{
  const {s,m,k}=setup(),dt=1/60;
  const fire={...emptyInput(),fire:true,aim:{x:0,z:10}};
  const step=(power=false)=>s.updateAll(dt,new Map([[m.id,{...fire,power}]]));
  m.charge=67;
  step(true);
  for(let i=0;i<120;i++)step();
  absorb(m,75);
  step(true);
  assert.equal(m.powerTime,fortressBlast.lead);
  assert.equal(m.charge,0);
  assert.equal(k.core?.energy,0);
  assert.equal(k.core?.waves,1);
  const events=s.drainEvents();
  assert.equal(events.filter(e=>e.type==='power').length,1);
  assert.deepEqual(events.filter(e=>e.weapon==='fortress').map(e=>[e.powered,e.damage]),[[false,80],[true,200]]);
  assert.equal(s.life!.fronts!.at(-1)!.peak,200);
  step(true);
  assert(m.powerTime<fortressBlast.lead);
  assert.equal(m.fired,0);
  for(let i=0;i<44;i++)step();
  assert.equal(m.powerTime,0);
  assert.equal(m.fired,1);
  assert.equal(k.core?.waves,1);
  assert(!s.drainEvents().some(e=>e.weapon==='fortress'));
});

test('Fortress releases its second wave 0.7 seconds before the six or seven second timer expires',()=>{
  for(const duration of [6,7]){
    const {s,m}=setup(),dt=1/NET.tickRate;
    if(duration===7)m.tank.talents=['anchor'];
    m.charge=67;
    s.updateAll(dt,new Map([[m.id,{...emptyInput(),power:true}]]));
    assert.equal(m.powerTime,duration);
    const waves=()=>s.drainEvents().filter(e=>e.weapon==='fortress').map(e=>e.powered);
    assert.deepEqual(waves(),[false]);
    const trigger=Math.round((duration-.7)*NET.tickRate);
    for(let tick=1;tick<trigger;tick++)s.updateAll(dt,new Map());
    assert.deepEqual(waves(),[]);
    // The countdown can cross the boundary one tick later due to rounding.
    s.updateAll(dt,new Map());s.updateAll(dt,new Map());
    assert.deepEqual(waves(),[true]);
    assert(m.powerTime>0&&m.powerTime<=fortressBlast.lead);
    for(let tick=trigger+2;tick<=duration*NET.tickRate+1;tick++)s.updateAll(dt,new Map());
    assert.equal(m.powerTime,0);assert.deepEqual(waves(),[]);
  }
});

test('early release predicts the timer but only the host discharges, even on the automatic boundary',()=>{
  for(const left of [5,fortressBlast.lead+1/120]){
    const {s,m,k}=setup(),dt=1/NET.tickRate;
    m.powerTime=left;
    absorb(m,150);
    const client=new ClientPrediction();
    client.reconcile(s.state(),m.id,0,0);
    const input={...emptyInput(),power:true};
    client.step({matchId:'guardian',round:1,hostEpoch:1,playerId:m.id,controlEpoch:0,seq:1,input},dt*1000);
    assert.equal(client.member!.tank.kit!.core!.energy,150);
    s.updateAll(dt,new Map([[m.id,input]]));
    assert.equal(client.member!.powerTime,m.powerTime);
    assert(m.powerTime>0&&m.powerTime<=fortressBlast.lead);
    assert.equal(k.core?.waves,1);
    assert.deepEqual(s.drainEvents().filter(e=>e.weapon==='fortress').map(e=>e.damage),[350]);
  }
});

test('Fortress damage falls from the epicentre to the true edge with either dome radius',()=>{
  for(const extended of [false,true]){
    for(const [mode,energy,expected] of [
      ['deploy',150,[80,65,50,0]],
      ['fortress',0,[50,35,20,0]],
      ['fortress',75,[200,123,45,0]],
      ['fortress',150,[350,210,70,0]],
    ] as const){
      const {s,m}=setup();
      if(extended)m.tank.talents=['canopy'];
      const radius=(mode==='deploy'?7:11)+(extended?2:0);
      s.enemies=[0,radius/2,radius,radius+.01].map(x=>
        Object.assign(s.createEnemy('shooter',{x,z:0}),{hp:1000,maxHp:1000}));
      absorb(m,energy);
      repel(s,m.tank,mode);
      assert.deepEqual(s.enemies.map(e=>1000-e.hp),expected);
    }
  }
});

test('Fortress breaks each obstacle at the travelling front and keeps the charge for the larger blast',()=>{
  const {s,m,k}=setup();
  m.charge=67;absorb(m,75);
  const block=(id:number,x:number,z:number,hp:number)=>({id,x,z,hp,w:1,d:1,kind:'crate' as const});
  s.obstacles=[block(9,3,0,50),block(3001,9,0,75),block(11,12,0,50),
    {...block(10,0,2,Infinity),kind:'cover'}];
  const target=(x:number,z:number)=>Object.assign(s.createEnemy('shooter',{x,z}),{hp:300,maxHp:300});
  const near=target(6,0),far=target(10,0),outside=target(11.1,0),hidden=target(0,5);
  s.enemies=[near,far,outside,hidden];
  s.inPlayer(m,()=>{
    assert(s.activatePower());
    assert(!s.activatePower());
  });
  const advance=(seconds:number)=>{s.elapsed+=seconds;advanceFortressFronts(s,seconds);};
  const intact=()=>s.obstacles.map(b=>b.id);
  assert.deepEqual(intact(),[9,3001,11,10]);
  advance(.19);
  assert.deepEqual(intact(),[9,3001,11,10]);
  advance(.03);
  assert.deepEqual(intact(),[3001,11,10]);
  assert.equal(k.core?.energy,75);
  assert(near.knockback);
  assert.deepEqual(s.enemies.map(t=>t.hp),[246,300,300,300]);
  repel(s,m.tank,'fortress');
  advance(.63);
  assert.deepEqual(intact(),[3001,11,10]);
  advance(.03);
  assert.deepEqual(intact(),[11,10]);
  advance(3);
  assert.deepEqual(intact(),[11,10]);
  assert.equal(s.life!.fronts,undefined);
  assert.deepEqual(s.enemies.map(t=>t.hp),[131,241,300,300]);
  assert.equal(k.core?.energy,0);
  const waves=s.drainEvents().filter(e=>e.weapon==='fortress');
  assert.deepEqual(waves.map(e=>[e.powered,e.blastRadius,e.damage]),[[false,7,80],[true,11,200]]);
});

test('Fortress honours Canopy and the client never predicts terrain destruction',()=>{
  const {s,m}=setup();
  m.charge=67;m.tank.talents=['canopy'];
  s.obstacles=[{id:32,x:8,z:0,hp:50,kind:'crate',w:1,d:1}];
  s.inPlayer(m,()=>s.updateControlled(1/60,{...emptyInput(),power:true},true));
  assert.equal(s.obstacles.length,1);
  assert(!s.drainEvents().some(e=>e.weapon==='fortress'));
  repel(s,m.tank,'deploy');
  assert.equal(s.obstacles.length,1);
  s.elapsed+=1;
  advanceFortressFronts(s,1);
  assert.equal(s.obstacles.length,0);
  repel(s,m.tank,'fortress');
  assert.deepEqual(s.drainEvents().filter(e=>e.weapon==='fortress').map(e=>[e.blastRadius,e.damage]),[[9,80],[13,50]]);
});

test('Fortress returns incoming projectiles once and respects nearer cover',()=>{
  const {s,m,k}=setup();
  const foe=s.createEnemy('shooter',{x:8,z:0});s.enemies.push(foe);
  m.powerTime=3;
  const bullet={id:34,owner:'enemy' as const,x:8,z:0,vx:-20,vz:0,life:5,damage:12,power:false,source:foe.id};
  s.bullets=[bullet];
  s.obstacles=[{id:1,x:7.6,z:0,w:.2,d:1,hp:20,kind:'crate'}];
  s.updateBullets(.1);assert.equal(s.bullets.length,0);assert.equal(k.saved,0);
  s.obstacles=[];s.bullets=[{...bullet,x:8}];s.updateBullets(.1);s.updateBullets(.1);
  assert.equal(s.bullets.length,0);assert.equal(foe.hp,38);
  assert.equal(k.core?.reflected,1);assert.equal(k.saved,12);
});

const incoming=(damage=20)=>({id:34,owner:'enemy' as const,x:0,z:6,vx:0,vz:-80,damage,life:5,power:false});
test('a wall stops front crossings only, tracks aim, and expires on the host clock',()=>{
  const {s,m,k}=setup();
  m.tank.angle=0;
  abilities(s,m,{skill:true,aim:{x:0,z:9}});
  assert.equal(k.next,13);assert.equal(k.field?.until,5);
  s.bullets=[{...incoming(),x:4},{...incoming(),x:4.01},{...incoming(),x:2,z:0,vz:65},
    {...incoming(),owner:'roma',x:-2,z:0,vz:65}];
  s.updateBullets(.1);
  assert.equal(s.bullets.length,3);
  assert.equal(k.field?.wall?.hp,180);
  s.bullets=[{...incoming(),z:-4,vz:40},{...incoming(),x:4,z:0,vx:-40,vz:0}];
  s.updateBullets(.1);assert.equal(m.tank.hp,120);
  Object.assign(m.tank,{x:2,z:5,angle:Math.PI/2});
  s.bullets=[{...incoming(),x:8,z:5,vx:-65,vz:0}];s.updateBullets(.1);
  assert.equal(m.tank.hp,120);assert.equal(k.field?.wall?.hp,160);
  s.elapsed=5;abilities(s,m,{skill:true,aim:{x:9,z:5}});assert(!k.field);
});
test('cover and exposed allies are hit first, a broken wall cannot stop the next hit',()=>{
  const {s,m,k}=setup();
  const ally=s.addMember(-2,'A',1);s.assignRole(ally,'assault');ally.shield=0;
  Object.assign(ally.tank,{x:0,z:4,hp:100,bodyAngle:Math.PI});
  m.tank.angle=0;abilities(s,m,{skill:true,aim:{x:0,z:8}});
  s.obstacles=[{id:1,x:0,z:5.5,w:1,d:.2,hp:50,kind:'crate'}];
  s.bullets=[incoming()];s.updateBullets(.1);
  assert.equal(ally.tank.hp,100);assert.equal(k.field?.wall?.hp,200);
  s.obstacles=[];s.bullets=[incoming()];s.updateBullets(.1);
  assert.equal(ally.tank.hp,100-20*.85*1.3);assert.equal(k.field?.wall?.hp,200);
  Object.assign(ally.tank,{x:2,z:0});
  s.bullets=[incoming(190),incoming(30),incoming(10)].map((b,id)=>({...b,x:2,id}));
  s.updateBullets(.1);
  assert(!k.field);assert.equal(k.saved,204.5);
  assert.equal(ally.tank.hp,100-20*.85*1.3-10*.85*1.3);
  const events=s.drainEvents().filter(e=>e.weapon==='wall-break');
  assert.equal(events.length,1);assert.equal(events[0].impacts?.length,2);
});
test('outpost holds its cast orientation and relay shields only tanks behind a lost wall',()=>{
  const {s,m,k}=setup();
  k.mods[50]=0;m.tank.angle=0;
  abilities(s,m,{skill:true,aim:{x:0,z:3}});
  Object.assign(m.tank,{x:8,angle:Math.PI/2});
  s.bullets=[incoming()];s.updateBullets(.1);assert.equal(k.field?.wall?.hp,180);
  s.elapsed=13;k.mods[50]=1;Object.assign(m.tank,{x:0,angle:0});
  abilities(s,m,{skill:true,aim:{x:0,z:3}});
  const a=s.addMember(-2,'A',1);Object.assign(a.tank,{x:3,z:3});a.shield=0;
  s.bullets=[incoming(200)];s.updateBullets(.1);
  assert.equal(m.shield,1);assert.equal(a.shield,0);
});
test('Fortress draws nearby regular enemies without retargeting a committed burst',()=>{
  const {s,m}=setup();
  const a=s.addMember(-2,'A',1);s.assignRole(a,'assault');
  Object.assign(a.tank,{x:4,z:5});
  const foe=s.createEnemy('shooter',{x:4,z:7});
  m.charge=67;s.inPlayer(m,()=>s.activatePower());
  assert.equal(m.powerTime,6);assert.equal(m.charge,0);
  foe.cooldown=0;s.updateEnemy(foe,1/60);assert.equal(foe.targetId,m.id);
  foe.targetId=a.id;foe.burst=1;foe.cooldown=0;
  s.updateEnemy(foe,1/60);assert.equal(foe.targetId,a.id);
  m.powerTime=0;foe.burst=0;foe.cooldown=0;
  s.updateEnemy(foe,1/60);assert.equal(foe.targetId,a.id);
});
test('Fortress stores prevented damage and discharges once after a host transfer',()=>{
  const {s,m,k}=setup();m.powerTime=1;
  s.bullets=[{...incoming(50),z:3}];s.updateBullets(.1);
  assert.equal(m.tank.hp,155);assert.equal(k.core?.energy,45);
  absorb(m,120);s.updateAll(1/60,new Map());
  assert.equal(k.core?.energy,150);assert.equal(k.core?.waves,0);
  m.powerTime=fortressBlast.lead+.01;
  const foe=s.createEnemy('drill',{x:5,z:0});foe.hp=foe.maxHp=1000;s.enemies.push(foe);
  const copy=new CoopSimulation();copy.importCheckpoint(s.exportCheckpoint());
  const core=copy.members.get(m.id)!.tank.kit!.core!;
  copy.updateAll(1/60,new Map());copy.updateAll(1/60,new Map());
  assert.equal(core.energy,0);assert.equal(core.waves,1);
  assert.equal(copy.enemies[0].hp,foe.hp-223);
  const restored=new CoopSimulation();restored.importCheckpoint(copy.exportCheckpoint());
  restored.drainEvents();
  for(let i=0;i<48;i++)restored.updateAll(1/60,new Map());
  assert.equal(restored.members.get(m.id)!.powerTime,0);
  assert.equal(restored.members.get(m.id)!.tank.kit!.core!.waves,1);
  assert(!restored.drainEvents().some(e=>e.weapon==='fortress'));
  assert.equal(copy.drainEvents().filter(e=>e.type==='scenery'&&e.weapon==='fortress'&&e.powered).length,1);
});

test('a curved wall catches outer crossings behind its centre, but has finite height and width',()=>{
  const {s,m,k}=setup();
  m.tank.angle=0;abilities(s,m,{skill:true,aim:{x:0,z:9}});
  s.bullets=[{...incoming(),x:4,z:1.6,vz:-10},{...incoming(),x:4.1},
    {...incoming(),x:3,y:5.1},{...incoming(),x:2,y:4.2}];
  s.updateBullets(.1);
  assert.deepEqual(s.bullets.map(b=>b.x),[4.1,3]);
  assert.equal(k.field!.wall!.hp,160);
  const hits=s.drainEvents().filter(e=>e.weapon==='wall');
  assert(Math.abs(hits[0].z-1.1)<1e-6);
  assert.equal(hits[1].y,4.2);
});

test('the lip catches a descending shot before ground impact, including on a long tick',()=>{
  for(const steps of [1,72]){
    const {s,m,k}=setup();
    m.tank.angle=0;abilities(s,m,{skill:true,aim:{x:0,z:9}});
    s.launchArtillery(42,{x:0,z:7,y:1},m.tank,{style:'shell',radius:2,duration:1.2,damage:32});
    for(let i=0;i<steps;i++)s.updateHazards(1.2/steps);
    assert.equal(m.tank.hp,160);assert.equal(k.field!.wall!.hp,168);
    assert.equal(s.hazards.length,0);
    const events=s.drainEvents();
    assert(!events.some(e=>e.type==='explode'));
    const hit=events.find(e=>e.weapon==='wall')!;
    assert(hit.y!>4&&hit.y!<4.75&&hit.z>0&&hit.z<2.15);
  }
});

test('a shell clearing the lip still lands behind the wall, area effects remain independent',()=>{
  const {s,m,k}=setup();
  m.tank.angle=0;abilities(s,m,{skill:true,aim:{x:0,z:9}});
  s.launchArtillery(42,{x:0,z:4,y:1},{x:0,z:-1.7},{style:'shell',radius:2,duration:1.2,damage:32});
  s.updateHazards(1.21);
  assert.equal(m.tank.hp,128);assert.equal(k.field!.wall!.hp,200);
  s.addHazard(s.createEnemy('drill',{x:3,z:3}),m.tank,2,.1,10);
  s.updateHazards(.11);
  assert.equal(m.tank.hp,118);assert.equal(k.field!.wall!.hp,200);
});
