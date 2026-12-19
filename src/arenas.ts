import {CONFIG,type Obstacle} from './config';

export const ARENAS=['Ледовая переправа','Ночной квартал','Промысел 67','Промзона','Полярная станция','Северный порт','Лесопилка','Рудник','Космодром'] as const;
export type ArenaId=0|1|2|3|4|5|6|7|8;
export const arenaIds=ARENAS.map((_,i)=>i as ArenaId);
export const isArena=(id:unknown):id is ArenaId=>Number.isInteger(id)&&arenaIds.includes(id as ArenaId);
// First wave of each district, shared by the host and the HUD.
export const CAMPAIGN=[
  {first:1,arena:0}, {first:6,arena:1}, {first:11,arena:2},
  {first:16,arena:6}, {first:21,arena:5}, {first:31,arena:3},
  {first:41,arena:4}, {first:51,arena:7}, {first:61,arena:8},
] as const satisfies readonly {first:number;arena:ArenaId}[];
export const arrivalAt=(wave:number)=>CAMPAIGN.find(stop=>stop.first===wave);

// Each district has two marked pads. Their coordinates are shared by the floor and simulation.
export const DISTRICTS = [
  {effect:'Скорость +30%',mark:'РАЗГОН',color:'#1477af',x:19,z:-5},
  {effect:'Темп огня +20%',mark:'ОГОНЬ',color:'#413282',x:9,z:0},
  {effect:'+5 заряда за врага',mark:'ЗАРЯД',color:'#a34c1b',x:6,z:-1},
  {effect:'Урон +25%',mark:'МОЩЬ',color:'#915514',x:7,z:0},
  {effect:'Ремонт +3/с',mark:'РЕМОНТ',color:'#14715e',x:5,z:11},
  {effect:'Рывок заряжается ×2',mark:'РЫВОК',color:'#0f6186',x:23,z:3},
  {effect:'+6 брони за врага',mark:'БРОНЯ',color:'#7a4c26',x:9,z:0},
  {effect:'Входящий урон −25%',mark:'ЩИТ',color:'#5a498f',x:9,z:0},
  {effect:'+2 заряда/с',mark:'ЭНЕРГИЯ',color:'#3943a6',x:19,z:7},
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
type Vertex=[number,number];
type Rect=[number,number,number,number];

function district(halfWidth:number,halfDepth:number,cuts:[number,number,number,number]|'round',channels:Rect[]=[]){
  const w=halfWidth,h=halfDepth;
  const outline:Vertex[]=cuts==='round'?Array.from({length:24},(_,i)=>{
    const angle=i*Math.PI/12;
    return [w*Math.cos(angle),h*Math.sin(angle)];
  }):[[-w+cuts[0],-h],[w-cuts[1],-h],[w,-h+cuts[1]],[w,h-cuts[2]],
    [w-cuts[2],h],[-w+cuts[3],h],[-w,h-cuts[3]],[-w,-h+cuts[0]]];
  // Inward unit normals give a clearance in metres even on the angled banks.
  const sides=outline.map(([x,z],i)=>{
    const [u,v]=outline[(i+1)%outline.length],length=Math.hypot(u-x,v-z);
    const nx=(z-v)/length,nz=(u-x)/length;
    return {x,z,u,v,length,nx,nz,offset:nx*x+nz*z};
  });
  const water:Obstacle[]=channels.map(([x,z,w,d],i)=>({x,z,w,d,id:-100-i,kind:'cover',hp:Infinity}));
  const area=sides.reduce((a,s)=>a+(s.x*s.v-s.u*s.z)/2,0)-water.reduce((a,b)=>a+b.w*b.d,0);
  const ratio=area/(4*CONFIG.arena.halfWidth*CONFIG.arena.halfDepth);
  return {halfWidth,halfDepth,outline,sides,water,ratio,percent:Math.round(ratio*100)};
}

// All geometry, including the cut-outs under the bridges, is shared by the host,
// prediction, route cards, minimap and world. Area is measured before placing cover.
export const FIELDS=[
  district(26,15,[.6,.6,.6,.6],[[-6,-14,6.5,2],[-6,-5,6.5,4],[-6,4,6.5,2],[-6,13,6.5,4]]),
  district(21,16,[4,4,4,4]),
  district(24,18,[6,6,6,6]),
  district(21,15,[2,2,2,2]),
  district(21.42,21.42,'round'),
  district(32,15,[1,1,1,1],[[18,-12,4,6],[-18,-12,4,6],[18,12,4,6],[-18,12,4,6]]),
  district(24,18,[7,10,7,8]),
  district(22,18,[10.5,10.5,10.5,10.5]),
  district(28,19,[6,6,6,6]),
] as const;
export type Field=typeof FIELDS[number];

const iceRadius=FIELDS[4].halfWidth*Math.SQRT2;
export const polarField=district(iceRadius,iceRadius,'round');
export const foundryField=district(29,21,[3,3,3,3]);
// The launch table is a separate apron. The approach and its three timed
// sabotage routes keep the original footprint of district 8.
export const launchField=district(38,28,[10,10,10,10]);
export const fieldFor=(id:ArenaId,wave?:number)=>id===3&&wave===40?foundryField:id===4&&(wave===45||wave===50)?polarField:FIELDS[id];

export function withinOutline(field:Field,x:number,z:number,r=0){
  for(const s of field.sides)if(x*s.nx+z*s.nz<s.offset+r-1e-8)return false;
  return true;
}
export function onLand(id:ArenaId,x:number,z:number,r=0,wave?:number){
  return onField(fieldFor(id,wave),x,z,r);
}
export function onField(field:Field,x:number,z:number,r=0){
  if(!withinOutline(field,x,z,r))return false;
  for(const b of field.water)if(Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+r)return false;
  return true;
}

type Layout={walls:Rect[];crates:Vertex[]};
const layouts:Record<ArenaId,Layout>={
  0:{walls:[[-18,-9,4,2],[-12,6,2.4,4],[5,-7,4,2],[8,5,3,3],[16,9,6,2],[-19,1,3,2],[12,-9,2,4]],
     crates:[[-12,-8],[-13.4,-8],[3,-2],[3,-3.4],[14,5],[20,5]]},
  1:{walls:[[-14,-10,5,4],[14,-10,5,4],[-14,8,5,5],[14,8,5,5],[-5,-6,4,5],[5,-6,4,5],[-6,7,4,4],[6,7,4,4]],
     crates:[[-18,3],[-10,9],[10,-9],[11.4,-9],[0,-11],[8,11]]},
  2:{walls:[[-9,-7,5,2],[8,7,6,2],[-7,6,2,4],[7,-9,2,5],[0,-4,3,2],[-18,5,2,6],[18,-6,2,6]],
     crates:[[-13,8],[-11.6,8],[4,4],[4.4,2.5],[-3,-11],[3,12]]},
  3:{walls:[[-6,-6,6,2],[8,6,6,2],[-4,4,2,5],[4,-4,2,5],[-14,8,6,2],[14,-9,6,2],[-1,-10,2,3],[-9,-11,2,3]],
     crates:[[-8,4],[-9.4,4],[8,-4],[9.4,-4],[0,-8],[5,11]]},
  4:{walls:[[-6,-5,2,5],[6,-5,2,5],[-6,5,2,5],[6,5,2,5],[0,0,3,2],[-13,9,4,2],[13,-9,4,2],[0,15,4,2],[0,-15,4,2]],
     crates:[[-11,-6],[11,6],[-11,6],[11,-6],[-1,-10],[1,11]]},
  5:{walls:[[-7,-1,7,2],[7,1,7,2],[-4,6,2,4],[4,-6,2,4],[-12,-10,4,2],[12,10,4,2],
      [-18,4,5,2],[18,-4,5,2],[-25,8,6,2],[25,-8,6,2],[-26,-7,2,5],[26,7,2,5]],
     crates:[[-10,6],[-11.4,6],[10,-6],[11.4,-6],[0,-8],[0,-9.4],[21,-7],[-21,7]]},
  6:{walls:[[-10,6,4,2],[10,-6,4,2],[-4,-6,4,2],[4,6,1.8,4],[-1,0,2,4],[-18,-8,3,5],[16,9,4,3],[-14,12,4,2],[4,-12,4,2]],
     crates:[[-10,-6],[-11.4,-6],[10,6],[11.4,6],[2,-6],[2,-7.4],[-5,6],[-6.4,6]]},
  7:{walls:[[-9,-5,3,2],[9,5,3,2],[0,-7,4,2],[-4,1,2,5],[4,-1,2,5],[-10,7,4,2],[10,-7,4,2],[-6,12,3,2],[6,-12,3,2]],
     crates:[[-14,6],[14,-6],[-5,-8],[5,8],[0,2],[0,.6]]},
  8:{walls:[[-10,-7,2,6],[10,7,2,6],[-6,0,3,2],[6,0,3,2],[0,-5,2,4],[-18,4,5,2],[18,-5,5,2],
      [-21,-13,4,3],[21,13,4,3],[-6,13,6,2],[6,-13,6,2],[-22,0,2,4],[22,0,2,4]],
     crates:[[-5,6],[-6.4,6],[5,-6],[6.4,-6],[11,-9],[-11,9],[15,11],[-15,-11]]},
};
// These additional openings can change during combat. The load-bearing walls above never do.
const shutters:Record<ArenaId,Rect[]>={
  0:[[-15.2,1.8,3.3,1],[9,-7.3,3.95,1]],
  1:[[-5,-1.7,1,3.6],[5,-1.7,1,3.6]],
  2:[[-4.8,-7,3.4,1],[3.85,7,2.1,1]],
  3:[[-4,.05,1,2.9],[4,-.05,1,2.9]],
  4:[[-6,0,1,4.9],[6,0,1,4.9]],
  5:[[-7,2,1,3.8],[7,-2,1,3.8]],
  6:[[-9,9,1,3.8],[6,-6,3.8,1]],
  7:[[-4,-3,1,3],[4,3,1,3]],
  8:[[-6,3,1,3.8],[6,-3,1,3.8]],
};
export function arenaObstacles(id:ArenaId):Obstacle[]{
  const {walls,crates}=layouts[id];
  const cover=walls.map(([x,z,w,d],i)=>({id:id*100+i,x,z,w,d,kind:'cover' as const,hp:Infinity}));
  return [...cover,...crates.map(([x,z],i)=>({id:id*100+walls.length+i,x,z,w:1.3,d:1.3,kind:'crate' as const,hp:50})),
    ...shutters[id].map(([x,z,w,d],i)=>({x,z,w,d,id:3000+i,kind:'crate' as const,hp:75}))];
}

// The polar battery can breach every wall. The five station shelters
// withstand a longer burst than the supply stacks on the perimeter.
export const lightCount=7,lightRadius=20.5;
export const outerShelters=Array.from({length:lightCount},(_,i):Obstacle=>{
  const a=(i+.5)*2*Math.PI/lightCount,alongX=Math.abs(Math.cos(a))>.7;
  return {id:420+i,kind:'crate',hp:120,x:22*Math.sin(a),z:22*Math.cos(a),w:alongX?5:2,d:alongX?2:5};
});
export const polarFreight:Obstacle[]=[...arenaObstacles(4).filter(o=>o.kind==='cover')
  .map(o=>({...o,kind:'crate' as const,hp:Math.abs(o.z)<9?144:120})),...outerShelters];

// The six long freight containers can be breached during demolition.
// The steel pier stays solid. The gates still require a falling beam.
export const worksFreight:Obstacle[]=arenaObstacles(3).filter(o=>o.kind==='cover'&&Math.max(o.w,o.d)>=5)
  .map(o=>({...o,kind:'crate',hp:180}));

// The long covers are log piles. Keep the raised tree beds solid.
export const millStacks:Obstacle[]=arenaObstacles(6).filter(o=>o.kind==='cover'&&o.w>o.d)
  .map(o=>({...o,kind:'crate',hp:125}));
