import { ENEMY_META } from './config';
import type { Enemy, Point, Simulation } from './simulation';

export function evolution(wave:number,e:Enemy){
  if(e.kind==='citadel')return e.hp<=e.maxHp/3?3:e.hp<=e.maxHp*2/3?2:1;
  const period=ENEMY_META[e.kind].tier==='mini'?9:15;
  return Math.min(3,1+Math.floor((wave-1)/period));
}

const patternNames={drill:'Разлом',saw:'Клещи',hail:'Ковёр',factory:'Орбита',squall:'Веер',barrier:'Рубеж'};
export function patternName(wave:number,e:Enemy){
  const rank=evolution(wave,e);
  if(e.kind==='citadel')return ['Крест','Рой','Сверхновая'][rank-1];
  return rank>1?patternNames[e.kind as keyof typeof patternNames]:undefined;
}

/** All damaging fields use the same timed warnings, collision and hit tracking as artillery. */
export function windup(sim:Simulation,e:Enemy,damage:number){
  const rank=evolution(sim.wave,e);
  const mark=(p:Point,r:number,seconds:number)=>sim.addHazard(e,p,r,seconds,damage*.65);
  const beam=(p:Point,angle:number,delay:number)=>{
    const from={x:p.x-30*Math.sin(angle),z:p.z-30*Math.cos(angle)};
    sim.addHazard(e,from,.55,delay,damage*.72,'line',angle,60);
  };
  // A single, telegraphed interception ahead of the driver, with room to turn.
  if(sim.expedition&&rank>=2&&e.attack%2===1&&ENEMY_META[e.kind].tier==='boss'){
    const driver=sim.targetPlayers().find(t=>t.id===e.targetId);
    if(driver){
      const p={x:driver.x+Math.sin(driver.bodyAngle)*5.4,z:driver.z+Math.cos(driver.bodyAngle)*5.4};
      if(sim.walkable(p.x,p.z,1.3)&&sim.canDrive(driver,p,.64))mark(p,2,1.65);
    }
  }
  if(e.kind==='citadel'){
    const axis=e.attack%2?0:Math.PI/4;
    e.stateTime=1.35;
    if(rank===1||e.attack%2===0){
      beam(e.target,axis,1.3);
      beam(e.target,axis+Math.PI/2,1.3);
    }else{
      const positions:Point[]=[];
      for(const tank of sim.targetPlayers()){
        if(positions.every(p=>Math.hypot(p.x-tank.x,p.z-tank.z)>3)){
          positions.push(tank);mark(tank,2.4,1.35);
        }
      }
    }
    if(rank===3)mark(e,4.2,1.65);
    return;
  }
  if(rank<2||e.attack%2===0)return;
  switch(e.kind){
    case 'drill': case 'saw': {
      const gap=e.kind==='drill'?3.8:2.9;
      for(const s of [-1,1])mark({x:e.target.x+s*gap*Math.cos(e.angle),z:e.target.z-s*gap*Math.sin(e.angle)},1.55,1.6);
      if(rank===3)mark(e.target,1.65,2.2);
      break;
    }
    case 'hail':
      beam(e.target,Math.PI/2,1.75);
      if(rank===3)beam(e.target,Math.PI/4,2.35);
      break;
    case 'barrier':
      beam(e.target,e.angle+Math.PI/2,1.4);
      if(rank===3)mark(e,3,1.85);
      break;
    case 'factory':
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2+e.angle;
        mark({x:e.x+5*Math.sin(a),z:e.z+5*Math.cos(a)},rank===3?2.3:1.75,1.55);
      }
      break;
    case 'squall':
      for(const s of [-1,1])sim.addHazard(e,e,.45,1.25,damage,'line',e.angle+s*.52,18);
      if(rank===3)mark(e.target,1.8,1.8);
  }
}
export function citadelVolley(sim:Simulation,e:Enemy,damage:number){
  const phase=evolution(sim.wave,e);
  const count=phase===3?14:8;
  for(let i=0;i<count;i++)sim.shoot(e,'enemy',damage,false,e.kind,e.angle+.2+i*2*Math.PI/count);
  if(phase>=2&&e.attack%2===1){
    sim.queueEnemy('flanker');
    if(phase===3)sim.queueEnemy('shooter');
  }
  e.state='recover';e.stateTime=1.65;
}
