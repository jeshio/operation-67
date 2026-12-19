import { paired } from './evolutions';
import { FINALE } from './config';
import type { Enemy } from './simulation';

/** A personal choice during the intermission, applied on the next wave. */
export const TACTICS = {
  mobility: { name: 'Манёвр', effect: 'Скорость +20%' },
  tempo: { name: 'Натиск', effect: 'Темп огня +20%' },
  guard: { name: 'Защита', effect: 'Входящий урон −20%' },
  energy: { name: 'Энергия', effect: '+4 заряда за врага' },
  salvage: { name: 'Ремонт', effect: '+4 брони за врага' },
  sprint: { name: 'Спринт', effect: 'Откат рывка −25%' },
} as const;
export type Tactic = keyof typeof TACTICS;
export type Choice = {wave:number; slot:0|1; talent?:never; route?:true}|{wave:number; slot:0|1|2; talent:true; route?:never};
export const talentWave=(wave:number)=>wave>0&&wave%5===0;
// Skills and tactics share the countdown. Only the finale has a team ballot.
export const CHOICE_SECONDS={talent:15,victory:20,tactic:5,allVoted:3} as const;
export const tacticSeconds=(wave:number)=>offerAfter(wave)?CHOICE_SECONDS.tactic:0;
export const talentWindow=(wave:number,seconds:number)=>talentWave(wave)&&seconds>tacticSeconds(wave);
const offers = [['tempo','mobility'],['guard','energy'],['salvage','sprint']] as const;
export function offerAfter(wave:number,recruit=false) {
  if(recruit&&wave>0&&wave!==FINALE&&wave%9===4)return ['guard','sprint'] as const;
  return wave>0 && wave!==FINALE && wave%3===1 ? offers[((wave-1)/3)%offers.length] : undefined;
}
export function lastTacticWave(wave:number) {
  return 4+3*Math.floor((wave-2)/3);
}
export function validChoice(value:unknown):value is Choice {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const {wave,slot,talent,route}=value as Choice;
  if('reroll' in value)return false;
  if(!Number.isSafeInteger(wave))return false;
  if(route!==undefined)return route===true&&talent===undefined&&wave===FINALE&&(slot===0||slot===1);
  return talent===true?talentWave(wave)&&(slot===0||slot===1||slot===2&&!paired(wave))
    :talent===undefined&&!!offerAfter(wave)&&(slot===0||slot===1);
}
export const RESCUE = { seconds:2.4, radius:2.45, hp:35, shield:1.5 } as const;
export const EVADE = { charge:7, refund:1.5 } as const;

export const DRILL_OPENING = 1.8;
/** Shared by the host and the boss bar, including after host migration. */
export function vulnerability(enemy:Pick<Enemy,'kind'|'state'|'attackHit'|'excavator'>) {
  if(enemy.excavator)return enemy.excavator.vent==='engine'?2:enemy.excavator.vent==='belly'?1.5:1;
  if(enemy.state!=='recover')return 1;
  if(enemy.kind==='citadel')return 1.5;
  if(enemy.kind==='drill'&&!enemy.attackHit)return 2;
  return enemy.kind==='saw'?1.5:1;
}
