import type { Point, Simulation, Tank, Enemy } from './simulation';
import type { CoopSimulation, Member } from './coop';
import { CONFIG } from './config';
import { echoWaiting, isHidden } from './eclipse';
import { markedUntil } from './squad-support';

export interface Dodge{ready:number;double:boolean;spare:boolean;count:number;streak:number;last:number}
export const echoes=[[-2,-.45],[2,-.45],[0,-2.2]] as const;
export function echoPosition(origin:Point,angle:number,[side,forward]:typeof echoes[number]){
  return {x:origin.x+Math.cos(angle)*side+Math.sin(angle)*forward,
    z:origin.z-Math.sin(angle)*side+Math.cos(angle)*forward};
}

export type Swap=Point&{at:number};
export type Ghost=Point&{angle:number;bodyAngle:number;hidden:boolean};
export type Wing={heading:number;start:number;units:Ghost[]};
export const SWAP={range:17,min:1.5,delay:.24,offset:1.65} as const;
export function swapWindow(t:Tank,now:number){
  const f=t.kit?.field;
  // When a talent or the ultimate restores the skill, a fresh placement takes precedence.
  return t.role==='scout'&&!!f&&!f.swap&&now<f.until&&now<t.kit!.next;
}

// The client can request a second tap, never supply a destination. Check the same
// landing pad on the host and on the HUD. A decoy often has an enemy on top of it.
export function landing(s:Simulation,t:Tank):Point|string{
  const f=t.kit!.field!,radius=CONFIG.player.radius;
  const dist=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.z-q.z);
  if(dist(t,f)<SWAP.min)return 'Отъедь';
  if(dist(t,f)>SWAP.range)return 'Далеко';
  if(!s.walkable(f.x,f.z,radius))return 'Преграда';
  const free=(p:Point)=>s.walkable(p.x,p.z,radius)&&
    !s.enemies.some(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&dist(e,p)<radius+CONFIG.enemy[e.kind].radius)&&
    !(s.allies??s.targetPlayers()).some(q=>q.id!==t.id&&q.hp>0&&dist(q,p)<radius*2);
  if(free(f))return {x:f.x,z:f.z};
  const a=Math.atan2(t.x-f.x,t.z-f.z);
  for(let i=0;i<12;i++){
    const angle=a+Math.PI/6*(i%2?(i+1)/2:-i/2);
    const p={x:f.x+SWAP.offset*Math.sin(angle),z:f.z+SWAP.offset*Math.cos(angle)};
    if(dist(t,p)>=SWAP.min&&dist(t,p)<=SWAP.range&&free(p)&&s.canDrive(f,p,radius))return p;
  }
  return 'Занято';
}

export function swapCopy(s:CoopSimulation,m:Member){
  const t=m.tank,k=t.kit!,f=k.field!;
  if(s.elapsed-k.last<SWAP.delay)return;
  const p=landing(s,t);
  if(typeof p==='string')return;
  f.swap={...p,at:s.elapsed};
  f.x=t.x;f.z=t.z;
  k.lastAim={x:f.x,z:f.z};
  for(const bond of k.bonds??[])if(bond.index===2||bond.index===4){bond.x=f.x;bond.z=f.z;}
  t.x=p.x;t.z=p.z;
  m.dashTime=0;delete t.knockback;
  // The fire team unfolds at the new location on its next tick.
  delete k.wing;
  s.emit('scenery',t,undefined,'event',{actorId:t.id,weapon:'swap',impacts:[k.lastAim]});
}

// Keep the launch heading while the driver turns the turret. The two flankers
// sweep forward at different times. A third unit covers the rear and aims with
// the driver. Neither moving the cursor nor a blocked lane teleports a shot.
export function advanceWing(s:Simulation,dt:number,aim:Point,crew:Member){
  const t=s.player,k=t.kit!;
  const wing=k.wing??={heading:t.angle,start:s.elapsed,units:echoes.map(offset=>({
    ...echoPosition(t,t.angle,offset),angle:t.angle,bodyAngle:t.bodyAngle,hidden:false,
  }))};
  const age=s.elapsed-wing.start;
  const candidates=s.enemies.filter(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&
    Math.hypot(e.x-t.x,e.z-t.z)<18&&s.lineOfSight(t,e));
  const spread=Math.min(1,age*2.5),c=Math.cos(wing.heading),sn=Math.sin(wing.heading);
  let firstTarget:number|undefined;
  for(const [i,g] of wing.units.entries()){
    const side=i===0?-1:1;
    const x=i===2?Math.sin(age*1.85)*1.9:side*(2+spread*(1.8+.72*Math.sin(age*2.3+i)));
    const z=i===2?-2.2-spread*.9:-.45+spread*(1.7+side*2.05*Math.sin(age*2.1+.6));
    const dx=t.x+c*x+sn*z-g.x,dz=t.z-sn*x+c*z-g.z;
    const step=Math.min(1,dt*19/Math.max(.001,Math.hypot(dx,dz)));
    const move={x:g.x+dx*step,z:g.z+dz*step};
    if(s.walkable(move.x,move.z,.42)&&s.canDrive(g,move,.42)){
      g.x=move.x;g.z=move.z;
      if(Math.hypot(dx,dz)>.05)g.bodyAngle=Math.atan2(dx,dz);
    }
    g.hidden=!s.walkable(g.x,g.z,.42)||!s.lineOfSight(t,g,.05)||Math.hypot(t.x-g.x,t.z-g.z)>6;
    if(g.hidden){
      // Re-form on this side of cover. Never fire while rematerialising.
      g.x=t.x;g.z=t.z;
      continue;
    }
    let target:Enemy|undefined,best=Infinity;
    if(i!==2)for(const e of candidates){
      const d=Math.hypot(e.x-g.x,e.z-g.z);
      if(d<1.6||!s.lineOfSight(g,e))continue;
      const score=d+(firstTarget===e.id?24:0)-(markedUntil(crew,e.id)>s.elapsed?18:0);
      if(score<best){best=score;target=e;}
    }
    if(i===0)firstTarget=target?.id;
    const goal=target??aim;
    g.angle=Math.atan2(goal.x-g.x,goal.z-g.z);
  }
  return wing.units;
}
