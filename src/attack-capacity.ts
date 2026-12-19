import type { Hazard } from './simulation';
import { ignition, payload, closeDefence, HURRICANE as H, type Battery } from './hurricane-shape';
import { volley } from './squall-shape';
import { gunWindow, indexOfArm, type Vise } from './vise-shape';
import type { Operation } from './operation';
import { type Ranged } from './ranged-shape';
import { CORE, type Strike } from './citadel-shape';

// Reconstruct the reservation from the host clock, including after migration.
// Release a slot on the tick following its scheduled shot.
export function shells(a:Ranged|Strike,tick:number,vise?:Vise){
  const pending=(fire:number,step:number,n:number)=>Math.min(n,Math.max(0,n-Math.ceil((tick-fire)/step)));
  if(a.kind==='salvo')return pending(a.fire,CORE.step,4);
  if(a.kind==='barrier'){
    let count=0;
    for(const side of [-1,1])if(!vise||vise.arms[indexOfArm(side)].gun)count+=gunWindow(a,side,tick).pending;
    return count;
  }
  if(a.kind!=='squall')return 0;
  const times=volley(a),age=tick-a.fire;
  let spent=0;
  while(spent<times.length&&times[spent]<age)spent++;
  return times.length-spent;
}
export function reservedShells(op:Operation|undefined,source:number){
  const shot=op?.vise?.chase;
  if(shot&&op&&shot.source!==source&&shot.fire>=op.tick)return 1;
  const a=op?.ranged??op?.attack;
  return a&&op&&source!==a.source?shells(a,op.tick,op.vise):0;
}
export function pendingZones(b:Battery,first=0,windup=true){
  let count=b.count-first+(windup&&closeDefence(b)?6:0);
  for(let i=first;i<b.count;i++)if(payload(b,i)==='cluster')count+=H.petals-1;
  return count;
}
export function reservedZones(op:Operation|undefined,source:number,hazards:Hazard[]=[]){
  if(op?.attack&&op.attack.source!==source&&op.base)return op.base.down&1?1:2;
  const g=op?.ranged;
  if(op?.pole?.order&&g?.kind==='hail'&&g.source!==source&&op.tick<g.end){
    const a=op.pole.order.action;
    return a==='orbit'?op.tick<=g.fire?3*g.rows:0:a==='trace'?9:a==='curtain'?14:a==='divide'?11:2;
  }
  if(op?.thunder?.locks)return 0;
  const split=op?.hurricane?hazards.filter(q=>q.artillery?.payload==='cluster').length*(H.petals-1):0;
  if(op&&g?.kind==='hail'&&g.battery&&g.source!==source){
    const b=g.battery;
    let i=0;
    while(i<b.count&&g.fire+ignition(b,i)<op.tick)i++;
    return split+pendingZones(b,i,op.tick<=g.fire);
  }
  return op&&g?.kind==='hail'&&g.source!==source&&op.tick<=g.fire?3*g.rows:split;
}
