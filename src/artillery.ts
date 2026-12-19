import { HURRICANE } from './hurricane-shape';
import type { Hazard, Point, Tank } from './simulation';
import { ARTILLERY_GUN, GUN, MORTAR_GUN } from './weapons';

export type ArtilleryKind = 'shell' | 'rocket';
export type ArtilleryOrigin = Point & { y: number };
export interface ArtilleryFlight { from: ArtilleryOrigin; duration: number; style: ArtilleryKind; intercepted?:number; payload?:'cluster'|'bomblet'|'fuel'; }
export interface ArtilleryStrike {
  style: ArtilleryKind; radius: number; duration: number; damage: number;
  line?: { angle:number; length:number }; blockedByCover?: boolean; linger?: number;
}

type Route=Pick<Hazard,'kind'|'x'|'z'|'angle'|'length'>;
export const flightCount=(h:Pick<Hazard,'kind'|'length'>)=>h.kind==='circle'?1:h.length>=32?4:h.length>=16?3:2;

// Each rocket owns a fixed part of the warning strip. Preserve its index
// even if a wall intercepts a neighbour earlier in the flight.
export function artilleryImpacts(hazard:Route&Pick<Hazard,'artillery'>){
  const targets=flightTargets(hazard),mask=hazard.artillery?.intercepted;
  return mask?targets.filter((_,i)=>!(mask&(1<<i))):targets;
}
export function flightTargets(hazard:Route):Point[] {
  if(hazard.kind==='circle')return [{x:hazard.x,z:hazard.z}];
  const count=flightCount(hazard);
  return Array.from({length:count},(_,i)=>{
    const along=(i+.5)*hazard.length/count;
    return {x:hazard.x+Math.sin(hazard.angle)*along,z:hazard.z+Math.cos(hazard.angle)*along};
  });
}

export function artilleryPosition(flight: ArtilleryFlight, target: Point, fraction: number): ArtilleryOrigin {
  const t=Math.max(0,Math.min(1,fraction)),{from,style}=flight;
  const distance=Math.hypot(target.x-from.x,target.z-from.z);
  const along=style==='rocket'?t*(.55+.45*t):t;
  const apex=style==='rocket'?Math.min(10,3.8+distance*.18):Math.min(10,4.6+distance*.24);
  const rise=flight.payload==='cluster'?HURRICANE.splitHeight*t:0;
  const arc=flight.payload==='bomblet'?1.1:apex;
  return {x:from.x+(target.x-from.x)*along,z:from.z+(target.z-from.z)*along,y:from.y*(1-t)+4*t*(1-t)*arc+rise};
}

type Pose=Pick<Tank,'x'|'z'|'angle'>;
function elevatedTip(t:Pose,gun:typeof MORTAR_GUN|typeof ARTILLERY_GUN,recoil:number):ArtilleryOrigin {
  const c=Math.cos(gun.pitch),s=Math.sin(gun.pitch);
  const tip=GUN.normalTip*gun.length,barrelY=GUN.y*gun.thickness;
  const forward=tip*c+barrelY*s-recoil;
  return {x:t.x+Math.sin(t.angle)*forward,z:t.z+Math.cos(t.angle)*forward,y:GUN.rootY+GUN.turretY+barrelY*c-tip*s};
}
export const mortarMuzzle=(enemy:Pose)=>elevatedTip(enemy,MORTAR_GUN,0);
export const playerMuzzle=(t:Pose)=>elevatedTip(t,ARTILLERY_GUN,ARTILLERY_GUN.recoil);
export const shellDamage=(base:number,solo:boolean)=>base*(solo?3.15:2.7);
export const shellCooldown=(base:number,rapid:boolean)=>Math.max(.78,base*4/(rapid?1.5:1));
export const PRECISION={radius:.9,multiplier:1.5} as const;
export const playerFlightTime=(pvp:boolean,distance=17)=>pvp ? .75 : .12+.02*Math.min(17,Math.max(3,distance));
