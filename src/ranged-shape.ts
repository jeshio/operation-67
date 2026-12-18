import { rigScale, sizes } from './boss-size';
import { clamp01, offset } from './melee-shape';
import type { Point } from './simulation';
import { GUN } from './weapons';

interface Volley {
  source:number; target:number; origin:Point; angle:number;
  start:number; fire:number; end:number; recover:number;
}
export interface Fan extends Volley {
  kind:'squall'; range:number; gap:number; shift:number; second:number;
}
export interface Gate extends Volley {
  kind:'barrier'; split:boolean; first:number; delayed:boolean;
}
export interface Salvo extends Volley {
  kind:'hail'; center:Point; rows:1|2|3;
  orbital?:{returned:number;armed:boolean};
}
export type Ranged=Fan|Gate|Salvo;
export type Gunner=Ranged['kind'];
export const rangedKind=(kind:string):kind is Gunner=>kind==='squall'||kind==='barrier'||kind==='hail';

// All time offsets are host ticks, all mounts use the same local coordinates as the models.
const fan=rigScale('squall'),gate=rigScale('barrier'),rack=rigScale('hail');
export const FAN={spin:60,step:4,length:32,warning:54,cool:78,speed:12,pivot:.62*fan,tip:1.22*fan,y:1.03};
export const GATE={lock:66,delay:24,open:84,width:1.58*gate,z:1.64*gate,depth:.23*gate,range:10,cannon:1.04*gate,tip:1.95*gate,y:1.17};
export const RACK={lift:36,flight:90,step:39,cool:108,radius:1.66,spacing:3.1,y:1.82};
export const localPoint=(o:Point,a:number,x:number,z:number)=>offset(offset(o,a,z),a+Math.PI/2,x);
export const fanDelay=(range:number,shift:number)=>FAN.warning+(shift?Math.ceil(range*60/FAN.speed)+6:0);
export const redirect=(f:Fan)=>f.second-FAN.warning;
export function fanRay(f:Fan,index:number,second:boolean){
  const side=index<2?-1:1,inner=index===1||index===2;
  const gap=f.gap+(second?f.shift:0);
  const angle=f.angle+Math.atan2(gap+side*((inner?1.55:3.25)-FAN.pivot),f.range);
  const mount=localPoint(f.origin,f.angle,side*FAN.pivot,0);
  const y=FAN.y+(second?.33:0);
  return {angle,tip:{...offset(mount,angle,FAN.tip),y:y*sizes.squall.height+GUN.rootY,barrel:index,speed:FAN.speed}};
}
export const fanOrder=[0,3,1,2] as const;
export function fanIndex(f:Fan,side:number,now:number,second:boolean){
  const t=now-(second?f.second:f.fire);
  return side<0?(t<6?0:1):(t<14?3:2);
}
export function gatePanel(g:Gate,side:number,t:number){
  const wait=g.first&&side!==g.first?24:0;
  const lift=clamp01((t-g.start-wait-(g.delayed?GATE.delay:0))/12)*clamp01(1-(t-g.fire)/10);
  const x=side*(GATE.width/2+(g.split?.94:0));
  return {x,lift,active:lift===1&&t<g.fire};
}
export function gateShot(g:Gate,side:number){
  const tip=localPoint(g.origin,g.angle,side*GATE.cannon,GATE.tip);
  return {...tip,y:GATE.y*sizes.barrier.height+GUN.rootY,barrel:side<0?0:1,speed:8.5};
}
export function pulseLanes(g:Gate){
  return (g.split?[-1,1]:[0]).map(side=>({
    x:side*(.94+GATE.width/2),width:g.split?GATE.width:2*GATE.width
  }));
}
export function socket(i:number,rows:number){
  const rack=rows===2&&i>=3?1:-1;
  return {x:.71*rack+(i%3-1)*.39,z:(rows===2?0:Math.floor(i/3)-1)*.48};
}
export function rocket(g:Salvo,i:number){
  const {x,z}=socket(i,g.rows),row=Math.floor(i/3),col=i%3-1;
  const across=g.rows===2;
  const point=localPoint(g.center,g.angle,col*RACK.spacing,
    (row-(g.rows-1)/2)*RACK.spacing);
  // On the pier both ranks collapse from the outer pairs to the central pair.
  const delay=RACK.flight+(across?1-Math.abs(col):row)*RACK.step;
  return {point,delay,from:{...localPoint(g.origin,g.angle,x*rack,z*rack),y:RACK.y*sizes.hail.height+GUN.rootY}};
}
export function rangedHint(g:Ranged,now:number){
  if(now>=g.end)return g.kind==='barrier'?'ЩИТ ОПУЩЕН':g.kind==='squall'?'ОХЛАЖДЕНИЕ':'ПЕРЕЗАРЯДКА';
  if(g.kind==='barrier')return g.delayed?'ПРИВОД СБИТ':g.split?'В ЦЕНТР':'ОБОЙДИ';
  if(g.kind==='squall')return g.shift&&now>=redirect(g)?'СМЕСТИСЬ':'В ПРОСВЕТ';
  return g.rows===2?'ВБОК ИЗ РЯДОВ':g.rows===3?'ЗА РАЗРЫВОМ':'ВНЕ КОЛЕЦ';
}
