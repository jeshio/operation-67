import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput, type Input, type Point } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { launchField } from '../src/arenas';
import { actions, BAY, bayRelease, droneCenter, FAN, fanPorts, firingWindow, gateLift, guardLimit, gunCenter, localAngle, mechanism, polar, repairStatus, schedule, shieldCenter, SIEGE, siegeDurability } from '../src/siege-shape';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const setup=(mask=0)=>practiceCampaign('guardian',67,undefined,mask,'siege').sim;
const state=(s:CoopSimulation)=>s.expedition!.operation!;
const siege=(s:CoopSimulation)=>state(s).siege!;
const pilot=(s:CoopSimulation)=>s.members.get(-1)!.tank;
const boss=(s:CoopSimulation)=>s.enemies.find(e=>e.kind==='citadel')!;
const hit=(s:CoopSimulation,p:Point,amount:number)=>s.hurtEnemy(boss(s),amount,p,'roma',-1,'roma',true);
function step(s:CoopSimulation,count:number,input?:Partial<Input>){
  const cmds=input?new Map([[-1,{...emptyInput(),...input}]]):new Map();
  for(let j=0;j<count;j++){s.updateAll(1/60,cmds);s.drainEvents();}
}
function until(s:CoopSimulation,t:number){
  step(s,t-state(s).tick);
  assert.equal(state(s).tick,t);
}

test('all first-life starts scale only the hull, including late arrivals',()=>{
  const base=practiceCampaign('guardian',67).sim;
  for(const mode of ['siege','ground','walk','emergency'] as const){
    const s=practiceCampaign('guardian',67,undefined,0,mode).sim;
    const e=boss(s),fraction=mode==='walk'?.65:mode==='emergency'?.30:1;
    for(let n=1;n<=4;n++){
      if(n>1)s.assignRole(s.addMember(-n,'Танк '+n,n-1),'assault');
      const normal=base.createEnemy('citadel',{x:0,z:0});
      const expected=normal.maxHp*base.multiplier('citadel',n)/base.multiplier('citadel',1)*1.5;
      assert.ok(Math.abs(e.maxHp-expected)<1e-6);
      assert.ok(Math.abs(e.hp-e.maxHp*fraction)<1e-6);
      const {hp,armor}=siegeDurability(n);
      assert.ok(siege(s).units.every(u=>u.hp===hp&&u.shield===(mode==='emergency'?0:armor)));
      packets(s);
    }
  }
});

test('after the opening rotation a damaged battery hands a slot to the roof without replacing broken guns',()=>{
  for(const guns of [2,4]){
    const s=setup(7),v=siege(s);
    v.sequence=6;
    for(let i=guns;i<4;i++)v.units[i].hp=0;
    until(s,SIEGE.entry);
    assert.equal(v.order!.kind,guns===2?'rockets':'salvo');
    const copy=transfer(s);
    until(copy,SIEGE.entry+22);
    assert.equal(siege(copy).units.filter(u=>u.hp).length,guns);
    assert.equal(copy.hazards.length,guns===2?1:0);
  }
});

test('only the separate siege uses the armed table, with a protected arrival and a locked first salvo',()=>{
  const campaign=practiceCampaign('assault',67).sim,tour=practiceCampaign('assault',67,undefined,0,true).sim;
  assert.equal(state(campaign).siege,undefined);
  assert.equal(state(tour).siege,undefined);
  assert.notEqual(campaign.districtField,launchField);
  const s=transfer(setup()),p=pilot(s);
  assert.equal(s.districtField,launchField);
  until(s,SIEGE.entry-1);
  hit(s,gunCenter(0),500);
  assert.equal(siege(s).units[0].hp,SIEGE.gun);
  assert.equal(boss(s).hp,boss(s).maxHp);
  until(s,SIEGE.entry);
  const a=siege(s).order!;
  assert.equal(a.kind,'salvo');
  const {lock,fire}=schedule(a,state(s).tick);
  until(s,lock);
  const still=transfer(s),angle=a.angle;
  step(s,fire-lock-1,{x:1});
  assert.equal(a.angle,angle);
  assert.equal(s.bullets.length,0);
  step(s,1);
  assert.equal(s.bullets[0].weapon,'citadel-shell');
  assert.equal(s.bullets[0].damage,32);
  packets(s);
  until(s,fire+45);until(still,fire+45);
  assert.equal(p.hp,p.maxHp);
  assert.ok(pilot(still).hp<p.hp);
});

test('adjacent batteries cover the same diagonal, keep separate locks and fire from both bores after transfer',()=>{
  for(const sector of [0,1,2,3]){
    const s=setup(),p=pilot(s);
    Object.assign(p,polar((sector+.5)*SIEGE.side,19));
    until(s,SIEGE.entry);
    const first=schedule(siege(s).order!,SIEGE.entry);
    until(s,first.lock);
    const v=siege(s),a=v.order!,pair=[a.gun,a.support!];
    assert.deepEqual(new Set(pair),new Set([sector,(sector+1)%4]));
    const angles=pair.map(i=>v.units[i].aim);
    const copy=transfer(s);
    step(s,first.fire-first.lock,{x:1});
    const shots=s.bullets.filter(b=>b.weapon==='citadel-shell');
    assert.equal(shots.length,2);
    for(const [i,shot] of shots.entries()){
      assert.ok(Math.abs(localAngle(Math.atan2(shot.vx,shot.vz)-angles[i]))<1e-6);
      assert.equal(v.units[pair[i]].fired,first.fire);
      assert.equal(shot.damage,32);
    }
    const second=firingWindow(a,first.fire+1);
    until(copy,second.fire);
    assert.equal(copy.bullets.filter(b=>b.weapon==='citadel-shell'&&b.barrel===1).length,2);
    for(const gun of pair)assert.equal(siege(copy).units[gun].fired,second.fire);
    packets(copy);
  }
});

test('one gun outside the overlap, two in close defence, and only the surviving gun after a locked shot is interrupted',()=>{
  const s=setup();
  until(s,SIEGE.entry);
  const {lock,fire}=schedule(siege(s).order!,SIEGE.entry);
  until(s,fire);
  assert.equal(siege(s).order!.support,undefined);
  assert.equal(s.bullets.length,1);
  const close=setup();
  Object.assign(pilot(close),polar(Math.PI/4,12.94));
  until(close,SIEGE.entry);
  const burst=siege(close).order!;
  assert.equal(burst.kind,'burst');
  until(close,schedule(burst,SIEGE.entry).fire);
  assert.equal(close.bullets.filter(b=>b.weapon==='siege-mg').length,2);
  for(const primary of [false,true]){
    const diag=setup();
    Object.assign(pilot(diag),polar(Math.PI/4,19));
    until(diag,lock);
    const a=siege(diag).order!,gun=primary?a.gun:a.support!,other=primary?a.support!:a.gun;
    const angle=siege(diag).units[other].aim;
    hit(diag,gunCenter(gun),500);
    const copy=transfer(diag);
    until(copy,fire);
    assert.equal(copy.bullets.length,1);
    assert.equal(siege(copy).units[gun].fired,0);
    assert.equal(siege(copy).units[other].fired,fire);
    assert.ok(Math.abs(localAngle(Math.atan2(copy.bullets[0].vx,copy.bullets[0].vz)-angle))<1e-6);
  }
});

test('a support gun must be live, adjacent, inside its traverse and attached to a battery attack',()=>{
  const s=setup();
  until(s,SIEGE.entry+3);
  const {snap,cp,context}=packets(s);
  for(const patch of [{support:0},{support:2},{support:4},{support:'1'},{support:1,kind:'rockets'}]){
    const a=structuredClone(snap),b=structuredClone(cp);
    Object.assign(a.state.expedition!.operation!.siege!.order!,patch);
    Object.assign(b.simulation.core.expedition!.operation!.siege!.order!,patch);
    assert.equal(validSnapshot(a,context),false);
    assert.equal(validCheckpoint(b,context),false);
  }
  const v=snap.state.expedition!.operation!.siege!;
  v.order!.support=1;v.units[1].hp=0;
  assert.equal(validSnapshot(snap,context),false);
  v.units[1].hp=v.hp;v.units[1].aim=Math.PI;
  assert.equal(validSnapshot(snap,context),false);
});

test('close defence fires nine physical rounds even when the barrel swings over the plinth',()=>{
  const s=setup(),p=pilot(s);
  Object.assign(p,{x:7.65,z:10.4});
  until(s,SIEGE.entry);
  const a=siege(s).order!;
  assert.equal(a.kind,'burst');
  const {fire,end}=schedule(a,state(s).tick);
  until(s,fire-1);
  assert.equal(s.bullets.length,0);
  const shots:number[]=[];
  while(state(s).tick<=end){
    s.updateAll(1/60,new Map());
    for(const evt of s.drainEvents())if(evt.weapon==='siege-mg'&&evt.type==='shot')shots.push(state(s).tick);
  }
  assert.deepEqual(shots,Array.from({length:9},(_,i)=>fire+i*5));
  assert.ok(p.hp<p.maxHp);
  packets(s);
});

test('a piercing splash round against the wall hits one component once and can silence a loaded gun',()=>{
  const s=setup(),p=pilot(s),e=boss(s),v=siege(s);
  until(s,190);
  p.modules=['pierce','splash'];
  Object.assign(p,{x:0,z:11.34});
  assert.equal(s.shoot(p,'roma',50,false,'roma',Math.PI),1);
  const damage=s.bullets[0].damage;
  step(s,1);
  assert.equal(v.units[0].hp,v.hp-damage);
  assert.equal(s.bullets.length,0);
  assert.ok(Math.abs(e.maxHp-e.hp-damage*.48)<.01);
  hit(s,gunCenter(0),v.hp);
  const copy=transfer(s);
  until(copy,275);
  assert.equal(siege(copy).units[0].hp,0);
  assert.equal(siege(copy).units[0].fired,0);
  assert.equal(pilot(copy).hp,p.maxHp);
  const before=boss(copy).hp;
  hit(copy,gunCenter(0),30);
  assert.equal(before-boss(copy).hp,21);
});

test('heavy fire clears crates and barricades, while low machine gun fire stops at both',()=>{
  for(const kind of ['crate','cover'] as const){
    const high=setup(4),low=setup(4);
    for(const s of [high,low]){
      const close=s===low;
      if(close)pilot(s).z=12.95;
      s.obstacles.push({kind,hp:kind==='crate'?60:Infinity,x:0,z:close?11.66:15,w:4,d:.6,id:874});
      until(s,150);
      const order=siege(s).order!;
      assert.equal(order.kind,close?'burst':'salvo');
      const {fire,end}=schedule(order,150);
      until(s,fire+5);
      if(!close){
        const shell=s.bullets.find(b=>b.weapon==='citadel-shell')!;
        assert.ok(shell.z>15&&shell.y!>2.5);
      }
      until(s,end+14);
      assert.equal(pilot(s).hp===pilot(s).maxHp,close);
    }
  }
});

test('the second barrel acquires a new lead after the first shot, then holds the advertised direction',()=>{
  const s=setup(4);
  until(s,SIEGE.entry);
  const a=siege(s).order!,first=firingWindow(a,SIEGE.entry);
  until(s,first.fire);
  const angle=a.angle,second=firingWindow(a,first.fire+1);
  step(s,second.lock-first.fire,{x:1});
  assert.ok(a.angle>angle+.15);
  const fixed=a.angle;
  step(s,second.fire-second.lock,{x:-1});
  assert.equal(a.angle,fixed);
  const shot=s.bullets.find(b=>b.weapon==='citadel-shell'&&b.barrel===1)!;
  assert.ok(Math.abs(Math.atan2(shot.vx,shot.vz)-fixed)<1e-6);
});

test('each of three fan pulses fires into all four quadrants, rotating with its barrels after transfer',()=>{
  let s=setup(4);
  s.members.get(-1)!.shield=20;
  until(s,425);
  const a=siege(s).order!;
  assert.equal(a.kind,'sweep');
  const start=a.angle,{fire,lock}=schedule(a,state(s).tick);
  step(s,lock-state(s).tick,{x:1,z:-.5});
  assert.ok(Math.abs(localAngle(a.angle-start))>.2);
  let last:number|undefined;
  for(let i=0;i<3;i++){
    const now=fire+i*FAN.step;
    until(s,now-1);
    const previous=new Set(s.bullets.map(b=>b.id));
    s=transfer(s);
    step(s,1);
    const shots=s.bullets.filter(b=>!previous.has(b.id));
    assert.equal(shots.length,12);
    const {yaw}=mechanism(siege(s),now);
    if(last!==undefined)assert.ok(Math.abs(Math.abs(localAngle(yaw-last))-FAN.shift)<1e-6);
    for(const offset of fanPorts){
      assert.ok(shots.some(b=>b.damage===24&&Math.abs(localAngle(Math.atan2(b.vx,b.vz)-yaw-offset))<1e-6));
    }
    last=yaw;
  }
});

test('a real convoy emerges under the shutter, splits, clears the ramp and replenishes without portals',()=>{
  let s=setup();
  s.members.get(-1)!.shield=50;
  until(s,BAY.first+20);
  const b=siege(s).bay!;
  assert.ok(gateLift(b,state(s).tick)>0&&gateLift(b,state(s).tick)<1);
  assert.equal(s.enemies.length,1);
  until(s,bayRelease(b,0));
  const first=s.enemies[1];
  assert.equal(first.kind,'flanker');
  assert.equal(first.x,0);
  assert.ok(first.z<10.5);
  assert.equal(gateLift(b,state(s).tick),1);
  step(s,20);
  assert.ok(first.z>11&&first.z<12);
  const {snap,cp,context}=packets(s);
  snap.state.expedition!.operation!.siege!.bay!.size=20;
  cp.simulation.core.expedition!.operation!.siege!.bay!.ids.push(first.id);
  assert.equal(validSnapshot(snap,context),false);
  assert.equal(validCheckpoint(cp,context),false);
  s=transfer(s);
  until(s,bayRelease(b,1)+BAY.roll);
  assert.equal(s.enemies[1].id,first.id);
  assert.ok(s.enemies[1].x<0&&s.enemies[2].x>0);
  assert.deepEqual(s.enemies.map(e=>e.kind),['citadel','flanker','light','shooter']);
  assert.equal(s.portals.length,0);
  until(s,BAY.first+BAY.period+BAY.open+2*BAY.spacing+BAY.roll+BAY.close);
  assert.equal(s.enemies.length,1+guardLimit(1));
  assert.equal(siege(s).bay,undefined);
  until(s,BAY.first+BAY.period*2+60);
  assert.equal(s.enemies.length,1+guardLimit(1));
  assert.equal(s.portals.length,0);
  packets(s);
});

test('the moving joint overrides the underlying battery, pauses once and hands the same volley to a new host',()=>{
  let s=setup(4);
  until(s,465);
  const v=siege(s),a=v.order!,now=state(s).tick;
  assert.equal(a.kind,'sweep');
  const timing=schedule(a,now),m=mechanism(v,now);
  assert.ok(m.open&&m.lift===1);
  const hp=boss(s).hp;
  hit(s,polar(m.yaw,SIEGE.rim),20);
  assert.equal(hp-boss(s).hp,36);
  assert.equal(a.jam,now);
  assert.ok(v.units.every(u=>u.hp===v.hp&&u.shield===v.armor));
  step(s,42);
  s=transfer(s);
  assert.deepEqual(mechanism(siege(s),state(s).tick),m);
  hit(s,polar(m.yaw,SIEGE.rim),20);
  assert.equal(siege(s).order!.jam,now);
  const delayed=timing.fire+SIEGE.jam;
  until(s,delayed-1);
  assert.equal(s.bullets.length,0);
  assert.equal(mechanism(siege(s),state(s).tick).open,false);
  step(s,1);
  assert.equal(s.bullets.length,fanPorts.length);
  until(s,timing.end+SIEGE.jam+actions.sweep.rest);
  assert.equal(mechanism(siege(s),state(s).tick).lift,0);
  assert.equal(siege(s).order,undefined);
  packets(s);
});

test('each sabotage combination affects its own system across checkpoint and snapshot boundaries',()=>{
  for(let mask=0;mask<8;mask++){
    let s=setup(mask);
    s.members.get(-1)!.shield=20;
    until(s,160);
    hit(s,shieldCenter(0),200);
    assert.equal(boss(s).hp,boss(s).maxHp);
    assert.equal(siege(s).units[0].shield,0);
    until(s,308);
    assert.equal(s.hazards.length,mask&1?1:3);
    assert.equal(siege(s).locks.length,mask&1?0:1);
    s=transfer(s);
    step(s,21,{x:1});
    assert.equal(s.hazards[0].x===0,!!(mask&1));
    hit(s,gunCenter(0),100);
    s=transfer(s);
    assert.equal(!!siege(s).drone,!(mask&4));
    assert.equal(s.portals.length,0);
    until(s,BAY.first+BAY.open+60);
    assert.equal(siege(s).units[0].hp,SIEGE.gun-100+(mask&4?0:62));
    assert.equal(boss(s).hp,boss(s).maxHp-(mask&4?48:0));
    if(!(mask&4)){
      const h=boss(s).hp;
      hit(s,droneCenter(0),100);
      assert.equal(siege(s).drone,undefined);
      assert.equal(boss(s).hp,h);
    }
    until(s,710);
    assert.equal(siege(s).units[0].shield,mask&2?0:SIEGE.shield);
    assert.equal(s.enemies.length,mask&4?1:4);
    packets(s);
  }
});

test('late crew scale surviving batteries and panels without reviving a gun or duplicating escort waves',()=>{
  const s=setup();
  until(s,165);
  hit(s,gunCenter(2),SIEGE.gun);
  hit(s,shieldCenter(1),SIEGE.shield/2);
  for(let n=2;n<=4;n++){
    s.assignRole(s.addMember(-n,'Танк '+n,n-1),'assault');
    const v=siege(s),{hp,armor}=siegeDurability(n);
    assert.equal(v.units[2].hp,0);
    assert.equal(v.units[0].hp,hp);
    assert.equal(v.units[1].shield,armor/2);
    assert.equal(s.remainingToSpawn,0);
  }
  until(s,310);
  assert.equal(s.hazards.length,5);
  assert.equal(new Set(siege(s).locks.map(q=>q.target)).size,4);
  const copy=transfer(s);
  assert.deepEqual(siege(copy),siege(s));
  step(s,56);step(copy,56);
  assert.deepEqual(copy.hazards,s.hazards);
  assert.equal(siege(copy).bay!.size,6);
  assert.deepEqual(siege(copy).bay,siege(s).bay);
});

test('overlapping missiles deal one hit and a final oversized hit stops at 65% with no extra wave rewards',()=>{
  const s=setup();
  until(s,360);
  const p=pilot(s),before=p.hp;
  for(const h of s.hazards){h.x=p.x;h.z=p.z;}
  until(s,389);
  assert.ok(Math.abs(before-p.hp-31*.8)<1e-6);
  assert.ok(siege(s).bay&&siege(s).drone);
  hit(s,polar(.37,SIEGE.rim),1e6);
  const e=boss(s);
  assert.equal(siege(s).done,389);
  assert.equal(siege(s).bay,undefined);
  assert.equal(e.hp,e.maxHp*SIEGE.stop);
  assert.equal(siege(s).drone,undefined);
  const copy=transfer(s);
  step(copy,150,{fire:true,aim:{x:0,z:0}});
  assert.equal(boss(copy).hp,e.hp);
  assert.equal(copy.enemies.length,1);
  assert.equal(copy.portals.length+copy.bullets.length+copy.hazards.length,0);
  assert.equal(copy.breakTime,0);
  assert.equal(copy.deliveries.length,0);
  assert.ok(!state(copy).settled&&!state(copy).issued);
  packets(copy);
});

test('invalid siege snapshots and checkpoints cannot change the table, drive, crew or armed systems',()=>{
  const s=setup(7);
  until(s,540);
  const {snap,cp,context}=packets(s);
  for(const patch of [{units:[]},{hp:1},{yaw:Infinity},{source:99},{done:540},{kits:5},{kits:-1},{kits:2.5},
      {order:{...siege(s).order,turn:42}},{order:{...siege(s).order,kind:'toString'}},
      {drone:{gun:0,start:530,hp:80}},{locks:[{id:3,target:-1,lead:.84}]}]){
    const a=structuredClone(snap),b=structuredClone(cp);
    Object.assign(a.state.expedition!.operation!.siege!,patch);
    Object.assign(b.simulation.core.expedition!.operation!.siege!,patch);
    assert.equal(validSnapshot(a,context),false);
    assert.equal(validCheckpoint(b,context),false);
  }
  snap.state.obstacles.pop();
  assert.equal(validSnapshot(snap,context),false);
  delete cp.simulation.core.expedition!.operation!.siege;
  assert.equal(validCheckpoint(cp,context),false);
});

test('changing course and using power wins without a dash, and targeting visible drones shortens the siege',()=>{
  let ignored=0;
  for(const mode of ['still','orbit','turn-only','turn','turn-intercept']){
    const {sim:s,driver}=practiceCampaign('assault',67,undefined,0,'siege');
    const p=driver.tank,v=siege(s);
    let dir=1;
    for(let j=0;j<5400&&s.phase==='playing'&&!v.done;j++){
      const a=Math.atan2(p.x,p.z),err=(13.58-Math.hypot(p.x,p.z))*.66,order=v.order;
      if(mode.startsWith('turn')&&order&&j===schedule(order,j).lock+(order.kind==='rockets'?41:0))dir*=-1;
      const move=mode==='still'?{}:{x:dir*Math.cos(a)+err*Math.sin(a),z:-dir*Math.sin(a)+err*Math.cos(a)};
      const job=mode==='turn-intercept'&&repairStatus(v,j,boss(s));
      const aim=job&&job.working&&s.lineOfSight(p,job.p)?job.p:{x:0,z:0};
      step(s,1,{...move,fire:j>=150,power:mode!=='turn-only',aim});
    }
    const won=mode==='turn'||mode==='turn-intercept';
    assert.equal(!!v.done,won,mode);
    assert.equal(p.hp>0,won,mode);
    if(mode==='turn')ignored=v.done;
    if(mode==='turn-intercept')assert.ok(v.done<ignored);
  }
});
