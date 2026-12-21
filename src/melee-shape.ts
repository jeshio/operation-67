import type { Point } from './simulation';
import { decks } from './crossing-height';
import { under } from './mine-shape';
import { breakerSize, excavatorSize, sizes } from './boss-size';

// All distances are world metres. No model scaling is applied a second time.
export const DISC={radius:.9,arc:Math.PI*2/3,sweep:39};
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
export const BORER={
  ...excavatorSize,arena:6 as const,tip:4.5,bit:1.08,wing:5.7,width:.68,run:13,speed:5.5,
  dig:40,track:36,rise:16,blast:3.65,push:24,turn:28,cool:94,
  mound:1.55,passDamage:20,passGuard:24,
  ramDamage:75,wingDamage:45,blastDamage:50,health:[0,1.45,2.15,3.8,5.2],
};
// The river rig is forgiving on a miss. The first side blades appear
// only after the plates come off in the second phase.
export const RAM={
  ...BORER,...sizes.drill,arena:0 as const,phase:.65,tip:3.5,bit:.93,wing:5.15,width:.72,run:12,speed:4.7,
  blast:3.15,mound:1.34,passDamage:14,ramDamage:52,wingDamage:32,blastDamage:36,
  health:[0,1.04,1.75,2.55,3.5],
};
export const BREAKER={
  ...BORER,...breakerSize,arena:7 as const,tip:5.25,bit:1.30,wing:7,width:.83,run:15,speed:6.3,
  blast:4.05,mound:1.86,passDamage:28,ramDamage:88,wingDamage:56,blastDamage:62,
  health:[0,1.68,2.6,4.5,6.18],
};
export const FAULT={inner:6.25,outer:9.25,delay:42,damage:48};
export const inFault=(gap:number,r:number)=>gap+r>=FAULT.inner&&gap-r<=FAULT.outer;
export const boreSpec=(variant:number)=>variant===1?RAM:variant===3?BREAKER:BORER;
// Entry cues are fractions of the existing portal warning. Wreck cues are
// seconds after the kill. The first two rigs do not delay wave completion.
export const borerCues={pierce:.33,breakthrough:.59,land:.88,shear:.3,rupture:.56,collapse:1.04,clear:1.86};
// Seconds after the last hit. Allow the reserved modules to land before
// starting the choice timer. These cues never create combat hitboxes.
export const breakerDeath={
  shear:.9,left:1.38,right:1.82,rupture:2.42,collapse:3.16,clear:4.5,choice:5.4,
} as const;
export const boreModes=['ram','flank','hunt','cutoff','breach','fault','ford','bridge'] as const;
export type BoreMode=typeof boreModes[number];
export interface Excavator { heat:number; buried:boolean; vent:'closed'|'engine'|'belly' }
export const BRIDGE={warning:108,collapse:18,returnTicks:42,damage:30};
export interface Bore { deck?:number; variant:number; mode:BoreMode; from:Point; careful:boolean; crossings:{id:number;tick:number}[] }
export interface Charge extends ToolMove {
  bore:Bore;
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
export const tunnel=(mode:BoreMode)=>mode!=='ram'&&mode!=='flank';
export const boreAlign=(mode:BoreMode)=>mode==='bridge'?0:mode==='ford'?BORER.dig-16:tunnel(mode)?BORER.dig+BORER.track:ALIGN;
export const boreWarning=(mode:BoreMode,d:number)=>tunnel(mode)?54:mode==='flank'?26:d<7?39:24;
export const boreDelay=(mode:BoreMode,careful:boolean,len:number)=>careful?(tunnel(mode)?66:54):boreWarning(mode,len);
// A run into a load-bearing pillar gives the crew time to reach its latch.
export function underLoad(m:Charge){
  if(m.bore.variant!==3||!m.wall)return false;
  const stop=offset(m.origin,m.angle,m.length);
  return under(stop,0)||under(stop,1);
}
export function boreHold(m:Charge){
  const b=m.bore;
  if(b.mode==='bridge')return BRIDGE.warning;
  if(b.mode==='ford')return b.careful?108:90;
  if(b.variant===1)return b.careful?84:m.wings.length?50:72;
  if(underLoad(m))return 72;
  if(b.variant===3&&tunnel(b.mode))return b.careful?74:58;
  return boreDelay(b.mode,b.careful,m.length);
}
export const boreRun=(m:Charge)=>m.fire+(m.bore.mode==='breach'?BORER.rise:0);
const boreTicks=(m:Charge)=>m.length?Math.max(12,Math.ceil(m.length*60/(m.bore.variant===1?15:21))):0;
export const boreEnd=(m:Charge)=>m.bore.mode==='bridge'?m.fire+BRIDGE.returnTicks:m.bore.mode==='fault'?m.fire+FAULT.delay:
  boreRun(m)+boreTicks(m)+(m.wings.length?BORER.push:0);
const openEngine=(m:Charge,heat:number,hit:boolean)=>heat>=3||m.wall||
  m.bore.variant===1&&m.bore.mode==='ram'&&!hit;
export const boreVent=(m:Charge,t:number,heat:number,hit:boolean):Excavator['vent']=>{
  if(t>=m.end&&openEngine(m,heat,hit))return 'engine';
  const exit=surfaceTick(m);
  if(tunnel(m.bore.mode)&&t>=exit&&t<exit+BORER.rise)return 'belly';
  return 'closed';
};
export const boreOpen=(m:Charge,phase:number,heat:number,hit=false)=>m.bore.variant===1?
  (openEngine(m,heat,hit)?108:42):underLoad(m)?164:heat>=3||m.wall?BORER.cool:
  m.bore.mode==='ram'&&phase===2&&!m.repeat?BORER.turn:tunnel(m.bore.mode)?36:24;
export const surfaceTick=(m:Charge)=>m.bore.mode==='bridge'?m.end:m.fire;
export const submerged=(m:Charge,t:number)=>tunnel(m.bore.mode)&&t>=m.start+BORER.dig&&t<surfaceTick(m);
export function borePosition(m:Charge,t:number){
  const b=m.bore;
  if(b.mode==='bridge'){
    const deck=decks[b.deck!],back=t>=m.fire;
    const p=back?m.origin:b.from;
    const u=back?clamp01((m.end-t)/BRIDGE.returnTicks):clamp01((t-m.start-BORER.dig)/(BRIDGE.warning-BORER.dig));
    return {x:p.x+(deck.x-p.x)*u,z:p.z+(deck.z-p.z)*u};
  }
  if(!tunnel(b.mode)||t>=m.fire)return drive(m,t);
  // Stay continuous when the driver changes course and the warning length
  // is recomputed. Only the fixed part of the route depends on fire time.
  const submergedAt=m.start+BORER.dig;
  const u=b.mode==='ford'?clamp01((t-submergedAt)/(m.fire-submergedAt)):
    t<m.lock ? 0.27*clamp01((t-m.start-BORER.dig)/BORER.track)**1.4 :
    .27+.73*clamp01((t-m.lock)/(m.fire-m.lock));
  return {x:b.from.x+(m.origin.x-b.from.x)*u,z:b.from.z+(m.origin.z-b.from.z)*u};
}
export function drive(m:Charge,tick:number){
  const u=clamp01((tick-boreRun(m))/Math.max(1,boreTicks(m)));
  return offset(m.origin,m.angle,m.length*u*(.66+.34*u));
}
export const wingStart=(m:Charge)=>boreRun(m)+boreTicks(m);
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
export function meleeStage(m:Melee,tick:number){
  if(tick<m.lock)return 'aim';
  if(tick<m.fire)return 'locked';
  if(tick>=m.end)return 'recover';
  if(m.kind==='saw'&&m.repeat&&tick>=firstPassEnd(m)&&tick<returnAt(m))return 'return';
  if(m.kind==='drill'&&m.wings.length&&tick>=wingStart(m))return 'push';
  return 'impact';
}
