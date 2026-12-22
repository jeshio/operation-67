import type { Point } from './simulation';
import type { Operation } from './operation';
import type { Seeker } from './hurricane-shape';
import type { Salvo } from './ranged-shape';

// The satellite has a much shorter warning and flight than the conventional rack.
export const ORBIT={lift:9,flight:48,step:18};
// Separate slots let a defensive launch survive the end of a main salvo.
export const FLARE={ready:90,range:4.8,burst:26,launch:51,fade:170,cooldown:630,firstSlot:6,mountX:4.6,mountZ:4.76,mountY:2.68};
export interface Flare extends Point {start:number;angle:number;targets:(number|null)[]}
export const flareDelay=(n:number,i:number)=>FLARE.launch+i*(n===1?34:13);
export const flareShots=(n:number)=>n===1?2:n;
export function dazzled(p:Pole,t:number,id:number){
  const f=p.flare;
  return !!f&&f.targets.includes(id)&&t>=f.start+FLARE.burst&&t<f.start+FLARE.fade;
}
export const POLE={
  health:[0,.84,1.85,3.12,3.85],
  width:10,length:14,clear:5.3,choice:6.15,rupture:3.85,
  hold:96,recharge:720,suppress:480,dome:360,shield:5.4,disabled:540,
  repair:420,opening:180,grace:60,wall:240,flight:60,interval:24,
  hunterLife:450,hunterSpeed:12.5,maxDive:144,trackSpeed:12,trackTurn:2.5,cornerMemory:180,
  curtainLock:18,curtainFlight:52,secondShot:42,secondFlight:46,
  hp:[235,235,200,200,175,185,185],
} as const;
export const consoles=[{x:-3.16,z:5.25},{x:14,z:8},{x:-14,z:-6}];
export const consoleNames=['ПОДМЕНА','ПОМЕХИ','КУПОЛ'];
export const partNames=['СЛЕД','ЗАСЛОН','ПЕРЕХВАТ','ОБХОД','АНТЕННА','ЛЕВ. ГЕН.','ПРАВ. ГЕН.'];
export type PoleAction='orbit'|'trace'|'curtain'|'pack'|'divide'|'fall';
export const warheads={
  orbit:{damage:75,radius:3.3},merged:{damage:75,radius:5.5},shard:{damage:21,radius:1.53},
  trace:{damage:31,radius:2.05},barrage:{damage:32,radius:1.72},debris:{damage:28,radius:2.2},
  panel:{damage:28,radius:2.4},wall:{damage:23,radius:1.7}
} as const;
export const minimumFire=(a:PoleAction,n:number)=>a==='divide'?POLE.wall+60:a==='curtain'?POLE.secondShot+POLE.secondFlight+18:
  a==='trace'?60+9*(n*6-1):a==='fall'?183:0;
export type Hunter=Seeker&{mode:'chase'|'lead'|'flank';armor:number;aim:Point;dive:number};
export interface MotionSample extends Point {
  id:number; vx:number; vz:number; turn:number;
  corner?:{angle:number;age:number;period:number};
}
export interface Trail {id:number;points:Point[]}
export interface PoleOrder {
  action:PoleAction; crew:(number|null)[]; delay:number; muted:boolean; interrupted?:number;
  tracks:Trail[]; last:Point; vx:number; vz:number; gap:number; follow?:Point;
  station:number; bank:number;
}
export interface Pole {
  hp:number[]; fixing:number; repairAt:number; openUntil:number; jam:number;
  energy:number; suppress:number; dome:number; disabled:number[]; lastPanel:number;
  turn:number; speed:number; travel:number; crew:number; cycle:number;
  motion:MotionSample[]; flare?:Flare; order?:PoleOrder; guided:Hunter[]; hits:{id:number;until:number}[];
  wall?:Point&{angle:number;start:number}; craters:(Point&{start:number})[];
  spotted?:Point&{at:number}; ping?:Point&{until:number;kind:'save'|'cover'|'attack'};
}
export function pole():Pole{
  return {hp:[...POLE.hp],fixing:-1,repairAt:0,openUntil:0,jam:0,energy:0,suppress:0,dome:0,disabled:[0,0,0],
    lastPanel:-1,turn:0,speed:0,travel:0,crew:1,cycle:0,motion:[],guided:[],hits:[],craters:[]};
}
export const poleSalvo=(op:Operation)=>op.pole&&op.ranged?.kind==='hail'?op.ranged:undefined;
// Presentation follows the host lock, including any delay in a snow cloud.
export function orbitSignal(op:Operation){
  const g=poleSalvo(op);
  if(!g?.orbital||op.pole?.order?.muted||op.tick>=g.fire+ORBIT.flight||op.tick>=g.end)return;
  if(op.tick<g.fire-ORBIT.lift)return 'tracking';
  return g.orbital.returned?'returned':'locked';
}
export function orderAt(phase:number,series:number):PoleAction{
  const cycle:PoleAction[]=phase===3?['fall','divide','curtain']:phase===2?
    ['orbit','curtain','orbit','divide','trace','pack']:['orbit','trace','orbit','curtain','pack'];
  return cycle[(series-1)%cycle.length];
}
export const hasPack=(a:PoleAction,phase:number)=>a==='pack'||a==='fall'||a==='divide'||a==='trace'&&phase===1||a==='curtain'&&phase<=2;
export const packSize=(n:number,phase:number)=>n+(phase===3?2:1);
// Orbit and pursuit usually alternate. Vary the extra hunter across pairs of orders.
export const hunterMode=(slot:number,n:number,cycle:number)=>slot<n?'chase':(slot-n+Math.floor(cycle/2))%2?'lead':'flank';
export const packStep=(n:number)=>n===1?62:28;
export const lockTime=(n:number)=>n===1?360:n===2?300:270;
export function poleTiming(start:number,phase:number,o:PoleOrder,rows:number){
  if(o.interrupted!==undefined)return {fire:o.interrupted+1,end:o.interrupted+2,recover:o.interrupted+54};
  const n=o.crew.length,a=o.action;
  const fire=start+(a==='orbit'?lockTime(n)+o.delay+ORBIT.lift:a==='trace'?240:a==='curtain'?84:90);
  const barrage=a==='orbit'?ORBIT.flight+ORBIT.step*(rows-1):minimumFire(a,n);
  const hunt=hasPack(a,phase)?(packSize(n,phase)-1)*packStep(n)+POLE.hunterLife:0;
  const end=fire+Math.max(barrage,hunt);
  return {fire,end,recover:end+(a==='orbit'?108:phase===3?94:144)};
}
export const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export const protectedAt=(op:Operation,p:Point)=>!!op.pole&&op.pole.dome>op.tick&&dist(p,consoles[2])<=POLE.shield;
export const jammed=(op:Operation)=>!!op.pole&&(!op.pole.hp[4]||op.pole.suppress>op.tick);
export const reactor=(op:Operation)=>!!op.pole&&(op.phase===3||op.tick<op.pole.openUntil||!op.pole.hp[5]&&!op.pole.hp[6]);
// The service hatch sits on a neighbouring block. Firing into the
// destroyed component itself cannot cancel its repair.
export const hatch=(i:number)=>i<4?i^1:i===4?1:i===5?2:3;
export const poleMount=(i:number)=>({x:(i%2?1:-1)*2.67,z:i<2?3.31:-3.31});
export const cloudsAt=(tick:number,crew:number)=>{
  const t=tick/60;
  return Array.from({length:Math.min(crew+1,4)+1},(_,i)=>{
    const thin=i===0,a=t*(.098+i*.006)+[0,2.83,-.28,6.43,3.27][i];
    return {x:Math.cos(a)*(thin?19:15+i*1.7),z:Math.sin(a*.77+i*1.12)*(16+i),
      rx:thin?9:i===2?10:6.4,rz:thin?5:i===2?5.8:4.75,thin};
  });
};
export function inCloud(p:Point,c:ReturnType<typeof cloudsAt>[number]){
  return ((p.x-c.x)/c.rx)**2+((p.z-c.z)/c.rz)**2<1;
}
export function veiled(op:Operation,p:Point){
  return cloudsAt(op.tick,op.pole!.crew).some(c=>!c.thin&&inCloud(p,c));
}
export function clearView(op:Operation,eye:Point,at:Point){
  if(dist(eye,at)<6)return true;
  for(const c of cloudsAt(op.tick,op.pole!.crew)){
    if(c.thin)continue;
    const dx=(at.x-eye.x)/c.rx,dz=(at.z-eye.z)/c.rz;
    const u=Math.max(0,Math.min(1,((c.x-eye.x)*dx/c.rx+(c.z-eye.z)*dz/c.rz)/(dx*dx+dz*dz)));
    if(inCloud({x:eye.x+(at.x-eye.x)*u,z:eye.z+(at.z-eye.z)*u},c))return false;
  }
  return true;
}
export function wallGap(age:number){return [-8,0,8,0][Math.min(3,Math.max(0,Math.floor(age/60)))];}
export function wallBurns(w:NonNullable<Pole['wall']>,p:Point,t:number){
  const x=p.x-w.x,z=p.z-w.z,si=Math.sin(w.angle),co=Math.cos(w.angle),u=x*co-z*si;
  const age=t-w.start;
  return age>=0&&age<POLE.wall&&Math.abs(u)<19&&Math.abs(x*si+z*co)<1.2&&Math.abs(u-wallGap(age))>2.7&&
    (age%60>=12||Math.abs(u-wallGap(age-12))>2.7);
}
export const combined=(g:Salvo)=>!!g.orbital?.second&&dist(g.center,g.orbital.second)<5.6;
export const impactCenter=(g:Salvo)=>combined(g)?{x:(g.center.x+g.orbital!.second!.x)/2,z:(g.center.z+g.orbital!.second!.z)/2}:g.center;
export function poleHint(op:Operation,id:number){
  const p=op.pole!,g=poleSalvo(op),o=p.order,t=op.tick;
  if(dazzled(p,t,id))return 'ЗАСВЕТКА · РАКЕТЫ';
  if(p.flare&&t<p.flare.start+FLARE.burst)return 'ЛОВУШКИ · ОТОЙДИ';
  if(op.changingUntil)return op.pending===3?'ПАДЕНИЕ СПУТНИКА':'ОХОТА';
  if(!o||!g)return p.jam>t?'ОГЛУШЁН · БЕЙ':'СМЕНА ПОЗИЦИИ';
  if(o.muted)return 'СВЯЗЬ ПРЕРВАНА';
  if(t>=g.end)return reactor(op)?'РЕАКТОР ×2,5':'ПЕРЕЗАРЯДКА · БЕЙ';
  if(o.action==='orbit'){
    if(g.orbital?.returned)return 'ЦЕЛЬ ПОДМЕНЕНА · ОТОЙДИ';
    if(t>=g.fire-ORBIT.lift)return 'УДАР СО СПУТНИКА';
    if(op.polar!.ready)return 'ПОДМЕНА ГОТОВА';
    if(g.orbital?.second&&combined(g))return 'СДВОЕННЫЙ УДАР';
    if(g.target!==id&&(!g.orbital?.second||o.crew[1]!==id))return 'ПРИКРОЙ ОПЕРАТОРА';
    return 'СПУТНИК · ЗАХВАТ';
  }
  if(p.guided.length&&t>=g.fire+minimumFire(o.action,o.crew.length)&&o.action!=='fall')return 'ПОГОНЯ · СБЕЙ РАКЕТЫ';
  if(o.action==='trace')return t<g.fire?'ЗАПИСЬ · ВЕДИ К ГРАДУ':'УЙДИ СО СЛЕДА';
  if(o.action==='divide')return 'РАЗДЕЛЕНИЕ · В ПРОСВЕТ';
  if(o.action==='curtain')return t>=g.fire?'ПЕРЕХВАТ · СМЕНИ КУРС':'ЗАГРАЖДЕНИЕ · В ПРОХОД';
  return o.action==='fall'?'ОБЛОМКИ · БЕЙ В ЦЕНТР':'СТАЯ · СТРЕЛЯЙ СБОКУ';
}
