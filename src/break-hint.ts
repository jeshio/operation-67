import { ARENAS } from './arenas';
import { FINALE } from './config';
import type { Simulation } from './simulation';
import { planWave } from './waves';

export function breakHint(sim:Simulation) {
  const fork=sim.expedition?.fork;
  if(fork&&fork.locked!==undefined)
    return fork.maps?'Едем в район «'+ARENAS[fork.maps[fork.locked]]+'»':fork.locked?'Дальше — бесконечный бой':'Возвращаемся на базу';
  if(sim.wave===FINALE)return 'Решите, продолжать ли бой';
  if(sim.wave===FINALE-1)return 'Финал · Цитадель 67';
  const available=sim.pickups.filter(p=>p.kind==='module' && p.module && !sim.moduleBlock(p,sim.player));
  if(available.length) return available.length>1?'Выбери один модуль':'Подбери модуль';
  if(sim.player.hp<sim.player.maxHp && sim.pickups.some(p=>p.kind==='heal'))return 'Подбери ремонт';
  if(sim.pickups.some(p=>p.kind==='rapid'||p.kind==='charge'))return 'Подбери усиление';
  const next=planWave(sim.wave+1);
  if(next.captureIndex!==null)return 'Дальше — захват точки';
  if(next.bosses.length>1)return 'Готовься к боссам';
  if(next.bosses[0]==='drill')return 'Уйди от тарана босса — урон ×2';
  if(next.bosses.length)return sim.wave%5===4?'Большой босс':'Мини-босс';
  return `Дальше — волна ${next.wave}`;
}
