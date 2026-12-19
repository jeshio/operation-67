import { enter } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint} from '../src/net/validation';
import type {HostAssignment} from '../src/protocol';
import {abilities,barrier} from '../src/skills';
import {advancePairs,PAIRS,partner,PRECISION} from '../src/pairings';
import {emptyInput} from '../src/simulation';

for(const [index,[first,second,title]] of PAIRS.entries()){
  for(const reverse of [false,true])test(title+' / '+(reverse?'partner':'owner')+' first',()=>{
    const host=new HostSimulation();
    const assignment:HostAssignment={matchId:'pair',round:1,host:-1,hostEpoch:1,checkpoint:null,nonce:'n',battleMode:'coop',
      players:[first,second].map((role,i)=>({id:-i-1,name:'P'+i,skin:i,role,present:true,connected:true,foreground:true}))};
    host.load(assignment);enter(host.sim,5);
    const s=host.sim;s.obstacles=[];s.spawnTimer=999;
    const [m,q]=[...s.members.values()];
    for(const a of [m,q]){a.shield=0;Object.assign(a.tank,{x:0,z:0,hp:40});}
    const foe=s.createEnemy('drill',{x:0,z:3});s.enemies.push(foe);
    const skill={skill:true,aim:{x:0,z:3}};
    for(const a of reverse?[q,m]:[m,q])abilities(s,a,skill);
    if(index===PRECISION){
      assert.equal(partner(s,m.tank,index),undefined);
      assert(!m.tank.kit!.pairCounts?.[index]);
      assert.equal(s.drainEvents().filter(e=>e.weapon==='pair'&&e.amount===index).length,0);
      const before=foe.hp;
      s.elapsed=.4;advancePairs(s,m);assert.equal(foe.hp,before);
      return;
    }
    assert.equal(partner(s,m.tank,index),q);
    for(const a of [m,q])assert.equal(a.tank.kit!.pairCounts![index],1);
    assert.equal(s.drainEvents().filter(e=>e.weapon==='pair'&&e.amount===index).length,1);
    const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
    const other=new HostSimulation();other.load({...assignment,hostEpoch:2,checkpoint:cp});
    assert.deepEqual(other.sim.members.get(m.id)!.tank.kit!.bonds,m.tank.kit!.bonds);
    const hp=m.tank.hp,foeHp=foe.hp;
    s.elapsed=.4;advancePairs(s,m);
    if(index===0||index===4)assert.equal(m.tank.hp,hp+3);
    if([1,3,5].includes(index))assert(foe.hp<foeHp);
    if(index===2){
      q.tank.x=10;delete q.tank.kit!.field;
      assert.equal(barrier(s,m.tank),q);
      m.tank.x=-4;assert.equal(barrier(s,m.tank),undefined);
    }
    if(index===6||index===7){
      s.inPlayer(m,()=>s.updateControlled(1/60,{...emptyInput(),fire:true,aim:foe}));
      if(index===6)assert(s.bullets[0].pierce);
      else assert(Math.abs(m.tank.cooldown-.25)<1e-6);
    }
    if(index===9){
      assert(foe.chilled);abilities(s,m,skill);s.elapsed=.45;abilities(s,m);
      assert(Math.abs(foeHp-foe.hp-80*1.5*1.15)<1e-6);
    }
    s.elapsed=5;advancePairs(s,m);
    assert(!partner(s,m.tank,index));
    cp.simulation.coop.members[0].tank.kit!.bonds![0].until=500;
    assert(!validCheckpoint(cp,assignment));
  });
}

test('a late combo remembers where the storm ended',()=>{
  const host=new HostSimulation();
  host.load({matchId:'edge',round:1,host:-1,hostEpoch:1,checkpoint:null,nonce:'n',battleMode:'coop',
    players:(['artillery','assault'] as const).map((role,i)=>({id:-i-1,name:'P'+i,skin:i,role,present:true,connected:true,foreground:true}))});
  const s=host.sim,[storm,salvo]=[...s.members.values()];
  for(const m of [storm,salvo])Object.assign(m.tank,{x:0,z:0});
  const aim={x:11,z:0};
  abilities(s,storm,{skill:true,aim});
  s.elapsed=4;
  abilities(s,storm);
  assert.equal(storm.tank.kit!.field,undefined);
  const enemy=s.createEnemy('drill',aim);
  s.enemies=[enemy];
  abilities(s,salvo,{skill:true,aim});
  assert.equal(enemy.chilled,5.5);
  assert.equal(salvo.tank.kit!.bonds?.[0].x,aim.x);
});
