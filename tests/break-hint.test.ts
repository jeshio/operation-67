import test from 'node:test';
import assert from 'node:assert/strict';
import { breakHint } from '../src/break-hint';
import { Simulation } from '../src/simulation';

test('intermission describes the next task if nothing useful is on the field',()=>{
  const sim = new Simulation();
  sim.start(false);
  assert.match(breakHint(sim), /захват/);
  sim.pickups=[{kind:'heal',x:0,z:0,id:1,life:8}];
  assert.doesNotMatch(breakHint(sim), /ремонт|модуль/);
  sim.player.hp--;
  assert.match(breakHint(sim),/ремонт/);
  sim.pickups=[];
  sim.wave=4;
  assert.match(breakHint(sim), /босс/);
});

test('only an eligible player is prompted to take an unclaimed module',()=>{
  const sim=new Simulation();
  sim.start(false);
  sim.wave=5;
  sim.lootBatch={id:1,eligible:[sim.player.id],claimed:[]};
  sim.pickups=[{kind:'module',module:'armor',batchId:1,id:2,x:0,z:0,life:99}];
  assert.match(breakHint(sim), /Подбери модуль/);
  sim.pickups.push({...sim.pickups[0],id:3,module:'turbo'});
  assert.match(breakHint(sim), /Выбери один/);
  sim.lootBatch.claimed.push(sim.player.id);
  assert.doesNotMatch(breakHint(sim),/модуль/);
  sim.lootBatch.claimed=[];
  sim.lootBatch.eligible=[];
  assert.doesNotMatch(breakHint(sim),/модуль/);
});
