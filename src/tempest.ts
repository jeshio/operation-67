import type { Point,Simulation,Tank } from './simulation';
import type { Zone } from './skills';
import { echoWaiting,isHidden } from './eclipse';

export const TEMPEST={arm:.35,travel:.48,minShift:1.5,spacing:3,capacity:3,radius:3,width:1.25,ready:.2} as const;
export type Drift=Point&{to:Point;at:number;arrived?:true};
export type Rod=Point&{at:number};
export type Circuit={rods:Rod[];fired?:true};
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);

export function canShift(t:Tank,now:number){
  const k=t.kit,f=k?.field;
  return t.role==='artillery'&&!!k&&!!f&&!f.drift&&now<k.next&&now-k.last>=TEMPEST.arm&&
    f.until-now>TEMPEST.travel;
}
export function shift(s:Simulation,t:Tank,to:Point){
  const f=t.kit!.field!;
  if(dist(f,to)<TEMPEST.minShift)return;
  f.drift={x:f.x,z:f.z,to,at:s.elapsed};
  s.emit('scenery',f,undefined,'event',{actorId:t.id,weapon:'shift'});
}
// Leave the original pulse clock running, even while crossing empty ground.
export function drift(f:Zone,now:number){
  const d=f.drift;
  if(!d||d.arrived)return false;
  const progress=Math.min(1,Math.max(0,(now-d.at)/TEMPEST.travel));
  const u=progress*progress*(3-2*progress);
  f.x=d.x+(d.to.x-d.x)*u;f.z=d.z+(d.to.z-d.z)*u;
  if(progress===1)d.arrived=true;
  return true;
}

export function plant(s:Simulation,t:Tank,p:Point){
  if(!s.expedition||!s.powerTime||!t.kit||t.role!=='artillery')return;
  const c:Circuit=t.kit.circuit??={rods:[]};
  if(c.fired||c.rods.length>=TEMPEST.capacity||c.rods.some(q=>dist(q,p)<TEMPEST.spacing))return;
  c.rods.push({x:p.x,z:p.z,at:s.elapsed});
  s.emit('scenery',p,undefined,'event',{weapon:'rod',actorId:t.id,amount:c.rods.length});
}

export const currentDamage=(count:number)=>count?15+count*15:0;
export function readyRods(t:Tank,now:number){
  const c=t.kit?.circuit;
  return c&&!c.fired&&c.rods.length&&now-c.rods[0].at>=TEMPEST.ready?c.rods.length:0;
}

// One hit for the whole path, including where two segments meet.
export function energized(p:Point,rods:Point[]){
  for(let i=0;i<rods.length;i++){
    const a=rods[i];
    if(dist(a,p)<=TEMPEST.radius)return true;
    if(!i)continue;
    const b=rods[i-1],dx=b.x-a.x,dz=b.z-a.z;
    const u=((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz);
    if(u>0&&u<1&&Math.hypot(a.x+u*dx-p.x,a.z+u*dz-p.z)<=TEMPEST.width)return true;
  }
  return false;
}
export function discharge(s:Simulation,t:Tank,multiplier:number){
  const c=t.kit?.circuit;
  if(!s.expedition||!c||c.fired||!c.rods.length)return;
  c.fired=true;
  const damage=currentDamage(c.rods.length)*multiplier;
  const impacts=c.rods.map(({x,z})=>({x,z}));
  for(const e of s.enemies.slice()){
    if(e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&energized(e,impacts))
      s.hurtEnemy(e,damage,impacts[0],'roma',t.id,'arc',false);
  }
  s.emit('scenery',impacts[0],undefined,'event',{weapon:'discharge',actorId:t.id,impacts,amount:damage,blastRadius:TEMPEST.radius});
}
