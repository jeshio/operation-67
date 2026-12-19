import { consoles, ORBIT } from './pole-shape';
import { lightCount, lightRadius } from './arenas';
import type { Operation } from './operation';
import type { Point } from './simulation';
import { FAN, type Fan } from './ranged-shape';

export const POLAR={
  radius:1.55,lightHold:36,light:360,brake:90,recharge:360,
  gunHP:240,repair:420,restart:54,
  wind:240,period:720,signal:144,hold:96,
  practiceLock:240,practiceFlight:90,spin:108,
};
export const switches=[{x:-3.16,z:5.25},{x:3.16,z:5.25}];
export const ringLights=Array.from({length:lightCount},(_,i)=>{
  const a=2*Math.PI*i/lightCount;
  return {x:lightRadius*Math.sin(a),z:lightRadius*Math.cos(a)};
});
export const stationPanels=(wave:number)=>wave===50?consoles:wave===45?ringLights:switches;
export const junction={x:0,z:5.25},dish={x:0,z:1.75},receiver={x:0,z:9.35};
export interface Feed {hp:number;repairAt:number}
export interface Polar {
  guns?:Feed[]; track?:Point;
  hold:number[]; until:number[];
  brake:boolean; stoppedUntil:number;
  ready:number; used:number; paid:number; series:number; stage:number;
  training?:{center:Point;returned:boolean};
}
export function polar(wave:number):Polar{
  const feed=():Feed=>({hp:POLAR.gunHP,repairAt:0});
  return {...(wave===45?{guns:[feed(),feed()]}:{}),hold:stationPanels(wave).map(()=>0),
    until:stationPanels(wave).map((_,i)=>wave===41||wave===42&&!i?POLAR.light:0),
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
export function lightCooldown(op:Operation){
  const w=op.polar;
  if(!w?.guns)return 0;
  const until=Math.max(...w.until);
  return until?Math.max(0,until+POLAR.recharge-op.tick):0;
}
export function panelsAvailable(wave:number,op:Operation){
  if(op.issued||op.settled)return false;
  return lightStage(wave)||wave===48&&op.tick<=POLAR.practiceLock||wave===50;
}
export function beams(wave:number,op:Operation,target?:Point){
  return stationPanels(wave).flatMap((origin,i)=>{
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
  if(op.pole&&op.pole.energy>op.tick||!panelsAvailable(wave,op)||!op.pole&&op.polar!.ready||lightCooldown(op))return;
  const point=stationPanels(wave).filter((_,i)=>!lightOn(op,i)&&(!op.pole||op.pole.disabled[i]<=op.tick&&(i!==0||!op.polar!.ready&&op.phase!==3))).sort((a,b)=>
    Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
  if(point)return {point,label:op.pole?['◎','≋','⬡'][consoles.indexOf(point)]:lightStage(wave)?'☀':'◎'};
}
export function polarHint(wave:number,op:Operation){
  const station=op.polar!,g=op.ranged,t=op.tick;
  if(op.settled||op.issued)return '';
  if(g?.kind==='hail'&&g.orbital&&t<g.end){
    if(g.orbital.returned)return 'ЦЕЛЬ ПОДМЕНЕНА · ОТОЙДИ';
    if(t>=g.fire-ORBIT.lift)return 'УЙДИ ОТ МЕТКИ';
    if(station.ready)return 'ПОДМЕНА ГОТОВА';
  }
  const clock=(ticks:number)=>(Math.ceil(ticks/6)/10).toFixed(1).replace('.',',')+' С';
  if(station.stoppedUntil>t)return 'ОСЛЕПЛЁН · ×1,75 · '+clock(station.stoppedUntil-t);
  if(g?.kind==='squall'&&g.hot&&t>=g.end)return 'ПЕРЕГРЕВ · ×1,75 · '+clock(g.recover-t);
  if(station.guns?.every(gun=>!gun.hp))return 'ОБА ЗАКЛИНИЛО · БЕЙ';
  if(g?.kind==='squall')return '';
  if(station.training){
    if(t>=POLAR.practiceLock+POLAR.practiceFlight)return station.training.returned?'ПРИЁМНИК ПОРАЖЁН':'УЧЕНИЯ ЗАВЕРШЕНЫ';
    return station.training.returned?'ЦЕЛЬ ПОДМЕНЕНА':'УЧЕБНЫЙ ЗАЛП';
  }
  if(station.ready)return 'ПОДМЕНА ГОТОВА';
  const max=lightStage(wave)?POLAR.lightHold:POLAR.hold;
  const charge=Math.max(0,...station.hold.filter(n=>n<max));
  if(charge)return 'ДЕРЖИ ПУЛЬТ · '+Math.floor(100*charge/max)+'%';
  if(wave===45){
    if(station.track)return 'ПОТЕРЯЛ ЦЕЛЬ · СМЕНИ МЕСТО';
    if(station.until.some(n=>n>t))return 'ПРОЖЕКТОР ВКЛЮЧЁН';
    return lightCooldown(op)?'СВЕТ ЧЕРЕЗ '+clock(lightCooldown(op)):'ВКЛЮЧИ СВЕТ';
  }
  if(wave===50&&g?.kind==='hail'&&g.orbital&&t<g.fire)return 'НА ПУЛЬТ · 1,6 С';
  if(wave===48)return 'УЧЕНИЯ · НА ПУЛЬТ';
  if(wave===44&&t>=POLAR.spin&&t<POLAR.spin+FAN.spin+FAN.length)return 'УЧЕНИЯ · В ПРОСВЕТ';
  return '';
}
