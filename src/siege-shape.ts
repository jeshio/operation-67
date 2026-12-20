import type { Point } from './simulation';
import type { Operation } from './operation';
import { walkerHint, type Walker } from './walker-shape';
import { TABLE } from './launch-table';
import { stroke } from './launch-sequence';

export const SIEGE={
  entry:150,stop:.65,gun:245,shield:145,recharge:540,jam:84,drone:80,
  rim:TABLE.radius+.29,gunArc:.235,shieldArc:.255,driveArc:.29,droneRadius:.96,
  pivot:6.65,barrel:5.75,bore:.69,side:Math.PI/2,shellSpeed:36,guideUntil:.6,
};
export const FAN={step:28,shift:Math.PI/8,spread:.273,count:3};
export const BAY={first:278,period:500,open:46,spacing:39,roll:60,close:36};
export const guardLimit=(n:number)=>Math.min(10,4+2*n);
export const guardBatch=(n:number)=>n+2;
export const guardTypes=['flanker','light','shooter','flanker','light','shooter'] as const;
export interface Bay {start:number;size:number;ids:number[]}
export const bayRelease=(b:Bay,i:number)=>b.start+BAY.open+i*BAY.spacing;
export const bayClose=(b:Bay)=>bayRelease(b,b.size-1)+BAY.roll;
export function gateLift(b:Bay,t:number){
  return stroke(t,b.start+6,BAY.open-6)-stroke(t,bayClose(b),BAY.close);
}
export function exitPose(b:Bay,i:number,t:number){
  const age=t-bayRelease(b,i),k=Math.min(1,Math.max(0,age/BAY.roll));
  const side=[-1,1,0,1,-1,0][i];
  const turn=Math.max(0,(k-.29)/.71);
  return {x:turn?side*3.1*turn*turn:0,z:9.58+5.14*k,angle:Math.atan2(side*6.2*turn,5.14*.71)};
}
// Timings are host ticks. The lock always precedes the first damaging shot.
export const actions={
  salvo: {aim:37,warning:29,active:42,rest:24},
  rockets:{aim:21,warning:0,active:95,rest:20},
  sweep: {aim:103,warning:32,active:(FAN.count-1)*FAN.step+8,rest:45},
  burst: {aim:17,warning:21,active:42,rest:26},
};
export type Action=keyof typeof actions;
export interface SiegeOrder {
  kind:Action; gun:number; target:number; start:number; angle:number;
  from:number; turn:number; jam:number;
}
export interface Battery {
  hp:number; aim:number; fired:number; barrel:number; hit:number;
  shield:number; recharge:number;
}
export interface Siege {
  source:number; units:Battery[]; hp:number; armor:number; yaw:number;
  next:number; sequence:number; done:number; driveHit:number;
  full?:true; walk?:Walker;
  nextBay:number; bay?:Bay;
  order?:SiegeOrder;
  drone?:{gun:number;hp:number;start:number};
  locks:{id:number;target:number;lead:number}[];
  tracks:(Point&{id:number;vx:number;vz:number})[];
}
export const localAngle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export const sector=(a:number)=>(Math.round(a/SIEGE.side)+4)%4;
export const polar=(angle:number,d:number)=>({x:d*Math.sin(angle),z:d*Math.cos(angle)});
export const mount=(i:number)=>polar(i*SIEGE.side,SIEGE.pivot);
export const gunCenter=(i:number)=>polar(i*SIEGE.side,TABLE.radius);
export const shieldCenter=(i:number)=>polar((i+.5)*SIEGE.side,TABLE.radius);
export const droneCenter=(i:number)=>polar(i*SIEGE.side+.35,12.25);
export function siegeDurability(crew:number){
  const scale=1+.46*(crew-1);
  return {hp:Math.round(SIEGE.gun*scale),armor:Math.round(SIEGE.shield*scale)};
}
export function siegeState(source:number,crew:number):Siege{
  const {hp,armor}=siegeDurability(crew);
  return {source,hp,armor,yaw:Math.PI/4,next:SIEGE.entry,nextBay:BAY.first,sequence:0,driveHit:0,done:0,locks:[],tracks:[],
    units:Array.from({length:4},(_,i)=>({hp,shield:armor,recharge:0,aim:i*SIEGE.side,fired:0,barrel:0,hit:0}))};
}
export function schedule(a:SiegeOrder,t:number){
  const spec=actions[a.kind],delay=a.jam?SIEGE.jam:0;
  const lock=a.start+spec.aim+delay,fire=lock+spec.warning,end=fire+spec.active;
  const clock=t-a.start-(a.jam?Math.min(delay,Math.max(0,t-a.jam)):0);
  return {lock,fire,end,clock,paused:!!a.jam&&t<a.jam+delay};
}
// Fire control, ground traces and the model all use this same clock.
export function firingWindow(a:SiegeOrder,t:number){
  const {lock,fire,end}=schedule(a,t);
  if(a.kind==='salvo'&&t>fire)return {lock:fire+17,fire:fire+38,end,index:1};
  if(a.kind==='sweep'&&t>fire){
    const index=Math.min(FAN.count-1,Math.ceil((t-fire)/FAN.step));
    return {lock:fire+(index-1)*FAN.step+1,fire:fire+index*FAN.step,end,index};
  }
  return {lock,fire,end,index:0};
}
export const fanShift=(a:SiegeOrder)=>(a.turn<0?-1:1)*FAN.shift;
export function mechanism(v:Siege,t:number){
  const a=v.order;
  if(!a||a.kind!=='sweep')return {yaw:v.yaw,lift:0,open:false};
  const {clock,end,lock,fire}=schedule(a,t);
  const lift=stroke(clock,0,29)-stroke(t,end,42);
  const follow=fanShift(a)*Math.min(FAN.count-1,Math.max(0,t-fire)/FAN.step);
  return {lift,yaw:a.from+a.turn*stroke(clock,14,actions.sweep.aim-14)+follow,open:lift>.65&&t<lock};
}
export function muzzle(gun:number,angle:number,barrel:number,burst=false){
  const p=mount(gun),r=burst?3.94:SIEGE.barrel,side=burst?0:(barrel?1:-1)*SIEGE.bore;
  return {x:p.x+Math.sin(angle)*r+Math.cos(angle)*side,z:p.z+Math.cos(angle)*r-Math.sin(angle)*side,
    y:burst?3.07:4.58,barrel};
}
export const fanPorts=Array.from({length:12},(_,i)=>Math.floor(i/3)*SIEGE.side+(i%3-1)*FAN.spread);
export function firingPoint(a:SiegeOrder,angle:number,barrel:number){
  if(a.kind==='sweep')return {...polar(angle,10.97),barrel,y:6.81};
  return muzzle(a.gun,angle,barrel,a.kind==='burst');
}
export function siegeHint(op:Operation){
  const v=op.siege!,t=op.tick,a=v.order;
  if(v.done)return v.full?'КОРПУС РАЗРУШЕН':'65% · ОСАДА ПРОЙДЕНА';
  if(t<SIEGE.entry)return 'ВЪЕЗД · БРОНЯ ЗАКРЫТА';
  if(v.walk)return walkerHint(v.walk,t);
  const garage=v.bay?'ВЫХОД ОХРАНЫ':v.drone?'СБЕЙ РЕМОНТНЫЙ ДРОН':'';
  if(!a)return garage||'БЕЙ ПО ПУШКАМ ИЛИ В ЗАЗОРЫ';
  const {lock,fire,end,index}=firingWindow(a,t);
  if(t>=end)return garage||'ПЕРЕЗАРЯДКА · ОГОНЬ!';
  if(a.kind==='rockets')return op.base!.down&1?'РАКЕТЫ · ВЫЙДИ ИЗ КРУГОВ':'НАВЕДЕНИЕ · СМЕНИ КУРС';
  if(a.kind==='sweep'){
    if(t<lock)return schedule(a,t).paused?'ПРИВОД ЗАКЛИНИЛО · ×1,8':'БЕЙ ПО ЖЁЛТОМУ ПРИВОДУ';
    return 'ВЕЕР '+(index+1)+'/3 · В ПРОСВЕТ!';
  }
  const title=a.kind==='burst'?'ПУЛЕМЁТ':index?'ДОСТРЕЛ':'ЗАЛП';
  return title+' · '+(t<lock?'НАВЕДЕНИЕ':t<fire?'ВБОК!':'ОГОНЬ');
}
