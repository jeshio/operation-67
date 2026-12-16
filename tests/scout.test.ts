import assert from 'node:assert/strict';
import test from 'node:test';
import {CoopSimulation} from '../src/coop';
import {emptyInput} from '../src/simulation';
function game(){
  const s=new CoopSimulation();
  const m=s.addMember(-1,'S',0);s.assignRole(m,'scout');s.start();
  s.obstacles=[];s.spawnTimer=999;m.shield=0;Object.assign(m.tank,{x:0,z:0});
  return {s,m};
}
test('one perfect evade restores a single dash and cannot turn into infinite immunity',()=>{
  const {s,m}=game();
  const dash=()=>s.inPlayer(m,()=>s.activateDash({...emptyInput(),x:1}));
  assert(dash());s.damageTank(m.tank,10);s.damageTank(m.tank,10);
  assert.equal(m.tank.kit!.dodge?.count,1);
  assert(!dash());
  m.dashTime=0;s.elapsed+=.3;assert(dash());s.damageTank(m.tank,10);
  assert.equal(s.score,25);
  m.dashTime=0;assert(dash());m.dashTime=0;assert(!dash());
  const fire={...emptyInput(),fire:true,aim:{x:0,z:9}};
  for(let i=0;i<2;i++){m.tank.cooldown=0;s.updateAll(1/60,new Map([[m.id,fire]]));}
  assert.deepEqual(s.bullets.map(b=>b.damage),[50,25]);
});
test('solo focus boosts follow-up damage for three seconds, Ghost adds three weaker shots',()=>{
  const {s,m}=game();
  const e=s.createEnemy('drill',{x:0,z:10});
  const hit=()=>{const hp=e.hp;s.hurtEnemy(e,20,m.tank,'roma',m.id,'roma',true);return hp-e.hp;};
  assert.equal(hit(),20);assert.equal(hit(),23);s.elapsed=3;assert.equal(hit(),20);
  m.charge=67;s.updateAll(1/60,new Map([[m.id,{...emptyInput(),power:true,fire:true,aim:e}]]));
  assert.deepEqual(s.bullets.map(b=>b.damage),[25,5,5,5]);
  assert.equal(s.bullets.filter(b=>b.weapon==='copy').length,3);
});
