import { clamp01, offset } from './melee-shape';
import { localPoint, type Volley } from './ranged-shape';
import type { Point, Simulation } from './simulation';
import type { Operation } from './operation';
import { blockadeScale, screenScale } from './boss-size';
import { GUN } from './weapons';

export const VISE={
  scale:1,health:[0,5,8.5,14,17.5],phase:.6,wing:4.5,depth:.52,front:3.65,travel:3.1,
  drive:145,repair:360,gun:225,clutch:148,capacity:100,arc:.63,reach:15,
  mount:2.13,breech:.84,barrel:3.32,height:2.9,speed:17,traverse:1.12,sight:24,trackSpeed:13,
  solidLift:.72,retract:14,approach:25,standOff:5.9,minReach:7,pressLock:66,gunLock:21,impulse:{speed:15,duration:.1},
  pull:{near:4.5,far:12.5,arc:.31,speed:1.2,windup:21,release:18},
};
// World-space dimensions are shared by the simulation, sights and model.
function scaledRig(k:number){
  return {...VISE,scale:k,wing:VISE.wing*k,depth:VISE.depth*k,front:VISE.front*k,travel:VISE.travel*k,
    mount:VISE.mount*k,breech:VISE.breech*k,barrel:VISE.barrel*k,height:VISE.height*k,standOff:VISE.standOff*k};
}
const SCREEN={
  ...scaledRig(screenScale),health:[0,2,3.8,8,13],speed:15,drive:72,gun:135,clutch:70,
};
const BLOCKADE={
  ...scaledRig(blockadeScale),health:[0,4.4,7.5,11.5,15],speed:20,arc:.91,minReach:8,
};
export const viseSpec=(variant:number)=>variant===1?SCREEN:variant===3?BLOCKADE:VISE;
export const SURGE={gap:1.52,range:11.5,delay:20,travel:30,stroke:12,firstShot:30,expose:26};
export interface Arm {hp:number;gun:number;repair:number}
// A chase lock is a fixed world point. The muzzle follows the moving hull.
export interface ChaseShot extends Point {source:number;side:number;fire:number}
export const chaseReload=(phase:number)=>phase===2?14:21;
export interface Vise {charge:number;arms:Arm[];chase?:ChaseShot}
export type Action='repel'|'press'|'clamp'|'discharge';
export interface GunSight extends Point {range:number}
export interface Press {
  variant:number;action:Action;reach:number;aim:number[];sights:(GunSight|null)[];
  hit:number[];clutch:number;jam?:'drive'|'wall';
}
export interface Stroke extends Volley {
  kind:'barrier';split:boolean;first:number;press:Press;
}
export function vise(variant:number):Vise{
  const spec=viseSpec(variant);
  return {charge:0,arms:[-1,1].map(()=>({hp:spec.drive,gun:spec.gun,repair:0}))};
}
export const indexOfArm=(side:number)=>side<0?0:1;
export const isStroke=(g:Operation['ranged']):g is Stroke=>g?.kind==='barrier'&&!!g.press;
export function pullStage(g:Stroke,t:number,v:Vise){
  if(g.press.action!=='clamp'||g.press.jam||t>=g.fire-VISE.pull.release||v.arms.some(a=>!a.hp))return 'off';
  return t<g.start+VISE.pull.windup?'warning':'active';
}
export function inPullField(s:Simulation,g:Stroke,p:Point){
  const {x,z}=local(g.origin,g.angle,p),d=Math.hypot(x,z);
  const {near,far,arc}=VISE.pull;
  return d>near&&d<=far&&z>=d*Math.cos(arc)&&s.lineOfSight(g.origin,p,.06);
}
export function schedule(action:Action,fast:boolean,start:number){
  if(action==='repel'){
    const fire=start+(fast?108:120);
    const end=fire+SURGE.travel+1+(fast?SURGE.delay:0);
    return {start,fire,end,recover:end+84};
  }
  const fire=start+(action==='discharge'?fast?56:66:action==='clamp'?fast?80:94:fast?112:130);
  const end=fire+(action==='discharge'?1:action==='clamp'?fast?25:16:13);
  return {start,fire,end,recover:end+(action==='discharge'?105:fast?47:61)};
}
export const jamTime=84;
// Alternating mounts, in ticks from the start of the windup. The final
// pause leaves the shield impact and the closing jaws readable.
const bursts={
  repel:[[38,72],[SURGE.firstShot,56]],
  press:[[34,56,90,112],[28,44,66,82,98]],
  clamp:[[36,64],[30,46,62]],
  discharge:[[],[]],
} as const;
export function gunWindow(g:Stroke,side:number,t:number){
  const times=bursts[g.press.action][g.split?1:0];
  let last=0,next=0,pending=0;
  if(!g.press.jam)for(let i=side===g.first?0:1;i<times.length;i+=2){
    const shot=g.start+times[i];
    if(shot<=t)last=shot;
    if(shot>=t){
      if(!next)next=shot;
      pending++;
    }
  }
  return {last,next,pending};
}
function muzzle(root:Point,side:number,angle:number,spec:typeof VISE){
  const tip={...offset(root,angle,spec.barrel),y:GUN.rootY+spec.height,speed:spec.speed,barrel:indexOfArm(side)};
  return {root,tip,angle};
}
export function cannon(g:Stroke,side:number){
  const spec=viseSpec(g.press.variant);
  const root=localPoint(g.origin,g.angle,side*spec.mount,spec.breech);
  return muzzle(root,side,g.angle+g.press.aim[indexOfArm(side)],spec);
}
export function chaseMount(e:Point&{angle:number},side:number){
  return localPoint(e,e.angle,side*BLOCKADE.mount,BLOCKADE.breech);
}
export function chaseCannon(e:Point&{angle:number},shot:ChaseShot){
  const root=chaseMount(e,shot.side);
  const bearing=Math.atan2(shot.x-root.x,shot.z-root.z)-e.angle;
  const turn=Math.atan2(Math.sin(bearing),Math.cos(bearing));
  const aim=Math.max(-VISE.traverse,Math.min(VISE.traverse,turn));
  const range=Math.hypot(shot.x-root.x,shot.z-root.z)-BLOCKADE.barrel;
  return {...muzzle(root,shot.side,e.angle+aim,BLOCKADE),aim,range,aligned:aim===turn&&range>0};
}
export function local(origin:Point,a:number,p:Point){
  const dx=p.x-origin.x,dz=p.z-origin.z,c=Math.cos(a),s=Math.sin(a);
  return {x:dx*c-dz*s,z:dx*s+dz*c};
}
const smooth=(n:number)=>{const u=clamp01(n);return u*u*(3-2*u);};
export const clutchExposed=(g:Stroke,t:number)=>!g.press.jam&&t<g.fire&&
  (g.press.action==='clamp'||g.press.action==='repel'&&g.split&&t>=g.start+SURGE.expose);
// The front travels with the piston for the first 12 ticks, then leaves
// the plate. Both the ground marks and the damage use this same front.
export function surge(g:Stroke,side:number,t:number){
  const fire=g.fire+(g.split&&side!==g.first?SURGE.delay:0),age=t-fire;
  const inner=g.split?SURGE.gap:0;
  const ram=smooth(age/SURGE.stroke);
  const edge=SCREEN.front+SCREEN.travel;
  const z=SCREEN.front+ram*SCREEN.travel+
    clamp01((age-SURGE.stroke)/(SURGE.travel-SURGE.stroke))*(SURGE.range-edge);
  return {age,inner,outer:inner+SCREEN.wing,z,ram,active:age>=0&&age<=SURGE.travel};
}
export function wing(g:Stroke,side:number,t:number){
  const {action,reach,variant}=g.press,spec=viseSpec(variant);
  const age=Math.min(g.end,t)-g.start;
  const wait=side===g.first?0:8;
  const release=smooth((t-g.end)/VISE.retract);
  const lift=smooth((age-wait)/18)*(1-release);
  const clamp=action==='clamp';
  const out=clamp?smooth((age-13-wait)/27)*(1-release):0;
  const squeeze=clamp?smooth((Math.min(t,g.end)-g.fire-(g.split&&wait?9:0))/16):0;
  const wave=action==='repel'?surge(g,side,Math.min(t,g.end)):undefined;
  const thrust=wave?wave.ram*(1-smooth((wave.age-SURGE.stroke)/18))*(1-release):
    action==='press'?smooth((Math.min(t,g.end)-g.fire)/12)*(1-release):0;
  const gap=wave?wave.inner*lift:variant===3&&action==='discharge'?1.55*lift:0;
  const x=side*(spec.wing/2+gap+spec.scale*out*(1.93-3.64*squeeze));
  const z=spec.front+out*(reach-spec.front)+thrust*spec.travel;
  const yaw=-side*out*Math.PI/2;
  const center=localPoint(g.origin,g.angle,x,z);
  const box={...center,id:0,kind:'cover' as const,hp:Infinity,w:spec.wing,d:spec.depth,yaw:g.angle+yaw};
  return {x,z,yaw,lift,box,active:lift>=VISE.solidLift&&t<g.end};
}
export function dischargeSectors(g:Stroke,v:Vise){
  if(g.press.variant===2)return [{from:-VISE.arc,to:VISE.arc}];
  const gap=.21,outer=BLOCKADE.arc;
  return [{from:-outer,to:-gap},{from:gap,to:outer}].filter((_,i)=>v.arms[i].hp>0);
}
export function coreOpen(g:Stroke,t:number){
  return t>=g.end&&(g.press.action==='discharge'||!!g.press.jam);
}
export function viseHint(g:Stroke,t:number,v:Vise){
  if(coreOpen(g,t))return g.press.jam?'КЛИН · БЕЙ ×2':'ЯДРО · БЕЙ ×2';
  if(t>=g.end)return g.press.action==='repel'?'ЩИТ ОПУЩЕН · ОГОНЬ!':'ЩИТ ОПУЩЕН';
  if(g.press.action==='repel'){
    if(!v.arms[0].hp||!v.arms[1].hp)return 'ПРОЛОМ · ОГОНЬ!';
    if(g.split)return 'В ПРОСВЕТ · БЕЙ В ЦЕНТР';
    return t>=g.fire-VISE.pressLock?'ВОЛНА · УЙДИ ВБОК':'БЕЙ В КРАСНЫЙ ПРИВОД';
  }
  if(g.press.action==='discharge')return g.press.variant===3?'РАЗРЯД · В ПРОСВЕТ':'РАЗРЯД · ВБОК!';
  if(pullStage(g,t,v)==='active')return 'ТЯГА · БЕЙ В ЦЕНТР';
  if(g.press.action==='clamp')return t<g.fire?'ТИСКИ · БЕЙ В ЦЕНТР':'ВЫЙДИ ИЗ ЗАХВАТА';
  return t>=g.fire-VISE.pressLock?'УДАР · ВБОК!':'ОБОЙДИ ИЛИ БЕЙ В КРАЯ';
}
