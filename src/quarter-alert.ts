import { arenaObstacles } from './arenas';
import type { Obstacle } from './config';
import type { Operation } from './operation';
import type { Simulation } from './simulation';

// The four shops on the inner avenues keep a load-bearing rear wall.
// Use the existing obstacle in snapshots, prediction and host checkpoints.
const shops=arenaObstacles(1).filter(o=>o.id>=104&&o.id<=107);
const depth=1.25;
const rear=(b:Obstacle)=>b.z+Math.sign(b.z)*(b.d-depth)/2;
export const storefronts=shops.map(b=>({...b,d:depth,z:rear(b)}));
export function breachMask(obstacles:readonly Obstacle[]){
  let mask=0;
  for(const b of obstacles)if(b.kind==='cover'&&b.id>=104&&b.id<=107&&b.d===depth)mask|=1<<(b.id-104);
  return mask;
}

export function breachShop(s:Simulation,cover:Obstacle){
  if(cover.kind!=='cover'||cover.d===depth||!s.expedition?.operation?.thunder||s.wave!==10)return;
  const wall=storefronts.find(o=>o.id===cover.id);
  if(!wall)return;
  s.obstacles=s.obstacles.map(o=>o===cover?{...wall}:o);
  for(const enemy of s.enemies){enemy.path=[];enemy.pathTimer=0;}
  if(s.life&&!s.life.damaged.includes(cover.id))s.life.damaged.push(cover.id);
  s.emit('scenery',cover,undefined,'facade',{target:cover.id,weapon:'breach'});
}

export function validShopLayout(obstacles:readonly Obstacle[],damage:unknown){
  let seen=0;
  for(const o of obstacles){
    const front=shops.find(b=>b.id===o?.id);
    if(!front)continue;
    const bit=1<<(o.id-104);
    if(seen&bit)return false;
    seen|=bit;
    const breached=o.d===depth;
    if(breached&&(!Array.isArray(damage)||!damage.includes(o.id)))return false;
    const b=breached?storefronts[o.id-104]:front;
    if(o.kind!=='cover'||o.hp!==Infinity||o.yaw!==undefined||o.x!==b.x||o.z!==b.z||o.d!==b.d||o.w!==b.w)return false;
  }
  return true;
}

const normal={alarm:false,groups:0,dark:0};
// Six switching groups across the skyline. The host clock also drives
// the return of power before the reward screen freezes the operation.
export function quarterAlert(op?:Operation){
  if(!op?.thunder)return normal;
  const elapsed=op.wreck?(op.tick-op.wreck.start)/60:0;
  const alarm=!op.issued;
  const outage=op.phase===2||!!op.changingUntil;
  const groups=alarm?outage?6:Math.min(4,Math.floor(op.tick/24)):
    Math.max(0,(outage?6:4)-Math.floor(elapsed/.46));
  return {alarm,groups,dark:outage?Math.max(0,1-elapsed/2.7):0};
}
