import test from 'node:test';
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { pack,unpack } from '../src/net/codec';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { COUNTDOWN,MIRRORS,updateShade } from '../src/eclipse';
import { echoArmor,ECHO_WARNING } from '../src/echoes';
import { playerMuzzle } from '../src/artillery';
import { type HostAssignment } from '../src/protocol';
import { ROLES,type Role } from '../src/roles';

const dt=1/60;
function scene(roles:Role[],side:0|1=0){
  const assignment:HostAssignment={matchId:'echoes',round:1,host:-1,hostEpoch:1,checkpoint:null,nonce:'n',battleMode:'coop',
    players:roles.map((role,i)=>({id:-i-1,name:'Танк '+i,skin:i,role,present:true,foreground:true,connected:true}))};
  const host=new HostSimulation();host.load(assignment);
  const s=host.sim,drivers=[...s.members.values()];
  s.wave=67;s.finishWave();
  for(const m of drivers)m.vote=1;
  s.advanceBreak(s.breakTime);
  const run=s.expedition!.eclipse!;
  run.ticks=MIRRORS*60-1;s.spawnTimer=999;s.obstacles=[];
  drivers.forEach((m,i)=>{
    const t=m.tank;
    Object.assign(t,{x:i*3,z:3,modules:['loader','cannon'],tactic:'tempo',talents:['drive']});
    Object.assign(t.kit!,{spec:side,bonus:21,mastery:[1,2,1],mods:{15:side,30:side,50:side},
      learned:['haste'],count:32,saved:66,last:0,next:9});
    m.shield=0;
  });
  host.step(1);
  const echoes=s.enemies.filter(e=>e.shade?.type==='echo');
  assert.equal(echoes.length,drivers.length);
  const start=()=>{
    s.elapsed+=COUNTDOWN;run.ticks+=COUNTDOWN*60;
    echoes.forEach((e,i)=>Object.assign(e,{x:i*3,z:-3,state:'move',stateTime:0,cooldown:0}));
    s.drainEvents();
  };
  return {assignment,s,host,drivers,echoes,start,run};
}

test('the 06:07 mirror copies both choices of every role and starts with independent combat state',()=>{
  for(const role of Object.keys(ROLES) as Role[])for(const side of [0,1] as const){
    const {host,assignment,drivers:[m],echoes:[e]}=scene([role],side);
    const k=e.kit!,original=m.tank.kit!;
    assert.equal(e.role,role);assert.equal(k.spec,side);
    assert.deepEqual(e.talents,m.tank.talents);assert.equal(e.tactic,m.tank.tactic);
    for(const key of ['mods','mastery','learned'] as const){
      assert.deepEqual(k[key],original[key]);assert.notEqual(k[key],original[key]);
    }
    assert.equal(k.bonus,original.bonus);assert.equal(k.count,0);assert.equal(k.saved,0);assert(!k.field);
    assert(validSnapshot(host.snapshot(),assignment));
    assert.equal(e.state,'windup');
  }
});
test('five distinct basic attacks, including a real arc over cover and no straight artillery bullet',()=>{
  const patterns=new Set<string>();
  for(const role of Object.keys(ROLES) as Role[]){
    const {s,drivers:[m],echoes:[e],start}=scene([role]);
    start();
    if(role==='artillery'){
      s.obstacles=[{id:12,kind:'cover',x:0,z:0,w:4,d:2,hp:Infinity}];
      e.kit!.learned.push('rain','eye');
    }
    updateShade(s,e,dt,[m.tank]);
    if(role==='artillery'){
      assert.equal(s.bullets.length,0);
      assert.equal(s.hazards.length,2);
      const h=s.hazards[0];
      assert.deepEqual(h.artillery?.from,playerMuzzle(e));
      assert.equal(h.radius,3.25);assert.equal(h.z,m.tank.z);
      assert(h.delay>1&&s.hazards[1].delay>h.delay);
      m.tank.x=10;const hp=m.tank.hp;
      for(let i=0;i<100;i++)s.updateHazards(dt);
      assert.equal(m.tank.hp,hp);
      patterns.add('arc');
    }else{
      const b=s.bullets[0];
      assert.equal(b.weapon,'echo-'+role);
      patterns.add([s.bullets.length,Math.round(Math.hypot(b.vx,b.vz)),e.burst].join('/'));
      assert.equal(e.burst,role==='assault'?1:0);
    }
  }
  assert.equal(patterns.size,5);
});

test('mirrored skills form chains only across distinct nearby roles, with no credit to players',()=>{
  const {s,drivers,echoes:[art,attacker,guard,medic],start}=scene(['artillery','assault','guardian','engineer']);
  start();
  const t=drivers[0].tank;
  for(const e of [art,attacker,guard,medic]){
    e.cooldown=10;e.kit!.next=0;
    updateShade(s,e,dt,s.targetPlayers());
    s.elapsed+=.85;
  }
  assert([art,attacker,guard,medic].every(e=>e.kit!.combo===4&&e.kit!.count===1));
  assert(drivers.every(m=>m.tank.kit!.count===32));
  const rockets=s.hazards.filter(h=>h.artillery?.style==='rocket');
  assert.equal(rockets.length,3);assert(rockets.every(h=>h.delay>=1&&h.echo==='salvo'));
  assert(s.hazards.some(h=>h.echo==='storm'));
  assert(echoArmor(s,medic)<1);
  t.hp=100;
  // Measure shatter relative to a normal hit under exactly the same allied aura.
  s.damageTank(t,10,attacker.id,'salvo');
  const normal=100-t.hp;
  s.damageTank(t,10,art.id,'storm');assert((t.chilled??0)>s.elapsed);
  const hp=t.hp;s.damageTank(t,10,attacker.id,'salvo');
  assert.equal(hp-t.hp,normal*1.5);assert.equal(t.chilled,undefined);
  drivers[0].shield=1;s.damageTank(t,10,art.id,'storm');assert.equal(t.chilled,undefined);
  const same=scene(['guardian','guardian','scout']);same.start();
  for(const e of same.echoes){
    if(e.role==='scout')e.x=22;
    e.kit!.next=0;updateShade(same.s,e,dt,same.s.targetPlayers());same.s.elapsed+=.9;
    assert(e.kit!.combo<2);
  }
});
test('a marked target, remote decoy and mobile station obey the selected paths',()=>{
  const {s,drivers:[m],echoes:[scout,medic],start,run}=scene(['scout','engineer']);
  start();
  for(const e of [scout,medic]){
    e.kit!.next=0;updateShade(s,e,dt,s.targetPlayers());s.elapsed+=.85;
  }
  assert.equal(run.marked?.id,m.id);assert(run.marked?.echo);
  assert.equal(scout.kit!.field?.z,m.tank.z);
  medic.x+=3;
  updateShade(s,medic,dt,s.targetPlayers());
  assert.equal(medic.kit!.field?.x,medic.x);
  const other=scene(['scout','engineer'],1);other.start();
  const [copy,engineer]=other.echoes;
  copy.hp/=2;
  for(const e of other.echoes){
    e.kit!.next=0;updateShade(other.s,e,dt,other.s.targetPlayers());other.s.elapsed+=.85;
  }
  assert.equal(copy.kit!.field?.z,copy.z);
  assert.equal(engineer.kit!.field?.x,copy.x);
  assert.equal(echoArmor(other.s,copy),1);
  scout.x=m.tank.x;scout.z=m.tank.z;
  assert(echoArmor(s,scout)<1);
});
test('67 has a warning, only one active caster and the final form of each role',()=>{
  for(const role of Object.keys(ROLES) as Role[]){
    const {s,drivers,echoes:[a,b],start,run}=scene([role,'guardian']);
    start();
    for(const e of [a,b]){e.shade!.charge=67;e.kit!.next=s.elapsed+5;}
    const targets=s.targetPlayers();
    updateShade(s,a,dt,targets);updateShade(s,b,dt,targets);
    assert.equal(a.shade!.primeUntil,s.elapsed+ECHO_WARNING);
    assert(!b.shade!.primeUntil&&!a.shade!.power);
    assert(!s.bullets.some(q=>q.source===a.id));
    s.hazards=[];s.bullets=[];
    a.hp/=2;const hp=a.hp;
    s.elapsed+=ECHO_WARNING;updateShade(s,a,dt,targets);updateShade(s,b,dt,targets);
    assert(a.shade!.power&&!b.shade!.power&&!b.shade!.primeUntil);
    if(role==='assault'){
      assert.equal(s.bullets.filter(q=>q.source===a.id&&q.power).length,2);
      assert(s.hazards.some(h=>h.echo==='salvo'));
    }
    if(role==='artillery')assert.equal(s.hazards.filter(h=>h.echo==='ice').length,2);
    if(role==='engineer'){assert(a.hp>hp);assert(s.hazards.length>=2);}
    if(role==='guardian'){assert(!s.hurtEnemy(a,10,drivers[0].tank,'roma',-1,'test',true));assert(echoArmor(s,b)<.5);}
    if(role==='scout'){assert(a.kit!.phantom);assert(run.marked?.echo);assert(drivers[0].tank.chilled);}
    a.shade!.power=0;
    updateShade(s,b,dt,targets);assert(b.shade!.primeUntil);
  }
});
test('an engineer during 67 can save a partner exactly once, with no phantom kill or charge',()=>{
  const {s,drivers:[m],echoes:[e,medic],start,run}=scene(['scout','engineer']);
  start();medic.shade!.power=2;
  const charge=m.charge;
  s.hurtEnemy(e,9999,m.tank,'roma',m.id,'test',false);
  assert(e.shade!.rescued&&e.hp===35&&s.enemies.includes(e));
  assert.equal(m.charge,charge);assert.equal(run.kills,0);
  s.hurtEnemy(e,9999,m.tank,'roma',m.id,'test',false);
  assert(!s.enemies.includes(e));assert.equal(run.kills,1);
});

test('an active mirrored attack and 67 warning transfer to the next host without replay',()=>{
  const {host,s,assignment,drivers,echoes,start}=scene(['artillery','assault','guardian','scout'],1);
  start();for(const m of drivers)m.shield=20;
  for(let i=0;i<250&&!echoes.some(e=>e.shade!.primeUntil);i++)host.step(i);
  assert(echoes.some(e=>e.shade!.primeUntil));
  assert(s.hazards.length>0);
  const cp=unpack<ReturnType<HostSimulation['checkpoint']>>(pack(host.checkpoint()));
  assert(validCheckpoint(cp,assignment));
  const other=new HostSimulation();other.load({...assignment,host:-2,hostEpoch:2,checkpoint:cp});
  for(let i=0;i<420;i++){
    host.step(i+300);other.step(i+300);
    assert(s.enemies.filter(q=>q.shade?.primeUntil||q.shade?.power).length<=1);
  }
  assert.deepEqual(pack(s.state()),pack(other.sim.state()));
  const bad=host.checkpoint();bad.simulation.core.enemies[0].shade!.charge=68;
  assert(!validCheckpoint(bad,assignment));
  const wrong=host.checkpoint();wrong.simulation.core.enemies[0].kit!.mods[30]=3 as 1;
  assert(!validCheckpoint(wrong,assignment));
});


test('four opening skills are spaced out and only a mixed crew gets a four-way combo',()=>{
  for(const picks of [['artillery','assault','guardian','engineer'],Array(4).fill('assault')] as Role[][]){
    const {host,s,drivers,echoes}=scene(picks);
    for(const m of drivers)m.shield=20;
    for(let i=0;i<COUNTDOWN*60;i++)host.step(i);
    // Keep all four inside the combo radius, regardless of the district's spawn layout.
    echoes.forEach((e,i)=>Object.assign(e,{x:i*3,z:-3}));
    for(let i=0;i<4*60;i++)host.step(COUNTDOWN*60+i);
    const casts=echoes.map(q=>q.kit!.last);
    assert(casts[0]>=COUNTDOWN+1);
    for(let i=1;i<4;i++)assert(casts[i]-casts[i-1]>=.8);
    assert.equal(Math.max(...echoes.map(q=>q.kit!.combo)),new Set(picks).size);
    assert.equal(s.expedition!.eclipse!.kills,0);
  }
});
