import { foundry, MILL, type Foundry } from './foundry-shape';
import { runFoundry } from './foundry';
import { POLE, pole, type Pole } from './pole-shape';
import { poleTurn } from './pole';
import { HURRICANE, hurricane, type Hurricane } from './hurricane-shape';
import { hurricaneTurn } from './hurricane';
import { rotarySpec, runaway } from './squall-shape';
import { advanceSquall, huntSquall } from './squall';
import { advanceVise, huntVise, repairVise, turnScreen } from './vise';
import { isStroke, viseSpec, vise, type Vise } from './vise-shape';
import { mine, type Mine } from './mine-shape';
import { polar, type Polar } from './polar-shape';
import { works, type Works } from './works-shape';
import { arsenal, DOCK, type Arsenal } from './arsenal-shape';
import { runArsenal } from './arsenal';
import { advanceFactory, pressureGun, startFactory } from './factory';
import { boiler, FIREBOX, type Boiler, type Production } from './factory-shape';
import { advanceRanged, approachRanged } from './ranged';
import { RACK, type Thunder, type Ranged } from './ranged-shape';
import { startBorer, advanceBorer } from './borer';
import { advanceMill, huntMill } from './sawmill';
import { breakerDeath, RAM, sawSpec, type Melee } from './melee-shape';
import { mission } from './campaign';
import { ENEMY_META } from './config';
import { NET } from './net/config';
import type { Enemy, Simulation } from './simulation';
import { advanceCore, startCore } from './citadel';
import { advanceSiege } from './siege';
import type { Siege } from './siege-shape';
import { fortress, type Fortress, type Strike } from './citadel-shape';
import { BASE, type Base, type Mechanism } from './launch-shape';

export type Phase=1|2|3;
export interface Operation {
  bridges?:{damaged:number;broken?:number};
  siege?:Siege;
  boiler?:Boiler;
  foundry?:Foundry;
  arsenal?:Arsenal;
  thunder?:Thunder;
  pole?:Pole;
  hurricane?:Hurricane;
  vise?:Vise;
  wreck?:{id:number;start:number;x:number;z:number;angle:number};
  variant:number; tick:number; phase:Phase; pending?:Phase; changingUntil?:number;
  mine?:Mine; polar?:Polar; works?:Works; production?:Production; ranged?:Ranged; melee?:Melee; attack?:Strike; next:number; escortsAt:number; firstDone:boolean;
  base?:Base; fort?:Fortress; objects:Mechanism[]; issued:boolean; settled:boolean;
}
export const ticks=(seconds:number)=>Math.round(seconds*NET.tickRate);
export const wreckTiming=(op:Operation)=>op.boiler?FIREBOX:op.foundry?MILL:op.arsenal?DOCK:op.pole?POLE:op.hurricane?HURRICANE:op.thunder?RACK:breakerDeath;
export const wreckActive=(op?:Operation)=>!!op?.wreck&&op.tick-op.wreck.start<ticks(wreckTiming(op).clear);
export function operation(wave:number,previous?:Works):Operation{
  const row=mission(wave);
  return {...(row.arena===7?{mine:mine()}:{}),...(row.arena===4?{polar:polar(wave)}:{}),...(row.arena===3?{works:works(wave,previous)}:{}),variant:row.variant,tick:0,phase:1,next:0,escortsAt:ticks(row.escort.opening),
    ...(wave===15?{boiler:boiler()}:{}),
    ...(wave===40?{foundry:foundry()}:{}),
    ...(wave===30?{arsenal:arsenal()}:{}),
    ...(wave===50?{pole:pole()}:{}),
    ...(wave===25?{hurricane:hurricane()}:{}),
    ...(wave===10?{thunder:{guided:[],hits:[],vx:0,vz:0}}:{}),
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
  if(op.thunder){op.thunder.guided=[];delete op.thunder.locks;}
  if(op.pole){delete op.pole.order;delete op.pole.flare;delete op.pole.wall;op.pole.guided=[];op.pole.repairAt=0;op.pole.fixing=-1;}
  if(op.arsenal){delete op.arsenal.load;delete op.arsenal.last;op.arsenal.speed=0;op.arsenal.hits=[];}
  if(op.foundry){
    const a=op.foundry;
    a.zones=[];a.scrap=[];a.allies=[];a.grace=[];a.pull=0;a.speed=0;delete a.target;delete a.hatch;
  }
  if(op.boiler){delete op.boiler.volley;delete op.boiler.last;op.boiler.hot=0;}
  if(op.production)delete op.production.cycle;
  if(op.vise)delete op.vise.chase;
  delete op.ranged;delete op.melee;delete op.attack;delete op.pending;delete op.changingUntil;
  op.firstDone=true;
}
function phaseFor(e:Enemy):Phase{
  return e.kind==='citadel'?(e.hp*3<=e.maxHp?3:e.hp*3<=2*e.maxHp?2:1):e.hp*2<=e.maxHp?2:1;
}
export function transitionTicks(kind:Enemy['kind']){
  return ticks(kind==='citadel'?1.6:ENEMY_META[kind].tier==='mini' ? 0.8 : 1.2);
}
export function advancePrincipal(s:Simulation,e:Enemy,op:Operation,dt:number){
  if(op.siege&&e.kind==='citadel')return advanceSiege(s,e,op);
  if(op.foundry)return runFoundry(s,e,op);
  if(op.arsenal)return runArsenal(s,e,op);
  if(op.vise)repairVise(s,e,op);
  const mill=e.kind==='saw'?sawSpec(op.variant):undefined;
  const threshold=op.thunder ? 0.6 : op.hurricane ? 0.55 : op.vise?viseSpec(op.variant).phase:e.kind==='drill'&&op.variant===1?RAM.phase:
    e.kind==='squall'?rotarySpec(op.variant).phase:mill?.phase;
  const now=op.tick,desired=op.pole?(e.hp<=e.maxHp*.3?3:e.hp<=e.maxHp*.65?2:1):threshold&&e.hp<=threshold*e.maxHp?2:phaseFor(e);
  if(op.fort||op.pole)delete e.knockback;
  if(e.kind==='saw'&&op.works&&op.works.jamUntil>now){
    e.state='recover';e.stateTime=(op.works.jamUntil-now)/60;return;
  }
  if(e.kind==='saw'&&op.works?.jamUntil===now)e.state='move';
  if(desired>op.phase)op.pending=desired;
  // Interrupt normal aim or fire at critical health. Let a radiator window
  // that has already opened run its full course.
  const burst=op.ranged;
  if(op.hurricane&&e.hp<=e.maxHp*.2&&!(burst?.kind==='hail'&&burst.battery&&['panic','hunt','lastHunt'].includes(burst.battery.pattern))){
    // A large hit can skip the whole second phase during a normal reload.
    if(op.phase===1){
      if(!op.changingUntil)s.emit('phase',e,undefined,'enemy',{tier:'boss',weapon:e.kind});
      op.phase=2;e.enraged=true;op.hurricane.sequence=0;op.escortsAt=now+ticks(1.5);
      delete op.pending;delete op.changingUntil;
    }
    // Discard only the unsent orders. Rockets in flight keep their original landing marks.
    delete op.ranged;delete op.hurricane.motion;op.next=now;e.state='move';e.stateTime=0;
  }
  if(burst?.kind==='squall'&&burst.source===e.id&&burst.mode!=='spin'&&now<burst.end&&runaway(e.hp,e.maxHp)){
    delete op.ranged;
    e.state='move';e.stateTime=0;
  }
  e.pathTimer-=dt;
  e.recoil=Math.max(0,e.recoil-7*dt);
  if(op.boiler)pressureGun(s,e,op);
  if(op.production?.cycle){
    if(op.production.cycle.source!==e.id)return;
    advanceFactory(s,e,op,op.production);
    if(op.production.cycle||!op.pending)return;
  }
  if(op.pole&&desired===3&&op.phase<3&&op.ranged?.kind==='hail'){
    // Power down the moving weapons as the plates blow. Already launched
    // shells still land, and an accepted redirect must finish paying out.
    const g=op.ranged;
    if(!g.orbital||g.fire>now&&!g.orbital.returned||now>=g.end){
      for(const q of op.pole.guided)s.emit('scenery',q,undefined,'hail',{weapon:'intercept'});
      cancelAttack(op);op.pending=3;
    }
  }
  if(op.ranged){
    if(op.ranged.source!==e.id)return;
    if(op.pole)poleTurn(s,e,op);
    else if(op.hurricane)hurricaneTurn(s,e,op);
    else if(isStroke(op.ranged))advanceVise(s,e,op,op.ranged,dt);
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
    if(op.hurricane)op.hurricane.sequence=0;
    if(op.boiler)e.attack=0;
    op.phase=op.pending;delete op.pending;delete op.changingUntil;
    e.enraged=true;op.next=now;
  }
  if(e.kind==='factory')return startFactory(s,e,op,dt);
  if(e.kind==='squall')return huntSquall(s,e,op,dt);
  if(e.kind==='barrier'&&op.vise)return huntVise(s,e,op,dt);
  if(e.kind==='hail'&&op.pole)return poleTurn(s,e,op);
  if(e.kind==='hail'&&op.hurricane)return hurricaneTurn(s,e,op);
  if(e.kind==='hail')return approachRanged(s,e,op,dt);
  if(mill)return huntMill(s,e,op,dt);
  if(e.excavator)return startBorer(s,e,op,dt);
  if(e.kind==='citadel'&&op.fort)startCore(s,e,op);
}
