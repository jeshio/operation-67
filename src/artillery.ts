import type { Hazard, Point, Tank } from './simulation';
import { GUN, MORTAR_GUN } from './weapons';

export type ArtilleryKind = 'shell' | 'rocket';
export type ArtilleryOrigin = Point & { y: number };
export interface ArtilleryFlight { from: ArtilleryOrigin; duration: number; style: ArtilleryKind; }
export interface ArtilleryStrike {
  style: ArtilleryKind; radius: number; duration: number; damage: number;
  line?: { angle:number; length:number }; blockedByCover?: boolean; linger?: number;
}

export function artilleryImpacts(hazard: Pick<Hazard,'kind'|'x'|'z'|'angle'|'length'>): Point[] {
  if(hazard.kind==='circle')return [{x:hazard.x,z:hazard.z}];
  const count=hazard.length>=32?4:hazard.length>=16?3:2;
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
  return {x:from.x+(target.x-from.x)*along,z:from.z+(target.z-from.z)*along,y:from.y*(1-t)+4*t*(1-t)*apex};
}

export function mortarMuzzle(enemy: Pick<Tank,'x'|'z'|'angle'>): ArtilleryOrigin {
  const c=Math.cos(MORTAR_GUN.pitch),s=Math.sin(MORTAR_GUN.pitch);
  const tip=GUN.normalTip*MORTAR_GUN.length,barrelY=GUN.y*MORTAR_GUN.thickness;
  const forward=tip*c+barrelY*s;
  return {x:enemy.x+Math.sin(enemy.angle)*forward,z:enemy.z+Math.cos(enemy.angle)*forward,y:GUN.rootY+GUN.turretY+barrelY*c-tip*s};
}
