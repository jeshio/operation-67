import type { Obstacle } from './config';
import type { Point } from './simulation';

export type BattleMode = 'coop' | 'intercept';
export const isBattleMode = (mode: unknown): mode is BattleMode => mode === 'coop' || mode === 'intercept';

export const INTERCEPT = {
  arena: { halfWidth: 74, halfDepth: 24 },
  duration: 240,
  deliveriesToWin: 3,
  respawnDelay: 5,
  dropTime: 3,
  warningTime: 2,
  firstSalvo: { min: 6, max: 9 },
  salvoInterval: { min: 8, max: 12 },
  gateRadius: 2.4,
  drill: { hp: 750, patrolRadius: 5, patrolSpeed: 2.7, chaseRadius: 10, chaseSpeed: 5.4, attackRange: 8 },
  exits: [{ x: -71, z: 0, name: 'Депо' }, { x: 71, z: 0, name: 'Ворота' }],
  drops: [{ x: 0, z: 0 }, { x: 0, z: -13 }, { x: 0, z: 13 }],
  spawns: [{ x: -14, z: -17 }, { x: 14, z: 17 }, { x: 14, z: -17 }, { x: -14, z: 17 }],
} as const;

export type InterceptSide = 'blue' | 'orange';
export interface InterceptTeams {
  sides: Partial<Record<number, InterceptSide>>;
  scores: Record<InterceptSide, number>;
  winner: InterceptSide | null;
}

export interface InterceptState {
  cargo: Point & { landsAt: number; carrier: number | null };
  dropIndex: number;
  nextSalvoAt: number;
  deliveries: Record<number, number>;
  teams: InterceptTeams | null;
  respawnAt: Record<number, number>;
  waiting: number[];
  overtime: boolean;
  winner: number | null;
}

export const INTERCEPT_SIDES = {
  blue: { name: 'Синие', color: '#a9dbff' },
  orange: { name: 'Оранжевые', color: '#ffbf83' },
} as const;

export function interceptScore(match: InterceptState, playerId: number) {
  const teams = match.teams;
  const side = teams?.sides[playerId];
  return teams && side ? teams.scores[side] : (match.deliveries[playerId] ?? 0);
}

export function cargoYardCover(): Obstacle[] {
  return [
    ...[-1, 1].flatMap(side => [-1, 1].flatMap(row => [
      { x: side * 24, z: row * 6.5, w: 25, d: 4.5 },
      { x: side * 47, z: row * 15, w: 12, d: 6 },
      { x: side * 11, z: row * 13, w: 10, d: 3 },
    ])),
    ...[-1, 1].map(side => ({ x: side * 62, z: 0, w: 4, d: 5 })),
  ].map((cover, index) => ({ ...cover, id: 100 + index, kind: 'cover', hp: Infinity }));
}
