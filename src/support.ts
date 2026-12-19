import { mission } from './campaign';
import { FINALE } from './config';
import { CHOICE_SECONDS, offerAfter, tacticSeconds, talentWave } from './tactics';
import type { Point } from './simulation';
/** All times are authoritative game seconds, including the five-second boss delay. */
export interface Delivery extends Point { id:number; source:'boss'|'emergency'|'intercept'; count:number; startAt:number; landed:boolean; batchId?:number; }
export interface RepairZone extends Point { until:number; healed:Record<number,number>; pending:Record<number,number>; noticeAt:Record<number,number>; }
export function breakDuration(wave:number,choices=true,mini?:boolean){
  if(choices){
    if(wave===FINALE)return CHOICE_SECONDS.victory;
    if(talentWave(wave))return CHOICE_SECONDS.talent+tacticSeconds(wave);
    if(offerAfter(wave))return CHOICE_SECONDS.tactic;
  }
  if(mini!==undefined)return mini?10:6;
  if(wave===FINALE)return 12;
  const row=wave>0&&wave<FINALE?mission(wave):undefined;
  return row?.reward.mini?10:row?.boss?20:6;
}
export function deliveryStage(d:Delivery,time:number){const age=time-d.startAt;return age<0?'waiting':age<1?'approach':age<3?'parachute':'landed';}
export const damageStage=(hp:number,maxHp:number)=>hp<=0?0:hp/maxHp<=.2?3:hp/maxHp<=.35?2:hp/maxHp<=.5?1:0;
