import type { Point, Tank } from './simulation';
import { GUN, type Muzzle } from './weapons';

export const RACE_BOSSES = {
  railShield: {
    width: 3.55, length: 3.92, height: 2.65,
    guns: [{ x:0, z:.38, y:1.88, length:1.83, facing:0, arc:2.55 }],
  },
  railWrecker: {
    width: 3.54, length: 4.22, height: 3.1,
    guns: [{ x:0, z:.72, y:1.69, length:1.58, facing:0, arc:2.55 }],
    mortar: { x:0, z:-.47, y:1.79, tip:1, pitch:.65 },
  },
  railSwitcher: {
    width: 3.75, length: 4.25, height: 3.3,
    guns: [
      { x:-.86, z:.35, y:1.8, length:1.64, facing:-.72, arc:1.45 },
      { x:.86, z:.35, y:1.8, length:1.64, facing:.72, arc:1.45 },
    ],
  },
  railTitan: {
    width: 5.38, length: 7.24, height: 3.82,
    guns: [
      { x:0, z:1.38, y:2.67, length:2.48, facing:0, arc:1.08 },
      { x:-1.64, z:-.7, y:2.15, length:1.76, facing:-1.93, arc:1.13 },
      { x:1.64, z:-.7, y:2.15, length:1.76, facing:1.93, arc:1.13 },
    ],
    rack: { x:0, z:-2.75, y:2.95, tip:1.23, pitch:.62 },
  },
} as const;

export type RaceBossKind = keyof typeof RACE_BOSSES;
export const isRaceBossKind = (kind: unknown): kind is RaceBossKind => typeof kind==='string'&&Object.hasOwn(RACE_BOSSES,kind);

export const SHIELD_BURST = { shots:4, interval:.24 } as const;
export const TITAN_CHARGE = { warning: .92, speed: 16, maxDistance: 14, recover: 1.42 } as const;

export interface RaceBossGun { angle:number; readyAt:number; recoil:number; }
export interface RaceBossCombat {
  guns: RaceBossGun[];
  move: (Point & { until:number }) | null;
  moveAt: number;
  specialAt: number;
  chargeAt: number;
  charge: { angle:number; startsAt:number; endsAt:number; length:number; travelled:number; hit:number[] } | null;
  launcherAngle: number;
}

export const turnDistance = (from:number,to:number) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
export const bearing = (from:Point,to:Point) => Math.atan2(to.x-from.x,to.z-from.z);

export function bodyPoint(tank:Pick<Tank,'x'|'z'|'bodyAngle'>,x:number,z:number):Point {
  const c=Math.cos(tank.bodyAngle),s=Math.sin(tank.bodyAngle);
  return {x:tank.x+x*c+z*s,z:tank.z-x*s+z*c};
}

export function raceBossMuzzle(kind:RaceBossKind,tank:Tank,index:number,angle:number,recoil=0):Muzzle {
  const mount=RACE_BOSSES[kind].guns[index],pivot=bodyPoint(tank,mount.x,mount.z);
  const length=mount.length-.21*recoil;
  return {x:pivot.x+length*Math.sin(angle),z:pivot.z+length*Math.cos(angle),y:GUN.rootY+mount.y,barrel:index};
}

export function titanRocketMuzzle(boss:Tank,angle:number,slot:number):Muzzle {
  const rack=RACE_BOSSES.railTitan.rack,pivot=bodyPoint(boss,rack.x,rack.z);
  const forward=rack.tip*Math.cos(rack.pitch),rise=rack.tip*Math.sin(rack.pitch);
  const side=(slot-1.5)*.32;
  return {x:pivot.x+forward*Math.sin(angle)+side*Math.cos(angle),z:pivot.z+forward*Math.cos(angle)-side*Math.sin(angle),y:GUN.rootY+rack.y+rise,barrel:slot};
}

export function wreckerMortarMuzzle(boss:Tank,angle:number):Muzzle {
  const mount=RACE_BOSSES.railWrecker.mortar,pivot=bodyPoint(boss,mount.x,mount.z);
  const forward=mount.tip*Math.cos(mount.pitch);
  return {x:pivot.x+forward*Math.sin(angle),z:pivot.z+forward*Math.cos(angle),y:GUN.rootY+mount.y+mount.tip*Math.sin(mount.pitch),barrel:0};
}

export function makeRaceBossCombat(kind:RaceBossKind, angle:number, elapsed:number):RaceBossCombat {
  return {
    guns:RACE_BOSSES[kind].guns.map((gun,index)=>({angle:angle+gun.facing,readyAt:elapsed+.45+index*.32,recoil:0})),
    move:null,moveAt:elapsed+1.9,specialAt:elapsed+2.55,chargeAt:elapsed+5.25,charge:null,launcherAngle:angle,
  };
}
