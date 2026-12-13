export const BATTLE_MODES = {
  coop: { name: 'Отряд', description: '1–4 игрока · волны и боссы', action: 'Играть в отряд' },
  intercept: { name: 'Перехват', description: '2–4 игрока · бой за ящик', action: 'Играть в «Перехват»' },
  sector: { name: 'Царь сектора', description: '2–4 игрока · контроль зон, 2 на 2', action: 'Играть в «Царь сектора»' },
  race: { name: 'Гонка тележек', description: '1–4 игрока · рельсы, боссы и PvP', action: 'Играть в «Гонку тележек»' },
  eclipse: { name:'Затмение', description:'1–4 игрока · выживание на время', action:'Начать Затмение' },
} as const;

export type BattleMode = keyof typeof BATTLE_MODES;
export const isBattleMode = (mode: unknown): mode is BattleMode =>
  typeof mode === 'string' && Object.hasOwn(BATTLE_MODES, mode);
export const minPlayers = (mode: BattleMode) => mode === 'intercept' || mode === 'sector' ? 2 : 1;
