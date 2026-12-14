import type { Tank } from './simulation';

export const COMBO_WINDOW=4;
export const COMBO_RANGE=14;
export const COMBO_NOTICE=2.5;
// Cumulative rewards for one cast, even when new roles join in different ticks.
export const comboCharge=(size:number)=>size>=4?8:size===3?5:size===2?2:0;
export const comboPercent=(size:number)=>size>=4?35:size===3?25:size===2?15:0;

export function canChain(t:Tank,partner:Tank,now:number){
  if(!partner.kit||!partner.role||partner.role===t.role||partner.id===t.id||
    partner.netInactive||partner.hp<=0)return false;
  const age=now-partner.kit.last;
  return age>=0&&age<=COMBO_WINDOW&&Math.hypot(partner.x-t.x,partner.z-t.z)<COMBO_RANGE;
}

// No per-frame arrays for the common case of no available combination.
export function comboSize(t:Tank,allies:Tank[]|null,now:number){
  if(!allies||!t.role||!t.kit||t.kit.next>now||t.hp<=0||t.netInactive)return 0;
  let roles:Set<string>|undefined;
  for(const ally of allies)if(canChain(t,ally,now))(roles??=new Set()).add(ally.role!);
  return roles?roles.size+1:0;
}
