import test from 'node:test';
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { GameStorage } from '../src/storage';
import { NET } from '../src/net/config';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { ClientPrediction } from '../src/net/prediction';
import { pack,unpack } from '../src/net/codec';
import { InterceptSimulation } from '../src/intercept-simulation';
import { INTERCEPT, YARDS, yardGate, yardSetup, interceptScore, type Yard } from '../src/intercept';
import { emptyInput, type Point } from '../src/simulation';
import type { HostAssignment } from '../src/protocol';

const dt=1/NET.tickRate;
function yard(map:Yard=0){
  const sim=new InterceptSimulation(7);
  const [a,b,c,d]=[-1,-2,-3,-4].map(id=>sim.addMember(id,'P'+(-id),0));
  sim.start(false,[-1,-2,-3,-4],{map,blue:[-1,-2]});
  const m=sim.intercept;
  const step=(pass?:number)=>sim.updateAll(dt,pass?new Map([[pass,{...emptyInput(),power:true}]]):new Map());
  sim.elapsed=3;m.nextSalvoAt=1000;
  Object.assign(a.tank,{x:0,z:0});Object.assign(b.tank,{x:6,z:0});
  a.shield=b.shield=c.shield=d.shield=0;
  step();sim.enemies=[];
  assert.equal(m.cargo.carrier,a.id);
  return {sim,m,a,b,c,d,step};
}
test('yard vote counts only active seats, avoids a tied repeat and assigns the owner’s chosen partner',()=>{
  const players=[-1,-2,-3,-4].map((id,i)=>({id,present:true,connected:true,foreground:true,yardVote:i%2}));
  const r={players,owner:-1,round:1,matchId:'abc',yardPartner:-4};
  assert.deepEqual(yardSetup(r,0),{map:1,blue:[-1,-4]});
  assert.equal(yardSetup({...r,yardFormat:'solo'}).blue,undefined);
  players[1].foreground=false;
  assert.deepEqual(yardSetup(r),{map:0});
});
test('all five yards have distinct, connected routes, even during a closure',()=>{
  const shapes=new Set<string>();
  for(let i=0;i<YARDS.length;i++){
    const {sim}=yard(i as Yard);
    shapes.add(JSON.stringify(sim.obstacles.map(({x,z,w,d})=>[x,z,w,d])));
    const original=sim.obstacles;
    for(const side of [-1,1] as const){
      sim.obstacles=[...original,yardGate(side)];
      const queue:Point[]=[{x:0,z:0}],seen=new Set<number>([0]);
      for(let j=0;j<queue.length;j++){
        for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]){
          const x=queue[j].x+dx,z=queue[j].z+dz,key=x*100+z;
          if(!seen.has(key)&&sim.walkable(x,z,.68)){seen.add(key);queue.push({x,z});}
        }
      }
      for(const p of [...INTERCEPT.spawns,...INTERCEPT.exits,...INTERCEPT.drops])
        assert.ok(seen.has(p.x*100+p.z),YARDS[i].name+' blocked '+JSON.stringify(p));
    }
  }
  assert.equal(shapes.size,5);
});
test('gate waits for drivers and loose crates and reopens to alternate sides',()=>{
  const {sim,m,a,step}=yard(1);
  m.gate={side:1,closed:false,closesAt:sim.elapsed};
  const x=yardGate(1).x;
  a.tank.x=x;m.cargo.x=x;step();assert(!m.gate.closed);
  m.cargo.carrier=null;a.tank.x=x-6;step();assert(!m.gate.closed);
  m.cargo.x=7;step();assert(m.gate.closed);assert(!sim.walkable(x,0,.64));
  sim.elapsed+=INTERCEPT.gateClosed;step();
  assert.equal(m.gate.side,-1);assert(!m.gate.closed);assert(sim.walkable(x,0,.64));
});
test('one press passes to a living nearby teammate, never through cover, to a rival or back immediately',()=>{
  const {sim,m,a,b,c,step}=yard();
  Object.assign(b.tank,{x:16,z:0});Object.assign(c.tank,{x:1,z:0});step(a.id);
  assert.equal(m.cargo.carrier,a.id);
  Object.assign(b.tank,{x:13,z:7});step(a.id);assert.equal(m.cargo.carrier,a.id);
  Object.assign(b.tank,{x:6,z:0});b.away=true;step(a.id);assert.equal(m.cargo.carrier,a.id);
  b.away=false;step(a.id);
  assert.equal(m.cargo.carrier,b.id);assert.equal(m.passes[a.id],1);assert.equal(m.transfer?.to,b.id);
  step(b.id);assert.equal(m.cargo.carrier,b.id);
  sim.elapsed+=INTERCEPT.passDelay;step(b.id);assert.equal(m.cargo.carrier,a.id);
  m.teams=null;step(a.id);assert.equal(m.cargo.carrier,a.id);
});
test('pressure requires real hits within two seconds, excludes shields and blocks instant re-grab',()=>{
  const {sim,m,a,c,step}=yard();
  const hit=()=>sim.damageTank(a.tank,10,c.id);
  a.shield=1;hit();assert.equal(m.hits,0);
  a.shield=0;hit();sim.elapsed+=2.1;hit();assert.equal(m.hits,1);hit();
  assert.equal(m.steals[c.id],1);assert.equal(m.cargo.carrier,null);
  step();assert.equal(m.cargo.carrier,null);
  Object.assign(c.tank,{x:0,z:0});step();assert.equal(m.cargo.carrier,c.id);
});
test('heavy and guardian protection stack, volatile passes reset the fuse, gold cancels it',()=>{
  const {sim,m,a,b,c,step}=yard();
  m.kind='heavy';m.roles[a.id]='guardian';
  for(let i=0;i<3;i++)sim.damageTank(a.tank,5,c.id);
  assert.equal(m.cargo.carrier,a.id);sim.damageTank(a.tank,5,c.id);assert.equal(m.cargo.carrier,null);
  m.kind='unstable';m.locked=null;step();assert(m.fuseUntil>sim.elapsed);
  sim.elapsed+=6;step(a.id);assert.equal(m.cargo.carrier,b.id);assert.equal(m.fuseUntil,sim.elapsed+INTERCEPT.fuse);
  sim.elapsed=m.fuseUntil;step();assert.equal(m.cargo.carrier,null);
  a.tank.x=b.tank.x;step();assert.equal(m.cargo.carrier,a.id);
  sim.elapsed=INTERCEPT.duration-dt;step();assert(m.overtime);assert.equal(m.kind,'gold');assert.equal(m.fuseUntil,0);
  Object.assign(a.tank,INTERCEPT.exits[0]);step();assert.equal(m.teams?.winner,'blue');
});
test('premium counts two points, but only one delivery in both score formats',()=>{
  for(const pairs of [false,true]){
    const {m,a,b,step}=yard();
    if(!pairs)m.teams=null;
    m.kind='premium';Object.assign(a.tank,INTERCEPT.exits[0]);step();
    assert.equal(m.deliveries[a.id],1);assert.equal(interceptScore(m,a.id),2);
    assert.equal(interceptScore(m,b.id),pairs?2:0);
  }
});
const assignment:HostAssignment={matchId:'Port',round:2,host:-1,nonce:'one',hostEpoch:1,battleMode:'intercept',checkpoint:null,
  yard:{map:1,blue:[-1,-3]},players:(['scout','engineer','guardian','assault'] as const).map((role,i)=>({id:-1-i,name:'Игрок',skin:i,role,present:true,foreground:true,connected:true}))};
test('new host restores an in-flight pass, roles and shutter, rejects forged objective fields',()=>{
  const host=new HostSimulation();host.load(assignment);
  const s=host.sim,m=s.intercept!,a=s.members.get(-1)!,b=s.members.get(-3)!;
  assert.equal(m.roles[-1],'scout');assert.equal(m.roles[-3],'guardian');
  assert.equal(m.teams?.sides[-3],'blue');assert.equal(m.map,1);
  Object.assign(a.tank,{x:0,z:0});Object.assign(b.tank,{x:4,z:0});
  s.elapsed=m.gate.closesAt;m.nextSalvoAt=100;
  host.step(10);s.updateAll(dt,new Map([[-1,{...emptyInput(),power:true}]]));
  assert(m.gate.closed&&m.transfer);
  const cp=unpack<ReturnType<typeof host.checkpoint>>(pack(host.checkpoint()));
  assert(validCheckpoint(cp,assignment));const snap=host.snapshot();assert(validSnapshot(snap,assignment));
  const other=new HostSimulation();
  other.load({...assignment,host:-2,hostEpoch:2,checkpoint:cp});assert.deepEqual(other.sim.intercept,m);
  for(const change of [{map:5},{map:2},{roles:{...m.roles,'-1':'assault'}},{kind:'no'},{kind:'gold'},{hits:99},{roles:{'-2':'boss'}},{gate:{side:0}},{passAt:-1},{transfer:{x:1,z:1,at:1,to:-2}}]){
    const bad=structuredClone(snap);Object.assign(bad.state.intercept!,change);assert(!validSnapshot(bad,assignment));
    const fake=structuredClone(cp);Object.assign(fake.simulation.intercept!,change);assert(!validCheckpoint(fake,assignment));
  }
});
test('PvP role modifiers and heavy cargo agree with client prediction without expedition stats',()=>{
  const host=new HostSimulation();host.load(assignment);
  const s=host.sim;s.elapsed=7;s.intercept!.kind='heavy';s.intercept!.cargo.carrier=-1;
  for(const p of s.members.values()){
    const client=new ClientPrediction();
    p.tank.hp=65;Object.assign(p.tank,{x:0,z:0});
    client.reconcile(s.state(),p.id,-1,0);
    const input={...emptyInput(),x:1,fire:true};
    client.step({...host.context,playerId:p.id,seq:1,controlEpoch:0,input},1);
    s.inPlayer(p,()=>s.updateControlled(dt,input));
    const copy=client.member!.tank;
    assert.equal(p.tank.x,copy.x);assert.equal(p.tank.hp,copy.hp);assert.equal(p.tank.cooldown,copy.cooldown);
    assert.equal(p.tank.maxHp,100);assert.equal(p.tank.role,undefined);
    if(p.id===-1)assert(Math.abs(p.tank.x-7*1.05*.8*dt)<1e-8);
    if(p.id===-2)assert(p.tank.hp>65);
    if(p.id===-4)assert.equal(p.tank.cooldown,.27);
  }
});

test('personal bests persist independently for each yard action without touching the squad record',()=>{
  let saved='';
  const backend={getItem:()=>saved,setItem:(_:string,s:string)=>{saved=s;}};
  const store=new GameStorage(backend);
  assert(store.saveYard({deliveries:2,passes:4,steals:1}));
  assert(store.saveYard({deliveries:1,passes:1,steals:2}));
  assert(!store.saveYard({deliveries:0,passes:4,steals:-1}));
  const next=new GameStorage(backend);
  assert.deepEqual(next.yardBest,{deliveries:2,passes:4,steals:2});
  assert.equal(next.record.score,0);
});
