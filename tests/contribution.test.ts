import test from 'node:test';
import assert from 'node:assert/strict';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint} from '../src/net/validation';
import type {HostAssignment} from '../src/protocol';
import {personalStats,supportCredit} from '../src/contribution';
import {groundFire,honors} from '../src/skills';
import type {Role} from '../src/roles';
function crew(...roles:Role[]){
  const host=new HostSimulation();
  const a:HostAssignment={matchId:'work',round:1,hostEpoch:1,host:-1,nonce:'n',checkpoint:null,battleMode:'coop',
    players:roles.map((role,i)=>({id:-1-i,name:'P'+i,skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(a);
  const s=host.sim;
  s.spawnTimer=999;
  return {s,host,a,team:[...s.members.values()]};
}
test('role charge caps, expires, survives host transfer and is never banked',()=>{
  const {s,host,a,team:[g,e]}=crew('guardian','engineer');
  g.tank.kit!.saved=20;
  supportCredit(s,g);assert.equal(g.charge,1);
  g.tank.kit!.saved=40;
  supportCredit(s,g);assert.equal(g.charge,1);
  e.powerTime=2;e.tank.kit!.repaired=30;supportCredit(s,e);
  assert.equal(e.charge,0);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,a));
  const next=new HostSimulation();next.load({...a,hostEpoch:2,checkpoint:cp});
  next.sim.elapsed=3;
  const [q,r]=[...next.sim.members.values()];
  r.powerTime=0;supportCredit(next.sim,r);supportCredit(next.sim,q);
  assert.equal(q.charge,1);assert.equal(r.charge,0);
  r.tank.kit!.repaired=40;supportCredit(next.sim,r);assert.equal(r.charge,1);
  assert.equal(next.sim.drainEvents().filter(e=>e.weapon==='duty'&&e.actorId===r.id).length,1);
  cp.simulation.coop.members[0].tank.kit!.work!.ready=50;
  assert(!validCheckpoint(cp,a));
});
test('four successive hits on one boss and allied elimination of a marked enemy reward the correct players',()=>{
  const {s,team:[a,b]}=crew('assault','scout');
  const boss=s.createEnemy('drill',{x:0,z:0});
  s.enemies.push(boss);
  const hit=()=>s.hurtEnemy(boss,10,a.tank,'roma',a.id,'roma',true);
  hit();hit();s.elapsed=2;hit();hit();hit();assert.equal(a.charge,0);
  hit();assert.equal(a.charge,1);
  b.focusMark={id:boss.id,until:5};
  s.killEnemy(boss,'roma',a.id);
  assert.equal(b.charge,2);assert.equal(b.tank.kit!.work?.marked,1);
  assert.equal(a.charge,11);
});
test('area reward counts primary targets only and MVP ignores incidental repair',()=>{
  const {s,team:[a,b]}=crew('artillery','engineer');
  for(let i=0;i<3;i++)s.enemies.push(s.createEnemy('shooter',{x:i,z:0}));
  s.inPlayer(a,()=>{
    a.tank.cast={x:1,z:0,until:0,r:3,damage:5,from:{x:1,z:0,y:1}};
    groundFire(s,a.tank);
    a.tank.cast={x:1,z:0,until:0,r:3,damage:5,echo:true};
    groundFire(s,a.tank);
  });
  assert.equal(a.charge,8);
  assert.equal(a.tank.kit!.work?.multi,1);
  assert.equal(Object.fromEntries(personalStats(a))['Целей за удар'],3);
  b.tank.kit!.repaired=1;
  assert.equal(honors([a,b])[0],'MVP · P0');
});
