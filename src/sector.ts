import type { InterceptTeams, Yard } from './intercept';
import type { Role } from './roles';
import type { Point } from './simulation';
import type { Obstacle } from './config';

export const SECTOR = {
  arena: { halfWidth: 32, halfDepth: 23 },
  duration: 180,
  controlToWin: 40,
  rotationTime: 16,
  finalTime: 30,
  finalScore: 34,
  finalRadius: 1.65,
  overtimeTime: 3,
  relay: { x: 0, z: 0, radius: 2, hold: 2, boost: 10, cooldown: 22 },
  previewTime: 5,
  radius: 3.2,
  sites: [
    { x: 0, z: -11, name: 'Антенна' },
    { x: -17, z: 7, name: 'Гаражи' },
    { x: 17, z: 7, name: 'Подстанция' },
  ],
  spawns: [{ x: -26, z: -15 }, { x: 26, z: 15 }, { x: 26, z: -15 }, { x: -26, z: 15 }],
} as const;

export const SECTOR_ROLES:Record<Role,string>={
  assault:'Перезарядка на 10% короче вне сектора',
  guardian:'Внутри сектора получаешь на 15% меньше урона',
  engineer:'После 5 с без урона восстанавливаешь 3 брони в секунду',
  artillery:'Удар по области с задержкой · удерживай прицел',
  scout:'Скорость выше на 12%. Удобно догонять сектор',
};

export const SECTORS = [
  {name:'Радиостанция 67', route:'Сбои питания', art:4, paint:0xfab646, snow:0xd9e6f4, road:0x718992,
    sites:SECTOR.sites, weather:'blackout'},
  {name:'Переправа', route:'Туман над рекой', art:0, paint:0x1acdcb, snow:0xb9e8ef, road:0x57879e,
    sites:[{x:0,z:13,name:'Мост'},{x:-19,z:-6,name:'Причал'},{x:19,z:-6,name:'Паром'}],weather:'fog'},
  {name:'Квартал', route:'Ночные дворы', art:1, paint:0xff9f58, snow:0xa7b2c9, road:0x536076,
    sites:[{x:0,z:-14,name:'Площадь'},{x:-15,z:9,name:'Арка'},{x:15,z:9,name:'Сквер'}],weather:'night'},
  {name:'Космодром', route:'Сбои питания', art:8, paint:0xc2fe5e, snow:0xdfe4de, road:0x6b7a82,
    sites:[{x:0,z:12,name:'Старт'},{x:-20,z:0,name:'Ангар'},{x:20,z:0,name:'Радар'}],weather:'blackout'},
  {name:'Солёный порт', route:'Морской туман', art:5, paint:0xff6353, snow:0xd4e7e9, road:0x5d7991,
    sites:[{x:0,z:-12,name:'Шлюз'},{x:-20,z:6,name:'Док'},{x:20,z:6,name:'Пирс'}],weather:'fog'},
] as const;

// Two mirrored pairs on the same circle. The authored rows have a clear
// straight run to site 0, including when every barricade is still standing.
export function openingPads(map:Yard){
  const [x,z,outerZ]=[[6,7,-19],[4,-6,19],[5,6,-19],[6,-6,19],[5,5,-21.5]][map];
  const center=SECTORS[map].sites[0].z;
  const outerX=Math.sqrt(x*x+(z-center)**2-(outerZ-center)**2);
  return [-1,1].flatMap(sign=>[{x:sign*outerX,z:outerZ},{x:sign*x,z}]);
}

export interface SectorState {
  map:Yard;
  teams:InterceptTeams|null;
  roles:Record<number,Role>;
  round:number;
  finalAt:number|null;
  secondHolder:number|null;
  secondContested:boolean;
  relayOwner:number|null;
  relayProgress:number;
  relayReady:number;
  boosts:Record<number,number>;
  boostUntil:Record<number,number>;
  site: number;
  nextSite: number;
  switchAt: number;
  control: Record<number, number>;
  respawnAt: Record<number, number>;
  holder: number | null;
  overtime: boolean;
  overtimeHold: number;
  winner: number | null;
}

export const STATION_STRUCTURES = [
  { id: 200, x: 0, z: -18.5, w: 4.1, d: 3.8, model: 'mast' },
  { id: 201, x: -22.5, z: 2, w: 7.7, d: 4, model: 'garage' },
  { id: 202, x: -13.1, z: 12.2, w: 5.2, d: 3, model: 'garage' },
  { id: 203, x: 22.2, z: 1.8, w: 6.7, d: 3.8, model: 'transformer' },
  { id: 204, x: 12.3, z: 12.7, w: 5.5, d: 3.6, model: 'transformer' },
  { id: 205, x: -7.7, z: -2.7, w: 5.5, d: 2.8, model: 'relay' },
  { id: 206, x: 7.7, z: -2.7, w: 5.5, d: 2.8, model: 'relay' },
  { id: 207, x: -17, z: -9.5, w: 5, d: 2.8, model: 'barrier' },
  { id: 208, x: 17, z: -9.5, w: 5, d: 2.8, model: 'barrier' },
  { id: 209, x: 0, z: 11.5, w: 5.2, d: 2.8, model: 'relay' },
] as const;

// One half of each symmetric field. Both the renderer and the host use these footprints.
type Block=[number,number,number,number];
const blocks:Record<Exclude<Yard,0>,Block[]>={
  1:[[7,-12,4,12],[12,7,3,11],[24,9,7,4],[19,-16,4,3],[20,1,6,2]],
  2:[[8,-4,4,12],[17,-12,9,4],[24,3,4,10],[6,14,4,6],[14,17,7,3]],
  3:[[7,-11,6,6],[14,-16,4,4],[11,4,4,4],[20,10,5,5],[28,-5,3,6]],
  4:[[10,-9,3,14],[19,-5,9,3],[8,7,3,12],[16,15,12,3],[28,4,3,9]],
};
const barricades:Record<Yard,[number,number][]>={
  0:[[5,-9],[11,4],[5,9]],1:[[7,0],[6,10],[15,-14]],2:[[8,5],[15,-3],[6,-13]],
  3:[[8,-2],[13,11],[19,-8]],4:[[5,-6],[13,5],[14,-14]],
};
export function stationCover(map:Yard=0):Obstacle[]{
  const cover:Obstacle[]=map===0?STATION_STRUCTURES.map(({id,x,z,w,d})=>({id,x,z,w,d,kind:'cover',hp:Infinity})):[];
  let id=2000+map*100;
  for(const s of [-1,1]){
    if(map!==0)for(const [x,z,w,d] of blocks[map])cover.push({id:id++,x:x*s,z,w,d,kind:'cover',hp:Infinity});
    for(const [x,z] of barricades[map])cover.push({id:id++,x:x*s,z,w:2.4,d:2.4,kind:'crate',hp:50});
  }
  return cover;
}

export const sectorPhase=(round:number)=>round===0?'fixed':round%2?'moving':'double';
export const secondSite=(m:SectorState)=>m.finalAt===null&&sectorPhase(m.round)==='double'
  ?SECTORS[m.map].sites[3-m.site-m.nextSite]:undefined;

export function sectorPoint(m:SectorState,now:number) {
  if(m.finalAt!==null)return {x:0,z:0,name:'Корона'};
  const site=SECTORS[m.map].sites[m.site];
  if(sectorPhase(m.round)!=='moving')return site;
  const offset=Math.sin((now-m.switchAt)*Math.PI/4)*4;
  return {...site,x:site.x+offset};
}
export function sectorRadius(m:SectorState,now:number){
  if(m.finalAt===null)return SECTOR.radius;
  const fraction=m.overtime?1:Math.min(1,Math.max(0,now-m.finalAt)/12);
  return SECTOR.radius+(SECTOR.finalRadius-SECTOR.radius)*fraction;
}
export function inSector(m:SectorState,now:number,p:Point){
  const radius=sectorRadius(m,now);
  const inside=(a:Point)=>Math.hypot(p.x-a.x,p.z-a.z)<=radius;
  const second=secondSite(m);
  return inside(sectorPoint(m,now))||!!second&&inside(second);
}
export function sectorScore(m:SectorState,id:number){
  const side=m.teams?.sides[id];
  return side&&m.teams?m.teams.scores[side]:m.control[id]??0;
}
export function crownWarning(m:SectorState,now:number,players:readonly {id:number}[]){
  if(m.finalAt!==null)return '';
  const time=SECTOR.duration-SECTOR.finalTime-now;
  if(time<=SECTOR.previewTime)return 'Корона через '+Math.max(1,Math.ceil(time))+' с';
  const need=SECTOR.finalScore-Math.max(0,...players.map(p=>sectorScore(m,p.id)));
  return need<=3?'До Короны · '+Math.max(1,Math.ceil(need-1e-8))+' с контроля':'';
}

export function sectorWeather(m:SectorState,now:number){
  if(m.finalAt!==null)return;
  const kind=SECTORS[m.map].weather, age=now%32;
  if(kind==='night'||age>=10&&age<(kind==='fog'?22:17))return kind;
}
