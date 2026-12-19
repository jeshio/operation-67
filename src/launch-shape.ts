import type { Operation } from './operation';
import type { Point } from './simulation';
import { testInterval } from './launch-sequence';

export const BASE={limit:2700,hold:96,open:360,radius:1.65,hit:1.07};
export const systems=[
  {name:'Радар',icon:'◎',effect:'ОДНА РАКЕТА',x:-13,z:0,panel:{x:-9.4,z:0}},
  {name:'Генератор',icon:'ϟ',effect:'СЛАБЕЕ ЩИТЫ',x:0,z:-10,panel:{x:0,z:-13.9}},
  {name:'Цех',icon:'⚙',effect:'ОДИН ТАНК',x:13,z:0,panel:{x:9.4,z:0}},
];
export const shortcut={x:-3.3,z:3};
export const launchDistance=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.z-q.z);
export interface Mechanism extends Point {id:number; hp:number; activeUntil:number; held:number}
export interface Base {
  round:number; down:number; hits:number; closed:number; demo:number; opened:number;
}
export const disabled=(op:Operation,i:number)=>!!(op.base!.down&(1<<i));
export function mechanisms(base:Base){
  return systems.map(({x,z},i)=>({x,z,id:i+1,hp:base.down&(1<<i)?0:base.hits,activeUntil:0,held:0}));
}
export const baseState=(round:number,down:number,hits:number):Base=>({round,down,hits,closed:0,demo:0,opened:0});
export const unlockedBase=(op:Operation,i:number)=>op.objects[i].hp>0&&op.objects[i].activeUntil>op.tick;
export function nearestSystem(op:Operation,p:Point,live:boolean){
  let best=-1,distance=Infinity;
  systems.forEach((o,i)=>{
    if(live&&disabled(op,i))return;
    const d=launchDistance(p,o.panel);
    if(d<distance){distance=d;best=i;}
  });
  return best;
}
export function baseGuide(wave:number,op:Operation,p:Point){
  if(op.settled||op.base!.closed)return;
  if(wave===63&&!op.base!.opened)return {point:shortcut,label:'↟'};
  if(wave!==64&&wave!==65)return;
  const i=nearestSystem(op,p,wave===65);
  if(i<0)return;
  const target=systems[i];
  if(!unlockedBase(op,i)&&launchDistance(p,target.panel)<=BASE.radius)return;
  return {point:unlockedBase(op,i)?target:target.panel,label:target.icon};
}
export const tally=(op:Operation)=>systems.filter((_,i)=>disabled(op,i)).length;
export function baseHint(wave:number,op:Operation,p:Point){
  const b=op.base!,i=nearestSystem(op,p,wave===65),o=systems[i],q=op.objects[i];
  if(wave===61)return 'ЦИТАДЕЛЬ 67 · СИСТЕМЫ СПЯТ';
  if(wave===62&&op.settled)return '◎ РАДАР ВКЛЮЧЁН · ЛИНИИ ПОД НАПРЯЖЕНИЕМ';
  if(wave===63)return b.opened?'ОБХОД ОТКРЫТ':'ОТКРОЙ ОБХОД · 1,6 С';
  if(wave===64){
    if(launchDistance(o.panel,p)<2.8)return o.name+' · '+o.effect+' · НАЧНИ С ЛЮБОГО';
    return ['◎ РАДАР · СОПРОВОЖДЕНИЕ','ϟ ГЕНЕРАТОР · БОКОВОЙ ЩИТ','⚙ ЦЕХ · ВЫПУСК ШАССИ'][Math.floor(op.tick/(60*testInterval))%3];
  }
  if(wave===65){
    const count=tally(op)+'/3';
    if(b.closed)return 'Диверсия '+count+(op.settled?' · ГОТОВО':' · ЗАЧИСТИ ОХРАНУ');
    const prefix='Диверсия '+count+' · '+Math.ceil((BASE.limit-op.tick)/60)+' с · ';
    if(!q)return prefix+'ГОТОВО';
    if(unlockedBase(op,i))return prefix+'БЕЙ '+o.icon+' ×'+q.hp;
    return prefix+o.icon+' '+o.name+(q.held?' '+Math.floor(q.held*100/BASE.hold)+'%':' · 1,6 с');
  }
  if(wave>=66)return systems.map((o,i)=>o.icon+(disabled(op,i)?' ×':' +')).join('   ')+(wave===66?' · СОБЕРИ ГРУЗ':'');
  return '';
}
