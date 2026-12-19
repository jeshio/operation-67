import assert from 'node:assert/strict';
import test from 'node:test';
import { guestImprovement, localSave, readSave } from '../src/account';
import { GameAudio } from '../src/audio';
import { GameProfile } from '../src/profile';
import { GameStorage } from '../src/storage';
import { available, rolesThrough, rewardRole, pilotOf, specialists, requirement, defeatedBoss, type Role } from '../src/roles';
import { mission } from '../src/campaign';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { HostSimulation } from '../src/net/host';
import { emptyInput } from '../src/simulation';
import { multiplayer } from './helpers/multiplayer';
import { clearFixture, enter } from './helpers/campaign';

test('the five roles open after their bosses, with a permanent basic tank',()=>{
  const unlocks:[number,Role,string][]=[
    [5,'assault','drill'],[15,'engineer','factory'],
    [35,'scout','saw'],[50,'artillery','hail'],[55,'guardian','barrier'],
  ];
  assert.ok(available('recruit',[])&&available('recruit',rolesThrough(67)));
  for(const [wave,role,boss] of unlocks){
    assert.equal(mission(wave).boss,boss);
    assert.equal(rewardRole(wave),role);
    assert(!available(role,rolesThrough(wave-1)));assert(available(role,rolesThrough(wave)));
  }
  assert.deepEqual(specialists,unlocks.map(([,role])=>role));
  for(let wave=1;wave<=67;wave++){
    if(!unlocks.some(([w])=>wave===w))assert.equal(rewardRole(wave),undefined,'wave '+wave);
  }
  assert.equal(requirement('scout'),'Победи Пилу на 35-й волне');
  assert.equal(defeatedBoss('scout'),'Пила повержена');
  assert.equal(mission(55).variant,3);
  assert.equal(requirement('guardian'),'Победи Барьер на 55-й волне');
});

test('one orchestral clip plays with the reveal, never late, muted or during a pause',async()=>{
  const audio=new GameAudio({muted:false,musicMuted:false,narratorMuted:false});
  const buffer={duration:3},ctx={state:'running',createBufferSource:()=>({buffer:null}),suspend:async()=>{}};
  const played:unknown[]=[];
  Object.assign(audio,{ctx,play:(source:AudioBufferSourceNode,duration:number,bus:string)=>{
    played.push([source.buffer,duration,bus]);
  }});
  audio.roleUnlocked(1);
  Object.assign(audio,{roleFanfare:buffer});
  audio.options.muted=true;
  audio.roleUnlocked(2);
  audio.options.muted=false;ctx.state='suspended';
  audio.roleUnlocked(3);
  ctx.state='running';audio.pause();
  audio.roleUnlocked(3.5);
  assert.deepEqual(played,[]);
  assert(await audio.resume());
  audio.options.musicMuted=true;
  audio.roleUnlocked(4);
  assert.deepEqual(played,[[buffer,3,'sfx']]);
});

test('legacy records, lower scoring wins, cloud transfer and stale role selection',()=>{
  const data=new Map<string,string>();
  const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)};
  const key='roma-online-v1';
  storage.setItem(key,JSON.stringify({record:{wave:20,time:60,score:800}}));
  storage.setItem('roma-online-profile',JSON.stringify({role:'scout'}));
  const stats=new GameStorage(storage,key),profile=new GameProfile(storage);
  profile.useCampaign(stats);
  assert.equal(profile.role,'recruit');assert.equal(stats.clearedWave,19);
  profile.selectRole('guardian');assert.equal(profile.role,'recruit');
  assert.deepEqual(stats.unlockedRoles,['assault','engineer']);
  assert.equal(stats.clearWave(20),undefined);
  assert.equal(stats.clearWave(27),undefined);
  profile.selectRole('guardian');assert.equal(profile.role,'recruit');
  assert.equal(stats.clearWave(55),'guardian');
  stats.clearWave(5);stats.clearWave(99);
  profile.selectRole('guardian');assert.equal(profile.role,'guardian');
  assert(!stats.submit({wave:21,time:80,score:200}));
  const save=localSave(storage);
  assert.equal(save.online.clearedWave,55);assert.equal(save.online.record.wave,20);
  assert.deepEqual(readSave(save),save);
  const weaker=structuredClone(save);weaker.online.clearedWave=19;weaker.career.xp+=100;
  assert.equal(guestImprovement(save,weaker),undefined);
  save.online.clearedWave=68;assert.equal(readSave(save),undefined);
  storage.setItem(key,JSON.stringify({eclipseUnlocked:true}));
  assert.equal(localSave(storage).online.clearedWave,67);
});

test('explicit saves retain previously earned tanks without granting skipped bosses',()=>{
  const saved={clearedWave:27,unlockedRoles:['assault','guardian']};
  const stats=new GameStorage({getItem:()=>JSON.stringify(saved),setItem:()=>{}});
  assert.deepEqual(stats.unlockedRoles,saved.unlockedRoles);
  assert.equal(stats.clearWave(15),'engineer');
  assert.equal(stats.clearWave(55),undefined);
  assert.deepEqual(stats.unlockedRoles,['assault','guardian','engineer']);
});

test('late arrivals unlock only bosses they defeat, including missing earlier roles in a later run',()=>{
  const stats=new GameStorage(null);
  stats.clearWave(49);assert.deepEqual(stats.unlockedRoles,[]);
  assert.equal(stats.clearWave(50),'artillery');assert.equal(stats.clearWave(50),undefined);
  assert.equal(stats.clearWave(5),'assault');
  assert.deepEqual(stats.unlockedRoles,['artillery','assault']);
  assert.equal(stats.clearedWave,50);
  const cloud=localSave(null);
  cloud.online=stats.progress();
  const guest=structuredClone(cloud);guest.online.unlockedRoles=['artillery'];guest.career.xp=100;
  assert.equal(guestImprovement(cloud,guest),undefined);
  guest.online.unlockedRoles.push('artillery');
  assert.equal(readSave(guest),undefined);
});

test('a recruit keeps the normal gun and dash but gets no skills, charge or power, including after migration',async()=>{
  const f=await multiplayer({clearedWave:0,count:1});
  try{
    await f.start();
    const h=f.host(),s=h.sim,m=s.members.get(-1)!;
    assert.equal(pilotOf(m.tank),'recruit');
    assert.equal(m.tank.maxHp,100);assert.equal(m.tank.kit,undefined);
    s.inPlayer(m,()=>{s.addCharge(67);assert.equal(s.charge,0);assert(!s.activatePower());});
    s.updateAll(1/60,new Map([[m.id,{...emptyInput(),aim:{x:5,z:0},fire:true,skill:true,dash:true,power:true}]]));
    assert.equal(m.powerTime,0);assert.equal(m.tank.kit,undefined);assert(m.dashCooldown>0);
    assert.equal(s.bullets.filter(b=>b.source===m.id).length,1);
    assert(validSnapshot(h.snapshot(),f.coordinator.info));
    const bad=h.checkpoint();bad.simulation.coop.members[0].charge=67;
    assert(!validCheckpoint(bad,f.coordinator.info));
    for(const wave of [5,10,15]){
      enter(s,wave);clearFixture(s);s.beginWave();
      assert.equal(m.tank.talents?.length,wave/5);
      assert.equal(pilotOf(m.tank),'recruit');assert(!m.tank.kit);
    }
    assert(validCheckpoint(h.checkpoint(),f.coordinator.info));
    const restored=new HostSimulation();
    restored.load({...f.coordinator.info,nonce:'new',checkpoint:h.checkpoint()});
    assert.deepEqual(restored.sim.members.get(-1)?.tank.talents,['drive','haste','reach']);
  }finally{f.cleanup();}
});

test('a boss unlock is selectable only for the next run, even after rejoining the same room',async()=>{
  const f=await multiplayer({clearedWave:0});
  try{
    const [,guest]=f.clients,c=f.coordinator,id=guest.id;
    const role=()=>c.seats.get(id)!.role;
    guest.selectRole('assault');f.run(.1);assert.equal(role(),'recruit');
    await f.start();
    const h=f.host(),s=h.sim,m=s.members.get(id)!;
    enter(s,5);clearFixture(s);f.run(.6);
    assert.deepEqual(c.seats.get(id)!.unlockedRoles,['assault']);
    m.tank.hp=60;
    guest.selectRole('assault');
    c.selectRole(id,{...c.context,role:'assault',wave:5});
    f.run(.5);
    assert.equal(role(),'recruit');assert.equal(pilotOf(m.tank),'recruit');
    assert.equal(m.tank.hp,60);assert.equal(m.offer,undefined);assert.equal(m.tank.kit,undefined);
    assert.equal(pilotOf(guest.state!.players.find(p=>p.id===id)!.tank),'recruit');
    c.disconnect(id,true);f.run(.1);
    assert.equal(c.join('identity-1','Игрок 2',1,true,'session-1','assault',['assault']),id);
    f.run(.2);assert.equal(role(),'recruit');assert.equal(pilotOf(m.tank),'recruit');
    s.beginWave();
    guest.selectRole('assault');f.run(.5);
    assert.equal(role(),'recruit');assert.equal(pilotOf(m.tank),'recruit');
    assert(validCheckpoint(h.checkpoint(),c.info));
    for(const p of s.members.values()){p.shield=0;s.damageTank(p.tank,10000);}
    f.run(1.6);
    assert.equal(guest.state!.phase,'over');
    guest.selectRole('assault');f.run(.3);
    assert.equal(role(),'assault');assert.equal(pilotOf(m.tank),'recruit');
    await f.start();
    assert.equal(f.host().sim.wave,1);
    assert.equal(f.host().sim.members.get(id)!.tank.role,'assault');
    assert.equal(pilotOf(f.host().sim.members.get(f.clients[0].id)!.tank),'recruit');
  }finally{f.cleanup();}
});

test('boss rewards and host migration preserve the current specialist and their build',async()=>{
  const f=await multiplayer({clearedWave:5,count:1});
  try{
    await f.start();
    const h=f.host(),s=h.sim,m=s.members.get(-1)!,c=f.coordinator;
    for(const wave of [5,15,35,50,55]){
      enter(s,wave);
      m.tank.modules=['loader'];
      const kit=m.tank.kit!;
      kit.spec=1;kit.mods[15]=1;kit.bonus=8;
      clearFixture(s);h.step(0);
      assert(c.checkpoint(-1,h.checkpoint()),'before '+wave);
      const role=rewardRole(wave)!;
      assert(c.seats.get(-1)!.unlockedRoles.includes(role));
      c.selectRole(-1,{...c.context,wave,role});
      c.selectRole(-1,{...c.context,role:'recruit'});
      assert.equal(c.seats.get(-1)!.role,'assault');
      h.syncMembers(c.info.players.map(p=>({...p,role})));
      s.assignRole(m,role);
      assert.equal(m.tank.role,'assault');
      assert.deepEqual(m.tank.modules,['loader']);
      assert.equal(m.tank.kit,kit);
      assert(m.offer);
      h.step(1);
      const cp=h.checkpoint();
      assert(c.checkpoint(-1,cp),'after '+wave);
      const next=new HostSimulation();
      next.load({...c.info,hostEpoch:c.info.hostEpoch+1,nonce:'next',checkpoint:cp});
      const restored=next.sim.members.get(-1)!;
      assert.deepEqual(restored.offer,m.offer);
      assert.equal(restored.tank.role,'assault');
      assert.deepEqual(restored.tank.kit,kit);
      s.beginWave();
      assert(validCheckpoint(h.checkpoint(),c.info),'following wave '+wave);
    }
  }finally{f.cleanup();}
});
