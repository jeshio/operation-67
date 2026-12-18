import { clamp01, offset } from './melee-shape';
import { localPoint } from './ranged-shape';
import type { Point } from './simulation';

export const FACTORY={
  build:180,stagger:90,supply:45,wait:60,cool:90,fold:24,travel:60,
  warning:60,jet:24,range:12,arc:Math.PI*.36,slices:24,
  width:6.3,length:5.5,hingeX:3.65,hingeZ:2.55,hingeRadius:.82,bayX:5.15,bayZ:.72,
} as const;
// Mirror berths on the two banks. The warehouse wave marks both approaches.
export const berths=[{x:17,z:3,angle:0},{x:-17,z:-3,angle:Math.PI}];
export type Product='medic'|'light'|'flanker';
export interface Line {
  side:-1|1; product:Product; start:number; hits:0|1|2;
  result:'pending'|'built'|'stopped'|'returned';
}
interface Cycle {
  source:number; origin:Point; angle:number; start:number; end:number; recover:number;
}
export interface Batch extends Cycle {kind:'batch';lines:Line[]}
export interface Steam extends Cycle {
  kind:'steam';side:-1|1;direction:number;ranges:number[];hit:number[];
}
export interface Production {
  built:number[]; stopped:number; returned:number; closed:number; batches:number;
  cycle?:Batch|Steam;
}
export const capacity=(variant:number)=>variant*2;
export const reserved=(f:Production)=>f.cycle?.kind==='batch'?f.cycle.lines.filter(l=>l.result==='pending').length:0;
export const hinge=(g:Batch,l:Line)=>localPoint(g.origin,g.angle,l.side*FACTORY.hingeX,FACTORY.hingeZ);
export const bay=(g:Batch,l:Line)=>localPoint(g.origin,g.angle,l.side*FACTORY.bayX,FACTORY.bayZ);
export const exposed=(l:Line,t:number)=>l.result==='pending'&&t>=l.start&&t<=l.start+FACTORY.build;
export const progress=(l:Line,t:number)=>clamp01((t-l.start)/FACTORY.build);
export const valve=(g:Pick<Steam,'origin'|'angle'|'side'>)=>localPoint(g.origin,g.angle,g.side*2.76,2.35);
export function rim(g:Steam,i:number){
  return offset(valve(g),g.direction+(i/FACTORY.slices-.5)*FACTORY.arc,g.ranges[i]);
}
export function productionHint(f:Production,t:number){
  const g=f.cycle;
  if(!g)return '';
  if(t>=g.end)return 'ОХЛАЖДЕНИЕ';
  if(g.kind==='steam')return 'УЙДИ ОТ ПАРА';
  const open=g.lines.filter(l=>exposed(l,t));
  if(open.length===2)return 'ВЫБЕРИ ШАРНИР';
  const l=open[0];
  if(!l){
    if(g.lines.some(q=>q.result==='pending'&&t>=q.start))return 'ВЫЕЗД ЗАНЯТ';
    if(g.lines.some(q=>q.result==='pending')&&g.lines[0].start-g.start===FACTORY.supply)return 'СЛЕДИ ЗА КРАНОМ';
    if(g.lines.some(q=>q.result==='stopped'))return 'СБОРКА СОРВАНА';
    return '';
  }
  if(l.hits)return 'ЕЩЁ ПОПАДАНИЕ';
  return f.batches===1&&g.lines.length===1?'СБЕЙ ШАРНИР':l.product==='medic'?'СОБИРАЕТ МЕДИКА':
    l.product==='flanker'?'СОБИРАЕТ ОБХОДЧИКА':'СБЕЙ ШАРНИР';
}
