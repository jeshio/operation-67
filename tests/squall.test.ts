import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput } from '../src/simulation';
import type { CoopSimulation } from '../src/coop';
import { GameAudio } from '../src/audio';
import { squallReports } from '../src/squall-audio';
import { SquallRounds } from '../src/squall-rounds';
import { chamber, rotorRay, rotaryHeat, radiatorOpen, ROTOR, volley, type Rotary } from '../src/squall-shape';
import { buildGunner } from '../src/ranged-model';
import { enemyHitTime } from '../src/tank-shape';
import { radiusOf, squallSize } from '../src/boss-size';
import { CONFIG } from '../src/config';
import { packets, transfer } from './campaign-packets';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { shells } from '../src/attack-capacity';

const op=(s:CoopSimulation)=>s.expedition!.operation!;
function step(s:CoopSimulation,n=1){
  for(let i=0;i<n;i++)s.updateAll(1/60,new Map());
}
function setup(index=0,range=10,phase:1|2=1,wave=24){
  const {sim:s,driver}=practiceCampaign('assault',wave);
  s.spawnTimer=999;s.obstacles=[];driver.shield=90;
  const p=driver.tank;Object.assign(p,{x:0,z:range-5});
  const e=s.createEnemy('squall',{x:0,z:-5});
  e.attack=index;
  if(phase===2){e.hp=e.maxHp*.5;e.enraged=true;op(s).phase=2;}
  s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  s.drainEvents();
  return {s,e,p};
}

test('wave 24 uses the wider armour and scales it for late arrivals',()=>{
  const {s,e,p}=setup();
  assert.equal(radiusOf('squall',true,24),squallSize.radius);
  assert.equal(radiusOf('squall',true,6),2.16);
  assert.equal(radiusOf('squall',true,45),3.24);
  assert.equal(radiusOf('squall',false,24),CONFIG.enemy.squall.radius);
  assert.ok(enemyHitTime({x:3.5,z:e.z},{x:2.54,z:e.z},e,op(s))!==undefined);
  Object.assign(p,{x:3.35,z:e.z});s.move(p,-.15,0,.64);assert.equal(p.x,3.35);
  const hp=e.maxHp;e.hp=hp*.63;
  s.addMember(-2,'Лев',1);
  assert.ok(e.maxHp>hp);assert.ok(Math.abs(e.hp/e.maxHp-.63)<1e-8);
});

test('the two six-barrel feeds reach 40 and 60 rounds per second at the top bore',()=>{
  for(const phase of [1,2] as const){
    const {s}=setup(0,10,phase);step(s);
    const g=op(s).ranged as Rotary,shots=volley(g);
    for(const side of [-1,1]){
      const bank=shots.filter((_,index)=>(index%2?1:-1)===side);
      assert.equal(bank.filter(t=>t>=24&&t<84).length,phase===1?20:30);
      bank.forEach((t,i)=>assert.ok(Math.abs(chamber(g,side,g.fire+t)-side*i*Math.PI/3)<1e-6));
    }
  }
});

test('the street and polar feeds keep bore alignment, cadence and phase through handover',()=>{
  for(const [wave,variant,barrels,slow,fast] of [[6,1,4,24,30],[45,3,8,50,60]]){
    for(const phase of [1,2] as const){
      const {s}=setup(0,10,phase,wave);
      step(s);
      const g=op(s).ranged as Rotary,shots=volley(g);
      assert.equal(g.variant,variant);
      assert.equal(shots.filter(t=>t>=12&&t<72).length,phase===1?slow:fast);
      shots.forEach((t,index)=>{
        const side=index%2?1:-1;
        const pitch=side*2*Math.PI/barrels;
        assert.ok(Math.abs(chamber(g,side,g.fire+t)-Math.floor(index/2)*pitch)<1e-6);
      });
      step(s,g.fire+35-op(s).tick);
      const next=transfer(s);
      const {snap,cp,context}=packets(s);
      for(const v of [cp.simulation.core,snap.state])Object.assign(v.expedition!.operation!.ranged!,{variant:2});
      assert.ok(!validSnapshot(snap,context)&&!validCheckpoint(cp,context));
      step(s,g.end-op(s).tick);step(next,g.end-op(next).tick);
      assert.deepEqual(op(s),op(next));assert.deepEqual(s.bullets,next.bullets);
      assert.deepEqual(s.enemies,next.enemies);packets(next);
    }
  }
});

test('the two rotary batteries accelerate and emit physical shots along the indicated rays',()=>{
  for(const phase of [1,2] as const)for(let index=0;index<4;index++){
    const {s,e}=setup(index,10,phase);
    step(s);
    const g=op(s).ranged as Rotary;
    assert.ok(g&&'mode' in g);
    const shots=volley(g);
    assert.ok(shots[1]-shots[0]>shots.at(-1)!-shots.at(-2)!);
    const start={...g.origin},rig=buildGunner('squall',2);
    let count=0;
    while(op(s).tick<g.end){
      step(s);
      const t=op(s).tick;
      rig.update(e,op(s),false);
      rig.body.updateMatrixWorld(true);
      for(const ev of s.drainEvents())if(ev.type==='shot'&&ev.weapon==='squall'){
        assert.equal(t,g.fire+shots[count]);
        const ray=rotorRay(g,count%2?1:-1,t);
        const {vx,vz,bulletId,...tip}=ev.muzzles![0];
        assert.deepEqual(tip,ray.tip);
        assert.ok(Math.abs(vx-Math.sin(ray.angle)*ROTOR.speed)<1e-6);
        assert.ok(Math.abs(vz-Math.cos(ray.angle)*ROTOR.speed)<1e-6);
        const b=s.bullets.find(b=>b.id===bulletId)!;
        assert.equal(b.damage,5);
        assert.ok(Math.abs(Math.hypot(b.vx,b.vz)-24)<1e-6);
        assert.ok(b.y!<tip.y&&b.y!>1.1);
        count++;
      }
    }
    assert.equal(count,shots.length);
    if(g.mode==='orbit'||g.mode==='rain')assert.ok(Math.hypot(e.x-start.x,e.z-start.z)>2);
    rig.update(e,op(s),true);
    rig.body.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  }
});

test('each round hits the first surface, breaking timber before hitting steel',()=>{
  const {s}=setup(1,12);step(s);
  const g=op(s).ranged as Rotary;
  s.obstacles=[
    {id:501,kind:'crate',x:0,z:0,w:14,d:.7,hp:15},
    {id:502,kind:'cover',x:0,z:2,w:16,d:.7,hp:Infinity},
  ];
  step(s,g.end+15-op(s).tick);
  const events=s.drainEvents().filter(e=>e.weapon==='squall');
  const hits=events.filter(e=>e.type==='hit');
  assert.equal(hits.filter(e=>e.z<0).length,3);
  assert.ok(hits.every(e=>e.surface===(e.z<0?'crate':'cover')));
  assert.equal(hits.length,volley(g).length);
  assert.ok(hits.every(e=>e.z<2&&e.y!>=1.1));
  assert.deepEqual(s.obstacles.map(o=>o.id),[502]);
  assert.ok(!events.some(e=>e.type==='shield'));
});

test('the renderer keeps one slug per projectile and drops casings and flashes in reduced motion',()=>{
  const {s}=setup(0,12,2);step(s);
  const g=op(s).ranged as Rotary,view=new SquallRounds();
  step(s,g.fire+30-op(s).tick);
  for(const ev of s.drainEvents())if(ev.weapon==='squall')view.event(ev,0);
  const draw=(reduced:boolean)=>{
    view.begin(.01,reduced);
    for(const b of s.bullets)view.add(b,b);
    view.flush();
    assert.ok(view.count>0);
    assert.equal(view.count,s.bullets.length);
    return view.root.children.filter(c=>c.visible).length;
  };
  assert.ok(draw(false)>draw(true));
  assert.equal(draw(true),2); // Bullets and ground shadows.
  view.reset();view.begin(.02,false);view.flush();
  assert.equal(view.count,0);assert.equal(view.root.visible,false);
});

test('rushing during spin-up gives a warned reverse burst and does not reset heat',()=>{
  const {s,e,p}=setup(1);
  step(s,15);const first=op(s).ranged!;
  Object.assign(p,{x:e.x,z:e.z+3.4});
  step(s);
  const g=op(s).ranged as Rotary;
  assert.notEqual(g,first);assert.equal(g.mode,'escape');assert.equal(g.hot,true);
  assert.equal(e.attack,2);assert.equal(g.fire-g.start,27);
  const z=e.z;
  step(s,g.fire-op(s).tick-1);
  assert.ok(e.z<z-2);assert.ok(!s.bullets.length);
  step(s,g.end-op(s).tick);
  assert.ok(s.drainEvents().some(a=>a.type==='shield'&&a.weapon==='squall'));
  assert.equal(rotaryHeat(g,g.end),1);assert.ok(radiatorOpen(op(s),e.id));
  const hp=e.hp;
  s.hurtEnemy(e,100,p,'roma',-1,'roma',true);
  assert.equal(hp-e.hp,175);
  step(s,ROTOR.open);
  assert.equal(rotaryHeat(g,g.recover),0);assert.equal(op(s).ranged,undefined);
  assert.ok(!radiatorOpen(op(s),e.id));
  s.hurtEnemy(e,100,p,'roma',-1,'roma',true);
  assert.equal(hp-e.hp,275);
});

test('the burst reserves its remaining shots, including after an interrupted lock',()=>{
  const {s,e,p}=setup();
  const add=()=>s.shoot(p,'roma',1);
  while(s.bullets.length<CONFIG.limits.bullets-2)add();
  step(s);assert.equal(op(s).ranged,undefined);assert.equal(e.attack,0);
  s.bullets=[];step(s);
  const g=op(s).ranged!;
  assert.ok(g&&'mode' in g);
  assert.equal(shells(g,op(s).tick),volley(g).length);
  while(add()){}
  assert.equal(s.bullets.length+shells(g,op(s).tick),CONFIG.limits.bullets);
  assert.equal(shells(g,g.fire+1),volley(g).length-1);
  assert.equal(shells(g,g.end),0);
});

test('a host transfer keeps the moving battery, fire cadence and cooling window intact',()=>{
  for(const index of [1,3]){
    const {s}=setup(index);
    step(s,63);
    const g=op(s).ranged as Rotary;
    const q=transfer(s);
    for(const t of [g.end,g.end+31,g.recover]){
      step(s,t-op(s).tick);step(q,t-op(q).tick);
      assert.deepEqual(op(s),op(q));assert.deepEqual(s.bullets,q.bullets);
      assert.deepEqual(s.enemies,q.enemies);
      packets(q);
    }
  }
});

test('a made-up fire schedule, mount, heat, side or mode fails both packet checks',()=>{
  const {s}=setup(3);step(s,55);
  for(const change of [{start:0},{fire:12},{end:90},{range:21},{side:0},{hot:false},{mode:'fan'},{origin:{x:0,z:0}}]){
    const {cp,snap,context}=packets(s);
    for(const v of [cp.simulation.core,snap.state])Object.assign(v.expedition!.operation!.ranged!,change);
    assert.equal(validCheckpoint(cp,context),false);assert.equal(validSnapshot(snap,context),false);
  }
});

test('critical batteries fire a whole turn, vent briefly and reverse even at contact range',()=>{
  for(const [wave,rounds,pause] of [[6,66,45],[24,108,36],[45,90,29]]){
    const {s,e,p}=setup(0,10,2,wave);
    e.hp=e.maxHp*.201;step(s);
    const initial=op(s).ranged as Rotary;
    assert.notEqual(initial.mode,'spin');
    step(s,initial.fire+3-op(s).tick);s.drainEvents();
    e.hp=e.maxHp*.2;
    Object.assign(p,{x:e.x,z:e.z+radiusOf('squall',true,wave)+.8});
    step(s);
    const first=op(s).ranged as Rotary;
    assert.equal(first.mode,'spin');
    assert.equal(shells(first,op(s).tick),rounds);
    assert.ok(s.drainEvents().some(a=>a.weapon==='runaway'));
    const position={x:e.x,z:e.z};
    for(let i=0;i<2;i++){
      const g=op(s).ranged as Rotary;
      assert.equal(g.mode,'spin');
      if(i){
        assert.equal(g.side,-first.side);
        assert.equal(g.fire-first.end,pause);
      }
      let last=e.angle,total=0,count=0;
      while(op(s).tick<g.end){
        step(s);
        const t=op(s).tick;
        const delta=Math.atan2(Math.sin(e.angle-last),Math.cos(e.angle-last));
        assert.ok(delta*g.side>=-1e-9);
        total+=delta;last=e.angle;
        assert.equal(e.bodyAngle,g.angle);
        assert.deepEqual(g.origin,position);
        for(const event of s.drainEvents())if(event.type==='shot'&&event.weapon==='squall'){
          assert.equal(t,g.fire+count*(wave===6?2:1));
          const {vx,vz,barrel}=event.muzzles![0];
          assert.equal(barrel,count%2);
          assert.ok(Math.abs(Math.atan2(vx,vz)-e.angle)<1e-6);
          count++;
        }
      }
      assert.ok(Math.abs(total-g.side*2*Math.PI)<1e-6);
      assert.equal(count,rounds);
      assert.ok(radiatorOpen(op(s),e.id));
      step(s,g.recover-g.end+1);
      assert.ok(!s.drainEvents().some(a=>a.type==='shot'&&a.weapon==='squall'));
    }
  }
});

test('an open radiator keeps its full window when damage trips the emergency threshold',()=>{
  const {s,e}=setup(1,10,2);
  step(s);
  const g=op(s).ranged as Rotary;
  step(s,g.end-op(s).tick);e.hp=e.maxHp*.19;
  step(s,g.recover-g.end-1);
  assert.ok(radiatorOpen(op(s),e.id));
  step(s,2);
  assert.equal((op(s).ranged as Rotary).mode,'spin');
});

test('the emergency bearing survives handover and cannot be forged at full health',()=>{
  const {s,e}=setup(0,10,2);
  e.hp=e.maxHp*.19;step(s,68);
  const g=op(s).ranged as Rotary;
  assert.equal(g.mode,'spin');
  const {snap,cp,context}=packets(s);
  for(const v of [cp.simulation.core,snap.state])v.enemies[0].hp=e.maxHp;
  assert.ok(!validSnapshot(snap,context)&&!validCheckpoint(cp,context));
  const other=transfer(s);
  for(const t of [g.end-1,g.recover-1,g.recover+35]){
    step(s,t-op(s).tick);step(other,t-op(other).tick);
    assert.deepEqual(op(s),op(other));
    assert.deepEqual(s.bullets,other.bullets);
    assert.deepEqual(s.enemies,other.enemies);
    packets(other);
  }
});

test('polar emergency fire respects both a jammed feed and the searchlight brake',()=>{
  const {s,e}=setup(0,10,2,45);
  e.hp=e.maxHp*.18;
  const station=op(s).polar!;
  Object.assign(station.guns![0],{hp:0,repairAt:410});
  step(s,55);
  assert.equal((op(s).ranged as Rotary).mode,'spin');
  const shots=s.drainEvents().filter(a=>a.type==='shot'&&a.weapon==='squall');
  assert.ok(shots.length>10&&shots.every(a=>a.muzzles![0].barrel===1));
  station.brake=true;step(s);
  assert.equal(op(s).ranged,undefined);
  assert.ok(radiatorOpen(op(s),e.id,'squall'));
  step(s,station.stoppedUntil-op(s).tick);
  const g=op(s).ranged as Rotary;
  assert.equal(g.mode,'spin');
  assert.ok(g.fire>op(s).tick);
  assert.ok(!s.drainEvents().some(a=>a.type==='shot'&&a.weapon==='squall'));
});

test('batteries find a clear barrel even when the chassis cannot enter a narrow alley',()=>{
  for(const [wave,x,z] of [[6,-12,14],[24,-27,12],[24,27,-12],[24,-27.5,-10],[24,2.5,-2],[24,0,6.5],
    [45,-14,-10],[45,-12,-8]]){
    const {sim:s,driver}=practiceCampaign('assault',wave);
    assert.ok(s.walkable(x,z,CONFIG.player.radius));
    step(s);s.remainingToSpawn=0;driver.shield=90;
    Object.assign(driver.tank,{x,z});let hit=false;
    for(let i=0;i<1440&&!hit;i++){
      step(s);
      const e=s.enemies[0];
      if(e)assert.ok(s.walkable(e.x,e.z,radiusOf('squall',true,wave)));
      hit=s.drainEvents().some(a=>a.type==='shield'&&a.weapon==='squall');
    }
    assert.ok(hit,`no hit on wave ${wave} at ${x},${z}`);
  }
});

test('staying face to face with the second Squall is dangerous, moving across the first burst evades it',()=>{
  for(const rush of [true,false]){
    const {sim:s,driver}=practiceCampaign('assault',24);
    const p=driver.tank;
    for(let t=0;t<230&&p.hp>0;t++){
      const input=emptyInput(),e=s.enemies[0];
      if(e){
        const a=Math.atan2(e.x-p.x,e.z-p.z)+(rush?0:Math.PI/2);
        input.x=Math.sin(a);input.z=Math.cos(a);
        input.aim={x:e.x,z:e.z};input.fire=true;
      }
      s.updateAll(1/60,new Map([[-1,input]]));
    }
    if(rush)assert.ok(p.hp<70);else assert.ok(p.hp>=85);
  }
});

test('both rotary feeds retain their cadence in snapshots and the brass only lands after ejection',()=>{
  const {s}=setup(0,12,2);step(s);
  const g=op(s).ranged as Rotary;
  const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
  const ctx={state:'running',currentTime:0};
  const played:{name:string;time:number;pan:number}[]=[];
  Object.assign(audio,{ctx,tone:()=>{},weaponReport:(name:string,_level:number,pan:number,_pitch:number,delay=0)=>
    played.push({name,time:ctx.currentTime+delay,pan})});
  step(s,g.fire+23-op(s).tick-1);s.drainEvents();
  for(let packet=0;packet<20;packet++){
    step(s,3);
    ctx.currentTime=packet/20;
    audio.handle(s.drainEvents(),s);
  }
  const shots=played.filter(p=>p.name.startsWith('rotor')),brass=played.filter(p=>p.name==='brass');
  assert.equal(shots.length,60);
  assert.equal(shots.filter(p=>p.name==='rotorLeft').length,30);
  assert.ok(shots.every((p,i)=>Math.abs(p.time-i/60)<1e-6));
  assert.ok(Math.abs(shots[0].pan-shots[1].pan)>.3);
  assert.ok(brass.length>=6&&brass.length<=11);
  assert.ok(brass.every(b=>shots.some(r=>Math.abs(b.time-r.time-ROTOR.caseDrop)<1e-6)));
  audio.reset();
  step(s,3);const events=s.drainEvents();
  played.length=0;
  audio.setOptions({...audio.options,muted:true,musicMuted:false});
  audio.handle(events,s);assert.equal(played.length,0);
  audio.setOptions({...audio.options,muted:false});
  audio.handle(events,s);assert.ok(played.some(p=>p.name==='brass'));
});

test('wood, steel, shields and local hull hits have distinct sounds even under sustained fire',()=>{
  const {s,e}=setup();
  const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true}),played:string[]=[];
  Object.assign(audio,{ctx:{state:'running',currentTime:0},weaponReport:(name:string)=>played.push(name)});
  const hit={type:'hit' as const,x:0,z:0,weapon:'squall'};
  audio.handle([{...hit,tick:0,surface:'crate'},{...hit,tick:2,surface:'cover'},
    {...hit,type:'shield',tick:4,weapon:'wall',source:e.id},
    {...hit,tick:4,target:0,damage:5},{...hit,tick:5,target:0,damage:5}],s);
  assert.deepEqual(played,['timber','steel','deflect','plate']);
});

test('rotary samples have a sharp onset and fade out, with a separate casing bounce',()=>{
  const rate=24000;
  const buffers=squallReports({createBuffer(_channels:number,n:number){
    const data=new Float32Array(n);
    return {getChannelData:()=>data};
  }} as unknown as BaseAudioContext,rate);
  for(const buffer of Object.values(buffers)){
    const data=buffer.getChannelData(0);
    assert.ok(data.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
    assert.ok(data.slice(0,rate*.01).some(x=>Math.abs(x)>.4));
    assert.equal(Math.abs(data.at(-1)!),0);
  }
  assert.notDeepEqual(buffers.rotorLeft.getChannelData(0),buffers.rotorRight.getChannelData(0));
  const brass=buffers.brass.getChannelData(0);
  assert.ok(brass.slice(.23*rate,.27*rate).some(x=>Math.abs(x)>.18));
});
