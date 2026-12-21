import type { Operation } from './operation';
import type { Seeker } from './hurricane-shape';
import { combined, impactCenter, ORBIT } from './pole-shape';
import { rotorHint, type Rotary } from './squall-shape';
import { rigScale, sizes } from './boss-size';
import type { Stroke } from './vise-shape';
import { offset } from './melee-shape';
import type { Point } from './simulation';
import { GUN } from './weapons';

export interface Volley {
  source:number; target:number; origin:Point; angle:number;
  start:number; fire:number; end:number; recover:number;
}
export interface Fan extends Volley {
  kind:'squall'; range:number; gap:number; shift:number; second:number;
}
export interface Salvo extends Volley {
  kind:'hail'; center:Point; rows:1|2|3;
  battery?:import('./hurricane-shape').Battery;
  orbital?:{returned:number;armed:boolean;second?:Point};
}
export type Ranged=Rotary|Stroke|Salvo;
export type Gunner=Ranged['kind'];
export const rangedKind=(kind:string):kind is Gunner=>kind==='squall'||kind==='barrier'||kind==='hail';

// All time offsets are host ticks, all mounts use the same local coordinates as the models.
const fan=rigScale('squall'),rack=rigScale('hail');
export const FAN={spin:60,step:4,length:32,warning:54,cool:78,speed:12,pivot:.62*fan,tip:1.22*fan,y:1.03};
// First encounter, on the city streets. The locks retain departed seats until
// the end of a pursuit so a teammate never inherits a second player's rocket.
export interface Thunder {
  locks?:(number|null)[];
  guided:Seeker[];
  hits:{id:number;until:number}[];
  vx:number;vz:number;
}
export const RACK={
  lift:42,flight:64,step:29,cool:108,radius:1.82,spacing:3.24,y:1.82,
  lock:80,life:276,stun:144,damage:30,returnDamage:115,
  rupture:1.96,clear:2.9,choice:3.45,
};
export const pursuitStep=(n:number)=>n===1?49:25;
export const pursuitCount=(phase:number,n:number)=>n+(phase===2?1:0);
export function pursuitTimes(start:number,phase:number,n:number){
  const fire=start+RACK.lock;
  const last=fire+(pursuitCount(phase,n)-1)*pursuitStep(n);
  return {fire,last,end:last+RACK.life};
}
export function thunderBonus(op:Operation){
  const g=op.ranged;
  if(!op.thunder||!g||op.tick<g.end)return 1;
  return g.recover-g.end===RACK.stun?2:1.5;
}
export function thunderHint(op:Operation,id:number){
  const h=op.thunder!,g=op.ranged,t=op.tick;
  if(op.changingUntil)return 'ОБЕ КАССЕТЫ';
  if(!g||g.kind!=='hail')return 'СМЕНА ПОЗИЦИИ';
  if(t>=g.end)return thunderBonus(op)===2?'ОГЛУШЁН · ×2':'ОХЛАЖДЕНИЕ · ×1,5';
  if(h.locks){
    const slot=h.locks.indexOf(id),n=h.locks.length;
    if(slot>=0){
      const first=g.fire+slot*pursuitStep(n);
      const second=op.phase===2&&slot===0&&t<first+n*pursuitStep(n);
      if(t<first)return second?'ЗАХВАТ · 2 РАКЕТЫ':'ЗАХВАТ · 1 РАКЕТА';
      if(second)return 'ЕЩЁ ОДНА РАКЕТА';
      if(h.guided.some(q=>q.target===id))return 'СБЕЙ ИЛИ ЗАВЕДИ В ГРАДА';
    }
    return 'ПРИКРОЙ СОЮЗНИКА';
  }
  return g.rows===3?'ВАЛ · ЗА РАЗРЫВАМИ':t<g.fire?'ПРИСТРЕЛКА':'СМЕНИ КУРС';
}
export const localPoint=(o:Point,a:number,x:number,z:number)=>offset(offset(o,a,z),a+Math.PI/2,x);
export function fanRay(f:Fan,index:number,second:boolean){
  const side=index<2?-1:1,inner=index===1||index===2;
  const gap=f.gap+(second?f.shift:0);
  const angle=f.angle+Math.atan2(gap+side*((inner?1.55:3.25)-FAN.pivot),f.range);
  const mount=localPoint(f.origin,f.angle,side*FAN.pivot,0);
  const y=FAN.y+(second ? 0.33 : 0);
  return {angle,tip:{...offset(mount,angle,FAN.tip),y:y*sizes.squall.height+GUN.rootY,barrel:index,speed:FAN.speed}};
}
export const fanOrder=[0,3,1,2] as const;
export function socket(i:number,rows:number){
  const row=Math.floor(i/3),side=row===1?1:-1;
  return {x:.65*side+(i%3-1)*.36,z:(rows===1?0:row-1)*.48-.16};
}
export function pursuitMount(g:Salvo,slot:number){
  const {x,z}=socket(1,1);
  return localPoint(g.origin,g.angle,(slot%2?-x:x)*rack,z*rack);
}
export function rocket(g:Salvo,i:number){
  const {x,z}=socket(i,g.rows),row=Math.floor(i/3),col=i%3-1;
  const across=g.rows===2;
  if(g.orbital){
    const main=impactCenter(g),focus=row&&g.orbital.second&&!combined(g)?g.orbital.second:main;
    const point=col===-1?{...focus}:localPoint(focus,g.angle,(col?1:-1)*3.8,row?-2.9:2.9);
    return {point,delay:ORBIT.flight+(across&&col===0?ORBIT.step:0),
      from:{...localPoint(g.origin,g.angle,(row?1:-1)*2.67+col*.82,3.31),y:5.5}};
  }
  const point=localPoint(g.center,g.angle,col*RACK.spacing,
    (row-(g.rows-1)/2)*RACK.spacing);
  const delay=RACK.flight+row*RACK.step;
  return {point,delay,from:{...localPoint(g.origin,g.angle,x*rack,z*rack),y:RACK.y*sizes.hail.height+GUN.rootY}};
}
export function rangedHint(g:Ranged,now:number){
  if('mode' in g)return rotorHint(g,now);
  if(now>=g.end)return g.kind==='barrier'?'ЩИТ ОПУЩЕН':'ПЕРЕЗАРЯДКА';
  if(g.kind==='barrier')return g.split?'В ЦЕНТР':'ОБОЙДИ';
  return g.rows===2?'ВБОК ИЗ РЯДОВ':g.rows===3?'ЗА РАЗРЫВОМ':'ВНЕ КОЛЕЦ';
}
