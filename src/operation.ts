import { rotarySpec, runaway } from './squall-shape';
import { advanceSquall, huntSquall } from './squall';
import { advanceVise, huntVise, repairVise, turnScreen } from './vise';
import { isStroke, viseSpec, vise, type Vise } from './vise-shape';
import { mine, type Mine } from './mine-shape';
import { polar, type Polar } from './polar-shape';
import { works, type Works } from './works-shape';
import { advanceFactory, startFactory } from './factory';
import type { Production } from './factory-shape';
import { advanceRanged, approachRanged } from './ranged';
import type { Ranged } from './ranged-shape';
import { startBorer, advanceBorer } from './borer';
import { advanceMill, huntMill } from './sawmill';
import { breakerDeath, RAM, sawSpec, type Melee } from './melee-shape';
import { mission } from './campaign';
import { ENEMY_META } from './config';
import { NET } from './net/config';
import type { Enemy, Simulation } from './simulation';
import { advanceCore, startCore } from './citadel';
import { fortress, type Fortress, type Strike } from './citadel-shape';
import { BASE, type Base, type Mechanism } from './launch-shape';

export type Phase=1|2|3;
export interface Operation {
  vise?:Vise;
  wreck?:{id:number;start:number;x:number;z:number;angle:number};
  variant:number; tick:number; phase:Phase; pending?:Phase; changingUntil?:number;
  mine?:Mine; polar?:Polar; works?:Works; production?:Production; ranged?:Ranged; melee?:Melee; attack?:Strike; next:number; escortsAt:number; firstDone:boolean;
  base?:Base; fort?:Fortress; objects:Mechanism[]; issued:boolean; settled:boolean;
}
export const ticks=(seconds:number)=>Math.round(seconds*NET.tickRate);
export const wreckActive=(op?:Operation)=>!!op?.wreck&&op.tick-op.wreck.start<ticks(breakerDeath.clear);
export function operation(wave:number,previous?:Works):Operation{
  const row=mission(wave);
  return {...(row.arena===7?{mine:mine()}:{}),...(row.arena===4?{polar:polar(wave)}:{}),...(row.arena===3?{works:works(wave,previous)}:{}),variant:row.variant,tick:0,phase:1,next:0,escortsAt:ticks(row.escort.opening),
    ...(row.boss==='barrier'?{vise:vise(row.variant)}:{}),
    ...(wave===67?{fort:fortress()}:{}),
    ...(row.boss==='factory'?{production:{built:[],stopped:0,returned:0,closed:0,batches:0}}:{}),
    firstDone:false,objects:[],issued:false,settled:false};
}
export const sabotageTimeout=BASE.limit;
export function sabotageComplete(op:Operation){
  return !!op.base?.closed;
}
export function stage(op:Operation){
  const a=op.attack;
  if(!a)return op.changingUntil?'transition':'idle';
  return op.tick<a.lock?'aim':op.tick<a.fire?'locked':op.tick<a.end?'impact':'recover';
}
export function cancelAttack(op:Operation){
  if(op.production)delete op.production.cycle;
  if(op.vise)delete op.vise.chase;
  delete op.ranged;delete op.melee;delete op.attack;delete op.pending;delete op.changingUntil;
  op.firstDone=true;
}
function phaseFor(e:Enemy):Phase{
  return e.kind==='citadel'?(e.hp*3<=e.maxHp?3:e.hp*3<=2*e.maxHp?2:1):e.hp*2<=e.maxHp?2:1;
}
export function transitionTicks(kind:Enemy['kind']){
  return ticks(kind==='citadel'?1.6:ENEMY_META[kind].tier==='mini'?.8:1.2);
}
export function advancePrincipal(s:Simulation,e:Enemy,op:Operation,dt:number){
  if(op.vise)repairVise(s,e,op);
  const mill=e.kind==='saw'?sawSpec(op.variant):undefined;
  const threshold=op.vise?viseSpec(op.variant).phase:e.kind==='drill'&&op.variant===1?RAM.phase:
    e.kind==='squall'?rotarySpec(op.variant).phase:mill?.phase;
  const now=op.tick,desired=threshold&&e.hp<=threshold*e.maxHp?2:phaseFor(e);
  if(op.fort)delete e.knockback;
  if(e.kind==='saw'&&op.works&&op.works.jamUntil>now){
    e.state='recover';e.stateTime=(op.works.jamUntil-now)/60;return;
  }
  if(e.kind==='saw'&&op.works?.jamUntil===now)e.state='move';
  if(desired>op.phase)op.pending=desired;
  // Interrupt normal aim or fire at critical health. Let a radiator window
  // that has already opened run its full course.
  const burst=op.ranged;
  if(burst?.kind==='squall'&&burst.source===e.id&&burst.mode!=='spin'&&now<burst.end&&runaway(e.hp,e.maxHp)){
    delete op.ranged;
    e.state='move';e.stateTime=0;
  }
  e.pathTimer-=dt;
  e.recoil=Math.max(0,e.recoil-7*dt);
  if(op.production?.cycle){
    if(op.production.cycle.source!==e.id)return;
    advanceFactory(s,e,op,op.production);
    if(op.production.cycle||!op.pending)return;
  }
  if(op.ranged){
    if(op.ranged.source!==e.id)return;
    if(isStroke(op.ranged))advanceVise(s,e,op,op.ranged,dt);
    else if('mode' in op.ranged)advanceSquall(s,e,op,op.ranged,dt);
    else advanceRanged(s,e,op,op.ranged);
    if(op.ranged||!op.pending)return;
  }
  if(op.melee){
    if(op.melee.source!==e.id)return;
    if(op.melee.kind==='saw')advanceMill(s,e,op,op.melee);
    else advanceBorer(s,e,op,op.melee);
    // Recovery and a pending phase must hand over on the same tick, even
    // when a checkpoint lands exactly at the end of the opening.
    if(op.melee||!op.pending)return;
  }
  if(op.attack){
    advanceCore(s,e,op,op.attack);
    if(op.attack||!op.pending)return;
  }
  if(op.fort&&now<op.next)return;
  if(op.pending){
    if(op.vise)delete op.vise.chase;
    if(!op.changingUntil){
      op.changingUntil=now+(mill?.transition??transitionTicks(e.kind));
      op.escortsAt=op.changingUntil+ticks(1.5);
      s.emit('phase',e,undefined,'enemy',{tier:ENEMY_META[e.kind].tier,weapon:e.kind});
    }
    if(now<op.changingUntil){
      if(e.kind==='barrier'&&op.variant===1)turnScreen(s,e);
      return;
    }
    op.phase=op.pending;delete op.pending;delete op.changingUntil;
    e.enraged=true;op.next=now;
  }
  if(e.kind==='factory')return startFactory(s,e,op,dt);
  if(e.kind==='squall')return huntSquall(s,e,op,dt);
  if(e.kind==='barrier'&&op.vise)return huntVise(s,e,op,dt);
  if(e.kind==='hail')return approachRanged(s,e,op,dt);
  if(mill)return huntMill(s,e,op,dt);
  if(e.excavator)return startBorer(s,e,op,dt);
  if(e.kind==='citadel'&&op.fort)startCore(s,e,op);
}
