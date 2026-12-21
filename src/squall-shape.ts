import { clamp01, offset } from './melee-shape';
import type { Volley } from './ranged-shape';
import type { Operation } from './operation';
import { GUN } from './weapons';
import { rotarySize, squallSize } from './boss-size';

// Both bearings, the muzzle flash and the host projectiles use
// the same pivots in world metres. A barrel can converge at contact range.
export const ROTOR={
  scale:1, barrels:6, pivot:1.53, mount:-.42, length:3.23, height:2.48,
  drumRadius:.363, caseDrop:.834, damage:5, speed:24, open:105, reset:23, phase:.64,
  health:[0,7.6,9.4,15.6,23],
};
type Tuning=Pick<typeof ROTOR,'barrels'|'damage'|'speed'|'phase'|'open'|'reset'|'health'>;
function rig(variant:1|3,tuning:Tuning){
  const scale=rotarySize(variant).radius/squallSize.radius;
  return {scale,...tuning,caseDrop:ROTOR.caseDrop,
    pivot:ROTOR.pivot*scale,mount:ROTOR.mount*scale,length:ROTOR.length*scale,
    height:ROTOR.height*scale,drumRadius:ROTOR.drumRadius*scale};
}
const street=rig(1,{barrels:4,damage:4,speed:19,phase:.58,open:114,reset:39,health:[0,3.2,5,7,9.6]});
const polar=rig(3,{barrels:8,damage:5,speed:27,phase:.68,open:165,reset:18,health:[0,8.8,12.5,18,26]});
export const rotarySpec=(variant:number)=>variant===3?polar:variant===1?street:ROTOR;
export const patterns=['rain','cross','sweep','orbit','escape','pin','split','corridor','return','spin'] as const;
export type Pattern=typeof patterns[number];
export const runaway=(hp:number,maxHp:number)=>hp<=maxHp*(.2+Number.EPSILON);
export const spinSide=(attack:number)=>attack%2?1:-1;
const cycles:Pattern[][][]=[
  [['pin','split'],['cross','pin','split']],
  [['rain','cross','sweep','orbit'],['cross','sweep','rain','orbit']],
  [['corridor','orbit','return','cross'],['return','corridor','orbit','cross']],
];
export function patternAt(variant:number,phase:number,count:number){
  const cycle=cycles[variant-1][phase-1];
  return cycle[count%cycle.length];
}
export interface Rotary extends Volley {
  kind:'squall'; variant:number; mode:Pattern; side:number; range:number; hot:boolean;
}
export function timing(mode:Pattern,phase:number,start:number,hot:boolean,variant:number){
  if(mode==='spin'){
    const fire=start+(variant===1?26:variant===2?20:16);
    const end=fire+(variant===1?132:variant===2?108:90);
    return {start,fire,end,recover:end+(variant===1?18:variant===2?15:12)};
  }
  const spec=rotarySpec(variant),fast=phase===2,escape=mode==='escape';
  const warning=variant===1?(escape?38:57):variant===3?(escape?24:mode==='orbit'?34:42):
    escape?27:mode==='cross'?47:mode==='sweep'?44:40;
  const fire=start+warning-(fast?5:0);
  const duration=variant===1?(escape?38:72):variant===3?(escape?52:mode==='return'?132:116):
    escape?44:mode==='cross'?98:mode==='orbit'?114:102;
  const end=fire+duration;
  return {start,fire,end,recover:end+(hot?spec.open:spec.reset)};
}

// Alternating feeds accelerate as each drum spins up. Derive the same
// shot ticks on host and clients, even after a checkpoint handoff.
function feed(length:number,fast:boolean,variant:number){
  const shots:number[]=[];
  for(let t=0;t<length;){
    shots.push(t);
    if(variant===1)t+=t<12?4:fast?2:2+shots.length%2;
    else if(variant===3)t+=t<10?2:fast?1:1+Number(shots.length%5===0);
    else t+=t<9?3:t<23?2:fast?1:1+shots.length%2;
  }
  return shots;
}
const feeds=[1,2,3].map(v=>patterns.map(mode=>[1,2].map(phase=>{
  const t=timing(mode,phase,0,false,v);
  // The drums stay up to speed between turns, including the first shot.
  if(mode==='spin'){
    const step=v===1?2:1;
    return Array.from({length:(t.end-t.fire)/step},(_,i)=>i*step);
  }
  return feed(t.end-t.fire,phase===2,v);
})));
export function volley(g:Rotary){
  const fast=timing(g.mode,2,g.start,g.hot,g.variant).fire===g.fire;
  return feeds[g.variant-1][patterns.indexOf(g.mode)][fast?1:0];
}
// Each rotor advances one chamber between its own shots.
// The next bore reaches twelve o'clock at the exact host firing tick.
export function chamber(g:Rotary,side:number,t:number){
  const shots=volley(g),first=side<0?0:1,age=t-g.fire;
  const before=shots[first],pitch=side*2*Math.PI/rotarySpec(g.variant).barrels;
  if(age<before){
    const spin=g.fire-g.start+before;
    const u=clamp01((t-g.start)/spin);
    return pitch*spin*(u*u-1)/(2*(shots[first+2]-before));
  }
  let i=first;
  while(i+2<shots.length&&shots[i+2]<=age)i+=2;
  const dt=age-shots[i],fraction=i+2<shots.length?dt/(shots[i+2]-shots[i]):
    9*(1-Math.exp(-dt/9))/(shots[i]-shots[i-2]);
  return pitch*((i-first)/2+fraction);
}
export const rotaryHeat=(g:Rotary,t:number)=>{
  const cooling=clamp01((t-g.end)/(g.recover-g.end));
  if(g.mode==='spin')return .8+.2*(clamp01((t-g.start)/(g.end-g.start))-cooling);
  return ((g.hot ? 0.5 : 0)+.5*clamp01((t-g.start)/(g.end-g.start)))*(g.hot?1-cooling:1);
};
// A full turn with a surge halfway round. Integrate only the current tick
// so a new host can resume from the chassis bearing in the checkpoint.
export function spinTravel(g:Rotary,t:number){
  const a=2*Math.PI*clamp01((t-g.fire)/(g.end-g.fire));
  return g.side*(a-.32*Math.sin(a));
}
export function radiatorOpen(op:Operation|undefined,id:number,kind?:string){
  if(kind==='squall'&&op?.polar&&op.polar.stoppedUntil>op.tick)return true;
  const g=op?.ranged;
  return !!(op&&g&&'mode' in g&&g.source===id&&g.hot&&op.tick>=g.end);
}
export function gapAt(g:Rotary,tick:number){
  const u=clamp01((tick-g.fire)/(g.end-g.fire));
  return g.mode==='corridor'?g.side*(u*2-1)*2.75:0;
}
// The opening at the driver's range trails the barrels by the time of flight.
export function markedGap(g:Rotary,tick:number){
  const gun=rotarySpec(g.variant);
  const flight=Math.max(0,g.range-gun.mount-gun.length)*60/gun.speed;
  return gapAt(g,tick-flight);
}
export function gunOffline(op:Operation,side:number){
  return op.polar?.guns?.[side<0?0:1].hp===0;
}
export function rotorRay(g:Rotary,side:number,tick:number,op?:Operation){
  const u=clamp01((tick-g.fire)/(g.end-g.fire));
  const spec=rotarySpec(g.variant);
  const d=g.range-spec.mount;
  const pivot=offset(offset(g.origin,g.angle,spec.mount),g.angle+Math.PI/2,side*spec.pivot);
  let aim=0;
  switch(g.mode){
    case 'spin':aim=side*spec.pivot;break;
    case 'pin':aim=side*.36;break;
    case 'split':aim=side*(2.8-1.32*Math.sin(Math.PI*u));break;
    case 'corridor':aim=gapAt(g,tick)+side*1.72;break;
    case 'return':aim=-g.side*Math.cos(2*Math.PI*u)*d*.69+side*.89;break;
    case 'rain':aim=side*(1.58+1.45*Math.cos(3.5*Math.PI*u));break;
    case 'cross':aim=side*(4.85-8.85*u);break;
    case 'sweep':aim=g.side*(2*u-1)*d*.82+side*1.08;break;
    case 'orbit':aim=g.variant===3?side*(1.63+1.25*Math.cos(u*4*Math.PI)):
      side*1.08+g.side*Math.sin(u*2*Math.PI)*1.21;break;
    case 'escape':aim=side*(.14+u*u*1.84);break;
  }
  // A lone gun cannot sweep across the broken feed's half of the lane.
  if(op&&gunOffline(op,-side))aim=side*Math.max(.9,side*aim);
  const angle=g.angle+Math.atan2(aim-side*spec.pivot,d);
  return {angle,pivot,tip:{...offset(pivot,angle,spec.length),y:spec.height+spec.drumRadius+GUN.rootY,barrel:side<0?0:1,speed:spec.speed}};
}
export function rotorHint(g:Rotary,t:number){
  if(g.mode==='spin')return t>=g.end?'БЕЙ · ×1,75':'КРУГОВОЙ ОГОНЬ';
  if(t>=g.end)return g.hot?'ПЕРЕГРЕВ · УРОН ×1,75':'СМЕНА ПОЗИЦИИ';
  if(g.mode==='return')return t<(g.fire+g.end)/2?'ДУГА · БУДЕТ ВОЗВРАТ':'ОБРАТНЫЙ ХОД';
  return ({pin:'ОЧЕРЕДЬ · ВБОК',split:'В ПРОСВЕТ',corridor:'ЗА ПРОСВЕТОМ',
    rain:'ОЧЕРЕДЬ · ВБОК',cross:'НОЖНИЦЫ · ВЫЙДИ ИЗ ЦЕНТРА',sweep:'ЗАЧИСТКА · ЗА УКРЫТИЕ',
    orbit:'ОБХОД · СМЕНИ ФЛАНГ',escape:'ОТХОД · ВБОК'} as const)[g.mode];
}
