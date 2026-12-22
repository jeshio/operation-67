import type { Obstacle } from './config';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { blockadePassages } from './passages';
import { coverHitTime } from './tank-shape';

export const MINE={tutorial:54,warning:90,active:300,interval:450,stagger:120,fall:72,shadow:3.05,reach:.74,pin:.5};
// Trim the inner face only. This never builds cover underneath a driver.
export const eastPillar={x:11.25,w:1.5};
const replacedGates=new Set([712,713,714,3000,3001]);
export const cleared=(wave:number,id:number)=>replacedGates.has(id)||wave===55&&blockadePassages.has(id)||wave===60&&(id===703||id===704||id===708||id===710);
export const relays=[{x:-2,z:2.4},{x:5.8,z:7.35}];
export const anchors=[{x:6.34,z:-4.64},{x:6.36,z:7.34}];
export const drops=[{x:0,z:-1.5},{x:3,z:5.55}];
export const junction={x:0,z:4.8},lift={x:-6.6,z:.35};
export const tunnelSites=[{x:11.8,z:1.25},{x:15,z:-3},{x:14,z:6.7}];
const walls=[{x:0,z:0,w:6,d:.45},{x:5.55,z:5,w:3.9,d:.45}];
const seams=[{x:0,z:1.87,w:5.9,d:.92},{x:-5.8,z:6,w:.96,d:3.9}];
export const partition=(i:number):Obstacle=>({...walls[i],kind:'cover',hp:Infinity,id:750+i});
export const seam=(i:number):Obstacle=>({...seams[i],kind:'cover',hp:Infinity,id:752+i});
export const loose=(id:number)=>id===752||id===753;
export const seamMask=(wave:number)=>wave===51?1:wave===57?2:wave===60?3:0;
export const cargoMask=(wave:number)=>wave===59?1:wave===60?3:0;
export interface Mine {
  // A line stores its warning tick. Zero is idle, -1 is permanently disconnected.
  lines:number[]; next:number; cycle:number;
  // A load stores its due tick, negated after impact for the debris animation.
  loads:number[]; operators:number[]; rock:number;
}
export function mine():Mine{
  return {lines:[0,0],cycle:0,next:0,loads:[0,0],operators:[0,0],rock:0};
}
export const powered=(op:Operation,i:number)=>{
  const start=op.mine!.lines[i];
  return start>0&&op.tick>=start+MINE.warning;
};
export const GRID={charge:84,range:11,damage:32,flash:15};
export function pulseLeft(op:Operation,i:number){
  if(!op.vise||!powered(op,i))return;
  return op.mine!.lines[i]+MINE.warning+GRID.charge-op.tick;
}
// Both sides of a wall discharge perpendicular to it. Clip each ray to
// cover, skipping the emitter itself, just as for the damage check.
export function pulseLength(s:Simulation,o:Obstacle,x:number,sign:number){
  const a={x,z:o.z},b={x,z:o.z+sign*GRID.range};
  let d=GRID.range;
  for(const q of s.obstacles)if(q.id!==o.id){
    const hit=coverHitTime(a,b,q,0);
    if(hit!==undefined)d=Math.min(d,hit*GRID.range);
  }
  return d;
}
export function inLane(s:Simulation,p:Point,o:Obstacle){
  const dz=p.z-o.z;
  return Math.abs(p.x-o.x)<=o.w/2&&Math.abs(dz)<=pulseLength(s,o,p.x,Math.sign(dz));
}
export const under=(p:Point,i:number,r=0)=>Math.hypot(p.x-drops[i].x,p.z-drops[i].z)<=MINE.shadow+r;
export function unlocked(wave:number,op:Operation){
  return wave===59||wave===60&&op.melee?.kind==='drill'&&op.tick>=op.melee.lock;
}
// Highlight the latch for a jam, or time the fall between the eruption
// and the ring. The central marker alone does not mean the drill is up.
export function pinnedLoad(op:Operation){
  const m=op.melee,impact=op.tick+MINE.fall;
  if(m?.kind!=='drill'||op.tick<m.lock||impact>=m.recover)return -1;
  if(!m.wall&&!(m.bore?.mode==='fault'&&impact>m.fire&&impact<m.end))return -1;
  const stop={x:m.origin.x+Math.sin(m.angle)*m.length,z:m.origin.z+Math.cos(m.angle)*m.length};
  return op.mine!.loads.findIndex((v,i)=>v===0&&under(stop,i));
}
export function mineTarget(wave:number,op:Operation,p:Point){
  const w=op.mine!;
  if(op.settled||op.issued)return;
  const load=cargoMask(wave);
  if(load&&!unlocked(wave,op))return;
  const choices=[0,1].filter(i=>load?(load&(1<<i))&&w.loads[i]===0:w.lines[i]>0);
  const points=load?anchors:relays;
  const distance=(i:number)=>Math.hypot(points[i].x-p.x,points[i].z-p.z);
  const pin=wave===60?pinnedLoad(op):-1;
  const i=pin>=0?pin:choices.sort((a,b)=>distance(a)-distance(b))[0];
  if(i!==undefined)return {point:points[i],label:load?'◆':'ϟ'};
}
export function mineHint(s:Simulation,op:Operation,p:Point){
  const wave=s.wave;
  const w=op.mine!;
  if(op.settled)return '';
  if(w.loads.some((due,i)=>due>0&&under(p,i,.64)))return wave===59?'УЧЕБНАЯ ОСЫПЬ':'ИЗ ТЕНИ!';
  if(w.loads.some(due=>due>0))return wave===59?'УЧЕБНАЯ ОСЫПЬ':'ОБВАЛ · ОТОЙДИ';
  const m=op.melee;
  if(m&&op.tick>=m.end&&pinnedLoad(op)>=0)return 'СБЕЙ КРЕПЛЕНИЕ';
  if(op.vise){
    if(w.lines.some((_,i)=>(pulseLeft(op,i)??0)>0&&inLane(s,p,partition(i))))return 'РАЗРЯД СТЕНЫ · ВБОК!';
    if(op.ranged)return '';
    if(w.lines.some(v=>v>0))return 'БЕЙ ПО ОПОРЕ ϟ';
  }
  if(w.lines.some((v,i)=>v>0&&!powered(op,i)))return 'СТЕНА · ВЫЙДИ ЗА ПУНКТИР';
  if(op.ranged&&op.tick<op.ranged.fire)return '';
  if(w.lines.some(v=>v>0))return 'БЕЙ ПО ИСТОЧНИКУ ϟ';
  if(wave===53&&w.lines[0]===-1)return 'ПРОЕЗД ОТКРЫТ';
  if(wave===59&&w.loads[0]<0)return 'КРЕПЛЕНИЕ СБИТО';
  if(wave===60&&!op.issued&&w.loads.every(n=>n<0)&&!m)return 'ЗАМАНИ К СКАЛЕ';
  return '';
}
