import { enter, clearFixture } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { hasTalent, type Role } from '../src/roles';
import { validInput, type HostAssignment } from '../src/protocol';
import { emptyInput } from '../src/simulation';
import { comboSize } from '../src/combo';
import { abilities } from '../src/skills';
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
test('combo tiers credit only the upgrade, respect charge limits and survive a lost event',()=>{
  const {s,host,assignment,members:[a,b,c,d]}=crew();
  a.charge=66;
  b.powerTime=2;
  const team=[a,b,c,d];
  for(const [i,m] of team.entries()){
    s.elapsed+=.5;
    assert.equal(comboSize(m.tank,team.map(q=>q.tank),s.elapsed),i===0?0:i+1);
    abilities(s,m,skill);
    const active=team.slice(0,i+1);
    for(const q of active){
      assert.equal(q.tank.kit!.combo,i+1);
      if(i===0)continue;
      const actual=q===a?1:q===b?0:[0,2,5,8][i];
      assert.deepEqual(q.tank.kit!.link,{at:s.elapsed,caster:m.id,charge:actual});
      assert.equal(q.charge,(q===a?66:0)+actual);
      assert.equal(q.tank.kit!.count,1);
    }
  }
  const cues=s.drainEvents().filter(e=>e.weapon==='combo');
  assert.deepEqual(cues.map(e=>e.amount),[2,3,4]);
  assert(cues.every(e=>!e.callout));
  const snapshot=host.snapshot();
  assert(validSnapshot(snapshot,assignment));
  const k=snapshot.state.players[3].tank.kit!;
  assert.equal(k.link?.charge,8);
  k.link!.charge=9;
  assert(!validSnapshot(snapshot,assignment));
  k.link!.charge=8;
  k.link!.at=s.elapsed+1;
  assert(!validSnapshot(snapshot,assignment));
  s.elapsed+=5;
  abilities(s,d);
  assert.equal(d.tank.kit!.link,undefined);
});
test('combo preview and host use living distinct roles inside 14 m within four seconds',()=>{
  const {s,members:[a,b,c,d]}=crew(['assault','assault','scout','guardian']);
  const tanks=[a,b,c,d].map(m=>m.tank);
  abilities(s,a,skill);
  assert.equal(comboSize(b.tank,tanks,s.elapsed),0);
  abilities(s,b,skill);
  s.elapsed+=4;
  assert.equal(comboSize(c.tank,tanks,s.elapsed),2);
  a.tank.x=18;
  b.tank.hp=0;
  assert.equal(comboSize(c.tank,tanks,s.elapsed),0);
  a.tank.x=17.9;
  assert.equal(comboSize(c.tank,tanks,s.elapsed),2);
  abilities(s,c,skill);
  assert.equal(c.tank.kit!.combo,2);
  assert.equal(a.charge,2);
  assert.equal(b.charge,0);
  s.elapsed+=.01;
  c.away=c.tank.netInactive=true;
  assert.equal(comboSize(d.tank,tanks,s.elapsed),0);
  abilities(s,d,skill);
  assert.equal(d.tank.kit!.combo,1);
  assert.equal(d.charge,0);
});
test('repair pulse gets the actual 15%, 25% and 35% combo multipliers',()=>{
  for(const [i,bonus] of [0,.15,.25,.35].entries()){
    const {s,members}=crew(['engineer','assault','scout','guardian']);
    const [medic,...partners]=members;
    medic.tank.hp=40;
    for(const m of partners.slice(0,i))abilities(s,m,skill);
    abilities(s,medic,skill);
    assert(Math.abs(medic.tank.hp-40-12*(1+bonus))<.0001);
  }
});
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
  const flight=.12+.02*Math.hypot(11,4);
  assert.equal(t.cast!.until-s.elapsed,flight);
  assert.equal(t.cast!.duration,flight);
  assert.equal(client.member!.tank.cast?.duration,flight);
  cp.simulation.coop.members[0].tank.cast!.duration=-1;
  assert(!validCheckpoint(cp,assignment));
  cp.simulation.coop.members[0].tank.cast!.duration=flight;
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
  enter(s,5);s.spawnTimer=999;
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
  assert(members.every(m=>m.tank.kit?.combo===4&&m.charge===8&&m.tank.kit.link?.charge===8));
  assert(a.tank.hp>50&&c.tank.kit!.repaired>0);
  const hp=a.tank.hp;
  s.bullets=[{id:99,x:0,z:-5,vx:0,vz:65,owner:'enemy',life:1,damage:10,power:false}];
  s.updateBullets(.1);
  assert.equal(b.tank.kit!.field!.wall?.hp,190);
  assert.equal(a.tank.hp,hp);assert.equal(b.tank.kit!.saved,10);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const other=new HostSimulation();other.load({...assignment,hostEpoch:2,host:-2,checkpoint:cp});
  for(const sim of [s,other.sim])for(let i=0;i<25;i++)sim.updateAll(dt,new Map([[a.id,skill]]));
  assert.deepEqual(s.state(),other.sim.state());
  assert(!a.tank.kit!.field);assert(validSnapshot(host.snapshot(),assignment));
  const wall=cp.simulation.coop.members[1].tank.kit!.field!.wall!;
  wall.hp=201;assert(!validCheckpoint(cp,assignment));
  wall.hp=0;assert(!validCheckpoint(cp,assignment));
  wall.hp=190;wall.angle=NaN;assert(!validCheckpoint(cp,assignment));
  wall.angle=0;assert(validCheckpoint(cp,assignment));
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
test('changing a pick keeps the same cards and awards only the final selection',()=>{
  const {s,members:[m]}=crew(['guardian']);
  s.wave=5;s.finishWave();
  const offer=[...m.offer!],k=m.tank.kit!,ranks=[...k.ranks];
  const pick=(slot:0|1)=>({...emptyInput(),tactic:{wave:5,talent:true as const,slot}});
  s.updateAll(dt,new Map([[m.id,pick(1)]]));
  const obsolete={...pick(0),tactic:{...pick(0).tactic,reroll:true}};
  assert(!validInput(obsolete));
  s.updateAll(dt,new Map([[m.id,obsolete]]));
  assert.equal(m.nextTalent,1);
  s.updateAll(dt,new Map([[m.id,pick(0)]]));
  assert.deepEqual(m.offer,offer);assert.deepEqual(k.ranks,ranks);
  assert.deepEqual(k.learned,[]);
  s.beginWave();
  assert.deepEqual(k.learned,[offer[0]]);
  assert.equal(k.bonus,1+ranks[0]);
});
test('permanent skills, locked specialty and late forms survive all route choices',()=>{
  const {s,host,assignment,members:[m]}=crew(['artillery']);
  const k=m.tank.kit!;
  for(let wave=5;wave<=65;wave+=5){
    enter(s,wave);clearFixture(s);
    const choose=(slot:0|1|2)=>s.updateAll(dt,new Map([[m.id,{...emptyInput(),tactic:{talent:true,wave,slot}}]]));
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
  s.start();assert.equal(m.tank.kit!.learned.length,0);
});
test('campaign damage schedules only the machine phase, without the old trial on top',()=>{
  const {s}=crew(['engineer']);enter(s,20);s.spawnTimer=999;
  const e=s.createEnemy('drill',{x:0,z:-9});s.enemies.push(e);
  e.hp=e.maxHp*.6;s.updateAll(dt,new Map());s.updateAll(dt,new Map());
  assert.equal(e.trial,undefined);assert.equal(s.hazards.length,0);
  e.hp=e.maxHp*.2;s.updateAll(dt,new Map());
  assert.equal(s.expedition!.operation!.pending,2);
  assert.equal(e.trial,undefined);assert.equal(s.hazards.length,0);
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
test('frost plus breaker shatters once and gives both players credit',()=>{
  const {s,members:[art,attacker]}=crew(['artillery','assault']);
  art.tank.kit!.spec=1;
  const e=s.createEnemy('drill',skill.aim);s.enemies.push(e);
  s.updateAll(dt,new Map([[art.id,skill],[attacker.id,skill]]));
  assert(e.chilled);assert(art.damage>0);
  for(let i=0;i<29;i++)s.updateAll(dt,new Map());
  s.updateAll(dt,new Map([[attacker.id,skill]]));
  for(let i=0;i<6;i++)s.updateAll(dt,new Map());
  assert.equal(e.chilled,undefined);assert(Math.abs(attacker.damage-86.25*1.5*1.15)<.01);
  assert.equal(art.tank.kit!.count,1);assert.equal(attacker.tank.kit!.count,1);
});
test('a late guardian combines the expanded barrier and knockback, preview remains finite',()=>{
  const {s,members:[m],host,assignment}=crew(['guardian']);enter(s,61);s.obstacles=[];s.spawnTimer=999;Object.assign(m.tank,{x:0,z:0});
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
    enter(s,wave);clearFixture(s);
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
  // The trap detonates after four seconds, once the three-second boss mark has worn off.
  s.elapsed=r.tank.kit!.field!.until;
  s.updateAll(dt,new Map());s.updateAll(dt,new Map());
  assert.equal(r.damage,60);
});

test('a late assault echo survives migration and is cancelled by a map break',()=>{
  const {s,host,assignment,members:[m]}=crew(['assault']);
  enter(s,60);s.spawnTimer=999;Object.assign(m.tank,{x:0,z:0});m.tank.kit!.mods={50:1};
  // Keep the full mine drill and its starting pose clear of the north abutment.
  const cast={...skill,aim:{x:5.5,z:-1.6}};
  s.enemies.push(s.createEnemy('drill',cast.aim));
  s.updateAll(dt,new Map([[m.id,cast]]));
  for(let i=0;i<24;i++)s.updateAll(dt,new Map());
  s.updateAll(dt,new Map([[m.id,cast]]));
  for(let i=0;i<5;i++)s.updateAll(dt,new Map());
  assert(m.tank.kit!.echo);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const next=new HostSimulation();next.load({...assignment,checkpoint:cp,hostEpoch:2});
  const migrated=next.sim.members.get(m.id)!;
  assert.deepEqual(migrated.tank.kit!.echo,m.tank.kit!.echo);
  next.sim.finishWave();assert(!migrated.tank.kit!.echo);
});

test('quick cast chooses nearby targets for breaker and density for storm; primary aim stays independent',()=>{
  for(const role of ['assault','artillery'] as const){
    const {host,s,members:[m]}=crew([role]);
    const t=m.tank;
    for(const x of [3,4,14,15,16])s.enemies.push(s.createEnemy('light',{x,z:0}));
    const base={...host.context,playerId:m.id,controlEpoch:0};
    const input={...skill,fire:true,skillAim:'auto' as const};
    assert(host.accept({...host.context,kind:'input',frames:[{...base,seq:1,input}]},m.id,0));
    host.step(1);
    const field=t.kit!.field!;
    assert.equal(field.x,role==='assault'?3:14);
    assert.equal(field.z,0);
    assert(Math.abs(Math.cos(t.angle)+1)<.01);
    if(role==='artillery')assert.equal(t.cast!.z,skill.aim.z);
  }
});

test('manual skill point is bounded, validated and retained when a newer frame moves the turret',()=>{
  const {host,members:[m]}=crew(['assault']);
  for(const point of [null,{},'random',{x:NaN,z:0},{x:0,z:Infinity},{x:500,z:0}])
    assert(!validInput({...skill,skillAim:point}));
  assert(!validInput({...skill,skill:false,skillAim:'auto'}));
  const frame={...host.context,playerId:m.id,controlEpoch:0};
  const input={...skill,skillAim:{x:50,z:0}};
  const frames=[{...frame,seq:1,input},{...frame,seq:2,input:{...emptyInput(),aim:{x:0,z:8}}}];
  assert(host.accept({...host.context,kind:'input',frames},m.id,0));
  host.step(1);
  assert.equal(m.tank.kit!.field!.x,17);
  assert.equal(m.tank.angle,0);
});

test('remote upgrades use the default position on tap and the selected position on drag',()=>{
  for(const role of ['engineer','scout','guardian'] as const){
    const {s,members:[m]}=crew([role]);
    const k=m.tank.kit!;
    s.wave=51;k.mods={15:1,30:0,50:0};
    s.updateAll(dt,new Map([[m.id,{...skill,skillAim:'auto'}]]));
    assert.equal(k.field!.z,role==='guardian'?m.tank.z-2.15:m.tank.z);
    k.next=0;
    s.updateAll(dt,new Map([[m.id,{...skill,skillAim:{x:0,z:6}}]]));
    assert.equal(k.field!.z,6);
  }
});

test('repair front-loads armour without increasing the six-second total, including Mechanic',()=>{
  for(const wave of [2,11,61]){
    const {s,members:[m,ally]}=crew(['engineer','assault']);
    const t=m.tank,k=t.kit!;
    s.wave=wave;t.hp=1;ally.tank.x=15;
    if(wave===11)k.spec=0;
    const multi=wave===2?1:2;
    s.updateAll(dt,new Map([[m.id,skill]]));
    assert.equal(t.hp,1+12*multi);
    for(let i=0;i<365;i++)s.updateAll(dt,new Map());
    assert.equal(t.hp,1+30*multi);
    assert(!k.field);
  }
});

test('boss vulnerability comes from the hologram location, survives migration and expires after 3s',()=>{
  const {host,s,members:[scout,ally],assignment}=crew(['scout','assault']);
  enter(s,60);s.spawnTimer=999;Object.assign(scout.tank,{x:0,z:0});scout.tank.kit!.mods[30]=0;
  const boss=s.createEnemy('drill',{x:14,z:0});
  s.enemies.push(boss);
  s.updateAll(dt,new Map([[scout.id,{...skill,skillAim:{x:14,z:0}}]]));
  assert.deepEqual(scout.lure?.ids,[boss.id]);
  const cp=host.checkpoint();assert(validCheckpoint(cp,assignment));
  const next=new HostSimulation();next.load({...assignment,checkpoint:cp,hostEpoch:2,host:-2});
  const sim=next.sim,target=sim.enemies[0];
  const hit=(id:number)=>{
    const hp=target.hp;
    sim.hurtEnemy(target,10,scout.tank,'roma',id,'light',false);
    return hp-target.hp;
  };
  assert.equal(hit(scout.id),11);
  assert.equal(hit(ally.id),13);
  sim.elapsed+=3;
  assert.equal(hit(scout.id),10);
  assert.equal(hit(ally.id),10);
  cp.simulation.coop.members.find(m=>m.id===scout.id)!.lure!.ids=[boss.id,boss.id];
  assert(!validCheckpoint(cp,assignment));
});

test('storm starts below base, ramps up for the final pulses and ends after four seconds',()=>{
  const {s,members:[m]}=crew(['artillery']);
  const target=s.createEnemy('drill',skill.aim);
  s.enemies=[target];
  const pulses:number[]=[];
  for(let i=0;i<250;i++){
    Object.assign(target,skill.aim);
    const before=target.hp;
    s.updateAll(dt,i?new Map():new Map([[m.id,skill]]));
    if(before>target.hp)pulses.push(before-target.hp);
  }
  assert.equal(pulses.length,7);
  assert(pulses[0]<pulses[3]&&pulses[3]<pulses[6]);
  assert(!m.tank.kit!.field);
});

test('one intercepted rocket leaves its neighbours active across host migration',()=>{
  const {host,s,assignment,members:[g,a]}=crew(['guardian','assault']);
  g.tank.angle=0;a.tank.x=6;
  abilities(s,g,{skill:true,aim:{x:0,z:8}});
  s.launchArtillery(42,{x:0,z:4,y:1},{x:-3,z:0},{
    style:'rocket',line:{angle:Math.PI/2,length:12},radius:1.8,duration:1,damage:20,
  });
  s.updateHazards(.9);
  const frame=host.snapshot(),cp=host.checkpoint();
  assert.equal(frame.state.hazards[0].artillery?.intercepted,1);
  assert(validSnapshot(frame,assignment));assert(validCheckpoint(cp,assignment));
  for(const mask of [-1,0,1.5,3,4,Infinity]){
    frame.state.hazards[0].artillery!.intercepted=mask;
    assert(!validSnapshot(frame,assignment));
  }
  const next=new HostSimulation();next.load({...assignment,hostEpoch:2,host:-2,checkpoint:cp});
  for(const world of [s,next.sim]){
    world.updateHazards(.11);
    assert.equal(world.members.get(g.id)!.tank.hp,160);
    assert.equal(world.members.get(g.id)!.tank.kit!.field!.wall!.hp,180);
    assert.equal(world.members.get(a.id)!.tank.hp,80);
    const blast=world.drainEvents().find(e=>e.type==='explode'&&e.artillery==='rocket')!;
    assert.equal(blast.impacts!.length,1);assert.equal(blast.impacts![0].x,6);
  }
});

test('Scout swap and moving copies survive migration, invalid times and extra copies are rejected',()=>{
  const {s,members:[m],assignment,host}=crew(['scout']);
  m.charge=67;
  s.updateAll(dt,new Map([[m.id,{...skill,power:true}]]));
  for(let i=0;i<28;i++)s.updateAll(dt,new Map([[m.id,{...emptyInput(),x:1}]]));
  s.updateAll(dt,new Map([[m.id,skill]]));
  s.updateAll(dt,new Map());
  const cp=host.checkpoint();
  assert(validSnapshot(host.snapshot(),assignment));assert(validCheckpoint(cp,assignment));
  const migrated=new HostSimulation();migrated.load({...assignment,checkpoint:cp,hostEpoch:2});
  const saved=cp.simulation.coop.members[0].tank.kit!,other=migrated.sim.members.get(m.id)!.tank.kit!;
  assert(saved.field?.swap&&saved.wing);
  assert.deepEqual(saved.field,other.field);assert.deepEqual(saved.wing,other.wing);
  for(let i=0;i<3;i++){
    const inputs=new Map([[m.id,{...skill,fire:true}]]);
    s.updateAll(dt,inputs);migrated.sim.updateAll(dt,inputs);
  }
  assert.deepEqual(m.tank.kit!.wing,other.wing);
  assert.deepEqual(s.bullets,migrated.sim.bullets);
  assert.equal(other.field?.swap?.at,saved.field.swap.at);
  saved.wing.units.push(saved.wing.units[0]);assert(!validCheckpoint(cp,assignment));saved.wing.units.pop();
  saved.wing.start+=10;assert(!validCheckpoint(cp,assignment));saved.wing.start-=10;
  saved.field.swap.at+=2;assert(!validCheckpoint(cp,assignment));
});
