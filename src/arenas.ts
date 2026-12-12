import {makeObstacles,type Obstacle} from './config';

export const ARENAS=['Ледовая переправа','Ночной квартал','Промысел 67','Промзона','Полярная станция','Северный порт','Лесопилка','Рудник','Космодром'] as const;
export type ArenaId=0|1|2|3|4|5|6|7|8;
export const arenaIds=ARENAS.map((_,i)=>i as ArenaId);
export const isArena=(id:unknown):id is ArenaId=>Number.isInteger(id)&&arenaIds.includes(id as ArenaId);
export function roundArena(matchId:string,round:number):ArenaId{
  let index=0;
  for(const char of matchId)index=(index+char.charCodeAt(0))%3;
  return ((index+Math.max(0,round-1))%3) as ArenaId;
}

// Each district has two marked pads. Their coordinates are shared by the floor and simulation.
export const DISTRICTS = [
  {effect:'Скорость +30%',mark:'РАЗГОН',color:'#1477af',x:9,z:-1},
  {effect:'Темп огня +20%',mark:'ОГОНЬ',color:'#413282',x:6,z:0},
  {effect:'+5 заряда за врага',mark:'ЗАРЯД',color:'#a34c1b',x:5,z:-1},
  {effect:'Урон +25%',mark:'МОЩЬ',color:'#915514',x:8,z:0},
  {effect:'Ремонт +3/с',mark:'РЕМОНТ',color:'#14715e',x:5,z:11},
  {effect:'Рывок заряжается ×2',mark:'РЫВОК',color:'#0f6186',x:10,z:6},
  {effect:'+6 брони за врага',mark:'БРОНЯ',color:'#7a4c26',x:6,z:0},
  {effect:'Входящий урон −25%',mark:'ЩИТ',color:'#5a498f',x:9,z:0},
  {effect:'+2 заряда/с',mark:'ЭНЕРГИЯ',color:'#3943a6',x:6,z:5},
] as const;
export const PAD_RADIUS=2.45;
export function onPad(id:ArenaId,t:{x:number;z:number}){
  const {x,z}=DISTRICTS[id];
  return (t.x-x)**2+(t.z-z)**2<=PAD_RADIUS**2||(t.x+x)**2+(t.z+z)**2<=PAD_RADIUS**2;
}

export function arenaId(obstacles:readonly Obstacle[]):ArenaId{
  const marker=Math.floor((obstacles[0]?.id??0)/100);
  return isArena(marker)?marker:0;
}
type Layout={walls:number[][];crates:number[][]};
const layouts:Record<Exclude<ArenaId,0>,Layout>={
  1:{walls:[[-6,-6,2.4,5],[6,-6,2.4,5],[-7,4,3.8,2],[7,4,3.8,2],[0,-4,3.2,1.8]],
     crates:[[-13,6],[-11.6,6],[12,-7],[12,-8.4],[2,-9],[3.4,-9]]},
  2:{walls:[[-8,-4,4,2],[6,-7,5.6,2],[-7,6,2,4],[8,3,2,4],[-1.5,-4,2.2,4]],
     crates:[[-12,9],[-10.6,9],[3,4],[4.4,4],[-5,-9],[11,-6]]},
  3:{walls:[[-8,-6,6,2],[8,6,6,2],[-4,4,2,5],[4,-4,2,5],[-13,9,3,2],[13,-9,3,2]],
     crates:[[-8,4],[-9.4,4],[8,-4],[9.4,-4],[0,-8],[1.4,-8]]},
  4:{walls:[[-6,-5,2,6],[6,-5,2,6],[-6,5,2,6],[6,5,2,6],[0,0,3,2]],
     crates:[[-11,-6],[11,6],[-11,6],[11,-6],[-3,10],[3,-10]]},
  5:{walls:[[-7,-1,7,2],[7,1,7,2],[-4,6,2,4],[4,-6,2,4],[-12,-10,4,2],[12,10,4,2]],
     crates:[[-10,6],[-11.4,6],[10,-6],[11.4,-6],[0,-8],[0,-9.4]]},
  6:{walls:[[-10,6,4,2],[10,-6,4,2],[-4,-6,4,2],[4,6,1.8,4],[-1,0,2,4]],
     crates:[[-10,-6],[-11.4,-6],[10,6],[11.4,6],[2,-6],[2,-7.4],[-5,6],[-6.4,6]]},
  7:{walls:[[-9,-5,3,2],[9,5,3,2],[0,-7,4,2],[-4,1,2,5],[4,-1,2,5],[-10,7,4,2],[10,-7,4,2]],
     crates:[[-14,6],[14,-6],[-5,-8],[5,8],[0,2],[0,.6]]},
  8:{walls:[[-10,-6,2,6],[10,6,2,6],[-6,0,3,2],[6,0,3,2],[0,-5,2,4]],
     crates:[[-5,6],[-6.4,6],[5,-6],[6.4,-6],[11,-9],[-11,9]]},
};
export function arenaObstacles(id:ArenaId):Obstacle[]{
  if(id===0)return makeObstacles();
  const {walls,crates}=layouts[id];
  const cover=walls.map(([x,z,w,d],i)=>({id:id*100+i,x,z,w,d,kind:'cover' as const,hp:Infinity}));
  return [...cover,...crates.map(([x,z],i)=>({id:id*100+walls.length+i,x,z,w:1.3,d:1.3,kind:'crate' as const,hp:50}))];
}
