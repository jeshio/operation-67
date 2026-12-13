import test from 'node:test';
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { hasTalent, type Role } from '../src/roles';
import { validInput, type HostAssignment } from '../src/protocol';
import { emptyInput } from '../src/simulation';
const roles:Role[]=['assault','guardian','engineer','scout'];
const dt=1/60;
function crew(picks=roles){
  const host=new HostSimulation();
  const assignment:HostAssignment={matchId:'roles',round:1,hostEpoch:1,host:-1,nonce:'n',checkpoint:null,battleMode:'coop',
    players:picks.map((role,i)=>({id:-1-i,name:'Игрок '+i,skin:i,role,present:true,connected:true,foreground:true}))};
  host.load(assignment);
  const s=host.sim;
  s.obstacles=[];s.spawnTimer=999;
  const members=[...s.members.values()];
  members.forEach((m,i)=>{m.shield=0;Object.assign(m.tank,{x:i*2,z:0});});
  return {s,host,assignment,members};
}
const skill={...emptyInput(),aim:{x:0,z:-5},skill:true};
test('predicted artillery reports once, carries its origin across migration and echoes only on the ground',()=>{
  const {s,host,assignment,members:[m]}=crew(['artillery','scout']);
  m.tank.kit!.learned.push('rain');
  const client=new ClientPrediction();
  client.reconcile(s.state(),m.id,0,0);
  const input={...emptyInput(),aim:{x:11,z:4},firePressed:true,shotId:'1:1:-1:1'};
  const frame={...host.context,playerId:m.id,controlEpoch:m.tank.controlEpoch??0,seq:1,input};
  client.step(frame,16);
  const shot=client.events.find(e=>e.type==='shot');
  assert(shot&&shot.artillery==='shell');
  assert.deepEqual(client.member!.tank.cast?.from,{x:shot.x,y:shot.y,z:shot.z});
  assert(host.accept({...host.context,kind:'input',frames:[frame]},m.id,16));
  host.step(17);
  const snapshot=host.snapshot();
  assert(validSnapshot(snapshot,assignment));
  const report=snapshot.events.filter(e=>e.type==='shot');
  assert.equal(report.length,1);assert(client.suppress(report[0]));
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,assignment));
  const other=new HostSimulation();
  other.load({...assignment,hostEpoch:2,host:-2,checkpoint:cp});
  const t=other.sim.members.get(m.id)!.tank;
  assert.deepEqual(t.cast?.from,client.member!.tank.cast?.from);
  assert.equal(t.cast!.until-s.elapsed,.46);
  cp.simulation.coop.members[0].tank.cast!.from!.y=NaN;
  assert(!validCheckpoint(cp,assignment));
  for(let i=0;i<29;i++)other.sim.updateAll(dt,new Map());
  assert(t.cast?.echo&&!t.cast.from);
  assert(validCheckpoint(other.checkpoint(),other.context));
  for(let i=0;i<13;i++)other.sim.updateAll(dt,new Map());
  assert(!t.cast);
  const events=other.sim.drainEvents();
  assert.equal(events.filter(e=>e.type==='explode'&&e.weapon==='arc').length,2);
  assert(!events.some(e=>e.type==='shot'));
});
test('area fire predicts a bounded impact and credits the driver only after landing',()=>{
  const {s,host,assignment,members:[m]}=crew(['artillery']);
  const e=s.createEnemy('drill',skill.aim);s.enemies.push(e);
  const hp=e.hp;
  s.updateAll(dt,new Map([[m.id,{...skill,skill:false,fire:true}]]));
  assert(m.tank.cast);assert.equal(s.bullets.length,0);assert.equal(e.hp,hp);
  assert(validCheckpoint(host.checkpoint(),assignment));
  for(let i=0;i<31;i++)s.updateAll(dt,new Map());
  assert(e.hp<hp);assert.equal(m.damage,hp-e.hp);assert(m.charge>0);
  assert(!m.tank.cast);
});
test('four roles chain, heal, block and migrate with live fields',()=>{
  const {s,host,assignment,members}=crew();
  const [a,b,c]=members;
  a.tank.hp=50;
  s.updateAll(dt,new Map(members.map(m=>[m.id,skill])));
  assert(members.every(m=>m.tank.kit?.combo===4&&m.charge===6));
  assert(a.tank.hp>50&&c.tank.kit!.repaired>0);
  const hp=a.tank.hp;s.damageTank(a.tank,10);
  assert.equal(a.tank.hp,hp);assert.equal(b.tank.kit!.saved,10);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const other=new HostSimulation();other.load({...assignment,hostEpoch:2,host:-2,checkpoint:cp});
  for(const sim of [s,other.sim])for(let i=0;i<25;i++)sim.updateAll(dt,new Map([[a.id,skill]]));
  assert.deepEqual(s.state(),other.sim.state());
  assert(!a.tank.kit!.field);assert(validSnapshot(host.snapshot(),assignment));
  cp.simulation.coop.members[0].tank.kit!.field!.r=999;
  assert(!validCheckpoint(cp,assignment));
});
test('same role and inactive players cannot start a chain or bypass recovery',()=>{
  const {s,members:[a,b,c]}=crew(['assault','assault','scout']);
  c.away=true;
  for(let i=0;i<50;i++)s.updateAll(dt,new Map([[a.id,skill],[b.id,skill],[c.id,skill]]));
  assert.equal(a.tank.kit!.count,0);assert.equal(b.tank.kit!.last,dt);assert.equal(c.tank.kit!.last,-10);
  assert(!validInput({...skill,skill:1}));
});
test('permanent skills, two rerolls, locked specialty and late forms survive all route choices',()=>{
  const {s,host,assignment,members:[m]}=crew(['artillery']);
  const k=m.tank.kit!;
  for(let wave=5;wave<=65;wave+=5){
    s.wave=wave;s.finishWave();
    const choose=(slot:0|1|2,reroll?:true)=>s.updateAll(dt,new Map([[m.id,{...emptyInput(),tactic:{talent:true,wave,slot,...(reroll?{reroll}:{})}}]]));
    choose(0,true);choose(0,true);
    assert.equal(k.rerolls,wave<=10?1:0);
    if(wave===10){choose(2);assert.equal(m.nextTalent,undefined);}
    if(wave===50||wave===60)assert.equal(k.ranks[0],3);
    const id=m.offer![1];choose(1);
    assert(validCheckpoint(host.checkpoint(),assignment));
    s.beginWave();assert(hasTalent(m.tank,id));
    if(wave>=10)assert.equal(k.spec,1);
  }
  assert(k.learned.length>=2);
  s.updateAll(dt,new Map([[m.id,skill]]));assert.equal(k.field!.r,4.8);assert(k.mastery[1]>=10);
  m.charge=67;s.updateAll(dt,new Map([[m.id,{...emptyInput(),power:true}]]));assert.equal(k.next,0);
  s.start();assert.equal(m.tank.kit!.learned.length,0);assert.equal(m.tank.kit!.rerolls,2);
});
test('boss trials fire once per threshold and skip introductory waves',()=>{
  const {s}=crew(['engineer']);s.wave=30;
  const e=s.createEnemy('drill',{x:0,z:-9});s.enemies.push(e);
  e.hp=e.maxHp*.6;s.updateAll(dt,new Map());s.updateAll(dt,new Map());
  assert.equal(e.trial,1);assert.equal(s.hazards.length,1);
  e.hp=e.maxHp*.2;s.updateAll(dt,new Map());assert.equal(e.trial,2);assert.equal(s.hazards.length,5);
  s.wave=5;delete e.trial;s.updateAll(dt,new Map());assert.equal(e.trial,undefined);
});
test('pending artillery impacts migrate in each competitive mode without expedition perks',()=>{
  const {assignment}=crew(['artillery','engineer','scout','guardian']);
  for(const battleMode of ['intercept','race','sector'] as const){
    const game={...assignment,battleMode};
    const h=new HostSimulation();h.load(game);
    const m=h.sim.members.get(-1)!;
    h.sim.inPlayer(m,()=>h.sim.updateControlled(dt,{...skill,fire:true}));
    assert(m.tank.cast?.from,battleMode);assert(!m.tank.kit);
    assert.equal(m.tank.cast.until-h.sim.elapsed,.75);
    assert(validSnapshot(h.snapshot(),game),battleMode);
    assert(validCheckpoint(h.checkpoint(),game),battleMode);
  }
});
test('a reliable activation followed by a newer neutral frame retains aim and cannot be replayed',()=>{
  const {host,members:[m]}=crew(['assault']);
  const base={...host.context,playerId:m.id,controlEpoch:0};
  const action={...host.context,kind:'input' as const,frames:[{...base,seq:1,input:skill}]};
  assert(host.accept(action,m.id,0));
  assert(host.accept({...action,frames:[{...base,seq:2,input:emptyInput()}]},m.id,0));
  host.step(1);const k=m.tank.kit!;
  assert.equal(k.field!.z,skill.aim.z);assert.equal(k.field!.x,skill.aim.x);
  k.next=0;host.accept(action,m.id,2);host.step(3);assert.equal(k.last,dt);
});
test('frost plus salvo shatters once and gives both players credit',()=>{
  const {s,members:[art,attacker]}=crew(['artillery','assault']);
  art.tank.kit!.spec=1;
  const e=s.createEnemy('drill',skill.aim);s.enemies.push(e);
  s.updateAll(dt,new Map([[art.id,skill],[attacker.id,skill]]));
  assert(e.chilled);assert(art.damage>0);
  for(let i=0;i<22;i++)s.updateAll(dt,new Map());
  assert.equal(e.chilled,undefined);assert(Math.abs(attacker.damage-83*1.5*1.15)<.01);
  assert.equal(art.tank.kit!.count,1);assert.equal(attacker.tank.kit!.count,1);
});
test('a late guardian combines the expanded barrier and knockback, preview remains finite',()=>{
  const {s,members:[m],host,assignment}=crew(['guardian']);s.wave=61;
  m.tank.kit!.spec=0;m.tank.kit!.mastery[0]=11;
  const e=s.createEnemy('light',{x:3,z:0});s.enemies.push(e);
  s.updateAll(dt,new Map([[m.id,skill]]));
  assert(e.x>3);assert.equal(m.tank.kit!.field?.r,10);
  assert(validSnapshot(host.snapshot(),assignment));
});

test('two-card forks lock permanent independent modifiers and start the next wave after everyone is ready',()=>{
  const {s,host,assignment,members:[m,b]}=crew(['scout','artillery']);
  const k=m.tank.kit!;
  for(const wave of [15,30,50]){
    s.wave=wave;s.finishWave();
    const choose=(slot:0|1|2)=>({...emptyInput(),tactic:{talent:true as const,wave,slot}});
    assert(!validInput(choose(2)));
    if(wave===50)assert.deepEqual(k.ranks.slice(0,2),[3,3]);
    const pick=choose(wave===30?0:1);
    s.updateAll(dt,new Map([[m.id,pick]]));assert.equal(s.breakTime,15-dt);
    s.updateAll(dt,new Map([[b.id,pick]]));assert.equal(s.breakTime,2-dt);
    s.advanceBreak(2);assert.equal(s.breakTime,0);assert.equal(s.wave,wave+1);
  }
  assert.deepEqual(k.mods,{15:1,30:0,50:1});
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const next=new HostSimulation();next.load({...assignment,checkpoint:cp,hostEpoch:2,host:-2});
  assert.deepEqual(next.sim.members.get(-1)!.tank.kit,k);
  cp.simulation.coop.members[0].tank.kit!.mods[30]=2 as 0;
  assert(!validCheckpoint(cp,assignment));
});

test('each 67 branch has an observable outcome, including in the final form',()=>{
  for(const role of [...roles,'artillery'] as Role[])for(const side of [0,1] as const){
    const {s,members:[m,b]}=crew([role,'guardian']);
    const t=m.tank,k=t.kit!;
    s.wave=21;k.spec=side;t.hp-=15;b.tank.hp=10;
    const a=s.createEnemy('light',{x:0,z:-3}),c=s.createEnemy('light',{x:0,z:-8});
    a.hp=a.maxHp=400;c.hp=c.maxHp=200;
    s.enemies.push(a,c);
    s.bullets.push({id:900,x:4,z:0,vx:1,vz:0,damage:1,life:1,owner:'enemy',power:false});
    m.charge=67;k.next=10;
    s.updateAll(dt,new Map([[m.id,{...emptyInput(),power:true}]]));
    assert.equal(k.next,0);
    if(role==='assault')assert.equal(t.hp>t.maxHp-15,side===0);
    if(role==='guardian')assert.equal(s.bullets.length,side);
    if(role==='engineer')assert.equal(c.hp<c.maxHp,side===1);
    if(role==='scout'){
      assert.equal(!!k.phantom,side===1);assert.equal(!!a.chilled,side===0);
    }
    if(role==='artillery'){
      assert.equal(c.hp<c.maxHp,side===0);assert.equal(!!a.chilled,side===1);
    }
    s.wave=61;k.power=0;
    s.updateAll(dt,new Map());
    if(role==='artillery')assert(a.chilled&&c.hp<c.maxHp);
    if(role==='scout')assert(a.chilled&&k.phantom);
    if(role==='engineer')assert(c.hp<c.maxHp&&b.tank.hp>10);
    if(role==='guardian')assert(!s.bullets.length&&a.hp<a.maxHp);
    if(role==='assault')assert(t.hp>t.maxHp-15&&a.hp<a.maxHp);
  }
});

test('remote barrier protects its actual footprint and scout trap explodes only once',()=>{
  const {s,members:[g,r]}=crew(['guardian','scout']);
  s.wave=51;
  g.tank.kit!.mods={50:0};r.tank.kit!.mods={15:0,30:0};
  const aim={x:11,z:0};Object.assign(r.tank,aim);
  const a=s.createEnemy('drill',aim);s.enemies.push(a);
  s.updateAll(dt,new Map([[g.id,{...skill,aim}],[r.id,{...skill,aim}]]));
  s.damageTank(r.tank,20);s.damageTank(g.tank,20);
  assert.equal(r.tank.hp,r.tank.maxHp);assert(g.tank.hp<g.tank.maxHp);
  r.tank.kit!.field!.until=s.elapsed;
  s.updateAll(dt,new Map());s.updateAll(dt,new Map());
  assert.equal(r.damage,60);
});

test('a late assault echo survives migration and is cancelled by a map break',()=>{
  const {s,host,assignment,members:[m]}=crew(['assault']);
  s.wave=51;m.tank.kit!.mods={50:1};
  s.updateAll(dt,new Map([[m.id,skill]]));
  for(let i=0;i<24;i++)s.updateAll(dt,new Map());
  assert(m.tank.kit!.echo);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const next=new HostSimulation();next.load({...assignment,checkpoint:cp,hostEpoch:2});
  const migrated=next.sim.members.get(m.id)!;
  assert.deepEqual(migrated.tank.kit!.echo,m.tank.kit!.echo);
  next.sim.finishWave();assert(!migrated.tank.kit!.echo);
});
