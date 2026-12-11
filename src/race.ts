import type { HolidayState } from './holiday';
import type { Obstacle } from './config';

export const RACE = {
  name: 'Северный разъезд', arena: { halfWidth: 236, halfDepth: 67 },
  start: -210, finish: 221, speed: 1.9, pushRadius: 4.8, switchRadius: 3.2,
  holdTime: 3, priorityTime: 8, bossApproach: 10, switchApproach: 13,
  cart: { length: 3.1, width: 1.9 },
  gate: { offset: 2.9, opening: 5.6, thickness: .56 },
  lanes: [-41.4, -13.8, 13.8, 41.4],
  // x, center of the corridor, separation multiplier. The paths open into
  // independent sidings on the legs and come together only in the yards.
  track: [
    [-221,0,.93],[-205,0,.95],[-186,-4,1.11],[-159,-5,1.19],[-142,-2,.96],[-132,0,.76],[-110,0,.76],
    [-97,3,1.04],[-75,6,1.19],[-48,4,1.12],[-34,2,1.01],[-29,0,.76],[-6,0,.76],
    [9,-3,1.02],[32,-6,1.18],[57,-4,1.15],[70,-1,.91],[74,0,.76],[96,0,.76],
    [111,4,1.09],[138,7,1.19],[164,5,1.12],[178,2,.97],[182,0,.76],[205,0,.76],[221,0,.86],
  ],
  stops: [
    { x: -120, name: 'Лесной склад', boss: 'Заслон', kind: 'railShield', hp: 840, theme: 'timber' },
    { x: -18, name: 'Ремонтное депо', boss: 'Сцепщик', kind: 'railWrecker', hp: 1050, theme: 'workshop' },
    { x: 84, name: 'Эстакада', boss: 'Стрелочник', kind: 'railSwitcher', hp: 1280, theme: 'viaduct' },
    { x: 192, name: 'Выходной терминал', boss: 'Бронепоезд', kind: 'railTitan', hp: 1720, theme: 'terminal' },
  ],
} as const;

export const RACE_COLORS = ['#d3a6ff', '#81d9ff', '#ffc089', '#a8efac'] as const;
export const RACE_TEAMS = [1, 2] as const;
export type RaceTheme = typeof RACE.stops[number]['theme'];

export interface RaceCart { x: number; active: boolean; moving: boolean; blocked: boolean; waveAt: number; wave: number; }
export interface RaceStop {
  bossId: number | null;
  difficulty: number;
  openAt: number | null;
  holder: number | null;
  hold: number;
  priority: number | null;
  contested: boolean;
  clamp: { slot: number; until: number } | null;
}
export interface RaceState {
  teams: boolean;
  holiday: HolidayState;
  lanes: Partial<Record<number, number>>;
  carts: RaceCart[];
  stops: RaceStop[];
  respawnAt: Record<number, number>;
  winner: number | null;
}

export function railPoint(slot: number, x: number) {
  const lane = RACE.lanes[slot];
  for (let i = 1; i < RACE.track.length; i++) {
    const [from, a, scaleA] = RACE.track[i - 1], [to, b, scaleB] = RACE.track[i];
    if (x > to) continue;
    const t = Math.max(0, (x - from) / (to - from));
    const progress = t*t*(3-2*t);
    return { x, z: a + (b - a) * progress + lane * (scaleA + (scaleB - scaleA) * progress) };
  }
  const [,center,scale] = RACE.track[RACE.track.length - 1];
  return { x, z: center + lane * scale };
}

export function railYaw(slot: number, x: number) {
  const from = railPoint(slot,x-.2), to = railPoint(slot,x+.2);
  return -Math.atan2(to.z-from.z,.4);
}

export const raceSwitch = (index: number) => ({ x: RACE.stops[index].x - 6, z: 0 });
export const raceBossPoint = (index: number) => ({ x: RACE.stops[index].x + 7, z: 0 });
export const raceStop = (x: number) => RACE.stops.findIndex(stop => x <= stop.x);
export const raceProgress = (x: number) => Math.floor(100 * (x - RACE.start) / (RACE.finish - RACE.start));
export const gateOpen = (stop: RaceStop, slot: number, elapsed: number) => stop.openAt !== null
  && (stop.priority === null || stop.priority === slot || elapsed >= stop.openAt + RACE.priorityTime);

export function raceLaneName(race: RaceState, slot: number) {
  return race.teams ? (slot === RACE_TEAMS[0] ? 'Синие' : 'Оранжевые') : `Колея ${slot + 1}`;
}

export const raceCartObstacleId = (slot: number) => 1000 + slot;
export function raceCartObstacle(slot: number, x: number): Obstacle {
  return {...railPoint(slot,x), yaw: railYaw(slot,x), id: raceCartObstacleId(slot),
    w: RACE.cart.length, d: RACE.cart.width, hp: Infinity, kind: 'cover'};
}

export const raceGatePoint = (index: number, slot: number) => railPoint(slot,RACE.stops[index].x + RACE.gate.offset);

export function raceMovingCover(race: RaceState, elapsed: number): Obstacle[] {
  const cover: Obstacle[] = [];
  for (const [slot, cart] of race.carts.entries()) {
    if (!cart.active) continue;
    cover.push(raceCartObstacle(slot,cart.x));
    for (const [index, stop] of race.stops.entries()) {
      if (gateOpen(stop,slot,elapsed)) continue;
      const p = raceGatePoint(index,slot);
      cover.push({...p, yaw:railYaw(slot,p.x), id:1100+index*4+slot,
        w:RACE.gate.thickness, d:RACE.gate.opening, hp:Infinity, kind:'cover'});
    }
  }
  return cover;
}
