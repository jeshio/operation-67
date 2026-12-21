import type { Operation } from './operation';
import type { Point } from './simulation';
import type { Salvo } from './ranged-shape';
import { GUN } from './weapons';

export const HURRICANE={
  width:7,length:9.8,guardRange:7.6,guardFlight:54,
  rackHP:230,radarHP:155,rackRepair:270,radarRepair:420,grace:60,
  radius:1.9,guardRadius:1.9,fireRadius:.86,fireHalf:4.3,fireLife:240,fireLimit:2,fireDamage:10,
  clusterRadius:5.2,splitHeight:7,petals:7,fall:39,petalRadius:1.14,
  lock:90,stagger:48,seekerLife:360,seekerSpeed:11,seekerTurn:.062,seekerRadius:.68,coast:3.65,
  low:48,seekerDamage:45,returnDamage:150,turn:.021,pace:1.25,
  reload:180,fastReload:120,panicFire:240,overheat:150,split:33,
  rupture:2.48,clear:4,choice:4.9,
} as const;
export type Pattern='track'|'cluster'|'hunt'|'lastHunt'|'front'|'cross'|'panic';
export interface Battery {pattern:Pattern; phase:number; first:number; count:number; sweep:number; aim:number; locks?:(number|null)[]}
export type Barrage=Salvo&{battery:Battery};
export interface Fuel extends Point {angle:number;half:number;until:number;source:number}
export interface Seeker extends Point {slot:number;armed:boolean;angle:number;start:number;source:number;target:number}
export interface Hurricane {
  parts:{hp:number;until:number}[];
  sequence:number; hunts:number; radar:number; turn:number; speed:number; travel:number; stunUntil:number; guard:number; bearing:number;
  motion?:Point&{vx:number;vz:number};
  hits:{id:number;until:number}[];
  burns:Fuel[]; guided:Seeker[];
}
export const seekersOf=(op?:Operation)=>op?.pole?.guided??op?.hurricane?.guided??op?.thunder?.guided;
export const partHP=(i:number)=>i===1?HURRICANE.radarHP:HURRICANE.rackHP;
export function hurricane():Hurricane{
  return {parts:[0,1,2].map(i=>({hp:partHP(i),until:0})),radar:0,turn:0,speed:0,travel:0,stunUntil:0,guard:0,bearing:0,sequence:0,hunts:0,hits:[],burns:[],guided:[]};
}
export const barrage=(op:Operation)=>op.ranged?.kind==='hail'&&op.ranged.battery?op.ranged as Barrage:undefined;
export function battery(phase:number,sequence:number,panic:boolean,final=false):Battery{
  const cycle:Pattern[]=phase===1?['track','hunt','cluster','front']:['cross','hunt','front','track'];
  const pattern=final?'lastHunt':panic?'panic':cycle[sequence%cycle.length];
  const count=pattern==='hunt'||pattern==='lastHunt'?0:pattern==='cluster'?1:pattern==='cross'?20:panic?24:12;
  return {pattern,phase,sweep:0,aim:0,count,first:sequence%2?1:-1};
}
export const closeDefence=(b:Battery)=>b.phase===2&&b.pattern==='track';
export const hunt=(b:Battery)=>b.pattern==='hunt'||b.pattern==='lastHunt';
// One pass through the locked crew, then one extra launch (two in the emergency).
// Keep the slots stable, including an empty slot if its driver leaves.
export const missiles=(b:Battery)=>hunt(b)?(b.locks?.length??1)+(b.pattern==='lastHunt'?2:1):0;
export const stagger=(b:Battery)=>b.locks&&b.locks.length>1?HURRICANE.stagger/2:HURRICANE.stagger;
export const lastLaunch=(b:Battery)=>(missiles(b)-1)*stagger(b);
export const lockedDriver=(b:Battery,slot:number)=>b.locks?.[slot%b.locks.length];
export function incomingMissiles(op:Operation,g:Barrage,id:number){
  const b=g.battery;
  let count=op.hurricane!.guided.filter(q=>q.target===id).length;
  for(let i=0;i<missiles(b);i++)if(lockedDriver(b,i)===id&&op.tick<g.fire+i*stagger(b))count++;
  return count;
}
export const stunned=(op:Operation)=>(op.hurricane?.stunUntil??0)>op.tick;
export function huntArmor(op:Operation){
  const g=barrage(op);
  return !g||!hunt(g.battery)||op.tick>=g.end?1:op.tick<g.fire ? 0.6 : 0.75;
}
export const diveAt=(q:Seeker)=>'dive' in q&&typeof q.dive==='number'?q.dive:HURRICANE.low;
export const lowFlight=(q:Seeker,t:number)=>t-q.start>=diveAt(q);
// The descending missile can be intercepted before it reaches tank height.
export const canIntercept=(q:Seeker,t:number)=>t-q.start>=Math.max(HURRICANE.low,diveAt(q)-24);
const liftDelay=10,thrustRamp=22;
export const thrust=(age:number)=>Math.max(0,Math.min(1,(age-liftDelay)/thrustRamp));
export function seekerY(age:number,q?:Seeker){
  const t=Math.min(1,Math.max(0,age/(q?diveAt(q):HURRICANE.low)));
  if(q&&'dive' in q)return 1.1+3.1*(1-t)*(1-t)+4.6*Math.sin(Math.PI*t);
  return 1.1+(GUN.rootY+.88+14*t+80*t*t)*(1-t)**2;
}
export const rocketDamage=(b:Battery)=>b.pattern==='panic'?40:b.phase===1?28:34;
export const overheated=(op:Operation)=>{
  const g=barrage(op);
  return !!g&&!stunned(op)&&(g.battery.pattern==='panic'||g.battery.pattern==='lastHunt')&&op.tick>=g.end&&op.tick<g.recover;
};
// Each bank fires six rockets. Only the second predicts the escape route.
export const bank=(b:Battery,i:number)=>b.first*((b.pattern==='cross'||b.pattern==='panic'?i:Math.floor(i/6))%2?-1:1);
export const tube=(b:Battery,i:number)=>b.pattern==='cross'||b.pattern==='panic'?Math.floor(i/2):i%6;
export function roundIndex(b:Battery,side:number,n:number){
  const offset=side===b.first?0:1;
  return b.pattern==='cross'||b.pattern==='panic'?2*n+offset:n>=6?b.count:offset*6+n;
}
export const misfire=(b:Battery,i:number,broken:boolean)=>b.pattern==='panic'&&(i%8===3||broken&&i===10);
export function payload(b:Battery,i:number){
  if(b.pattern==='panic'){
    if(i===5)return 'cluster';
    // Lay the fire early so its last damaging tick precedes the overheat.
    if(i===1)return 'fuel';
    if(i%2)return 'stray';
  }
  if(b.pattern==='cluster'||b.pattern==='front'&&b.phase===2&&i===2)return 'cluster';
  if(b.pattern==='front'&&i===9)return 'fuel';
}
export function ignition(b:Battery,i:number){
  if(b.pattern==='panic')return Math.round(i*(HURRICANE.panicFire-1)/(b.count-1));
  if(b.pattern==='cross')return 4*i;
  return (i>=6?(b.phase===1?60:54):0)+i%6*(b.pattern==='front'?2:5);
}
export function airtime(b:Battery,i:number){
  if(payload(b,i)==='cluster')return HURRICANE.split;
  if(b.pattern==='front')return 60-i%6*2;
  if(b.pattern==='panic')return 48+i%4*2;
  return b.pattern==='cross'?54:57-i%3*3;
}
export function timing(b:Battery,start:number){
  const panic=b.pattern==='panic',fire=start+(hunt(b)?HURRICANE.lock:panic?18:36);
  let end=fire+(hunt(b)?lastLaunch(b)+HURRICANE.seekerLife:0);
  for(let i=0;i<b.count;i++){
    const fall=payload(b,i)==='cluster'?HURRICANE.fall:0;
    end=Math.max(end,fire+ignition(b,i)+airtime(b,i)+fall);
  }
  const pause=panic||b.pattern==='lastHunt'?HURRICANE.overheat:hunt(b)||b.phase===1?HURRICANE.reload:HURRICANE.fastReload;
  return {fire,end,recover:end+pause};
}
export function relative(p:Point,a:number,x:number,z:number):Point{
  return {x:p.x+x*Math.cos(a)+z*Math.sin(a),z:p.z+z*Math.cos(a)-x*Math.sin(a)};
}
export const rackYaw=(b:Battery,side:number)=>b.aim+side*(b.pattern==='cross' ? 0.48 : b.pattern==='front' ? 0.22 : 0.07);
export const rackPitch=1.04;
export const pivot=(side:number)=>({x:side*1.71,y:2.36,z:-.78});
export const cell=(n:number)=>({x:(n%4-1.5)*.61,y:(Math.floor(n/4)-1)*.61});
export function muzzle(g:Barrage,i:number,broken=false){
  const side=bank(g.battery,i),base=pivot(side),p=cell(tube(g.battery,i));
  const origin=relative(g.origin,g.angle,base.x,base.z),a=g.angle+rackYaw(g.battery,side);
  const c=Math.cos(rackPitch),s=Math.sin(rackPitch);
  return {...relative(origin,a,p.x,2.26*c-p.y*s),y:GUN.rootY+base.y+p.y*c+2.26*s-(broken ? 0.42 : 0)};
}
export function inFuel(p:Point,f:Pick<Fuel,'x'|'z'|'angle'|'half'>,margin=0){
  const dx=p.x-f.x,dz=p.z-f.z,c=Math.cos(f.angle),s=Math.sin(f.angle);
  return Math.abs(dx*s+dz*c)<=f.half+margin&&Math.abs(dx*c-dz*s)<=HURRICANE.fireRadius+margin;
}
export const mortarCell=(i:number)=>({x:i<3?-2.63:2.63,z:2.04+(i%3)*.64});
// Only the last four pairs reach the driver's lane. Keep the marked path
// inside the tested side passage and freeze it with the first launch.
export const passage=(g:Barrage,pair:number)=>relative(g.center,g.angle,g.battery.sweep*Math.max(0,pair-4)*.79,0);
export function targetAt(g:Barrage,i:number,h:Hurricane){
  const b=g.battery;
  const kind=payload(b,i),side=bank(b,i);
  const p=h.motion??{...g.center,vx:0,vz:0};
  const lead=h.parts[1].hp?Math.min(.65,airtime(b,i)/60):0;
  const predicted={x:p.x+p.vx*lead,z:p.z+p.vz*lead};
  if(kind==='stray'||misfire(b,i,!h.parts[1+side].hp))return relative(g.center,g.angle+2.4*i,0,3+i%5);
  if(kind==='cluster')return b.phase===1?{...g.center}:predicted;
  if(kind==='fuel')return relative(predicted,g.angle,side*2.7,0);
  if(b.pattern==='front'){
    const row=Math.floor(i/6),spread=(i%6-2.5+b.first*.5)*3.16;
    return relative(side===b.first?g.center:predicted,g.angle,spread,row%2?0:-3.05);
  }
  if(b.pattern==='cross'){
    const pair=Math.floor(i/2),side=bank(b,i);
    // The staggered cut leaves a continuous three metre passage through both curtains.
    return relative(passage(g,pair),g.angle,side*(3.85+(9-pair)*.59),((pair+1)%3-1)*2.74);
  }
  // Lead the second volley down the escape route. Offset the flanking
  // rounds so that a stationary target never receives a stack of six.
  const n=b.pattern==='panic'?tube(b,i)%6:i%6;
  const aim=side===b.first&&i<6&&b.pattern!=='panic'?g.center:predicted;
  return relative(aim,g.angle,[0,2.9,-2.9,0,2.6,-2.6][n]*side,[0,.7,-.7,2.85,-2.45,2.45][n]);
}
export function hurricaneHint(op:Operation,id?:number){
  const h=op.hurricane!,g=barrage(op);
  if(g&&op.tick>=g.end){
    const left=(Math.ceil((g.recover-op.tick)/6)/10).toFixed(1).replace('.',',');
    return (stunned(op)?'ОГЛУШЁН ×2':overheated(op)?'ПЕРЕГРЕВ ×2':'БОРТА ×2')+' · '+left+' С';
  }
  if(h.guard&&op.tick<h.guard+HURRICANE.guardFlight)return 'ОТОЙДИ ОТ БОРТА';
  if(g&&hunt(g.battery)){
    if(!h.parts[1].hp)return 'БЕЗ НАВЕДЕНИЯ';
    if(id!==undefined&&g.battery.locks&&g.battery.locks.length>1){
      const count=incomingMissiles(op,g,id);
      if(!count)return 'ОХОТА · ПРИКРОЙ ОТРЯД';
      if(op.tick<g.fire)return '⚠ ЗАХВАТ · '+(count===1?'1 РАКЕТА':'2 РАКЕТЫ');
    }
    if(op.tick<g.fire)return '⚠ РАКЕТНЫЙ ЗАХВАТ';
    return op.tick-g.fire<90?'ОХОТА · СБЕЙ РАКЕТЫ':'ЗАВЕДИ РАКЕТУ В ГРАДА';
  }
  if(!g)return '';
  const age=op.tick-g.fire;
  if(g.battery.pattern==='front'&&payload(g.battery,2)==='cluster'&&h.parts[1+g.battery.first].hp&&age>=0&&age<ignition(g.battery,2)+HURRICANE.split+HURRICANE.fall)return 'КАССЕТА · ИЩИ ПРОСВЕТ';
  if(g.battery.pattern==='track'&&age>=ignition(g.battery,6)-18)return 'ПЕРЕХВАТ · СМЕНИ КУРС';
  return {track:'ЗАЛП · В СТОРОНУ',cluster:'КАССЕТА · ИЩИ ПРОСВЕТ',hunt:'ОХОТА',lastHunt:'ОХОТА',front:'ВАЛ · ЗА ВЗРЫВАМИ',cross:'КЛЕЩИ · В ПРОСВЕТ',panic:'МЕНЯЙ КУРС'}[g.battery.pattern];
}
