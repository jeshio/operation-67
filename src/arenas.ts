import {makeObstacles,type Obstacle} from './config';

export const ARENAS=['Ледовая переправа','Ночной квартал','Промысел 67'] as const;
export type ArenaId=0|1|2;
export function roundArena(matchId:string,round:number):ArenaId{
  let index=0;
  for(const char of matchId)index=(index+char.charCodeAt(0))%3;
  return ((index+Math.max(0,round-1))%3) as ArenaId;
}

// Permanent cover survives crate destruction and host migration. No extra snapshot fields.
export function arenaId(obstacles:readonly Obstacle[]):ArenaId{
  const marker=obstacles[0]?.id;
  return marker===200?2:marker===100?1:0;
}
export function arenaObstacles(id:ArenaId):Obstacle[]{
  if(id===0)return makeObstacles();
  // City blocks leave a central avenue. The oil field has staggered crossing lanes.
  const walls=id===1
    ? [[-6,-6,2.4,5],[6,-6,2.4,5],[-7,4,3.8,2],[7,4,3.8,2],[0,-4,3.2,1.8]]
    : [[-8,-4,4,2],[6,-7,5.6,2],[-7,6,2,4],[8,3,2,4],[-1.5,-4,2.2,4]];
  const crates=id===1
    ? [[-13,6],[-11.6,6],[12,-7],[12,-8.4],[2,-9],[3.4,-9]]
    : [[-12,9],[-10.6,9],[3,4],[4.4,4],[-5,-9],[11,-6]];
  const cover=walls.map(([x,z,w,d],i)=>({id:id*100+i,x,z,w,d,kind:'cover' as const,hp:Infinity}));
  return [...cover,...crates.map(([x,z],i)=>({id:id*100+walls.length+i,x,z,w:1.3,d:1.3,kind:'crate' as const,hp:50}))];
}
