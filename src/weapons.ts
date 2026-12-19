import type { Hazard, Point, Tank } from './simulation';

/** Shared model dimensions. Root elevation is not affected by the companion's scale. */
export const GUN = { rootY: .04, turretY: .94, y: .15, normalTip: 1.765, powerTip: 1.725, spread: .7, muzzleDepth: .25, normalRecoil: .16, powerRecoil: .22, levScale: .78 } as const;
export const MORTAR_GUN = { pitch: -.65, thickness: 1.7, length: .75 } as const;
export const ARTILLERY_GUN = { pitch: -.62, thickness: 1.32, length: 1.12, recoil: .29 } as const;
export const SNIPER = { charge: .9, duration: .24, length: 30, radius: .32, tip: GUN.normalTip*1.8 } as const;
// Boss trials also stop at cover, but need a warning as wide as the danger zone.
export function isSniperLine(h:Hazard){
  return h.sniper===true&&h.kind==='line'&&h.blockedByCover&&!h.artillery;
}
export const BULLET_LIFETIME = 4;
export const HEAVY_SHELL = { speed:27, radius:.29, length:1.16, damageMultiplier:2, blastRadius:1.65, splashFraction:.25 } as const;

export function isHeavyShell({owner,weapon}: {owner?:string; weapon?:string}) {
  return owner==='enemy'&&(weapon==='railWrecker'||weapon==='railSwitcher'||weapon==='railTitan'||weapon==='citadel-shell');
}

export interface Muzzle extends Point { y: number; barrel: number; }
export function enemyMuzzle(t:Point,angle:number):Muzzle{
  return {x:t.x+Math.sin(angle)*1.25,z:t.z+Math.cos(angle)*1.25,y:.75,barrel:0};
}
export function muzzles(t: Pick<Tank, 'x'|'z'|'angle'|'recoil'>, power = false, scale = 1): Muzzle[] {
  const forward = ((power ? GUN.powerTip : GUN.normalTip) - t.recoil * (power ? GUN.powerRecoil : GUN.normalRecoil)) * scale;
  const sx = Math.sin(t.angle), sz = Math.cos(t.angle);
  return (power ? [-GUN.spread, GUN.spread] : [0]).map((side, barrel) => ({
    x: t.x + sx * forward + sz * side * scale,
    z: t.z + sz * forward - sx * side * scale,
    y: GUN.rootY + (GUN.turretY + GUN.y) * scale, barrel,
  }));
}
