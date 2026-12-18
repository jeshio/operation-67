import type { Operation } from './operation';
import type { Point } from './simulation';
import { FAN, RACK, type Fan } from './ranged-shape';

export const POLAR={
  radius:1.55,lightHold:36,light:360,brake:60,
  wind:240,period:720,signal:144,hold:96,
  practiceLock:240,practiceFlight:90,spin:108,
};
export const switches=[{x:-3.16,z:5.25},{x:3.16,z:5.25}];
export const junction={x:0,z:5.25},dish={x:0,z:1.75},receiver={x:0,z:9.35};
export interface Polar {
  hold:number[]; until:number[];
  brake:boolean; stoppedUntil:number;
  ready:number; used:number; paid:number; series:number; stage:number;
  training?:{center:Point;returned:boolean};
}
export function polar(wave:number):Polar{
  return {hold:[0,0],until:wave===41?[POLAR.light,POLAR.light]:wave===42?[POLAR.light,0]:[0,0],
    brake:false,stoppedUntil:0,ready:0,used:0,paid:0,series:0,stage:0};
}
export const lightStage=(wave:number)=>wave>=41&&wave<=45;
export function snow(wave:number,op:Operation){
  if(wave<42||wave>45||op.settled||wave===45&&op.issued)return 0;
  const ticks=wave===42?144:POLAR.wind;
  const t=op.tick-(wave===45?90:72);
  if(t<0||wave!==45&&t>=ticks)return 0;
  const age=t%POLAR.period;
  return Math.max(0,Math.min(1,(age+1)/24,(ticks-age)/30));
}
export function lightOn(op:Operation,i:number){
  return !op.settled&&!op.issued&&op.polar!.until[i]>op.tick;
}
export function panelsAvailable(wave:number,op:Operation){
  if(op.issued||op.settled)return false;
  return lightStage(wave)||wave===48&&op.tick<=POLAR.practiceLock||wave===50;
}
export function beams(wave:number,op:Operation,target?:Point){
  return switches.flatMap((origin,i)=>{
    if(!lightOn(op,i))return [];
    const aim=target??{x:origin.x,z:-10};
    return [{origin,aim}];
  });
}
export function practiceFan():Fan{
  const start=POLAR.spin,fire=start+FAN.spin,end=fire+FAN.length;
  return {kind:'squall',source:0,target:0,start,fire,end,recover:end+FAN.cool,
    origin:dish,angle:0,range:6,gap:0,shift:0,second:0};
}
export function polarGuide(wave:number,op:Operation,p:Point){
  if(!panelsAvailable(wave,op)||op.polar!.ready)return;
  const point=switches.filter((_,i)=>!lightOn(op,i)).sort((a,b)=>
    Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
  if(point)return {point,label:lightStage(wave)?'☀':'◎'};
}
export function polarHint(wave:number,op:Operation){
  const station=op.polar!,g=op.ranged,t=op.tick;
  if(op.settled||op.issued)return '';
  if(g?.kind==='hail'&&g.orbital&&t<g.end){
    if(g.orbital.returned)return 'ЦЕЛЬ ПОДМЕНЕНА · ОТОЙДИ';
    if(t>=g.fire-RACK.lift)return 'УЙДИ ОТ МЕТКИ';
    if(station.ready)return 'ПОДМЕНА ГОТОВА';
  }
  if(g?.kind==='squall'&&t<g.end)return '';
  if(station.stoppedUntil>t)return 'ШКВАЛ В ЛУЧЕ · БЕЙ';
  if(station.training){
    if(t>=POLAR.practiceLock+POLAR.practiceFlight)return station.training.returned?'ПРИЁМНИК ПОРАЖЁН':'УЧЕНИЯ ЗАВЕРШЕНЫ';
    return station.training.returned?'ЦЕЛЬ ПОДМЕНЕНА':'УЧЕБНЫЙ ЗАЛП';
  }
  if(station.ready)return 'ПОДМЕНА ГОТОВА';
  const max=lightStage(wave)?POLAR.lightHold:POLAR.hold;
  const charge=Math.max(0,...station.hold.filter(n=>n<max));
  if(charge)return 'ДЕРЖИ ПУЛЬТ · '+Math.floor(100*charge/max)+'%';
  if(wave===45)return station.until.some(n=>n>t)?'ПРОЖЕКТОР ВКЛЮЧЁН':'ВКЛЮЧИ СВЕТ';
  if(wave===50&&g?.kind==='hail'&&g.orbital&&t<g.fire)return 'НА ПУЛЬТ · 1,6 С';
  if(wave===48)return 'УЧЕНИЯ · НА ПУЛЬТ';
  if(wave===44&&t>=POLAR.spin&&t<POLAR.spin+FAN.spin+FAN.length)return 'УЧЕНИЯ · В ПРОСВЕТ';
  return '';
}
