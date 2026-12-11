export const BATTLE_MODES = {
  coop: { name: 'Отряд', description: '1–4 игрока · волны и боссы', action: 'Играть в отряд' },
  intercept: { name: 'Перехват', description: '2–4 игрока · бой за ящик', action: 'Играть в «Перехват»' },
  sector: { name: 'Царь сектора', description: '2–4 игрока · удержание точки', action: 'Играть в «Царь сектора»' },
} as const;

export type BattleMode = keyof typeof BATTLE_MODES;
export const isBattleMode = (mode: unknown): mode is BattleMode =>
  typeof mode === 'string' && Object.hasOwn(BATTLE_MODES, mode);
