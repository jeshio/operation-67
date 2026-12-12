import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GameAudio } from '../src/audio';
import { CoopSimulation } from '../src/coop';
import { COUNTDOWN, darkness, FIRST_DARK, infect, MIRRORS, nextBlackout } from '../src/eclipse';
import { EclipseDarkness } from '../src/eclipse-darkness';
import { EclipseHazards } from '../src/eclipse-hazards';
import { EclipseShots } from '../src/eclipse-shots';
import { BattleMusic } from '../src/music';
import { NET } from '../src/net/config';
import { practiceBattle } from '../src/qa-eclipse-scenario';
import { repairRadius, shieldRadius } from '../src/roles';

test('blackout cadence stays in range around the mirrors, preserves their dialogue and escalates after ten minutes',()=>{
  for(const draw of [0,.16,.34,.58,.75,.99999]){
    for(let start=FIRST_DARK;start<750;start++){
      const previous={at:start,duration:7,whisper:false};
      const next=nextBlackout(start+9,previous,()=>draw);
      const gap=next.at-previous.at;
      const early=start+9<MIRRORS;
      assert(gap>=(early?70:45)&&gap<=(early?100:70));
      assert(next.at+next.duration+1.65<MIRRORS-5||next.at>MIRRORS+COUNTDOWN+1);
      const min=next.at<600?5:7;
      assert(next.duration>=min&&next.duration<=min+2);
      assert.equal(next.whisper,draw<.34);
      const fresh=nextBlackout(start,undefined,()=>draw);
      assert(fresh.at>=start+5&&fresh.at<=start+28);
    }
  }
});

test('the shortcut gives all four roles a one-second warning, seven seconds in darkness and a clean recovery',()=>{
  for(const role of ['guardian','scout','engineer','assault'] as const){
    const {sim,run,offset,driver}=practiceBattle(role,'dark');
    assert.deepEqual(run.blackout,{at:offset+4,duration:7,whisper:true});
    const step=(seconds:number)=>{
      for(let i=0;i<Math.round(seconds*NET.tickRate);i++)sim.updateAll(1/NET.tickRate,new Map());
      assert.equal(sim.phase,'playing');
      return darkness(run);
    };
    assert(!step(3));assert(sim.enemies.length>=4);
    assert.deepEqual(step(1),{age:0,depth:0,remaining:8});
    assert.equal(step(.5)?.depth,.5);
    assert.equal(step(.5)?.depth,1);
    sim.pause();const clock=run.ticks;
    sim.updateAll(1/NET.tickRate,new Map());assert.equal(run.ticks,clock);sim.resume();
    driver.shield=10;
    assert.equal(step(7)?.remaining,0);
    const fading=step(.3)!;assert(fading.depth>0&&fading.depth<1);
    assert(!step(.4));
  }
});

test('scout marks and scans also light solo targets while retaining the solo heal and normal damage',()=>{
  const {sim,driver}=practiceBattle('scout','dark');
  sim.obstacles=[];const t=driver.tank;
  const target=sim.createEnemy('light',{x:t.x,z:t.z-6});
  const hidden=sim.createEnemy('light',{x:t.x+6,z:t.z});
  infect(sim,hidden,'phantom');hidden.shade!.vanish=1;
  sim.enemies=[target,hidden];
  t.hp-=25;
  sim.inPlayer(driver,()=>assert(sim.activatePower()));
  assert.equal(t.hp,t.maxHp-5);
  assert.deepEqual(driver.scan?.ids,[target.id]);
  const hp=target.hp;
  sim.hurtEnemy(target,10,t,'roma',driver.id,'light',true);
  assert.equal(target.hp,hp-10);assert.equal(driver.focusMark?.id,target.id);
});

test('light follows the watched turret, fades with recoil and respects power, scan expiry, hidden phantoms and inactive drivers',()=>{
  const sim=new CoopSimulation();
  const crew=(['guardian','engineer','scout','assault'] as const).map((role,i)=>{
    const m=sim.addMember(-i-1,role,i);sim.assignRole(m,role);return m;
  });
  sim.start(false);
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera();
  const view=new EclipseDarkness(scene,new THREE.Texture());
  const mask=scene.getObjectByName('eclipse-blindness') as THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  const u=mask.material.uniforms,eyes=scene.getObjectByName('eclipse-gaze') as THREE.InstancedMesh;
  const [g,e,s,a]=crew,friends=crew.map(m=>m.tank);
  g.tank.netPower=1;g.tank.talents=['canopy'];e.tank.talents=['field'];a.tank.recoil=1;
  const enemies=[0,1,2].map(i=>sim.createEnemy('light',{x:-14,z:i*5}));
  s.focusMark={id:enemies[1].id,until:3};
  infect(sim,enemies[2],'phantom');enemies[2].shade!.vanish=1;
  const views=new Map([...friends,...enemies].map(t=>{
    const root=new THREE.Group(),turret=new THREE.Group();
    root.position.set(t.x,0,t.z);turret.rotation.y=Math.PI/2;
    return [t.id,{root,turret}];
  }));
  const update=(time:number)=>view.update({age:2,remaining:5,depth:1},camera,a.tank,friends,enemies,views,crew,time,false);
  update(1);
  assert(mask.visible&&eyes.visible);assert.equal(eyes.count,1);
  assert.equal(u.beam.value.x,a.tank.x);assert.equal(u.beam.value.z,1);
  assert.equal(u.crew.value,4);
  assert(u.pools.value[0].z>=shieldRadius(g.tank));
  assert.equal(u.pools.value[1].z,repairRadius(e.tank));
  assert.equal(u.pools.value[1].w,2);
  assert(u.flashes.value[3].w>.7);assert.equal(u.tagged.value,1);
  a.tank.recoil=0;g.tank.netPower=0;
  update(1.3);assert(u.flashes.value[3].w>0);assert(u.pools.value[0].z<shieldRadius(g.tank));
  update(3);assert.equal(u.flashes.value[3].w,0);
  assert.equal(eyes.count,2);assert.equal(u.tagged.value,0);
  e.tank.netInactive=true;update(4);assert.equal(u.crew.value,3);
  view.reset();assert(!mask.visible&&!eyes.visible);
  assert.equal(scene.children.length,2);
  new EclipseHazards(scene);new EclipseShots(scene);
  for(const name of ['fronts','seals','fangs','shots']){
    assert(scene.getObjectByName('eclipse-'+name)!.renderOrder>eyes.renderOrder);
  }
});

test('audio crosses each cue once, drops the music without restarting it, and does not replay missed breaths',()=>{
  const {sim,run}=practiceBattle('guardian','dark');
  const at=run.blackout!.at;
  const breaths:boolean[]=[],levels:number[]=[];
  const audio=new GameAudio({muted:false,narratorMuted:true,musicMuted:false});
  const ctx={state:'running',currentTime:0} as AudioContext;
  const music=new BattleMusic(ctx,{gain:{setTargetAtTime:(v:number)=>levels.push(v)}} as unknown as GainNode);
  Object.assign(music,{requested:'eclipse',current:{track:'eclipse'}});
  Object.assign(audio,{ctx,music,buses:{},engine:{},nightTime:at-.1,breath:(inhale:boolean)=>breaths.push(inhale)});
  for(const t of [0,0,.4,1,2,7.99,8,8,8.35,9]){
    run.ticks=Math.round((at+t)*NET.tickRate);audio.update(sim);
  }
  assert.deepEqual(breaths,[true,false]);assert.equal(levels[0],0);assert(levels[1]>.1);
  assert.equal(music.playing,'eclipse');
  run.blackout!.at+=80;run.ticks=(at+85)*NET.tickRate;audio.update(sim);
  assert.equal(breaths.length,2);
});
