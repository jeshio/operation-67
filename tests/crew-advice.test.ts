import test from 'node:test';
import assert from 'node:assert/strict';
import { crewAdvice } from '../src/crew-advice';
import type { Role } from '../src/roles';
const player=(id:number,role:Role)=>({id,role,present:true,foreground:true,connected:true,name:'P',skin:0});
test('recommendations never remove duplicate choices and exclude absent crew',()=>{
  const players=[player(-1,'assault'),player(-2,'assault'),{...player(-3,'guardian'),foreground:false},
    {...player(-4,'engineer'),connected:false},{...player(-5,'scout'),present:false}];
  const a=crewAdvice(players,-1);
  assert.deepEqual(a.roles,['assault','assault']);
  assert.deepEqual(a.recommended,['guardian','engineer']);
  assert.equal(a.combos,'');
  players[0].role='guardian';
  const b=crewAdvice(players,-1);
  assert.deepEqual(b.recommended,[]);
  assert.match(b.combos,/×2 .*15%/);
});
test('full crew without assault reaches maximum combo',()=>{
  const a=crewAdvice([player(-1,'guardian'),player(-2,'artillery'),player(-3,'scout'),player(-4,'engineer')],-4);
  assert.deepEqual(a.missing,['assault']);
  assert.match(a.combos,/×4 .*35%.*\+8/);
});
