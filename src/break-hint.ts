import { mission } from './campaign';
import { FINALE } from './config';
import type { Simulation } from './simulation';
import { ENEMY_META } from './config';
import { planWave } from './waves';

export function breakHint(sim:Simulation) {
  const fork=sim.expedition?.fork;
  if(fork&&fork.locked!==undefined)
    return fork.locked?'Дальше — бесконечный бой':'Возвращаемся на базу';
  if(sim.wave===FINALE)return 'Решите, продолжать ли бой';
  if(sim.wave===FINALE-1)return 'Финал · Цитадель 67';
  const available=sim.pickups.filter(p=>p.kind==='module' && p.module && !sim.moduleBlock(p,sim.player));
  if(available.length) return available.length>1?'Выбери один модуль':'Подбери модуль';
  if(sim.player.hp<sim.player.maxHp && sim.pickups.some(p=>p.kind==='heal'))return 'Подбери ремонт';
  if(sim.pickups.some(p=>p.kind==='rapid'||p.kind==='charge'&&!sim.player.recruit))return 'Подбери усиление';
  if(sim.expedition?.operation)return mission(sim.wave+1).hint;
  const next=planWave(sim.wave+1);
  if(next.captureIndex!==null)return 'Дальше — захват точки';
  if(next.bosses[0]==='drill')return 'Уйди от тарана босса — урон ×2';
  if(next.bosses.length)return ENEMY_META[next.bosses[0]].tier==='boss'?'Большой босс':'Мини-босс';
  return `Дальше — волна ${next.wave}`;
}
