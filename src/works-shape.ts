import { supplyTime } from './foundry-shape';
import type { Obstacle } from './config';
import { FACTORY, type Line } from './factory-shape';
import type { MillMove } from './melee-shape';
import type { Operation } from './operation';
import type { Point } from './simulation';

export const WORKS={fall:96,halfLength:4.2,halfWidth:.8,jam:120,hold:45,radius:1.5,supply:114,divert:36,hot:120,cart:360};
export const mill={x:0,z:14},boiler={x:0,z:7.82},panel={x:1.65,z:2.9},generator={x:-1.65,z:2.9};
export const spans=[
  {x:8.9,z:2.65,gateX:12,gateZ:2.65,w:.72,d:4.3},
  {x:-8.9,z:-2.65,gateX:-12,gateZ:-2.65,w:.72,d:4.3},
  {x:0,z:-5.65,gateX:0,gateZ:-5.65,w:5.9,d:.72},
];
export function partition(i:number):Obstacle{
  const {gateX:x,gateZ:z,w,d}=spans[i];
  return {id:350+i,x,z,w,d,hp:Infinity,kind:'cover'};
}
// 0 is intact, a positive value is the scheduled impact tick, -1 is open.
// Only the open spans persist across waves, never an old wave's timers.
export interface Works {
  lastSaw?:MillMove;
  spans:number[]; jamUntil:number; held:number; switched:number;
  hits:number; hotUntil:number; caught:number;
}
export function works(wave:number,previous?:Works):Works|undefined{
  if(wave<31||wave>40)return;
  const spans=[0,1,2].map(i=>previous?.spans[i]===-1||i===2&&wave>34?-1:0);
  return {spans,jamUntil:0,held:0,switched:0,hits:0,hotUntil:0,caught:0};
}
export function feed(op:Operation,side:number){
  const g=op.production?.cycle;
  return g?.kind==='batch'?g.lines.find(l=>!g.heavy&&(l.lane??0)<2&&l.side===side&&l.result==='pending'):undefined;
}
export const hot=(op:Operation)=>!!op.works&&op.tick<op.works.hotUntil;
export function beltDirection(wave:number,op:Operation,x:number,z:number){
  if(wave===32||wave===37)return z>1.5?-1:1;
  if(wave===33&&x>0&&op.works?.switched)return -1;
  if(wave===38&&x>0&&op.works?.switched)return 0;
  if(wave===40&&x>0&&op.works?.switched)return -1;
  return 1;
}
export function beltBoost(wave:number,op:Operation|undefined,p:Point,dz:number){
  if(!op?.works||op.settled||p.z< -4||p.z>7.5||Math.abs(Math.abs(p.x)-1.65)>1)return 1;
  return dz*beltDirection(wave,op,p.x,p.z)>0?1.38:1;
}
export function trialCart(wave:number,op:Operation,i:number):Point|undefined{
  const w=op.works!;
  if(op.settled||w.caught&(1<<i))return;
  if(wave===33&&w.switched&&!i){
    const u=(op.tick-w.switched)/WORKS.cart;
    if(u<1)return {x:1.65,z:7.4-11.4*u};
  }else if(wave===38&&!i){
    return {x:1.65,z:-4+11.4*((w.switched||op.tick)%WORKS.cart)/WORKS.cart};
  }else if(wave===39){
    const u=(op.tick-60-i*120)/WORKS.cart;
    if(u>=0&&u<1)return {x:i?-1.65:1.65,z:-4+11.4*u};
  }
}
export function feedTime(op:Operation){
  const g=op.production?.cycle;
  return g?.kind==='batch'&&g.mill?supplyTime(!!g.fast):WORKS.supply;
}
export function shipment(op:Operation,l:Line):Point|undefined{
  if(l.result!=='pending')return;
  if(l.product==='juggernaut'||(l.lane??0)>1)return;
  const switched=l.side===-1?op.works!.switched:0;
  const t=switched||op.tick;
  const supply=feedTime(op),u=(t-l.start+supply)/supply;
  if(u<0||u>=1&&!switched)return;
  const x=-l.side*1.65,z=-4+10.65*Math.min(1,u);
  if(!switched)return {x,z};
  const v=Math.min(1,(op.tick-switched)/WORKS.divert);
  return {x:x*(1-v),z:z+(boiler.z-z)*v};
}
export function canSwitch(wave:number,op:Operation){
  if(!op.works||op.settled||op.works.switched)return false;
  const line=feed(op,-1);
  return wave===33||wave===38||wave===40&&!!line&&op.tick>=line.start-feedTime(op)
    &&op.tick+WORKS.divert<=line.start+(line.frames??FACTORY.build);
}
export function worksTarget(wave:number,op:Operation,p:Point){
  const w=op.works!;
  if(op.settled)return;
  if(wave===34&&w.spans[2]!==-1)return {point:spans[2],label:'!'};
  if(wave===35&&!op.issued&&!w.spans.some(t=>t>0)&&w.jamUntil<=op.tick){
    const distance=(q:Point)=>Math.hypot(q.x-p.x,q.z-p.z);
    const point=spans.filter((_,i)=>i<2&&w.spans[i]===0).sort((a,b)=>distance(a)-distance(b))[0];
    if(point)return {point,label:'×'};
  }
  if(hot(op))return {point:boiler,label:'×'};
  if(canSwitch(wave,op))return {point:panel,label:wave===38?'Ⅱ':'↶'};
  if(wave===40&&feed(op,1))return {point:generator,label:'ϟ'};
}
export function worksHint(wave:number,op:Operation){
  const w=op.works!;
  if(op.settled)return '';
  if(w.spans.some(t=>t>0))return wave===34?'УЧЕНИЯ · СЛЕДИ ЗА ТЕНЬЮ':'УЙДИ ИЗ-ПОД БАЛКИ';
  if(!op.issued&&w.jamUntil>op.tick)return 'ПРИВОД ЗАКЛИНИЛО · БЕЙ';
  if(wave===35&&!op.issued&&w.spans.includes(0))return 'ПОДВЕДИ ДИСК К ОПОРЕ';
  if(wave===36)return w.spans.slice(0,2).includes(-1)?'ПРОЛЁТ ОТКРЫТ':'ОБЪЕДЬ ПЕРЕГОРОДКУ';
  if(hot(op))return 'БЕЙ В КОТЁЛ · ×2';
  if(w.held>0&&w.held<WORKS.hold)return 'УДЕРЖИВАЙ ПУЛЬТ · '+Math.floor(w.held*100/WORKS.hold)+'%';
  if(w.switched){
    if(wave===33)return 'ЛЕНТА РАЗВЁРНУТА';
    if(wave===38)return 'ПОДАЧА ОСТАНОВЛЕНА';
    if(feed(op,-1))return 'ВОЗВРАТ В КОТЁЛ';
  }
  if(wave===40&&canSwitch(wave,op)&&feed(op,1))return 'БЕЙ ГЕНЕРАТОР ИЛИ В КРУГ';
  if(canSwitch(wave,op))return wave===38?'ВСТАНЬ В КРУГ · СТОП':'ВСТАНЬ В КРУГ · РЕВЕРС';
  if(wave===40&&feed(op,1))return 'РАЗБЕЙ ГЕНЕРАТОР';
  if(wave===39&&w.caught===3)return 'ОБЕ ДЕТАЛИ ПЕРЕХВАЧЕНЫ';
  return '';
}
