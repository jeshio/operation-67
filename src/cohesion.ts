import type { Member } from './coop';
import type { Role } from './roles';
import type { Tank } from './simulation';

const bits:Record<Role,number>={assault:1,guardian:2,engineer:4,scout:8,artillery:16};
function count(mask:number){
  let n=0;
  while(mask){mask&=mask-1;n++;}
  return Math.min(n,4);
}
// A wreck still holds a seat. A disconnected or background player does not.
export function composition(crew:Iterable<Member>){
  let mask=0;
  for(const m of crew)if(m.present&&m.connected&&!m.away&&m.tank.role)mask|=bits[m.tank.role];
  return count(mask);
}
export function visibleComposition(crew:Tank[]){
  let mask=0;
  for(const t of crew)if(t.role&&!t.netInactive)mask|=bits[t.role];
  return count(mask);
}
export const chargePercent=(size:number)=>Math.max(0,size-1)*5;
export const cohesionText=(size:number)=>size<=1?'Без бонуса':'Заряд +'+chargePercent(size)+'%'+(size===4?' · восстановление навыка +5%':'');
