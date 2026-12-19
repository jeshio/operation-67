import type { Member } from './coop';
import { fortressRadius, shieldRadius } from './roles';

export const SUPPORT = {
  guard: .15, domeSlowPercent: 20, chargeDelay: 1,
  mark: .20, bossMark: .10, markSeconds: 3, scanLimit: 24, lureLimit: 8,
  reserve: 20, reserveSeconds: 8, rescueSpeed: 1.5,
} as const;

export interface SquadSupport {
  guardReadyAt?:number;
  focusMark?:{id:number;until:number};
  lure?:{ids:number[];until:number};
  scan?:{ids:number[];until:number};
  reserve?:{hp:number;until:number};
  repairingUntil?:number;
}

export function resetSupport(m:Member){
  delete m.focusMark;delete m.scan;delete m.lure;delete m.guardReadyAt;
  delete m.reserve;delete m.repairingUntil;
}

export function expireSupport(m:Member,now:number){
  if(m.focusMark&&m.focusMark.until<=now)delete m.focusMark;
  if(m.lure&&m.lure.until<=now)delete m.lure;
  if(m.scan&&m.scan.until<=now)delete m.scan;
  if(m.reserve&&m.reserve.until<=now)delete m.reserve;
  if(m.repairingUntil!==undefined&&m.repairingUntil<=now)delete m.repairingUntil;
}

export const supporting=(m:Member)=>m.present&&m.connected&&!m.away&&m.tank.hp>0;

// Both the host and the HUD select a single dome or the nearest passive protector.
export function protector(crew:Iterable<Member>,target:Member){
  const inFortress=target.tank.role==='guardian'&&target.powerTime>0;
  let nearest:Member|undefined,distance=Infinity;
  for(const m of crew){
    if(m.id===target.id||m.tank.role!=='guardian'||!supporting(m))continue;
    // Overlapping domes cannot make their owners immune to incoming damage.
    if(inFortress&&m.powerTime>0)continue;
    const d=Math.hypot(m.tank.x-target.tank.x,m.tank.z-target.tank.z);
    if(d>(m.powerTime>0?fortressRadius(m.tank):shieldRadius(m.tank)))continue;
    if(m.powerTime>0)return m;
    if(d<distance){nearest=m;distance=d;}
  }
  return nearest;
}

export function markedUntil(m:Member,id:number){
  if(m.tank.role!=='scout'||!supporting(m))return 0;
  return Math.max(m.focusMark?.id===id?m.focusMark.until:0,m.scan?.ids.includes(id)?m.scan.until:0,m.lure?.ids.includes(id)?m.lure.until:0);
}
