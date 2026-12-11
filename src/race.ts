import type { Obstacle } from './config';

export const RACE = {
  name: 'Северный разъезд', arena: { halfWidth: 79, halfDepth: 32 },
  start: -72, finish: 74, speed: 1.9, pushRadius: 4.2, switchRadius: 3,
  holdTime: 3, priorityTime: 8,
  lanes: [-17.4, -5.8, 5.8, 17.4],
  track: [[-72,0],[-59,-3],[-42,0],[-30,4],[-20,4],[-8,0],[5,-4],[15,-4],[26,0],[39,4],[51,4],[62,0],[74,0]],
  stops: [
    { x: -42, name: 'Лесной склад', boss: 'Заслон', kind: 'barrier', hp: 380 },
    { x: -8, name: 'Ремонтное депо', boss: 'Сцепщик', kind: 'drill', hp: 430 },
    { x: 26, name: 'Эстакада', boss: 'Стрелочник', kind: 'hail', hp: 480 },
    { x: 62, name: 'Выходной терминал', boss: 'Бронепоезд', kind: 'factory', hp: 680 },
  ],
} as const;

export const RACE_COLORS = ['#d3a6ff', '#81d9ff', '#ffc089', '#a8efac'] as const;
export const RACE_TEAMS = [1, 2] as const;

export interface RaceCart { x: number; moving: boolean; patrolAt: number; }
export interface RaceStop {
  bossId: number | null;
  openAt: number | null;
  holder: number | null;
  hold: number;
  priority: number | null;
  contested: boolean;
  clamp: { slot: number; until: number } | null;
}
export interface RaceState {
  teams: boolean;
  lanes: Partial<Record<number, number>>;
  carts: RaceCart[];
  stops: RaceStop[];
  respawnAt: Record<number, number>;
  winner: number | null;
}

export function trackZ(x: number) {
  for (let i = 1; i < RACE.track.length; i++) {
    const [from, a] = RACE.track[i - 1], [to, b] = RACE.track[i];
    if (x <= to) return a + (b - a) * Math.max(0, (x - from) / (to - from));
  }
  return RACE.track[RACE.track.length - 1][1];
}

export const railPoint = (slot: number, x: number) => ({ x, z: trackZ(x) + RACE.lanes[slot] });
export const raceSwitch = (index: number) => ({ x: RACE.stops[index].x - 2, z: 0 });
export const raceStop = (x: number) => RACE.stops.findIndex(stop => x <= stop.x);
export const raceProgress = (x: number) => Math.floor(100 * (x - RACE.start) / (RACE.finish - RACE.start));
export const gateOpen = (stop: RaceStop, slot: number, elapsed: number) => stop.openAt !== null
  && (stop.priority === null || stop.priority === slot || elapsed >= stop.openAt + RACE.priorityTime);

export function raceLaneName(race: RaceState, slot: number) {
  return race.teams ? (slot === RACE_TEAMS[0] ? 'Синие' : 'Оранжевые') : `Колея ${slot + 1}`;
}

export const RACE_COVER = [
  { x: -62, z: -2.7, w: 11, d: 2.5, model: 'logs' },
  { x: -56, z: 9.5, w: 8, d: 2.4, model: 'logs' },
  { x: -51, z: -14, w: 5, d: 2.5, model: 'logs' },
  { x: -41, z: -26, w: 8, d: 3.8, model: 'shed' },
  { x: -32, z: 3.5, w: 8, d: 2.5, model: 'logs' },
  { x: -26, z: 15.8, w: 8, d: 3.6, model: 'shed' },
  { x: -21, z: -8.4, w: 7, d: 2.5, model: 'freight' },
  { x: -8, z: -12, w: 7, d: 2.6, model: 'shed' },
  { x: -8, z: 12, w: 7, d: 2.6, model: 'shed' },
  { x: 4, z: -3.4, w: 8.5, d: 2.8, model: 'freight' },
  { x: 10, z: 7.7, w: 7, d: 2.5, model: 'freight' },
  { x: 17, z: -15.6, w: 8, d: 3.5, model: 'shed' },
  { x: 24, z: -26, w: 10, d: 3, model: 'pier' },
  { x: 24, z: 26, w: 10, d: 3, model: 'pier' },
  { x: 40, z: 15.6, w: 10, d: 2.6, model: 'freight' },
  { x: 45, z: -7.6, w: 9, d: 2.6, model: 'freight' },
  { x: 54, z: 2.5, w: 6, d: 2.6, model: 'pier' },
  { x: 68, z: -12, w: 6, d: 2.2, model: 'pier' },
  { x: 68, z: 12, w: 6, d: 2.2, model: 'pier' },
  { x: 74.4, z: 0, w: 8.2, d: 2.8, model: 'freight' },
] as const;

export const raceCover = (): Obstacle[] => RACE_COVER.map(({ x,z,w,d }, index) =>
  ({ id: 300 + index, x,z,w,d, hp: Infinity, kind: 'cover' }));
