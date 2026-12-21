import { FIELDS } from './arenas';
import { disabled } from './launch-shape';
import { siegeHint } from './siege-shape';
import { clamp01, offset } from './melee-shape';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';

export const CORE={align:18,open:99,step:18,tip:4.53,height:2.55,width:.43,gap:.53,edge:.33,extent:35};
export const warnings={cross:84,salvo:84,turn:90,ring:96};
export const spans={cross:15,salvo:148,turn:150,ring:167};
export type Pattern=keyof typeof spans;
export interface Strike {
  kind:Pattern; source:number; target:number; origin:Point; angle:number; sweep:number;
  start:number; lock:number; fire:number; end:number; recover:number; hit:number[];
}
export interface Fortress {
  stage:number; since:number; series:number; guards:number; direction:number; angle:number;
}
export const fortress=():Fortress=>({stage:0,since:0,series:0,guards:0,direction:1,angle:0});
export const pattern=(phase:number,n:number):Pattern=>phase===3?'ring':phase===2?'turn':n%2?'cross':'salvo';
export const bearing=(p:Point,q:Point)=>Math.atan2(q.x-p.x,q.z-p.z);
export const signed=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export const azimuth=(a:Strike,t:number)=>a.angle+a.sweep*clamp01((t-a.fire)/(a.end-a.fire));
export const waveRadius=(a:Strike,t:number)=>CORE.tip+(CORE.extent-CORE.tip)*clamp01((t-a.fire)/(a.end-a.fire-1));
export const port=(p:Point,angle:number,i:number)=>({...offset(p,angle+i*Math.PI/2,CORE.tip),y:CORE.height,barrel:i});
export const shieldActive=(op:Operation)=>!!op.fort?.stage&&op.phase<=2&&!op.issued&&!op.changingUntil&&
  op.tick-op.fort.since<(disabled(op,1)?120:240)&&(!op.attack||op.tick<op.attack.end);
export function protection(op:Operation,e:Point,p:Point){
  if(!shieldActive(op)||Math.abs(p.x-e.x)<=Math.abs(p.z-e.z))return 1;
  return disabled(op,1) ? 0.8 : 0.6;
}
export function safeGap(a:Strike,p:Point,r=.64){
  const d=Math.hypot(p.x-a.origin.x,p.z-a.origin.z);
  return Math.abs(signed(bearing(a.origin,p)-a.angle))+Math.asin(Math.min(1,(r+CORE.edge)/Math.max(.01,d)))<=CORE.gap;
}
export function ringTouches(a:Strike,t:number,p:Point,r=.64){
  return Math.abs(Math.hypot(p.x-a.origin.x,p.z-a.origin.z)-waveRadius(a,t))<=CORE.edge+r&&!safeGap(a,p,r);
}
// One function clips the same four finite beams for collision, host and client.
// Only permanent cover stops a beam, so a crate breaking never extends a locked ray.
export function beams(s:Pick<Simulation,'obstacles'|'arenaBounds'>,a:Strike,t:number){
  const yaw=azimuth(a,t);
  return [0,1,2,3].map(i=>{
    const angle=yaw+i*Math.PI/2,x=Math.sin(angle),z=Math.cos(angle);
    const tip=port(a.origin,yaw,i);
    let length=CORE.extent;
    for(const edge of FIELDS[8].sides){
      const v=x*edge.nx+z*edge.nz;
      if(v<0)length=Math.min(length,(edge.offset-tip.x*edge.nx-tip.z*edge.nz)/v);
    }
    for(const o of s.obstacles){
      if(o.kind!=='cover')continue;
      let lo=0,hi=length;
      for(const [v,d,w] of [[x,o.x-tip.x,o.w/2+CORE.width],[z,o.z-tip.z,o.d/2+CORE.width]]){
        if(Math.abs(v)<1e-8){if(Math.abs(d)>w)hi=-1;continue;}
        lo=Math.max(lo,d/v-w/Math.abs(v));hi=Math.min(hi,d/v+w/Math.abs(v));
      }
      if(lo<=hi)length=lo;
    }
    return {tip,angle,length:Math.max(0,length)};
  });
}
export function touches(ray:ReturnType<typeof beams>[number],p:Point,r=.64){
  const x=p.x-ray.tip.x,z=p.z-ray.tip.z,s=Math.sin(ray.angle),c=Math.cos(ray.angle);
  const u=x*s+z*c,v=x*c-z*s;
  return ray.length>0&&Math.hypot(Math.max(0,-u,u-ray.length),Math.max(0,Math.abs(v)-CORE.width))<=r;
}
export function coreHint(op:Operation){
  if(op.siege)return siegeHint(op);
  const a=op.attack;
  if(op.changingUntil)return 'ПЕРЕСТРОЙКА';
  if(!a)return op.next>op.tick?'СЛЕДИ ЗА МЕТКАМИ':'';
  if(op.tick>=a.end)return a.kind==='ring'&&op.tick>=a.recover-42?'СБРОС · ОТОЙДИ':'ЯДРО ×1,5 · '+(Math.ceil((a.recover-op.tick)/6)/10).toFixed(1).replace('.',',')+' с';
  if(a.kind==='ring')return 'В ПРОСВЕТ';
  if(a.kind==='turn')return a.sweep>0?'ПО ДУГЕ ↺':'ПО ДУГЕ ↻';
  return a.kind==='cross'?'КРЕСТ · ПО ДИАГОНАЛИ':'ПО ОЧЕРЕДИ · ВБОК';
}
