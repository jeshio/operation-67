import test from 'node:test';
import assert from 'node:assert/strict';
import { planWave, bossCaption, bossScale } from '../src/waves';
import { CONFIG as C, ENEMY_META } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { enter } from './helpers/campaign';
import { packets } from './campaign-packets';

test('the standard campaign has one named encounter on 19 waves, independent of terrain',()=>{
  const waves=[3,5,6,9,10,15,18,20,24,25,27,30,35,40,45,50,55,60,67];
  for(let w=1;w<=67;w++){
    const p=planWave(w);
    assert.equal(p.bosses.length,Number(waves.includes(w)));
    assert.deepEqual(p.bosses,planWave(w,8).bosses);
    assert.ok(!p.bosses.length||p.captureIndex===null);
    assert.ok(p.count<=24);
  }
  assert.deepEqual(planWave(30).bosses,['factory']);
  assert.deepEqual(planWave(33).bosses,[]);assert.deepEqual(planWave(35).bosses,['saw']);
  assert.equal(bossCaption(planWave(45).bosses),'ШКВАЛ');
  assert.deepEqual(planWave(65).bosses,[]);
});

test('summons cannot consume the principal slot or bring another boss for 1–4 players',()=>{
  for(let n=1;n<=4;n++){
    const s=new CoopSimulation();
    for(let id=1;id<=n;id++)s.assignRole(s.addMember(-id,'Игрок '+id,id-1),'engineer');
    s.start(false);enter(s,45);s.obstacles=[];
    assert.ok(!s.queueEnemy('drill'));
    for(let i=0;i<11;i++)assert.ok(s.queueEnemy('light'));
    assert.ok(!s.queueEnemy('light'));assert.ok(s.queueEnemy());
    assert.equal(s.portals.at(-1)?.kind,'squall');
    assert.equal(s.portals.length,12);assert.equal(s.remainingToSpawn,[18,24,28,32][n-1]-4);assert.ok(!s.queueEnemy());
    s.spawnTimer=999;
    for(let i=0;i<92;i++){s.updateAll(1/60,new Map());assert.ok(s.enemies.length+s.portals.length<=12);}
    const leaders=s.enemies.filter(e=>ENEMY_META[e.kind].tier!=='regular');
    assert.equal(leaders.length,1);
    assert.equal(leaders[0].maxHp,C.enemy.squall.hp*bossScale(45).hp*s.multiplier('squall'));
  }
});

test('a late mini-boss leaves repair first, then one wave reward after the last escort',()=>{
  const s=new CoopSimulation();s.assignRole(s.addMember(-1,'Рома',0),'guardian');s.start(false);
  enter(s,45);s.remainingToSpawn=0;
  const boss=s.createEnemy('squall',{x:0,z:-8}),guard=s.createEnemy('light',{x:14,z:8});
  s.enemies=[boss,guard];s.killEnemy(boss);s.updateAll(1/60,new Map());
  assert.equal(s.score,500);assert.equal(s.breakTime,0);assert.equal(s.lootBatch,null);
  assert.equal(s.pickups.filter(p=>p.reward==='mini').length,1);
  s.killEnemy(guard);s.updateAll(1/60,new Map());s.finishWave();
  assert.equal(s.score,4350);assert.equal(s.breakTime,15);assert.ok(s.lootBatch);
  packets(s);
  for(let i=0;i<5;i++){
    s.start(false);assert.equal(s.wave,1);assert.equal(s.score,0);assert.equal(s.lootBatch,null);
    assert.equal(s.expedition!.operation!.tick,0);packets(s);
  }
});
