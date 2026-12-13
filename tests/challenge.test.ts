import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomState } from '../server/state';
import { BattleCoordinator } from '../server/coordinator';
import { unpackSeat, standard, readPlan, ballot, type ChallengePlan } from '../src/challenge';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import type { HostAssignment } from '../src/protocol';
import { GameStorage } from '../src/storage';
import { BattleRecords } from '../src/records';

const plan:ChallengePlan={...standard('artillery'),arena:8,ready:true,mods:[1,0,1]};
test('challenge loadouts reject excess, duplicates, unknown and foreign choices',()=>{
  assert.deepEqual(readPlan({...plan,extra:1}),plan);
  for(const patch of [{arena:9},{ready:1},{mods:[1,2,0]},{mods:[1,0]},{modules:['constructor']},
    {modules:[...plan.modules,'ram']},{modules:['armor','armor']},{talents:['reboot']},
    {talents:[...plan.talents,'drive']},{talents:['eye','eye']},{role:'prototype'}])
    assert.equal(readPlan({...plan,...patch}),undefined);
});
test('direct Eclipse uses the vote and selected build, survives handoff and never counts as campaign',()=>{
  const assignment:HostAssignment={matchId:'night',round:1,host:-1,hostEpoch:1,checkpoint:null,nonce:'n',battleMode:'eclipse',
    players:[8,2,8].map((arena,i)=>({id:-1-i,name:'Игрок '+i,skin:i,role:plan.role,present:true,foreground:true,connected:true,plan:{...plan,arena:arena as 8|2}}))};
  assert.equal(ballot(assignment.players,1),8);
  const h=new HostSimulation();h.load(assignment);
  const m=h.sim.members.get(-1)!;
  assert.equal(h.sim.expedition?.arena,8);
  assert.equal(h.sim.expedition?.won,false);
  assert.deepEqual(m.tank.kit?.mods,{15:1,30:0,50:1});
  assert.deepEqual(m.tank.modules,plan.modules);
  assert.deepEqual(m.tank.kit?.learned,plan.talents);
  assert.equal(m.charge,67);
  for(let i=0;i<960;i++){
    h.step(i*16);
    if(i%60===0){
      assert(validCheckpoint(h.checkpoint(),assignment));
      assert(validSnapshot(h.snapshot(),assignment));
    }
  }
  assert(h.sim.expedition!.eclipse!.ticks>0);
  m.charge=7;
  const cp=h.checkpoint();
  assert(!validCheckpoint(cp,{...assignment,battleMode:'coop'}));
  const other=new HostSimulation();
  other.load({...assignment,checkpoint:cp,host:-2,hostEpoch:2});
  assert.equal(other.sim.members.get(-1)?.charge,7);
  assert.equal(other.sim.expedition?.arena,8);
  assert.deepEqual(other.sim.expedition?.eclipse,h.sim.expedition?.eclipse);
});
test('local unlock migrates old campaign records only, favorites and guest records persist independently',()=>{
  let raw='{}';
  const backend={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s;}};
  const guest=new GameStorage(backend);
  guest.saveEclipse(2,450,true);guest.savePreset(plan);
  const restored=new GameStorage(backend);
  assert.equal(restored.eclipseUnlocked,false);
  assert.equal(restored.challengeBest[1],450);
  assert.equal(restored.eclipseBest[1],0);
  assert.deepEqual(restored.favorites.artillery?.mods,plan.mods);
  restored.unlockEclipse();assert(new GameStorage(backend).eclipseUnlocked);
  raw='{"eclipseBest":[123,0,0,0]}';assert(new GameStorage(backend).eclipseUnlocked);
});

for(const ending of ['base','eclipse'] as const){
  test('the unlock survives the vote but the gift waits for '+ending+' results',()=>{
    let raw='{}';
    const backend={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s;}};
    const records=new BattleRecords(new GameStorage(backend));
    records.survival('guest:1',{size:2,ticks:900},'over',true);
    assert(!records.storage.eclipseGiftPending);
    records.awardEclipse('squad:1','playing');
    assert(records.storage.eclipseUnlocked);
    assert(!records.storage.eclipseGiftPending);
    assert.equal(records.eclipseAward,'');

    const restored=new BattleRecords(new GameStorage(backend));
    assert(restored.storage.eclipseUnlocked);
    assert(!restored.storage.eclipseGiftPending);
    if(ending==='eclipse'){
      restored.awardEclipse('squad:1','playing');
      restored.awardEclipse('squad:1','dying');
      assert(!restored.storage.eclipseGiftPending);
      assert.equal(restored.eclipseAward,'');
    }
    restored.awardEclipse('squad:1','over');
    assert.equal(restored.eclipseAward,'squad:1');
    assert(restored.storage.eclipseGiftPending);
    assert(new GameStorage(backend).eclipseGiftPending);
    restored.storage.acknowledgeEclipseGift();
    restored.awardEclipse('squad:1','over');
    assert(!restored.storage.eclipseGiftPending);
    const next=new BattleRecords(new GameStorage(backend));
    next.awardEclipse('squad:2','over');
    assert.equal(next.eclipseAward,'');
    assert(next.storage.eclipseUnlocked);
    assert(!next.storage.eclipseGiftPending);
  });
}

test('players with a legacy record or an existing unlock see the gift once',()=>{
  for(const previous of [{eclipseBest:[0,0,0,75]},{eclipseUnlocked:true}]){
    let raw=JSON.stringify(previous);
    const backend={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s;}};
    const storage=new GameStorage(backend);
    assert(storage.eclipseGiftPending);
    storage.acknowledgeEclipseGift();
    const seen=new GameStorage(backend);
    assert(seen.eclipseUnlocked);
    assert(!seen.eclipseGiftPending);
  }
});

test('private and public challenge creation require explicit local unlock',async()=>{
  const {RoomRegistry}=await import('../server/rooms');
  const {NET}=await import('../src/net/config');
  const rooms=new RoomRegistry();
  for(const mode of ['public','private'] as const){
    const request={type:'join' as const,mode,battleMode:'eclipse' as const,name:'Игрок',skin:0};
    await assert.rejects(rooms.join({version:NET.version,request}),/INVALID/);
  }
  assert.equal(rooms.rooms.size,0);
});

test('Colyseus patches keep the map vote, choices and readiness from the full room message',()=>{
  const state=new RoomState();
  const c=new BattleCoordinator('night','0001',false,{send(){},broadcast(){},changed:info=>state.update(info),closed(){}},()=>0,'eclipse');
  const id=c.join('a','Танк',0);
  const player=c.info.players[0];
  state.update({...c.info,players:[{...player,plan}]});
  const seat=()=>unpackSeat((state.toJSON() as any).players[id]);
  assert.deepEqual(seat().plan,plan);
  state.update(c.info);
  assert.equal(seat().plan,undefined);
});
