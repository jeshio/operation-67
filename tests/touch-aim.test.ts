import test from 'node:test';
import assert from 'node:assert/strict';
import { ChaseControls } from '../src/chase-controls';
import { Simulation } from '../src/simulation';
import { SectorSimulation } from '../src/sector-simulation';
import { GameStorage } from '../src/storage';

const close=(a:number,b:number,tolerance=1e-8)=>assert(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const heading=({x,z}:{x:number;z:number})=>Math.atan2(x,z);
const settings={assist:true,sensitivity:100};
function field(){
  const sim=new Simulation();
  sim.start(false);
  sim.obstacles=[];
  Object.assign(sim.player,{x:0,z:0,angle:0});
  sim.enemies=[sim.createEnemy('shooter',{x:0,z:8})];
  return sim;
}

// Short side 360 px, so each pixel corresponds to half a degree at 100%.
function gain(sim:Simulation,dx=1,options=settings){
  const controls=new ChaseControls();
  controls.beginTouch(1,140,100,360);
  controls.moveTouch(1,140+dx,100);
  const {aim}=controls.readTouch(sim.player,{x:0,y:0},{sim,dt:1/60,settings:options});
  return -heading(aim)*360/(Math.PI*dx);
}

test('fine swipes slow symmetrically, fall off toward the hull edge and leave fast turns alone',()=>{
  const sim=field();
  const centre=gain(sim);
  assert(centre>=.7&&centre<.71);
  close(gain(sim,-1),centre);
  sim.enemies[0].x=.5;
  const edge=gain(sim);
  assert(edge>centre&&edge<1);
  sim.enemies[0].x=2;
  close(gain(sim),1);
  sim.enemies[0].x=0;
  sim.enemies.push(sim.createEnemy('light',{x:0,z:8}));
  close(gain(sim),centre);
  close(gain(sim,10),1);
  close(gain(sim,1,{assist:false,sensitivity:150}),1.5);
  close(gain(sim,-1,{assist:false,sensitivity:50}),.5);
});

test('cover, hidden or inactive opponents, teammates and enemies behind the gun never slow a swipe',()=>{
  const sim=field(),target=sim.enemies[0];
  sim.obstacles=[{id:99,kind:'cover',x:0,z:4,w:2,d:1,hp:50}];
  close(gain(sim),1);
  sim.obstacles=[];
  target.z=-3;close(gain(sim),1);
  target.z=30;close(gain(sim),1);
  target.z=8;target.netInactive=true;close(gain(sim),1);
  target.netInactive=false;
  Object.assign(target,{shade:{vanish:1}});close(gain(sim),1);
  delete target.shade;target.hp=0;close(gain(sim),1);
  sim.allies=[{...sim.player,id:-2,z:4}];close(gain(sim),1);
  const squad=new SectorSimulation(67);
  const party=[-1,-2,-3,-4].map(id=>squad.addMember(id,'Игрок',0));
  squad.start(false,undefined,{map:0,blue:[-1,-2]});
  squad.allies=party.map(m=>m.tank);
  const [me,ally,enemy,other]=squad.allies;
  squad.player=me;squad.localId=me.id;
  squad.obstacles=[];squad.enemies=[];
  Object.assign(me,{x:0,z:0,angle:0});
  Object.assign(ally,{x:0,z:5});
  Object.assign(enemy,{x:4,z:5});
  Object.assign(other,{x:-4,z:5});
  close(gain(squad),1);
  enemy.x=0;assert(gain(squad)<.75);
});

test('the finger owns every turn across ±π, even when the enemy moves and the left stick is held',()=>{
  const sim=field(),controls=new ChaseControls();
  sim.player.angle=-Math.PI+.001;
  sim.enemies[0].z=-8;
  const read=()=>controls.readTouch(sim.player,{x:0,y:-1},{sim,dt:1/60,settings});
  controls.beginTouch(7,120,100,360);
  const tap=read();
  assert(tap.firePressed&&tap.fire);
  close(heading(tap.aim),sim.player.angle);
  controls.moveTouch(7,121,100);
  const turn=read(),yaw=heading(turn.aim);
  close(heading(turn),yaw);
  close(yaw,Math.PI+.001-.7*Math.PI/360,.0001);
  sim.enemies[0].x=1.5;
  for(let i=0;i<30;i++)assert.deepEqual(read(),turn);
  controls.moveTouch(7,121,70);
  const vertical=read();
  close(heading(vertical.aim),yaw);
  assert(Math.hypot(vertical.aim.x,vertical.aim.z)>12);
  controls.endTouch(7,false);
  const release=read();
  close(heading(release.aim),yaw);
  assert(!release.fire&&!release.firePressed);
});

test('slow tracking is consistent across frame rates, even when touch events are coalesced',()=>{
  const sim=field();
  sim.player.angle=.12;
  const sweep=(hz:number)=>{
    const controls=new ChaseControls();
    controls.beginTouch(1,0,0,360);
    let yaw=0;
    for(let i=1;i<=hz;i++){
      controls.moveTouch(1,30*i/hz,0);
      yaw=heading(controls.readTouch(sim.player,{x:0,y:0},{sim,dt:1/hz,settings}).aim);
    }
    return yaw;
  };
  const yaw=sweep(60);
  for(const hz of [30,90,120,144])close(sweep(hz),yaw,.001);
});

test('touch aim preferences survive a reload, stay out of cloud progress and reject invalid values',()=>{
  let value='{"muted":true}';
  const store={getItem:()=>value,setItem:(_key:string,next:string)=>{value=next;}};
  const device=new GameStorage(store);
  assert.deepEqual(device.touchAim,settings);
  device.touchAim.assist=false;
  device.touchAim.sensitivity=125;
  device.save();
  const restored=new GameStorage(store);
  assert.deepEqual(restored.touchAim,{assist:false,sensitivity:125});
  assert(restored.muted);
  assert(!('touchAim' in restored.progress()));
  for(const sensitivity of [0,-5,98,500,'125',null]){
    value=JSON.stringify({touchAim:{assist:'false',sensitivity}});
    assert.deepEqual(new GameStorage(store).touchAim,settings);
  }
});
