import test from 'node:test';
import assert from 'node:assert/strict';
import {CoopSimulation} from '../src/coop';
import {abilities,groundFire,primaryRadius} from '../src/skills';
import {emptyInput} from '../src/simulation';

function game(){
  const s=new CoopSimulation(),m=s.addMember(-1,'A',0);
  s.assignRole(m,'artillery');s.start();s.obstacles=[];s.spawnTimer=999;
  const t=m.tank;Object.assign(t,{x:0,z:0,cooldown:1});
  return {s,m,t};
}
test('two to five targets upgrade the next attack once, no recursive repeats',()=>{
  for(let n=1;n<=5;n++){
    const {s,m,t}=game();
    for(let i=0;i<n;i++)s.enemies.push(s.createEnemy('drill',{x:0,z:6}));
    t.cast={from:{...t,y:0},x:0,z:6,r:2.6,damage:10,until:0};
    s.inPlayer(m,()=>groundFire(s,t));
    assert.equal(t.cooldown,n>=2?.7:1);
    assert.equal(primaryRadius(t),n>=3?2.6*1.3:2.6);
    assert.equal(s.drainEvents().filter(e=>e.weapon==='lightning').length,n>=4?1:0);
    assert.equal(!!t.cast,n===5);
    s.elapsed=.21;s.inPlayer(m,()=>groundFire(s,t));assert(!t.cast);
    t.cooldown=0;
    s.inPlayer(m,()=>s.updateControlled(1/60,{...emptyInput(),fire:true,aim:{x:0,z:6}}));
    assert.equal(t.cast!.r,n>=3?2.6*1.3:2.6);
    assert.equal(primaryRadius(t),2.6);
  }
});
test('automatic pulse requires two regular enemies, recharges after 12 seconds and finale strikes once',()=>{
  const {s,m,t}=game();
  const a=s.createEnemy('light',{x:1,z:0}),b=s.createEnemy('light',{x:-2,z:0});
  s.enemies.push(a);abilities(s,m);assert(!a.knockback);
  s.enemies.push(b);abilities(s,m);assert(a.knockback&&b.knockback);
  delete a.knockback;s.elapsed=11.9;abilities(s,m);assert(!a.knockback);
  s.elapsed=12;abilities(s,m);assert(a.knockback);
  assert.equal(t.kit!.storm?.defense,24);
  const boss=s.createEnemy('drill',{x:0,z:9});s.enemies=[boss];
  const hp=boss.hp;m.powerTime=.005;
  for(let i=0;i<5;i++)s.updateAll(1/60,new Map());
  assert.equal(boss.hp,hp-85);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='lightning').length,1);
});
