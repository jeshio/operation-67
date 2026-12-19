export { planWave } from './campaign';
import { CONFIG as C, BALANCE as B, ENEMY_META, type EnemyKind } from './config';
export interface WavePlan { wave: number; cycle: number; captureIndex: number | null; bosses: EnemyKind[]; roster: EnemyKind[]; count: number; }
const earlyCaps = [2, 2, 3, 4, 5, 6, 7, 8, 10, 12];
export function wavePacing(wave: number, players = 1) {
  const w = Math.max(1, wave), ramp = Math.min(1, (w - 1) / 9), captureRamp = Math.max(0, Math.min(1, (w - 2) / 8));
  return { maxActive: Math.min(C.waves.maxActive, (earlyCaps[w - 1] ?? C.waves.maxActive) + (players >= 3 ? 1 : 0)),
    spawnInterval: 2.5 - 1.5 * ramp, captureInterval: 3.5 - 1.7 * captureRamp };
}
export function bossCaption(bosses: EnemyKind[]) {
  return [...new Set(bosses)].map(kind => {
    const count=bosses.filter(k=>k===kind).length;
    return `${ENEMY_META[kind].name}${count>1?` ×${count}`:''}`;
  }).join(' + ');
}
export const bossScale = (wave: number) => { const n = Math.floor((wave - 1) / 15); return { hp: 1 + 0.35 * n, damage: Math.min(2, 1 + 0.15 * n), interval: Math.max(0.65, 1 - 0.07 * n) }; };

export function captureDuration(wave: number) {
  const visit = Math.floor((wave-1)/15) * 3 + Math.max(0,[2,7,13].indexOf((wave-1)%15+1));
  return Math.min(B.capture.maxDuration, B.capture.firstDuration + visit * B.capture.durationStep);
}
