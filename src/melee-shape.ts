import type { Point } from './simulation';
import { sizes } from './boss-size';

// All distances are world metres. No model scaling is applied a second time.
export const DISC={radius:.9,arc:Math.PI*2/3,sweep:39};
export const RAM={radius:sizes.drill.radius,tip:3.5,bit:.93,run:12,drive:45,warning:72,
  open:108,reset:48,turn:33,wing:4.2,width:.55,push:27};
export const ALIGN=18;
export type Machine='saw'|'drill';
export interface ToolMove {
  kind:Machine; source:number; target:number; origin:Point; angle:number;
  start:number; lock:number; fire:number; end:number; recover:number;
  length:number; repeat:boolean; hit:number[];
}
export interface Sweep extends ToolMove {
  kind:'saw'; path:number[];
  mill:Mill;
}
export const millMoves=['cut','rush','intercept','circle','chain'] as const;
export type MillMove=typeof millMoves[number];
export interface Mill {
  variant:number; mode:MillMove; travel:number; side:1|-1; redline:boolean;
  // The industrial saw can shift the whole pass relative to its locked start.
  home?:Point & {gates:number};
  // The second cut advances the chassis a little farther along the same lane.
  back?:number[];
}
// Per-pass damage, before armour and directional modifiers. The health
// multipliers use the peak crew size, as do late arrivals in the campaign.
const saws=[
  {arena:0,align:15,hold:0,transition:48,phase:.6,run:7,chain:10,speed:[4.9,5.7],
    health:[0,6.4,9,19,22],
    warning:{cut:28,rush:31,intercept:31,chain:33,circle:0},
    damage:{cut:32,rush:38,intercept:35,chain:27,circle:0,reverse:0}},
  {arena:6,align:9,hold:18,transition:90,phase:.6,run:9,chain:14,speed:[6.1,6.9,7.7],
    health:[0,9.4,14,30,46],
    warning:{cut:15,rush:16,intercept:16,chain:18,circle:24},
    damage:{cut:65,rush:76,intercept:69,chain:56,circle:82,reverse:52}},
  {arena:3,align:8,hold:14,transition:60,phase:.6,run:9,chain:14,speed:[7.2,8,8.6],
    health:[0,10.5,15,31,41],
    warning:{cut:14,rush:15,intercept:15,chain:16,circle:21},
    damage:{cut:72,rush:76,intercept:74,chain:60,circle:88,reverse:56}},
] as const;
export const sawSpec=(variant:number)=>saws[variant-1];
// Path sampling stays at DISC.sweep subdivisions, independent of pass speed.
export function passTicks(variant:number,mode:MillMove){
  if(variant===3)return mode==='circle'?72:mode==='chain'?33:36;
  return mode==='circle'?84:mode==='rush'||mode==='intercept'?45:DISC.sweep;
}
export function millOpen({variant,mode,redline}:Mill){
  if(variant===1)return 72;
  if(variant===3)return mode==='circle'?62:redline?32:mode==='cut'?52:38;
  return mode==='circle'?84:redline?48:mode==='cut'?72:54;
}
export const millRepeat=(variant:number,mode:MillMove,phase:number)=>variant>1&&(mode==='chain'||mode==='cut'&&phase===2);
export const millLength=(variant:number,mode:MillMove,phase:number)=>mode==='chain'?sawSpec(variant).chain:mode==='circle'?5.5:reach(phase);
export const sweepTicks=(m:Sweep)=>passTicks(m.mill.variant,m.mill.mode);
export interface Charge extends ToolMove {
  kind:'drill'; wall:boolean; wings:number[]; pushed:number[];
}
export type Melee=Sweep|Charge;
export const toolKind=(kind:string):kind is Machine=>kind==='saw'||kind==='drill';
export const offset=(p:Point,a:number,d:number)=>({x:p.x+d*Math.sin(a),z:p.z+d*Math.cos(a)});
export const clamp01=(x:number)=>Math.min(1,Math.max(0,x));
export const reach=(phase:number)=>phase===1?3.6:4.2;
export const steeringTicks=(m:Sweep)=>Math.floor(sweepTicks(m)*.64);
export const firstPassEnd=(m:Sweep)=>m.fire+sweepTicks(m);
export const returnAt=(m:Sweep)=>firstPassEnd(m)+sawSpec(m.mill.variant).hold;
export function guiding(m:Sweep,tick:number){
  if(!m.mill.home||m.hit.includes(m.target))return false;
  const start=m.repeat&&tick>=returnAt(m)?returnAt(m):m.fire;
  return tick>=start&&tick<start+steeringTicks(m);
}
export const swingAt=(m:Sweep,tick:number)=>m.repeat&&tick>=returnAt(m)
  ?1-clamp01((tick-returnAt(m))/sweepTicks(m)):clamp01((tick-m.fire)/sweepTicks(m));
export function sawBase(m:Sweep,u:number,back=false){
  if(!m.mill.travel)return m.origin;
  return offset(m.origin,m.angle,m.mill.travel*(m.mill.back?back?1-u:0:u));
}
export function sawAngle(m:Sweep,u:number){
  const mode=m.mill.mode;
  const arc=mode==='chain'?0:mode==='circle'?2*Math.PI:DISC.arc;
  return m.angle+m.mill.side*arc*(u-.5);
}
export function blade(m:Sweep,u:number,back=false){
  const index=clamp01(u)*DISC.sweep,i=Math.floor(index);
  const path=back&&m.mill.back||m.path;
  const distance=path[i]+((path[i+1]??path[i])-path[i])*(index-i);
  const angle=sawAngle(m,u);
  return {...offset(sawBase(m,u,back),angle,distance),angle,distance};
}
export function drive(m:Charge,tick:number){
  const t=clamp01((tick-m.fire)/RAM.drive);
  return offset(m.origin,m.angle,m.length*t*(.4+.6*t));
}
export const wingStart=(m:Charge)=>m.fire+RAM.drive;
export function mountedBlade(m:Sweep|undefined,tick:number){
  const tip=m?blade(m,swingAt(m,tick),m.repeat&&tick>=returnAt(m)):undefined;
  const angle=tip&&m?tip.angle-m.angle:-1.16;
  const folded=sizes.saw.radius+.25;
  if(m&&tip){
    // Lift the idle blade clear of the floor before folding it across the hull.
    const ease=(x:number)=>x*x*(3-2*x);
    const raise=ease(clamp01((tick-m.start)/(m.lock-m.start))),cool=clamp01((tick-m.end)/(m.recover-m.end));
    const extension=raise*(1-ease(clamp01(cool*2.3)));
    const yaw=raise*(1-ease(clamp01((cool-.24)/.7)));
    const turn=Math.atan2(Math.sin(angle+1.16),Math.cos(angle+1.16));
    return {angle:-1.16+turn*yaw,distance:folded+(tip.distance-folded)*extension,extension};
  }
  return {angle,distance:folded,extension:0};
}
export const ramNose=(p:Point,angle:number)=>offset(p,angle,RAM.tip);
export function meleeStage(m:Melee,tick:number){
  if(tick<m.lock)return 'aim';
  if(tick<m.fire)return 'locked';
  if(tick>=m.end)return 'recover';
  if(m.kind==='saw'&&m.repeat&&tick>=firstPassEnd(m)&&tick<returnAt(m))return 'return';
  if(m.kind==='drill'&&tick>=wingStart(m))return 'push';
  return 'impact';
}
