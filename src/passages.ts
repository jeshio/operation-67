import type { Point } from './simulation';
import type { CoopSimulation } from './coop';
import { CONFIG, type Obstacle } from './config';
import { arenaObstacles, type ArenaId } from './arenas';
import { radiusOf } from './boss-size';
import { obstacleClearance } from './tank-shape';

// Opposite corners open on the night street. The mine also needs turning
// room for the larger hull outside the two powered walls.
export const harbourPassages=new Set([502,503]);
export const streetPassages=new Set([104,107]);
export const blockadePassages=new Set([703,704,705,706,707,708]);

export function occupied(s:CoopSimulation,o:Obstacle){
  const overlaps=(q:Point,r:number)=>obstacleClearance(q.x,q.z,o)<r+.08;
  for(const m of s.members.values())if(m.present&&overlaps(m.tank,CONFIG.player.radius))return true;
  for(const q of [...s.enemies,...s.portals])if(overlaps(q,radiusOf(q.kind,true,s.wave)))return true;
  return [...s.pickups,...s.deliveries].some(p=>overlaps(p,.85))||!!s.repairZone&&overlaps(s.repairZone,1.6);
}

export function restorePassages(s:CoopSimulation,arena:ArenaId,ids:ReadonlySet<number>){
  for(const o of arenaObstacles(arena)){
    if(ids.has(o.id)&&!s.obstacles.some(q=>q.id===o.id)&&!occupied(s,o))s.obstacles.push(o);
  }
}
