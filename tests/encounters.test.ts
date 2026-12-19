import test from 'node:test';
import assert from 'node:assert/strict';
import { CoopSimulation } from '../src/coop';
import { formation,priority,trial,trialHint } from '../src/encounters';
import { isSniperLine } from '../src/weapons';
import { specializationModel } from '../src/tank-model';
import { ROLES,type Role } from '../src/roles';
import { ENEMY_META,type EnemyKind } from '../src/config';

function squad(roles:Role[]){
  const s=new CoopSimulation();
  roles.forEach((role,i)=>s.assignRole(s.addMember(-1-i,'Игрок'+i,i),role));
  s.start(false);s.obstacles=[];s.spawnTimer=999;
  const tanks=s.targetPlayers();
  tanks.forEach((t,i)=>Object.assign(t,{x:i*3,z:0}));
  return {s,tanks};
}
test('all seven trials give different telegraphs, remember thresholds, and wait for paired bosses',()=>{
  const patterns=new Set<string>();
  for(const kind of ['drill','factory','hail','squall','saw','barrier','citadel'] as EnemyKind[]){
    const {s}=squad(['engineer','artillery']);
    s.wave=kind==='citadel'?67:45;
    const a=s.createEnemy(kind,{x:0,z:-8}),b=s.createEnemy('drill',{x:3,z:-7});
    s.enemies=[a,b];a.hp=a.maxHp*.45;b.hp=b.maxHp*.6;
    trial(s,a);trial(s,b);
    assert.equal(a.trial,1);assert(!b.trial);
    assert(trialHint(a,s.elapsed));
    assert(s.hazards.length&&s.hazards.every(h=>h.delay>=1.3));
    for(const h of s.hazards)if(h.kind==='line'){
      assert(h.blockedByCover);
      assert(!isSniperLine(h));
    }
    patterns.add(JSON.stringify(s.hazards.map(h=>[h.kind,h.delay,h.radius,h.length])));
    const count=s.hazards.length;
    trial(s,a);assert.equal(s.hazards.length,count);
    s.elapsed+=3;
    assert(!trialHint(a,s.elapsed));
    trial(s,b);assert.equal(b.trial,1);
    s.elapsed+=3;a.hp=a.maxHp*.2;
    trial(s,a);assert.equal(a.trial,ENEMY_META[kind].tier==='mini'?1:2);
  }
  assert.equal(patterns.size,7);
});
test('opponents respond to formation and change priorities when support moves under cover',()=>{
  const {s,tanks:[guard,medic,gunner,spotter]}=squad(['guardian','engineer','artillery','scout']);
  const e=s.createEnemy('flanker',{x:0,z:0});
  assert.equal(formation([guard,medic]),'siege');
  assert.equal(formation([medic,gunner]),'hunt');
  assert.equal(formation([gunner]),'rush');
  assert.equal(formation([spotter,{...spotter,id:-5}]),'watch');
  assert.equal(formation([{...guard,role:'assault'},{...medic,role:'assault'}]),'scatter');
  assert(priority(e,medic,[guard,medic],'siege')>priority(e,medic,[medic],'hunt'));
  assert(priority(e,gunner,[gunner],'rush')<priority(e,gunner,[gunner]));
});
test('solo boss spacing changes only the relevant portals',()=>{
  const {s}=squad(['assault']);
  s.wave=59;s.beginWave();s.spawnIndex=1;assert.equal(s.pacing().spawnInterval,3.5);
  s.spawnIndex=2;assert(s.pacing().spawnInterval<2);
  s.wave=62;s.beginWave();s.spawnIndex=1;assert(s.pacing().spawnInterval<2);
  s.peak=4;s.spawnIndex=1;assert(s.pacing().spawnInterval<2);
});
test('all specialty meshes are finite, cached and change at each evolution',()=>{
  const variants=new Set();
  for(const role of Object.keys(ROLES) as Role[])for(const side of [0,1] as const)for(const step of [1,2,3] as const){
    const g=specializationModel(role,side,step).geometry;
    assert(g.getAttribute('position').array.every(Number.isFinite));
    assert.equal(g,specializationModel(role,side,step).geometry);
    variants.add(g);
  }
  assert.equal(variants.size,30);
});
