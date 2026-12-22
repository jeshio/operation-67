import type { Obstacle } from './config';
import type { Enemy, Point } from './simulation';
import type { Operation } from './operation';
import { clamp01, offset } from './melee-shape';
import { localPoint } from './ranged-shape';
import { bay, exposed, hinge, progress } from './factory-shape';

export const DOCK={
  width:9,length:7,pipeX:2.67,pipeZ:-2.05,pipeY:5.84,health:[0,.8,1.47,2.04,2.55],
  armour:[90,90,135,135,105],repair:255,forge:240,hot:132,boost:360,
  lift:120,flight:62,drop:24,blast:3.25,swing:8.6,reach:13,grace:46,
  rupture:2.75,clear:3.9,choice:4.55,
  memory:240,groupHits:15,stationary:60,
} as const;
export const heavyTimes={
  throw:[DOCK.lift,DOCK.flight],press:[76,29],ram:[65,55],
  magnet:[83,16],weld:[61,98],swing:[85,176],
} as const;
export type Tool=keyof typeof heavyTimes;
export interface Lift {
  mode:Tool;start:number;fire:number;end:number;angle:number;
  origin:Point;target:Point;victims:number[];
  cargo?:{id:number;w:number;d:number;hp:number;x:number;z:number};
  cut?:{at:number;y:number;by:number;x:number;z:number};
}
export interface DockDriver extends Point {
  id:number;stillSince:number;weak?:number;
  damage:{at:number;amount:number}[];
}
export interface Arsenal {
  drivers:DockDriver[];
  born:number;next:number;order:number;load?:Lift;
  speed:number;travel:number;guns:{angle:number;fired:number}[];
  parts:{hp:number;until:number}[];
  heat:number;hot:number;boost:number;
  last?:Point&{id:number;vx:number;vz:number};
  hits:{id:number;until:number}[];
}
export function arsenal():Arsenal{
  return {born:0,next:0,order:0,speed:0,travel:0,hot:0,boost:0,heat:0,hits:[],drivers:[],
    parts:DOCK.armour.map((hp,i)=>({hp:i===4?0:hp,until:0})),
    guns:Array.from({length:3},()=>({angle:0,fired:0}))};
}
export const freight=(id:number)=>id>=500&&id<512;
export const dockFreight=(o:Obstacle)=>o.kind==='crate'&&freight(o.id);
export const dockHull=(e:Point&{bodyAngle:number}):Obstacle=>({x:e.x,z:e.z,w:DOCK.width,d:DOCK.length,
  yaw:e.bodyAngle,id:0,kind:'cover',hp:Infinity});
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export const wrap=(n:number)=>Math.atan2(Math.sin(n),Math.cos(n));
export const bearing=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
export const progressAt=(t:number,start:number,duration:number)=>clamp01((t-start)/duration);
const ease=(n:number)=>n*n*(3-2*n);
export const sweep=(m:Lift,t:number)=>m.angle+(progressAt(t,m.fire,m.end-m.fire)-.5)*(m.mode==='weld'?1.82:Math.PI*2);
export const claw=(m:Lift,t:number)=>{
  const angle=sweep(m,t);
  return offset(m.origin,angle,DOCK.swing);
};
export const fireJet=(m:Lift,t:number)=>offset(m.origin,sweep(m,t),DOCK.reach);
export function loadAt(m:Lift,t:number){
  if(m.cut){
    const u=progressAt(t,m.cut.at,DOCK.drop);
    return {x:m.cut.x,z:m.cut.z,y:m.cut.y*(1-u*u)};
  }
  const pendulum=m.mode==='swing',from=m.cargo??m.origin;
  const u=progressAt(t,m.start,m.fire-m.start);
  const destination=pendulum?claw(m,t):m.origin;
  const f=ease(clamp01((u-.24)*2.18));
  const release=progressAt(t,m.fire,m.end-m.fire);
  const x=from.x+(destination.x-from.x)*f,z=from.z+(destination.z-from.z)*f;
  if(pendulum)return {x,z,y:Math.max(.2,5*Math.sin(u*Math.PI))};
  return {x:x+(m.target.x-x)*release,z:z+(m.target.z-z)*release,
    y:6*ease(clamp01(u*2.55))*(1-release)+20*release*(1-release)};
}
export function gunBase(e:Point&{bodyAngle:number},i:number){
  return localPoint(e,e.bodyAngle,i===2?0:i?3.19:-3.19,i===2?2.97:3.39);
}
export function partMount(e:Point&{bodyAngle:number},i:number){
  return i<2||i===4?gunBase(e,i===4?2:i):localPoint(e,e.bodyAngle,i===2?-4.13:4.13,-1.94);
}
export function gunTip(e:Point&{bodyAngle:number},i:number,a:number){
  return {...offset(gunBase(e,i),a,i===2?2:1.65),y:i===2?4.4:2.72,barrel:i,speed:19};
}
export function vulnerableCable(m:Lift,t:number){
  return !!m.cargo&&!m.cut&&t>=m.start+16&&(t<m.fire||m.mode==='swing');
}
export type Fixture={kind:'rope'|'tank'|'joint'|'part';p:Point&{y?:number};r:number;index:number};
// Collision, aiming marks and model mounts all refer to the same moving deck.
export function fixtures(op:Operation,e:Pick<Enemy,'x'|'z'|'bodyAngle'>){
  const a=op.arsenal!,t=op.tick,m=a.load,g=op.production!.cycle;
  const list:Fixture[]=[];
  if(m&&vulnerableCable(m,t)){
    list.push({kind:'rope',p:loadAt(m,t),r:1.21,index:0});
    list.push({kind:'rope',p:localPoint(e,e.bodyAngle,-1.34,3.94),r:.88,index:0});
  }
  if(g?.kind==='batch')g.lines.forEach((l,index)=>{
    if(!exposed(l,t))return;
    list.push({kind:'joint',p:hinge(g,l),r:.85,index});
    if(progress(l,t)>=.65)list.push({kind:'tank',p:bay(g,l),r:1.13,index});
  });
  a.parts.forEach((part,i)=>{
    if(!part.hp)return;
    const p=partMount(e,i);
    list.push({kind:'part',p,r:i===4 ? 0.93 : 1.14,index:i});
  });
  return list;
}
export const labels:Record<Tool,string>={
  throw:'БРОСОК',ram:'ТАРАН',swing:'МАЯТНИК',magnet:'МАГНИТ',weld:'СВАРКА',press:'ПРЕСС'
};
export function arsenalHint(op:Operation){
  const a=op.arsenal!,m=a.load,t=op.tick;
  if(t<a.hot)return 'КОТЁЛ ОТКРЫТ · ×2';
  if(m?.cut)return 'ТРОС ПЕРЕБИТ';
  if(m&&vulnerableCable(m,t)){
    if(m.mode==='swing')return 'МАЯТНИК · СБЕЙ ГРУЗ';
    return t-m.start<DOCK.lift*.53?'ГРУЗ ПОДНЯТ':'ПЕРЕБЕЙ ТРОС';
  }
  const g=op.production?.cycle;
  if(!m&&g?.kind==='batch'&&g.lines.some(l=>exposed(l,t)&&progress(l,t)>=.65))return 'ВЗОРВИ ТАНК В ЦЕХУ';
  if(m)return labels[m.mode]+(m.mode==='throw'||m.mode==='press'?' · УХОДИ':m.mode==='ram'?' · ВБОК':'');
  if(a.boost>t)return 'ФОРСАЖ ЦЕХОВ';
  return g?.kind==='batch'&&g.lines.some(l=>exposed(l,t))?'БЕЙ ПО ШАРНИРАМ':'ВЫБЕЙ ПУШКИ';
}
