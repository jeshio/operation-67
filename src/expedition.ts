import type { Eclipse } from './eclipse';
import { arenaIds,type ArenaId } from './arenas';
import type { Member } from './coop';
import { routeStart, voteEnd } from './tactics';
import { FINALE } from './config';

export const ELITES={
  plated:{name:'Броня',color:0xffbc41},
  swift:{name:'Спринт',color:0x39e6fd},
  unstable:{name:'Взрыв',color:0xf16af7},
} as const;
export type Elite=keyof typeof ELITES;
export interface Fork {
  wave:number;
  maps:[ArenaId,ArenaId]|null;
  tie:0|1;
  locked?:0|1;
}
export interface Expedition {
  arena:ArenaId;
  recent:ArenaId[];
  fork?:Fork;
  pressure:number;
  started:number;
  downs:number;
  won:boolean;
  standalone?:true;
  eclipse?:Eclipse;
}
export function expedition(arena:ArenaId):Expedition{
  return {arena,recent:[arena],pressure:0,started:0,downs:0,won:false};
}
export function forkAfter(wave:number,run:Expedition,random:()=>number):Fork|undefined{
  if(wave===FINALE)return {wave,maps:null,tie:0};
  if(wave<=0||wave%5!==0)return;
  // Offer unseen districts first. Even a skipped district can turn up later.
  const pool=arenaIds.filter(id=>!run.recent.includes(id));
  const take=()=>pool.splice(Math.floor(random()*pool.length),1)[0];
  return {wave,maps:[take(),take()],tie:random()<.5?0:1};
}
export { voteEnd };
export const voting=(wave:number,time:number)=>time>voteEnd(wave)&&time<=routeStart(wave);
export function voterStatus(m:Member){
  if(!m.present)return;
  if(!m.connected)return 'offline';
  if(m.away)return 'away';
  return m.vote===undefined?'waiting':'voted';
}
export function result(fork:Fork,players:Iterable<Member>){
  const counts=[0,0];
  let eligible=0;
  for(const m of players){
    const status=voterStatus(m);
    if(status!=='waiting'&&status!=='voted')continue;
    eligible++;
    if(m.vote!==undefined)counts[m.vote]++;
  }
  const winner:0|1=counts[0]===counts[1]?fork.tie:counts[0]>counts[1]?0:1;
  return {counts,eligible,winner:fork.locked??winner,allVoted:eligible>0&&counts[0]+counts[1]===eligible};
}
export function assess(run:Expedition,wave:number,elapsed:number,players:Member[]){
  if(wave<3||!players.length)return;
  const armor=players.reduce((total,m)=>total+m.tank.hp/m.tank.maxHp,0)/players.length;
  const quick=elapsed-run.started<(wave%5===0?65:42);
  if(run.downs||armor<.45)run.pressure=Math.max(-2,run.pressure-1);
  else if(armor>.73&&quick)run.pressure=Math.min(3,run.pressure+1);
  else run.pressure-=Math.sign(run.pressure);
}
