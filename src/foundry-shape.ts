import type { Obstacle } from './config';
import { type Line, type Product, interceptPad, progress, steelTank, portNames, dockTank } from './factory-shape';
import { offset, clamp01 } from './melee-shape';
import { localPoint } from './ranged-shape';
import type { Operation } from './operation';
import type { Point } from './simulation';

export const crusherPull={radius:17,halfAngle:.65};
export const BASTION={width:3.24,depth:.41,z:1.07} as const;
export const MILL={width:15,depth:11,rail:14,track:8,breakout:138,hold:36,limit:3,
  lines:4,reserve:12,cool:24,travel:6,fit:78,melt:96,open:145,magnet:180,rupture:6.4,clear:8.5,choice:9,
  health:[0,1.14,2.3,3.56,5.1]} as const;
const assaultUnits=['dockRam','dockRiveter','burner'] as const;
export const replacements=['bastion',...assaultUnits,'dockBomb'] as const;
export const assaultUnit=(index:number,seed:number)=>assaultUnits[(index+seed)%assaultUnits.length];
export const hatchTime=48,hatchStart=720;
export const hatchCooldown=(crew:number,busy:boolean)=>(busy?108:84)-(crew-1)*10;
export const hatchX=9.45,hatchZ=2.62;
export const ports=[{side:-1,row:-1},{side:1,row:-1},{side:-1,row:1},{side:1,row:1}] as const;
export const escortLimit=(crew:number)=>4+crew;
export interface Hatch {at:number;port:number;kind:typeof replacements[number]}
export const upgrades=['gatling','plate','rocket','magnet','torch','repair'] as const;
export type Upgrade=typeof upgrades[number];
export const names:Record<Upgrade,string>={
  gatling:'ПУЛЕМЁТ',plate:'БРОНЯ',rocket:'РАКЕТЫ',magnet:'МАГНИТ',torch:'ОГНЕМЁТ',repair:'РЕМОНТ',
};
export function productName(l:Line){
  if(l.upgrade)return names[l.upgrade];
  if(dockTank(l.product))return portNames[l.product];
  if(steelTank(l.product))return {bastion:'БРОНЕНОСЕЦ',burner:'ПОДЖИГАТЕЛЬ',recycler:'УТИЛИЗАТОР',juggernaut:'ТЯЖЕЛОВЕС'}[l.product];
  return '';
}
export const attacks={
  press:[77,68,3.45],steel:[100,187,2],cart:[27,49,1.65],gate:[80,160,1],
  torch:[58,114,1.45],rocket:[72,13,2.45],crusher:[89,92,2.5],ram:[79,74,6.8],
  slag:[69,34,3.3],steam:[59,35,4.7],
} as const;
export type Danger=keyof typeof attacks;
export interface HazardZone extends Point {
  kind:Danger;start:number;fire:number;end:number;angle:number;hit:number[];origin:Point;
}
export interface Mount {kind:Upgrade;hp:number;at:number;angle:number;shot:number}
export interface Salvage extends Point {id:number;until:number;hp:number;carrier?:number}
export type Prize='turret'|'tank'|'cover'|'clinic';
export interface Benefit extends Point {kind:Prize;until:number;shot:number;angle:number;id:number}
export interface Foundry {
  born:number;seed:number;travel:number;rail:number;free:number;panic:number;
  heat:number;hot:number;boost:number;speed:number;next:number;order:number;
  rebuilt:number;nextHatch:number;hatch?:Hatch;
  steel:number;heavy:boolean;pull:number;broken:number;captured:number;
  guns:{angle:number;shot:number;hp:number}[];
  mounts:Mount[];allies:Benefit[];zones:HazardZone[];scrap:Salvage[];
  grace:{id:number;until:number}[];target?:Point&{id:number};
}
export const foundry=():Foundry=>({
  born:0,seed:0,travel:0,rail:1,free:0,panic:0,heat:0,hot:0,boost:0,speed:0,next:0,order:0,
  rebuilt:0,nextHatch:0,steel:0,heavy:false,pull:0,broken:0,captured:0,mounts:[],allies:[],zones:[],scrap:[],grace:[],
  guns:[-1,1].map(()=>({angle:Math.PI,shot:0,hp:145})),
});
export const supplyTime=(fast:boolean)=>fast?46:64;
export const millBudget=(crew:number)=>41+MILL.reserve+8*(crew-1);
export const hazardLimit=(crew:number)=>[0,1,2,2,3][crew];
export const liveLimit=(crew:number)=>7+crew;
export const chassis=(e:Point&{bodyAngle:number}):Obstacle=>({id:0,x:e.x,z:e.z,w:MILL.width,d:MILL.depth,yaw:e.bodyAngle,kind:'cover',hp:Infinity});
type Body=Point&{bodyAngle:number};
export const face=(e:Body,x:number,z:number)=>localPoint(e,e.bodyAngle,x,z);
export const exitPoint=(e:Body,port:number)=>face(e,hatchX*ports[port].side,hatchZ*ports[port].row);
export const socketX=[-5.9,5.9,-3.07,3.07];
export const socket=(e:Body,i:number)=>face(e,socketX[i],5.4);
export const barrel=(e:Body,i:number)=>face(e,i?4.55:-4.55,5.5);
export const furnace=(e:Body)=>face(e,0,5.82);
export const trolley=(z:HazardZone,t:number)=>({x:Math.sign(z.angle)*56*(clamp01((t-z.fire)/attacks.cart[1])-.5),z:z.z});
export const gateBox=(z:HazardZone):Obstacle=>({id:390,x:z.x,z:z.z,w:7.4,d:1.1,kind:'cover',hp:Infinity});
export const allyBox=(b:Benefit):Obstacle=>({id:b.id,x:b.x,z:b.z,w:3.7,d:.85,kind:'cover',hp:Infinity});
export const flameEnd=(z:HazardZone)=>offset(z,z.angle,8.5);
export const coil={x:8,z:2.9};
export const cylinders=(z:Point)=>[-1,1].map(k=>({x:z.x+k*2.65,z:z.z}));
export const pressMissed=(z:HazardZone,t:number)=>z.kind==='press'&&t>=z.fire+14&&t<z.end&&!z.hit.some(id=>id<0);
export const cartStops=[-14,-7,0];
export const steelRun=13;
const cars:Product[]=['bastion','recycler','dockRam','burner','dockBomb','dockRiveter','dockWelder'];
// The manifest is immutable for this batch, including across joins and phase changes.
export const mounted=(v:Mount,t:number)=>t>=v.at+MILL.fit;
export const upgradeLane=(kind:Upgrade,seed:number)=>((upgrades.indexOf(kind)-seed)%2===0?3:2);
export function manifest(start:number,index:number,crew:number,seed:number,fast:boolean,heavy:boolean,n:number){
  const lines:Line[]=[];
  for(let i=0;i<Math.min(n,heavy?1:MILL.lines);i++){
    // A dedicated crane assembles the next module on an outer conveyor.
    // The opposite conveyor produces a flanker even if both central feeds stop.
    const lane=i<2?(i+1+index)%2:2+(i+index)%2;
    const side=lane%2?-1:1;
    const upgrade=i===3?upgrades[(seed+index)%upgrades.length]:undefined;
    const product=heavy?'juggernaut':cars[(index*3+i)%cars.length];
    const frames=heavy?360:(fast?100:128)-(crew-1)*4;
    const delay=i<2?supplyTime(fast)+i*(fast?32:48):i===2?(fast?16:22):(fast?34:52);
    const at=start+(heavy?0:delay);
    lines.push({lane,side,product,start:at,frames,hits:0,held:0,result:'pending',...(upgrade&&{upgrade})});
  }
  return lines;
}
export const capturable=(a:Foundry,l:Line,t:number)=>l.result==='pending'&&l.product!=='juggernaut'&&
  a.captured<MILL.limit&&progress(l,t)>=.48&&t<=l.start+l.frames!;
export function millHint(op:Operation,p:Point){
  const a=op.foundry!,t=op.tick,g=op.production!.cycle;
  if(op.issued)return '';
  if(a.free&&t<a.free+MILL.breakout)return 'СРЫВ С РЕЛЬСОВ · ОТОЙДИ';
  if(a.hot>t)return 'БЕЙ В ЯДРО · ×2,5';
  const warn=a.zones.find(q=>q.fire>t);
  if(warn)return {press:'ПРЕСС · УЙДИ ИЗ КРУГА',steel:'РАСПЛАВ · ОСВОБОДИ КАНАЛ',cart:'ВАГОНЕТКА · СОЙДИ С ПУТИ',
    gate:'ЗАСЛОНКА · ОТОЙДИ',torch:'ОГНЕМЁТ · ВБОК',rocket:'РАКЕТЫ · СМЕНИ ПОЗИЦИЮ',crusher:'ДРОБИЛКА · УХОДИ ВБОК',
    ram:'СНОС · В СТОРОНУ',slag:'ШЛАК · СМЕНИ ПОЗИЦИЮ',steam:'ПРОДУВКА · ОТОЙДИ'}[warn.kind];
  if(a.panic)return 'ПЕРЕПЛАВКА · ЯДРО ×3';
  if(op.works&&op.works.hotUntil>t)return 'БЕЙ В КОТЁЛ · ×2';
  if(a.pull>t)return 'МАГНИТ · БЕЙ ПО ЛОМУ ИЛИ КАТУШКЕ';
  if(a.zones.some(q=>pressMissed(q,t)))return 'БЕЙ ПО ЦИЛИНДРАМ ПРЕССА';
  if(g?.kind==='batch'){
    if(g.heavy&&g.lines[0].result==='pending')return 'ТЯЖЕЛОВЕС · СБЕЙ КРЕПЛЕНИЕ';
    const line=g.lines.find(l=>l.held&&l.result==='pending')||g.lines.find(l=>capturable(a,l,t)&&Math.hypot(interceptPad(l).x-p.x,p.z+3.2)<6);
    if(line)return productName(line)+' · '+(line.held?'ЗАХВАТ '+Math.round(100*line.held/MILL.hold)+'%':'В ЗЕЛЁНЫЙ КРУГ');
    const job=g.lines.find(l=>l.upgrade&&l.result==='pending');
    if(job)return productName(job)+' · СБЕЙ ИЛИ ПЕРЕХВАТИ';
  }
  return op.phase===3?'БЕЙ ПО ОРУДИЯМ':'';
}
