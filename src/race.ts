import type { Yard } from './intercept';
import type { Role } from './roles';
import type { Obstacle } from './config';

export const RACE = {
  name: 'Северный разъезд', arena: { halfWidth: 236, halfDepth: 67 },
  start: -210, finish: 221, speed: 1.9, pushRadius: 4.8, switchRadius: 3.2,
  holdTime: 3, priorityTime: 8, soloShield: 6, bossApproach: 10, switchApproach: 13,
  cart: { length: 3.1, width: 1.9 },
  gate: { offset: 2.9, opening: 5.6, thickness: .56 },
  lanes: [-41.4, -13.8, 13.8, 41.4],
  // x, center of the corridor, separation multiplier. The paths open into
  // independent sidings on the legs and come together only in the yards.
  track: [
    [-221,0,.93],[-205,0,.95],[-186,-4,1.11],[-159,-5,1.19],[-142,-2,.96],[-132,0,.76],[-110,0,.76],
    [-97,3,1.04],[-75,6,1.19],[-48,4,1.12],[-34,2,1.01],[-29,0,.76],[-6,0,.76],
    [9,-3,1.02],[32,-6,1.18],[57,-4,1.15],[70,-1,.91],[74,0,.76],[96,0,.76],
    [111,4,1.09],[138,7,1.19],[164,5,1.12],[178,2,.97],[182,0,.76],[205,0,.76],[221,0,.86],
  ],
  stops: [
    { x: -120, name: 'Лесной склад', boss: 'Заслон', kind: 'railShield', hp: 840, theme: 'timber' },
    { x: -18, name: 'Ремонтное депо', boss: 'Сцепщик', kind: 'railWrecker', hp: 1050, theme: 'workshop' },
    { x: 84, name: 'Эстакада', boss: 'Стрелочник', kind: 'railSwitcher', hp: 1280, theme: 'viaduct' },
    { x: 192, name: 'Выходной терминал', boss: 'Бронепоезд', kind: 'railTitan', hp: 1720, theme: 'terminal' },
  ],
} as const;

export const RACE_ROUTES=[
  {name:RACE.name,art:6,route:'Все испытания',legs:['chain','fall','express','raid'],tint:0xd9e8e2},
  {name:'Ледовая дуга',art:0,route:'Скоростные рельсы',legs:['express','chain','fall','express'],tint:0x96ddff},
  {name:'Горный крюк',art:7,route:'Обвалы на поворотах',legs:['fall','raid','chain','fall'],tint:0xedbfab},
  {name:'Грузовая линия',art:5,route:'Засады на флангах',legs:['raid','express','fall','raid'],tint:0x94c5d2},
  {name:'Энергокольцо',art:3,route:'Разгон без остановок',legs:['chain','express','raid','chain'],tint:0xb8b0e2},
] as const;
export type RailEvent=typeof RACE_ROUTES[number]['legs'][number];
export const RACE_ROLES:Record<Role,string>={
  assault:'У босса перезарядка на 10% короче',
  guardian:'Рядом со своей тележкой получаешь на 15% меньше урона',
  engineer:'У тележки восстанавливаешь 3 брони в секунду после 5 с без урона',
  artillery:'Удар по области с задержкой · удерживай прицел',
  scout:'Скорость выше на 12%. Удобно захватывать стрелки',
};
export const SUPPLY={offset:3.1,radius:1.75,boost:12,shield:5,repair:40};
export const raceStart=(i:number)=>i===0?RACE.start:RACE.stops[i-1].x;
export const raceSupplyX=(i:number)=>raceStart(i)+(i===0?12:i===RACE.stops.length?13:18);
export const raceLeg=(x:number)=>{const index=raceStop(x);return index<0?RACE.stops.length:index;};
export const RACE_COLORS = ['#d3a6ff', '#81d9ff', '#ffc089', '#a8efac'] as const;
export const RACE_TEAMS = [1, 2] as const;
export type RaceTheme = typeof RACE.stops[number]['theme'];

export interface RaceRecord {ms:number;splits:number[]}
export const raceCategory=(race:RaceState)=>race.map*5+(race.teams?4:race.field-1);
export function raceClock(ms:number){
  const tenths=Math.floor(ms/100);
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+'.'+tenths%10;
}
export type RailKit='turbo'|'repair';
export interface RaceCart {
  x:number; active:boolean; moving:boolean; blocked:boolean; waveAt:number; wave:number;
  kits:(RailKit|null)[];
  boostUntil:number; guardUntil:number; streak:number;
  splits:number[];
}
export interface RaceStop {
  bossId: number | null;
  difficulty: number;
  openAt: number | null;
  holder: number | null;
  hold: number;
  priority: number | null;
  contested: boolean;
  clamp: { slot: number; until: number } | null;
}
export interface RaceState {
  map:Yard;
  roles:Record<number,Role>;
  field:number;
  teams: boolean;
  lanes: Partial<Record<number, number>>;
  carts: RaceCart[];
  crossings: number[];
  stops: RaceStop[];
  respawnAt: Record<number, number>;
  winner: number | null;
}

// The station throats are common to all routes. Only bend the long stretches between them.
const tracks=RACE_ROUTES.map((_,map)=>RACE.track.map(([x,center,width],i)=>{
  if(!center||!map||RACE.stops.some(s=>s.x>=x&&s.x-x<=30))return [x,center,width] as const;
  const swing=i%2?1:-1;
  if(map===1)return [x,-center,width] as const;
  if(map===2)return [x,6*swing,width*.92] as const;
  if(map===3)return [x,center*.4,width*.78] as const;
  return [x,center+2*swing,width*.9] as const;
}));
export function railPoint(slot:number,x:number,map:Yard=0) {
  const lane=RACE.lanes[slot],track=tracks[map];
  for(let i=1;i<track.length;i++){
    const [from,a,scaleA]=track[i-1],[to,b,scaleB]=track[i];
    if (x > to) continue;
    const t = Math.max(0, (x - from) / (to - from));
    const progress = t*t*(3-2*t);
    return { x, z: a + (b - a) * progress + lane * (scaleA + (scaleB - scaleA) * progress) };
  }
  const [,center,scale] = track[track.length - 1];
  return { x, z: center + lane * scale };
}

export function railYaw(slot:number,x:number,map:Yard=0) {
  const from=railPoint(slot,x-.2,map),to=railPoint(slot,x+.2,map);
  return -Math.atan2(to.z-from.z,.4);
}

export const raceSwitch = (index: number) => ({ x: RACE.stops[index].x - 6, z: 0 });
export const raceBossPoint = (index: number) => ({ x: RACE.stops[index].x + 7, z: 0 });
export const raceStop = (x: number) => RACE.stops.findIndex(stop => x <= stop.x);
export const raceProgress = (x: number) => Math.floor(100 * (x - RACE.start) / (RACE.finish - RACE.start));
export const gateOpen = (stop: RaceStop, slot: number, elapsed: number) => stop.openAt !== null
  && (stop.priority === null || stop.priority === slot || elapsed >= stop.openAt + RACE.priorityTime);

export function raceLaneName(race: RaceState, slot: number) {
  return race.teams ? (slot === RACE_TEAMS[0] ? 'Синие' : 'Оранжевые') : `Колея ${slot + 1}`;
}

export function raceSupply(race:RaceState,slot:number,leg:number,kit:RailKit){
  const p=railPoint(slot,raceSupplyX(leg),race.map);
  return {x:p.x,z:p.z+(kit==='turbo'?-1:1)*SUPPLY.offset};
}
export function nearCart(race:RaceState,tank:{id:number;x:number;z:number}){
  const lane=race.lanes[tank.id];
  if(lane===undefined)return false;
  const p=railPoint(lane,race.carts[lane].x,race.map);
  return Math.hypot(tank.x-p.x,tank.z-p.z)<=RACE.pushRadius;
}
export function legBonus(race:RaceState,cart:RaceCart){
  const leg=raceLeg(cart.x),at=cart.x-raceStart(leg);
  if(leg===RACE.stops.length)return .45;
  if(at<32||at>69)return 0;
  const kind=RACE_ROUTES[race.map].legs[leg];
  if(kind==='express')return .55;
  if(kind==='chain'&&cart.streak>=4)return .4;
  return 0;
}

export const rockSource = (slot: number) => -2000 - slot;
export const raceCartObstacleId = (slot: number) => 1000 + slot;
export function raceCartObstacle(slot:number,x:number,map:Yard=0):Obstacle {
  return {...railPoint(slot,x,map),yaw:railYaw(slot,x,map), id: raceCartObstacleId(slot),
    w: RACE.cart.length, d: RACE.cart.width, hp: Infinity, kind: 'cover'};
}

export const raceGatePoint = (index: number, slot: number) => railPoint(slot,RACE.stops[index].x + RACE.gate.offset);

export function raceMovingCover(race: RaceState, elapsed: number): Obstacle[] {
  const cover: Obstacle[] = [];
  for (const [slot, cart] of race.carts.entries()) {
    if (!cart.active) continue;
    cover.push(raceCartObstacle(slot,cart.x,race.map));
    for (const [index, stop] of race.stops.entries()) {
      if (gateOpen(stop,slot,elapsed)) continue;
      const p = raceGatePoint(index,slot);
      cover.push({...p, yaw:railYaw(slot,p.x), id:1100+index*4+slot,
        w:RACE.gate.thickness, d:RACE.gate.opening, hp:Infinity, kind:'cover'});
    }
  }
  return cover;
}
