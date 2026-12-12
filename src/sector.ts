import type { Obstacle } from './config';

export const SECTOR = {
  arena: { halfWidth: 32, halfDepth: 23 },
  duration: 180,
  controlToWin: 40,
  rotationTime: 25,
  previewTime: 5,
  radius: 3.2,
  sites: [
    { x: 0, z: -11, name: 'Антенна' },
    { x: -17, z: 7, name: 'Гаражи' },
    { x: 17, z: 7, name: 'Подстанция' },
  ],
  spawns: [{ x: -26, z: -15 }, { x: 26, z: 15 }, { x: 26, z: -15 }, { x: -26, z: 15 }],
} as const;

export interface SectorState {
  site: number;
  nextSite: number;
  switchAt: number;
  control: Record<number, number>;
  respawnAt: Record<number, number>;
  holder: number | null;
  overtime: boolean;
  overtimeHold: number;
  winner: number | null;
}

export const STATION_STRUCTURES = [
  { id: 200, x: 0, z: -18.5, w: 4.1, d: 3.8, model: 'mast' },
  { id: 201, x: -22.5, z: 2, w: 7.7, d: 4, model: 'garage' },
  { id: 202, x: -13.1, z: 12.2, w: 5.2, d: 3, model: 'garage' },
  { id: 203, x: 22.2, z: 1.8, w: 6.7, d: 3.8, model: 'transformer' },
  { id: 204, x: 12.3, z: 12.7, w: 5.5, d: 3.6, model: 'transformer' },
  { id: 205, x: -7.7, z: -2.7, w: 5.5, d: 2.8, model: 'relay' },
  { id: 206, x: 7.7, z: -2.7, w: 5.5, d: 2.8, model: 'relay' },
  { id: 207, x: -17, z: -9.5, w: 5, d: 2.8, model: 'barrier' },
  { id: 208, x: 17, z: -9.5, w: 5, d: 2.8, model: 'barrier' },
  { id: 209, x: 0, z: 11.5, w: 5.2, d: 2.8, model: 'relay' },
] as const;

export function stationCover(): Obstacle[] {
  return STATION_STRUCTURES.map(({ id,x,z,w,d })=>({id,x,z,w,d,kind:'cover',hp:Infinity}));
}
