import type { CoopSimulation } from './coop';
import type { Pair } from './omega-shape';
import type { Operation } from './operation';
import type { Enemy, Point } from './simulation';
import { CONFIG } from './config';
import { stroke } from './launch-sequence';
import { TABLE } from './launch-table';

// Relative to the lethal hit. The last second belongs to the reveal, never
// to a weapon wind-up. A restored host only executes future edges.
export const ORBIT={
  recover:72,shadow:145,entry:226,brake:324,dock:438,lock:512,
  split:588,ignite:738,ready:840,health:1.4,
};
export type Omega={crew:number;maxHp:number;hp:number;pair?:Pair};
export function orbitAge(op?:Operation){
  const v=op?.siege;
  return op&&v?.full&&v.done?op.tick-v.done:-1;
}
export const omegaCount=(crew:number)=>Math.max(2,crew);
export function citadelScale(crew:number,pressure:number){
  return (crew===1 ? .78 : 1+.65*(crew-1))*(1+pressure*(crew===4 ? .07 : .035));
}
export function omegaHealth(hull:number,peak:number,crew:number,pressure:number){
  return Math.round(hull*citadelScale(crew,pressure)/citadelScale(peak,pressure)*ORBIT.health);
}
export function orbitalWind(t:number){
  return stroke(t,ORBIT.brake,42)*(1-stroke(t,ORBIT.dock,25));
}
const cues=new Map([
  [ORBIT.shadow,'shadow'],[ORBIT.entry,'entry'],[ORBIT.brake,'brake'],
  [ORBIT.dock,'dock'],[ORBIT.lock,'lock'],[ORBIT.split,'split'],[ORBIT.ignite,'ignite'],
]);

function recover(s:CoopSimulation,boss:Enemy){
  const survivor=s.targetPlayers()[0];
  if(!survivor)return;
  const angle=Math.atan2(survivor.x-boss.x,survivor.z-boss.z);
  let slot=0;
  for(const m of s.members.values()){
    if(!m.present||m.deadWave!==s.wave||m.tank.hp>0)continue;
    const hp=Math.min(m.tank.maxHp,50);
    const a=angle+[.27,-.27,.54][slot++];
    const near={x:boss.x+18*Math.sin(a),z:boss.z+18*Math.cos(a)};
    if(s.spawn(m,hp,near)){
      m.rescuedWave=s.wave;
      s.emit('rescue',m.tank,undefined,undefined,{target:m.id,amount:hp});
    }
  }
  // Scatter outward from the rim. A route from the core itself would pass
  // through the solid plinth. Give a seated crew room to collect each kit.
  const occupied:Point[]=[];
  for(const p of s.targetPlayers()){
    delete p.adrenaline;
    const heading=Math.atan2(p.x-boss.x,p.z-boss.z);
    for(let i=0;i<48;i++){
      const a=heading+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/24;
      const at=(r:number)=>({x:boss.x+Math.sin(a)*r,z:boss.z+Math.cos(a)*r});
      const spot=at(TABLE.radius+4);
      if(!s.walkable(spot.x,spot.z,1)||occupied.some(q=>Math.hypot(spot.x-q.x,spot.z-q.z)<3))continue;
      occupied.push(spot);
      s.launchPickup(at(TABLE.radius-2),'heal',{spot,life:24});
      break;
    }
  }
}

export function advanceOrbit(s:CoopSimulation,op:Operation){
  const v=op.siege!,t=orbitAge(op),boss=s.enemies[0];
  if(t===ORBIT.recover)recover(s,boss);
  const wind=orbitalWind(t);
  if(wind)for(const p of s.targetPlayers()){
    const dx=p.x-boss.x,dz=p.z-boss.z,d=Math.max(.1,Math.hypot(dx,dz));
    const speed=wind*2.7*(1-stroke(d,12,10))/60;
    if(speed>0)s.move(p,speed*dx/d,speed*dz/d,CONFIG.player.radius,false);
  }
  if(t===ORBIT.split){
    const crew=[...s.members.values()].filter(m=>m.present).length;
    const maxHp=omegaHealth(boss.maxHp,s.peak,crew,s.expedition!.pressure);
    v.omega={crew,maxHp,hp:0};
  }
  if(t===ORBIT.ignite)v.omega!.hp=v.omega!.maxHp;
  const cue=cues.get(t);
  if(cue)s.emit('scenery',boss,undefined,'citadel',{weapon:'siege-orbit-'+cue});
}
