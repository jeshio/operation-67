import { riverRun } from './borer';
import { onLand } from './arenas';
import { CONFIG } from './config';
import { loose } from './mine-shape';
import { boreSpec, offset } from './melee-shape';
import type { Point, Simulation } from './simulation';
import { obstacleClearance } from './tank-shape';

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const direction=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const hull=CONFIG.player.radius;
function clear(s:Simulation,p:Point,r:number){
  return onLand(s.expedition!.arena,p.x,p.z,r)&&
    !s.obstacles.some(o=>o.kind==='cover'&&!loose(o.id)&&obstacleClearance(p.x,p.z,o)<r-1e-7);
}
// Sweep both footprints. A short nose may reach a tank before the chassis
// reaches the end of its lane. Water and the district outline stop both.
function lane(s:Simulation,o:Point,a:number,max:number,r:number,tip=0){
  const free=(d:number)=>clear(s,offset(o,a,d),r);
  let length=0;
  for(let i=0;i<=Math.ceil((max+tip)*16);i++){
    const d=Math.min(max+tip,i/16);
    if(!free(d))break;
    length=d;
  }
  return Math.max(0,length-tip);
}
// Entry selection must test the same terrain as the drive. Breakable
// shutters and crates do not prevent the drill from starting its run.
export function viableDrillEntry(s:Simulation,from:Point,target:Point){
  const variant=s.expedition?.operation?.variant??1;
  if(variant===1)return riverRun(from,target,s.obstacles);
  const spec=boreSpec(variant),a=direction(from,target),d=dist(from,target);
  const near=d-spec.tip-spec.bit-hull;
  return near>.15&&lane(s,from,a,near,spec.radius)>=near
    &&lane(s,from,a,near,spec.bit,spec.tip)>=near-1e-6;
}
