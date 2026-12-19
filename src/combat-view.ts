import { systemHit } from './launch';
import { mineHit } from './mine';
import { workHit } from './works';
import type { Operation } from './operation';
import { CONFIG as C } from './config';
import type { Bullet, Enemy, Point, Tank } from './simulation';
import type { Obstacle } from './config';
import { coverHitTime, enemyHitTime, segmentCircle, PROJECTILE } from './tank-shape';
import { HEAVY_SHELL } from './weapons';

/** Enemies and friendly shells share the latest snapshot clock (up to 50 ms ahead).
 * No extra interpolation delay on targets while a local shell uses fresh state. */
export function presentEnemies(current: Enemy[], previous: Enemy[], interval: number, elapsed: number,
  walkable: (x:number,z:number,radius:number)=>boolean, clear: (a:Point,b:Point,radius:number)=>boolean, lockedSource?:number): Enemy[] {
  const lead=Math.min(.05,Math.max(0,elapsed));
  return current.map(e=>{
    const old=previous.find(p=>p.id===e.id),result={...e};
    if(e.id===lockedSource||!old||interval<=0||interval>.25||old.state!==e.state||e.hp<=0||Math.hypot(e.x-old.x,e.z-old.z)>4)return result;
    const x=e.x+(e.x-old.x)/interval*lead,z=e.z+(e.z-old.z)/interval*lead,r=C.enemy[e.kind].radius;
    if(walkable(x,z,r)&&clear(e,{x,z},r)){result.x=x;result.z=z;}
    return result;
  });
}

/** Never display an extrapolated projectile through a known target or cover.
 * Stopping presentation does not award damage, hits, flashes or charge. */
export function presentFriendlyBullet(b:Bullet,elapsed:number,enemies:Enemy[],obstacles:Obstacle[],op?:Operation,wave?:number):Bullet {
  const lead=Math.min(.05,Math.max(0,elapsed)),end={x:b.x+b.vx*lead,z:b.z+b.vz*lead};let time=1;
  if(op?.base)time=systemHit(op,b,end,PROJECTILE.radius)?.time??time;
  if(op?.mine&&wave)time=mineHit(wave,op,b,end,PROJECTILE.radius)?.time??time;
  if(op?.works&&wave)time=workHit(wave,op,b,end,PROJECTILE.radius)?.time??time;
  for(const o of obstacles){const t=coverHitTime(b,end,o);if(t!==undefined)time=Math.min(time,t);}
  for(const e of enemies){
    if(e.hp<=0||b.hitIds?.includes(e.id))continue;
    const t=enemyHitTime(b,end,e,op);if(t!==undefined)time=Math.min(time,t);
  }
  return {...b,x:b.x+(end.x-b.x)*time,z:b.z+(end.z-b.z)*time};
}

export function presentHeavyShell(shell:Bullet,elapsed:number,targets:Tank[],obstacles:Obstacle[]):Bullet {
  if(elapsed<=0)return shell;
  const lead=Math.min(.05,elapsed), end={x:shell.x+shell.vx*lead,z:shell.z+shell.vz*lead};
  let time=1;
  for(const obstacle of obstacles)time=Math.min(time,coverHitTime(shell,end,obstacle,HEAVY_SHELL.radius)??1);
  for(const target of targets)if(target.hp>0){
    time=Math.min(time,segmentCircle(shell,end,target,C.player.radius+HEAVY_SHELL.radius)??1);
  }
  return {...shell,x:shell.x+(end.x-shell.x)*time,z:shell.z+(end.z-shell.z)*time};
}
