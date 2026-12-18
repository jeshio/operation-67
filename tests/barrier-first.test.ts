import assert from 'node:assert/strict';
import test from 'node:test';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { GameAudio } from '../src/audio';
import { buildWeaponReports } from '../src/weapon-audio';
import { buildGunner } from '../src/ranged-model';
import { Sprite } from 'three';
import type { CoopSimulation } from '../src/coop';
import { emptyInput } from '../src/simulation';
import { coreOpen, isStroke, pullStage, SURGE, surge, viseSpec, wing } from '../src/vise-shape';
import { localPoint } from '../src/ranged-shape';
import { panelHit, viseJaws } from '../src/tank-shape';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { packets, transfer } from './campaign-packets';

const state=(s:CoopSimulation)=>s.expedition!.operation!;
function until(s:CoopSimulation,t:number){
  for(let i=state(s).tick;i<t;i++)s.updateAll(1/60,new Map());
  assert.equal(state(s).tick,t);
}
function setup(split=false){
  const {sim:s,driver}=practiceCampaign('assault',9);
  const p=driver.tank,op=state(s),v=op.vise!;
  s.obstacles=[];s.spawnTimer=999;driver.shield=90;
  Object.assign(p,{x:0,z:5});
  const e=s.createEnemy('barrier',{x:0,z:-4});
  if(split){op.phase=2;e.hp=e.maxHp*.5;e.enraged=true;}
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  until(s,1);
  const g=op.ranged;
  assert.ok(isStroke(g)&&g.press.action==='repel');
  return {s,op,p,e,g,v,driver};
}

test('all three Barriers sound the patrol siren once at the portal, including a host switch before deployment',()=>{
  for(const wave of [9,27,55]){
    const {sim:s,driver}=practiceCampaign('assault',wave);
    driver.shield=90;
    const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
    const reports:string[]=[];
    Object.assign(audio,{ctx:{state:'running'},weaponReport:(name:string)=>reports.push(name),tone:()=>{},burst:()=>{}});
    until(s,20);
    const portal=s.portals.find(q=>q.kind==='barrier')!;
    const events=s.drainEvents().filter(q=>q.owner==='barrier');
    const entry=events.find(q=>q.weapon==='entry')!;
    assert.deepEqual([entry.x,entry.z],[portal.x,portal.z]);
    audio.handle(events,s);
    assert.equal(reports.filter(r=>r==='siren').length,1);
    const next=transfer(s);
    until(next,350);
    audio.handle(next.drainEvents().filter(q=>q.owner==='barrier'),next);
    assert.equal(reports.filter(r=>r==='siren').length,1);
  }
});

test('the siren rises, falls and fades to silence within the opening',()=>{
  const reports=buildWeaponReports({createBuffer(_:number,n:number){
    const data=new Float32Array(n);
    return {getChannelData:()=>data};
  }} as unknown as BaseAudioContext);
  const wave=reports.siren.getChannelData(0);
  assert.ok(wave.every(n=>Number.isFinite(n)&&Math.abs(n)<1));
  const crossings=(start:number)=>wave.slice(start,start+2400).filter((x,i)=>x>0&&wave[start+i-1]<=0).length;
  assert.ok(crossings(10500)>crossings(0)*1.7&&crossings(10500)>crossings(22000)*1.7);
  assert.ok(wave.slice(-100).every(n=>Math.abs(n)<.01));
});

test('only the patrol has alternating roof lights and reduced motion keeps both steady',()=>{
  const {s,e,op}=setup(),rig=buildGunner('barrier',1);
  const bar=rig.body.getObjectByName('patrol-bar')!;
  const lights:Sprite[]=[];
  bar.traverse(o=>{if(o instanceof Sprite)lights.push(o);});
  const levels=(reduced:boolean)=>{
    rig.update(e,op,reduced);
    return lights.map(l=>l.material.opacity);
  };
  const first=levels(false),still=levels(true);
  assert.equal(first.length,2);
  assert.ok(first[0]<first[1]&&still[0]===still[1]&&still[0]>0);
  until(s,20);
  assert.ok(levels(false)[0]>levels(false)[1]);
  assert.deepEqual(levels(true),still);
  rig.update(e,op,false,.3);
  assert.ok(!bar.visible);
  for(const variant of [2,3])assert.equal(buildGunner('barrier',variant).body.getObjectByName('patrol-bar'),undefined);
});

test('the first Barrier gives each class a survivable opening but punishes stationary fire',()=>{
  for(const role of ['assault','guardian','artillery','engineer','scout'] as const){
    const {sim:s,driver}=practiceCampaign(role,9);
    let rounds=0,blocks=0,impacts=0,overhead=0;
    for(let i=0;i<1100&&driver.tank.hp>0;i++){
      const target=s.enemies.find(t=>t.kind==='barrier');
      const cmd=emptyInput();
      if(target){cmd.aim=target;cmd.fire=true;}
      s.updateAll(1/60,new Map([[driver.id,cmd]]));
      if(i<300)for(const a of s.drainEvents()){
        if(a.type==='hit'&&a.weapon==='arc'&&a.target===target?.id)overhead++;
        if(a.weapon!=='barrier')continue;
        if(a.type==='shot')rounds++;
        if(a.type==='shield')blocks++;
        if(a.type==='knockback')impacts++;
      }
      if(i===299){
        assert.ok(driver.tank.hp>0&&driver.tank.hp<driver.tank.maxHp,role);
        assert.equal(rounds,2,role);assert.equal(impacts,1,role);
        // Artillery drops onto the roof instead of traversing the shield.
        assert.ok(role==='artillery'?overhead>0:blocks>0,role);
      }
    }
    assert.equal(driver.tank.hp,0,role);
  }
});

test('the front crosses the street over time, a driver can dodge after launch',()=>{
  for(const leave of [true,false]){
    const {s,driver,p,e,g,op}=setup();
    until(s,g.fire-1);driver.shield=0;p.z=e.z+9.5;
    until(s,g.fire+SURGE.stroke);
    assert.equal(p.hp,p.maxHp);
    assert.ok(surge(g,1,op.tick).z<9);
    if(leave)p.x=4.2;
    const next=transfer(s);
    until(next,g.end);until(s,g.end);
    assert.deepEqual(state(next),op);
    assert.deepEqual(g.press.hit,leave?[]:[p.id]);
    assert.equal(next.members.get(-1)!.tank.hp,p.hp);
    assert.equal(p.hp===p.maxHp,leave);
  }
});

test('the second phase leaves the middle clear and staggers both travelling fronts',()=>{
  for(const x of [0,-3,3]){
    const {s,g,p,e,op,v,driver}=setup(true);
    until(s,g.fire-1);
    assert.equal(pullStage(g,op.tick,v),'off');
    assert.equal(viseJaws(op),undefined);
    assert.ok(Math.abs(g.angle)>.25);
    Object.assign(p,localPoint(e,g.angle,x,5));driver.shield=0;
    const side=g.first;
    until(s,g.fire+SURGE.delay-1);
    assert.equal(g.press.hit.length,Number(x*side>0));
    const next=transfer(s);
    until(s,g.end);until(next,g.end);
    assert.deepEqual(state(next),op);
    assert.equal(g.press.hit.length,Number(!!x));
    assert.equal(p.hp===p.maxHp,!x);
    assert.equal(s.drainEvents().filter(a=>a.weapon==='wave').length,2);
  }
});

test('breaking a red drive cuts only its lane, resetting when the next shield deploys',()=>{
  const {s,g,v,op,p,e}=setup();
  until(s,42);
  const spec=viseSpec(1),edge=wing(g,1,op.tick).box;
  s.hurtEnemy(e,spec.drive,{x:edge.x+1.7*spec.scale,z:edge.z},'roma',-1,'breaker',false);
  assert.equal(v.arms[1].hp,0);assert.equal(v.arms[0].hp,spec.drive);
  assert.equal(v.arms[1].repair,g.recover);
  assert.equal(v.charge,0);
  const blocked=(x:number)=>panelHit({x,z:p.z},{x,z:e.z},g,op.tick,v)!==undefined;
  assert.ok(!blocked(2)&&blocked(-2));
  p.x=2;
  const next=transfer(s);
  until(next,g.recover);
  assert.equal(state(next).vise!.arms[1].hp,spec.drive);
  assert.ok(!next.drainEvents().some(a=>a.type==='knockback'));
});

test('hitting the exposed clutch interrupts both waves and opens the core for 84 ticks',()=>{
  const {s,e,g,op}=setup(true);
  until(s,12);
  s.hurtEnemy(e,viseSpec(1).clutch,localPoint(e,g.angle,0,2.5),'roma',-1,'breaker',false);
  assert.equal(g.press.clutch,0);
  until(s,27);
  s.hurtEnemy(e,viseSpec(1).clutch,localPoint(e,g.angle,0,2.5),'roma',-1,'breaker',false);
  assert.ok(coreOpen(g,op.tick));assert.equal(g.recover-op.tick,84);
  const hp=e.hp;
  s.hurtEnemy(e,10,e,'roma',-1,'breaker',false);
  assert.equal(hp-e.hp,20);
  const next=transfer(s);
  until(next,g.recover);
  assert.ok(!next.drainEvents().some(a=>a.type==='shot'||a.weapon==='wave'));
});

test('the patrol turns toward the flank during the phase change without putting up an invisible shield',()=>{
  const {s,g,p,e,op}=setup();
  until(s,g.end);
  Object.assign(p,{x:e.x+7,z:e.z});
  e.hp=e.maxHp*.45;
  until(s,g.recover+22);
  assert.ok(op.changingUntil&&e.angle>.6);
  assert.equal(s.blocksHit(e,p),false);
  const next=transfer(s);
  until(next,op.changingUntil);until(s,op.changingUntil);
  assert.deepEqual(state(next),op);
  assert.ok(isStroke(op.ranged)&&op.ranged.split);
});
test('orbiting the hull at driving speed cannot indefinitely postpone the split attack',()=>{
  const {s,g,e,p,op}=setup(true);
  until(s,g.recover);
  const start=e.angle+1.5;
  while(!op.ranged&&op.tick<g.recover+120){
    const a=start+3*(op.tick-g.recover)/60;
    Object.assign(p,localPoint(e,a,0,3.4));
    until(s,op.tick+1);
  }
  const next=op.ranged;
  assert.ok(isStroke(next)&&next.split);
  until(s,next.fire-66);
  const locked=next.angle;
  Object.assign(p,localPoint(e,locked+1.6,0,4));
  until(s,next.end);
  assert.equal(next.angle,locked);
});
test('the first Barrier rejects charged shields, invented attacks and an early second front',()=>{
  const {s}=setup(true);
  for(const forge of [
    (o:any)=>o.vise.charge=1,(o:any)=>o.vise.arms[0].hp++,
    (o:any)=>o.ranged.press.action='clamp',(o:any)=>o.ranged.press.variant=2,
    (o:any)=>o.ranged.end-=SURGE.delay,(o:any)=>o.ranged.split=false,
  ]){
    const {snap,cp,context}=packets(s);
    forge(snap.state.expedition!.operation);forge(cp.simulation.core.expedition!.operation);
    assert.ok(!validSnapshot(snap,context)&&!validCheckpoint(cp,context));
  }
});

test('the street opens two opposite exits for wave 9, nobody is buried when wave 10 starts',()=>{
  const {sim:s,driver}=practiceCampaign('assault',8);
  const has=(id:number)=>s.obstacles.some(o=>o.id===id);
  assert.ok(has(104)&&has(107));
  s.beginWave();
  assert.ok(!has(104)&&!has(107)&&has(105)&&has(106));
  Object.assign(driver.tank,{x:6,z:7});
  s.beginWave();
  assert.ok(has(104)&&!has(107));
  assert.ok(s.walkable(6,7,.64));
  packets(s);
});
