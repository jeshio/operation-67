import { clamp01, offset } from './melee-shape';
import { localPoint } from './ranged-shape';
import type { Point } from './simulation';
import type { Obstacle } from './config';

export const FIREBOX={open:144,salvage:.6,range:24,arc:.39,lock:31,interval:11,speed:18,
  pipeX:1.76,pipeZ:-1.39,pipeY:4.27,rupture:1.84,clear:3.12,choice:3.45} as const;
export interface Boiler {
  born:number;hot:number;gun:number;next:number;shot:number;barrel:number;
  last?:Point;volley?:{at:number;angle:number};
}
export const boiler=():Boiler=>({born:0,hot:0,gun:0,next:0,shot:0,barrel:0});
export const firebox=(boss:Point&{bodyAngle:number})=>offset(boss,boss.bodyAngle,2.84);
export const nozzle=(e:Point,angle:number,side:number)=>localPoint(e,angle,.42*side,2.73);
export const FACTORY={
  build:180,stagger:90,supply:45,wait:60,cool:90,fold:24,travel:60,
  warning:60,jet:24,range:12,arc:Math.PI*.36,slices:24,
  width:6.3,length:5.5,hingeX:3.65,hingeZ:2.55,hingeRadius:.82,bayX:5.15,bayZ:.72,
} as const;
// Mirror berths on the two banks. The warehouse wave marks both approaches.
export const shopHull=(e:Point&{bodyAngle:number}):Obstacle=>({x:e.x,z:e.z,w:FACTORY.width,d:FACTORY.length,
  yaw:e.bodyAngle,id:0,kind:'cover',hp:Infinity});
export const berths=[{x:17,z:3,angle:0},{x:-17,z:-3,angle:Math.PI}];
const orders=[
  ['dockWelder','dockBomb'],['dockRiveter','dockRam'],
  ['dockBomb','dockRam'],['dockWelder','dockRiveter'],
] as const;
export type DockTank=typeof orders[number][number];
export const steelTanks=['bastion','burner','recycler','juggernaut'] as const;
export type SteelTank=typeof steelTanks[number];
export const steelTank=(kind:unknown):kind is SteelTank=>steelTanks.includes(kind as SteelTank);
export type Product='medic'|'light'|DockTank|SteelTank;
export const dockTank=(kind:unknown):kind is DockTank=>
  kind==='dockWelder'||kind==='dockBomb'||kind==='dockRam'||kind==='dockRiveter';
export const portNames:Record<DockTank,string>={
  dockWelder:'СВАРЩИК',dockBomb:'КАМИКАДЗЕ',dockRam:'ОТБОЙНИК',dockRiveter:'КЛЕПАЛЬЩИК',
};
export const SPECIAL={
  dockWelder:{wind:.48,active:.19},dockBomb:{wind:.96,active:.69},
  dockRam:{wind:.68,active:.57},dockRiveter:{wind:.46,active:.37},
} as const;
export const FUSE={range:2.85,speed:14,backfire:165};
export const ramSpeed=15;
export interface Line {
  side:-1|1; product:Product; start:number; frames?:number; hits:0|1|2;
  lane?:number;upgrade?:import('./foundry-shape').Upgrade;held?:number;
  result:'pending'|'built'|'stopped'|'returned'|'installed';
}
interface Cycle {
  source:number; origin:Point; angle:number; start:number; end:number; recover:number;
}
export interface Batch extends Cycle {kind:'batch';lines:Line[];mobile?:true;crew?:number;mill?:true;fast?:boolean;heavy?:boolean;stage?:number}
export interface Steam extends Cycle {
  kind:'steam';lance?:true;side:-1|1;direction:number;ranges:number[];hit:number[];
}
// The gun works during assembly and covers the move after a steam discharge.
export function firingWindow(hot:number,cycle:Batch|Steam|undefined,next:number){
  if(cycle)return cycle.kind==='batch'?cycle.end:0;
  return hot&&hot===next-FACTORY.travel?next:0;
}
export interface Production {
  built:number[]; stopped:number; returned:number; closed:number; batches:number;
  cycle?:Batch|Steam;
}
export const portFrames=(crew:number,fast:boolean)=>(120-12*(crew-1))/(fast?2:1);
export function portBatch(start:number,index:number,fast:boolean,n:number,crew=1){
  const frames=portFrames(crew,fast);
  const stagger=Math.round(frames*(fast ? 0.8 : 0.75));
  const first=index%2?1:-1;
  const lines:Line[]=[];
  for(let i=0;i<n;i++){
    const side=(i?-first:first) as 1|-1;
    lines.push({side,product:orders[index%orders.length][i],hits:0,result:'pending',
      start:start+(fast?18:45)+i*stagger,frames});
  }
  return lines;
}
export const capacity=(variant:number,peak:number)=>variant===2?8+peak*4:variant===3?32+peak*6:4+2*peak;
export const bombLimit=(peak:number)=>peak>=3?2:1;
export const reserved=(f:Production)=>f.cycle?.kind==='batch'?f.cycle.lines.filter(l=>l.result==='pending').length:0;
export const shopOffset={x:1.31,z:1.65};
export const beltX=(l:Line)=>[-1.65,1.65,-8,8][l.lane!];
export const interceptPad=(l:Line)=>({x:l.product==='juggernaut'?0:beltX(l),z:-3.2});
export const hinge=(g:Batch,l:Line)=>g.mill?{x:g.heavy?0:beltX(l),z:5.25}:localPoint(g.origin,g.angle,l.side*(FACTORY.hingeX+(g.mobile?shopOffset.x:0)),FACTORY.hingeZ+(g.mobile?shopOffset.z:0));
export const bay=(g:Batch,l:Line)=>g.mill?{x:g.heavy?0:beltX(l),z:6.65}:localPoint(g.origin,g.angle,l.side*(FACTORY.bayX+(g.mobile?shopOffset.x:0)),FACTORY.bayZ+(g.mobile?shopOffset.z:0));
export const exposed=(l:Line,t:number)=>l.result==='pending'&&t>=l.start&&t<=l.start+(l.frames??FACTORY.build);
export const progress=(l:Line,t:number)=>clamp01((t-l.start)/(l.frames??FACTORY.build));
export const valve=(g:Pick<Steam,'origin'|'angle'|'side'>)=>localPoint(g.origin,g.angle,g.side*2.76,2.35);
export const spread=(g:Steam)=>g.lance?FIREBOX.arc:FACTORY.arc;
// The stored rim already accounts for every intervening wall and crate.
// Only a ray ending on a shutter can trip its pressure release.
export function steamHitsShutter(g:Steam,o:Obstacle){
  if(o.kind!=='crate'||o.id<3000)return false;
  return g.ranges.some((d,i)=>{
    if(d<=0)return false;
    const p=rim(g,i);
    return Math.abs(p.x-o.x)<=o.w/2+.0001&&Math.abs(p.z-o.z)<=o.d/2+.0001;
  });
}
export function rim(g:Steam,i:number){
  return offset(valve(g),g.direction+(i/FACTORY.slices-.5)*spread(g),g.ranges[i]);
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
    dockTank(l.product)?portNames[l.product]:'СБЕЙ ШАРНИР';
}
