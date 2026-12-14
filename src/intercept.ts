import type { Role } from './roles';
import type { Obstacle } from './config';
import type { Point } from './simulation';

export const INTERCEPT = {
  arena: { halfWidth: 52, halfDepth: 24 },
  duration: 240,
  pointsToWin: 3,
  joinDelay: 5,
  passRange: 15,
  passDelay: 1.25,
  fuse: 8,
  pressureWindow: 2,
  gatePeriod: 26,
  gateWarning: 4,
  gateClosed: 10,
  dropTime: 3,
  warningTime: 2,
  firstSalvo: { min: 6, max: 9 },
  salvoInterval: { min: 8, max: 12 },
  gateRadius: 2.4,
  drill: { hp: 750, patrolRadius: 5, patrolSpeed: 2.7, chaseRadius: 10, chaseSpeed: 5.4, attackRange: 8 },
  exits: [{ x: -49, z: 0, name: 'Депо' }, { x: 49, z: 0, name: 'Ворота' }],
  drops: [{ x: 0, z: 0 }, { x: 0, z: -13 }, { x: 0, z: 13 }],
  spawns: [{ x: -14, z: -17 }, { x: 14, z: 17 }, { x: 14, z: -17 }, { x: -14, z: 17 }],
} as const;

export type InterceptSide = 'blue' | 'orange';
export interface InterceptTeams {
  sides: Partial<Record<number, InterceptSide>>;
  scores: Record<InterceptSide, number>;
  winner: InterceptSide | null;
}

export const YARDS = [
  {name:'Грузовой двор', route:'Складские проезды', art:3, paint:0xff913c, snow:0xdbedf2, road:0x93a7b3},
  {name:'Северный порт', route:'Лабиринт контейнеров', art:5, paint:0x28cfcf, snow:0xbce3ec, road:0x6497a8},
  {name:'Промысел 67', route:'Открытые фланги', art:2, paint:0xffbf39, snow:0xead8bb, road:0x927966},
  {name:'Рудник', route:'Узкие проходы', art:7, paint:0xff784d, snow:0xd9cace, road:0x967f95},
  {name:'Лесопилка', route:'Зигзаги между штабелями', art:6, paint:0x69da8b, snow:0xd6e8d9, road:0x86a798},
] as const;
export type Yard = 0|1|2|3|4;
export const isYard=(id:unknown):id is Yard=>typeof id==='number'&&Number.isInteger(id)&&id>=0&&id<YARDS.length;
export type YardChoice={vote:Yard}|{format:'pairs'|'solo'}|{partner:number};
export interface YardSetup {map:Yard; blue?:[number,number]}
export const CARGO={
  normal:{name:'Ящик', color:0x41ecce, hint:'Доставь к любому выходу'},
  heavy:{name:'Тяжёлый', color:0x81b9ff, hint:'Медленнее на 20% · крепче на один удар'},
  unstable:{name:'Нестабильный', color:0xff654b, hint:'Через 8 с выпадет · передай напарнику'},
  premium:{name:'Ценный', color:0xcf82ff, hint:'Доставка даёт 2 очка'},
  gold:{name:'Золотой', color:0xffc539, hint:'Решающая доставка'},
} as const;
export type CargoKind=keyof typeof CARGO;
export const YARD_ROLES:Record<Role,string>={
  assault:'На 10% быстрее перезарядка без груза',
  guardian:'Для потери груза нужно ещё одно попадание',
  engineer:'Восстанавливает 3 брони в секунду после 5 с без урона',
  artillery:'Удар по области с задержкой · удерживай прицел',
  scout:'На 12% быстрее без груза, на 5% быстрее с ящиком',
};
export interface InterceptState {
  map:Yard;
  roles:Record<number,Role>;
  kind:CargoKind;
  hits:number;
  hitUntil:number;
  fuseUntil:number;
  locked:number|null;
  unlockAt:number;
  passAt:number;
  transfer?:Point & {at:number; to:number};
  passes:Record<number,number>;
  steals:Record<number,number>;
  bonus:Record<number,number>;
  gate: {side:1|-1; closesAt:number; closed:boolean};
  cargo: Point & { landsAt: number; carrier: number | null };
  dropIndex: number;
  nextSalvoAt: number;
  deliveries: Record<number, number>;
  teams: InterceptTeams | null;
  respawnAt: Record<number, number>;
  waiting: number[];
  overtime: boolean;
  winner: number | null;
}

export const INTERCEPT_SIDES = {
  blue: { name: 'Синие', color: '#a9dbff' },
  orange: { name: 'Оранжевые', color: '#ffbf83' },
} as const;

export function passTarget(m:InterceptState,now:number,from:Point & {id:number},tanks:readonly (Point&{id:number;hp:number;netInactive?:boolean})[],world:{lineOfSight:(a:Point,b:Point,r:number)=>boolean}) {
  const side=m.teams?.sides[from.id];
  if(!side||m.cargo.carrier!==from.id||now<m.passAt)return;
  return tanks.find(t=>t.id!==from.id&&t.hp>0&&!t.netInactive&&m.teams?.sides[t.id]===side
    &&Math.hypot(t.x-from.x,t.z-from.z)<=INTERCEPT.passRange&&world.lineOfSight(from,t,.35));
}

export function requiredHits(match:InterceptState,carrier:number) {
  return 2+Number(match.roles[carrier]==='guardian')+Number(match.kind==='heavy');
}

export function cargoSpeed(match:InterceptState,id:number) {
  const carrying=match.cargo.carrier===id;
  const speed=match.roles[id]==='scout'?(carrying?1.05:1.12):1;
  return speed*(carrying&&match.kind==='heavy' ? 0.8 : 1);
}

export function personalPoints(match:InterceptState,id:number){
  return Math.min(INTERCEPT.pointsToWin,(match.deliveries[id]??0)+(match.bonus[id]??0));
}

export function interceptScore(match: InterceptState, playerId: number) {
  const teams = match.teams;
  const side = teams?.sides[playerId];
  return teams && side ? teams.scores[side] : personalPoints(match,playerId);
}

// The same gate footprint drives host collision, path finding and the warning stripes.
export function yardGate(side:1|-1):Obstacle{
  return {id:side>0?990:991,x:side*23,z:0,w:1.8,d:9,kind:'cover',hp:Infinity};
}

type Block=[number,number,number,number];
const layouts:Record<Exclude<Yard,0>,Block[]>={
  1:[[9,8,5,3],[18,15,3,11],[16,4,6,3],[28,12,3,10],[36,16,8,3],[41,5,7,3],[46,12,3,8]],
  2:[[9,7,5,6],[17,8,5,7],[28,8,5,6],[34,4,4,5],[41,12,6,8]],
  3:[[9,8,4,5],[18,13,4,14],[25,9,8,5],[31,15,4,12],[40,10,7,9],[46,15,3,12]],
  4:[[8,8,6,3],[17,12,8,4],[24,17,8,4],[26,7,7,4],[38,12,7,4],[44,17,8,4]],
};
export function cargoYardCover(map:Yard=0):Obstacle[] {
  if(map!==0){
    const blocks:Block[]=[];
    for(const side of [-1,1]){
      for(const row of [-1,1])for(const [x,z,w,d] of layouts[map])blocks.push([side*x,row*z,w,d]);
      // Interrupt the direct sprint to the exit. Every site retains two bypasses.
      const chicanes:Block[]=map===4?[[14,0,3,7],[35,0,3,7]]:map===2?[[42,0,4,5]]:[[33,0,3,6]];
      for(const [x,z,w,d] of chicanes)blocks.push([side*x,z,w,d]);
    }
    return blocks.map(([x,z,w,d],i)=>({x,z,w,d,id:100+map*100+i,kind:'cover',hp:Infinity}));
  }
  return [
    ...[-1, 1].flatMap(side => [-1, 1].flatMap(row => [
      { x: side * 18, z: row * 6.5, w: 18, d: 4.5 },
      { x: side * 33, z: row * 15, w: 10, d: 6 },
      { x: side * 9, z: row * 13, w: 8, d: 3 },
    ])),
    ...[-1, 1].map(side => ({ x: side * 42, z: 0, w: 3, d: 5 })),
  ].map((cover, index) => ({ ...cover, id: 100 + index, kind: 'cover', hp: Infinity }));
}

// Twin bypasses, outside the cargo spawn and the moving gate.
export function yardObstacles(map:Yard=0):Obstacle[]{
  const [offset,z]=[[18,10.4],[16,7.4],[17,2.4],[26,4.7],[27,3.3]][map];
  const gates=[-1,1].flatMap((s,i)=>[-1,1].map((row,j)=>({
    id:3000+i*2+j,x:offset*s,z:row*z,w:1.1,d:3,kind:'crate' as const,hp:75,
  })));
  return [...cargoYardCover(map),...gates];
}

type Voter={id:number;present:boolean;connected:boolean;foreground:boolean;yardVote?:number};
export function yardSetup(room:{owner:number;players:Voter[];yardFormat?:string;yardPartner?:number;round:number;matchId:string},previous?:Yard):YardSetup {
  const active=room.players.filter(p=>p.present&&p.connected&&p.foreground);
  const votes=YARDS.map((_,id)=>active.filter(p=>p.yardVote===id).length);
  const best=Math.max(...votes);
  const tied=votes.map((_,i)=>i).filter((n):n is Yard=>isYard(n)&&votes[n]===best);
  if(tied.length>1&&previous!==undefined&&tied.includes(previous))tied.splice(tied.indexOf(previous),1);
  const seed=[...room.matchId].reduce((n,c)=>n+c.charCodeAt(0),room.round);
  const setup:YardSetup={map:tied[seed%tied.length]};
  if(active.length===4&&room.yardFormat!=='solo'){
    const partners=active.filter(p=>p.id!==room.owner);
    const mate=partners.find(p=>p.id===room.yardPartner)??partners[room.round%partners.length];
    setup.blue=[room.owner,mate.id];
  }
  return setup;
}
