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

test('swap moves the lure and both pair effects once, without recasting, remarking or resetting timers',()=>{
  const {s,m}=game(),t=m.tank,k=t.kit!;
  const guard=s.addMember(-2,'G',1),engineer=s.addMember(-3,'E',2);
  s.assignRole(guard,'guardian');s.assignRole(engineer,'engineer');
  Object.assign(guard.tank,{x:4,z:3});Object.assign(engineer.tank,{x:6,z:3});
  const skill={...emptyInput(),skill:true,aim:{x:0,z:9}};
  s.enemies=[s.createEnemy('shooter',{x:0,z:5})];
  s.updateAll(1/60,new Map([[m.id,skill],[guard.id,skill],[engineer.id,skill]]));
  const f=k.field!;
  assert.deepEqual(k.bonds?.map(b=>b.index),[2,4]);
  const before=structuredClone({lure:m.lure,charge:m.charge,next:k.next,until:f.until,last:k.last,count:k.count});
  t.x=6;s.elapsed+=.5;
  const tap={...skill,skillAim:{x:13,z:12}};
  s.updateAll(1/60,new Map([[m.id,tap]]));
  assert.deepEqual([t.x,t.z,f.x,f.z],[0,0,6,0]);
  assert.deepEqual(k.lastAim,{x:6,z:0});
  assert(k.bonds!.every(b=>b.x===6&&b.z===0));
  assert.deepEqual({lure:m.lure,charge:m.charge,next:k.next,until:f.until,last:k.last,count:k.count},before);
  assert.equal(s.drainEvents().filter(e=>e.weapon==='swap').length,1);
  s.updateAll(1/60,new Map([[m.id,skill]]));
  assert.equal(t.x,0);assert.equal(f.x,6);
  assert(!s.drainEvents().some(e=>e.weapon==='swap'));
});

test('a blocked, expired, too close or out-of-range copy cannot pull a Scout into danger',()=>{
  const {s,m}=game(),t=m.tank,k=t.kit!;
  const tap=()=>s.updateAll(1/60,new Map([[m.id,{...emptyInput(),skill:true}]]));
  tap();const f=k.field!;
  t.x=5;tap();assert.equal(t.x,5);
  s.elapsed+=.5;t.x=1;tap();assert.equal(t.x,1);
  t.x=18;tap();assert.equal(t.x,18);
  t.x=5;s.obstacles=[{x:0,z:0,w:2,d:2,kind:'cover',hp:10,id:30}];
  tap();assert.equal(t.x,5);assert(!f.swap);
  s.obstacles=[];s.elapsed=f.until;tap();assert.equal(t.x,5);assert(!k.field);
});

test('when an enemy sits on the copy the nearest clear shoulder receives the Scout and the trap stays behind',()=>{
  const {s,m}=game(),t=m.tank,k=t.kit!;
  k.mods[15]=0;
  const skill={...emptyInput(),skill:true};
  s.updateAll(1/60,new Map([[m.id,skill]]));
  t.x=7;s.elapsed+=1;
  const blocker=s.createEnemy('shooter',{x:0,z:0});
  s.enemies=[blocker];
  s.updateAll(1/60,new Map([[m.id,skill]]));
  assert(Math.abs(t.x-1.65)<1e-5);assert(k.field?.swap);
  const target=s.createEnemy('drill',{x:8,z:0}),hp=target.hp;
  s.enemies.push(target);s.elapsed=k.field.until;
  s.updateAll(1/60,new Map());s.updateAll(1/60,new Map());
  assert.equal(hp-target.hp,60);assert.equal(blocker.hp,blocker.maxHp);
});

test('flankers select different visible marks, rear follows aim, and copy hits preserve player focus',()=>{
  const {s,m}=game(),t=m.tank;
  const left=s.createEnemy('shooter',{x:-6,z:6}),right=s.createEnemy('shooter',{x:6,z:6});
  s.enemies=[left,right];m.charge=67;
  const aim={x:0,z:11};
  s.updateAll(1/60,new Map([[m.id,{...emptyInput(),power:true,fire:true,aim}]]));
  const shots=s.bullets.filter(b=>b.weapon==='copy');
  assert.equal(shots.length,3);assert(shots[0].vx<0&&shots[1].vx>0);
  assert(Math.abs(shots[2].vx)<.001);
  m.focusMark={id:left.id,until:s.elapsed+3};
  s.hurtEnemy(right,5,t,'roma',m.id,'copy',true,shots[1]);
  assert.equal(m.focusMark.id,left.id);
  const start=structuredClone(t.kit!.wing!.units);
  s.bullets=[];
  for(let i=0;i<32;i++)s.updateAll(1/60,new Map([[m.id,{...emptyInput(),aim}]]));
  assert.equal(s.bullets.length,0);
  assert(t.kit!.wing!.units.every((g,i)=>Math.hypot(g.x-start[i].x,g.z-start[i].z)>.6));
  m.powerTime=.001;s.updateAll(1/60,new Map());
  assert(!t.kit!.wing);
});

test('blocked flanker never fires through terrain, cloaked targets do not influence auto-aim',()=>{
  const {s,m}=game();
  s.obstacles=[{x:-1,z:0,w:.4,d:3,kind:'cover',id:1,hp:100}];
  const hidden=s.createEnemy('shooter',{x:6,z:7});
  hidden.shade={type:'phantom',vanish:1} as NonNullable<typeof hidden.shade>;
  s.enemies.push(hidden);m.charge=67;
  s.inPlayer(m,()=>s.updateControlled(1/60,{...emptyInput(),power:true,fire:true,aim:{x:0,z:12}}));
  assert.equal(s.bullets.filter(b=>b.weapon==='copy').length,2);
  assert(m.tank.kit!.wing!.units[0].hidden);
  assert(m.tank.kit!.wing!.units[1].angle<0);
});
