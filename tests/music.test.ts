import { enter, clearFixture } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { ENEMY_META, FINALE, type EnemyKind } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { YARDS, type Yard } from '../src/intercept';
import { InterceptSimulation } from '../src/intercept-simulation';
import { BattleMusic, battleTrack } from '../src/music';
import { RACE_ROUTES } from '../src/race';
import { RaceSimulation } from '../src/race-simulation';
import { SECTORS } from '../src/sector';
import { SectorSimulation } from '../src/sector-simulation';
import { Simulation } from '../src/simulation';

const route = [
  [5, 'crossing'], [10, 'nightDistrict'], [15, 'oilfield'], [20, 'sawmill'],
  [30, 'port'], [40, 'industrial'], [50, 'polar'], [60, 'mine'], [67, 'cosmodrome'],
] as const;

test('all 67 waves use the music of the current district between breaks and boss cues', () => {
  const sim = new CoopSimulation();
  sim.addMember(-1, 'Driver', 1);
  sim.start();
  for (let wave = 1; wave <= FINALE; wave++) {
    const theme = route.find(([last]) => wave <= last)![1];
    assert.equal(sim.wave, wave);
    assert.equal(battleTrack(sim), theme, 'wave ' + wave);
    sim.enemies = [sim.createEnemy('saw', sim.player)];
    assert.equal(battleTrack(sim), 'saw');
    sim.enemies = [];
    assert.equal(battleTrack(sim), theme);
    clearFixture(sim);
    assert.equal(battleTrack(sim), 'breather');
    if (wave < FINALE) sim.advanceBreak(sim.breakTime);
  }
  sim.beginEclipse();
  assert.equal(battleTrack(sim), undefined);
  sim.expedition!.eclipse!.ticks = 0;
  assert.equal(battleTrack(sim), 'eclipse');
});

test('districts, other modes, intermission and every boss and mini have distinct local music', () => {
  const sim = new Simulation();
  assert.equal(battleTrack(sim), undefined);
  sim.start(true);
  assert.equal(battleTrack(sim), 'breather');
  sim.skipIntro();
  assert.equal(battleTrack(sim), 'battle');
  const tracks = ['battle', 'breather', 'eclipse', ...route.map(([, theme]) => theme)];
  for (const [mode, maps] of [
    [new RaceSimulation(67), RACE_ROUTES],
    [new InterceptSimulation(67), YARDS],
    [new SectorSimulation(67), SECTORS],
  ] as const) {
    for (const [id, map] of maps.entries()) {
      mode.start(false, [], { map: id as Yard });
      const theme = battleTrack(mode);
      assert.ok(theme, map.name);
      tracks.push(theme);
    }
  }
  for (const kind of Object.keys(ENEMY_META) as EnemyKind[]) {
    sim.enemies = [sim.createEnemy(kind, { x: 45, z: 0 })];
    if (ENEMY_META[kind].tier === 'regular') assert.equal(battleTrack(sim), 'battle');
    else {
      assert.equal(battleTrack(sim), kind);
      tracks.push(kind);
    }
  }
  const hashes = tracks.map(track => {
    const data = readFileSync(`public/audio/music/${track}.mp3`);
    return createHash('sha256').update(data).digest('hex');
  });
  assert.equal(new Set(hashes).size, tracks.length);
  sim.finishWave();
  assert.equal(battleTrack(sim), 'breather');
  sim.pause();
  assert.equal(battleTrack(sim), undefined);
});

test('mixed waves keep the main boss cue through enrage until the last duplicate dies', () => {
  const sim = new Simulation();
  sim.start(false);
  const first = sim.createEnemy('factory', sim.player), second = sim.createEnemy('factory', sim.player);
  sim.enemies = [sim.createEnemy('squall', sim.player), first, second];
  assert.equal(battleTrack(sim, 'squall'), 'factory');
  first.hp = 0;
  second.enraged = true;
  sim.enemies.reverse();
  assert.equal(battleTrack(sim, 'factory'), 'factory');
  second.hp = 0;
  assert.equal(battleTrack(sim, 'factory'), 'squall');
  sim.phase = 'over';
  assert.equal(battleTrack(sim), undefined);
});

test('local boss cues follow the player or spectated tank and tolerate movement around the boundary', () => {
  const race = ['race', 'raceIce', 'raceMountain', 'raceFreight', 'raceEnergy'];
  const intercept = ['intercept', 'interceptPort', 'interceptOilfield', 'interceptMine', 'interceptSawmill'];
  for (const sim of [new RaceSimulation(67), new InterceptSimulation(67)]) {
    const themes = sim.race ? race : intercept;
    const kind = sim.race ? 'railShield' : 'drill';
    for (const [map, theme] of themes.entries()) {
      sim.start(false, [], { map: map as Yard });
      assert.equal(battleTrack(sim), theme);
      sim.enemies = [sim.createEnemy(kind, sim.player)];
      assert.equal(battleTrack(sim), kind);
      sim.enemies = [];
      assert.equal(battleTrack(sim, kind), theme);
    }
    const boss = sim.createEnemy(kind, { x: sim.player.x + 32, z: sim.player.z });
    sim.enemies = [boss];
    const main = themes.at(-1);
    assert.equal(battleTrack(sim), main);
    assert.equal(battleTrack(sim, kind), kind);
    boss.x += 6;
    assert.equal(battleTrack(sim, kind), main);
    sim.focus = { x: boss.x + 1, z: boss.z };
    assert.equal(battleTrack(sim), kind);
    if (sim.race) {
      sim.enemies.push(sim.createEnemy('railTitan', sim.focus));
      assert.equal(battleTrack(sim), 'railTitan');
      assert.equal(battleTrack(sim, kind), kind);
    }
  }
});

test('district music resumes after interruptions and releases the old theme on travel', async t => {
  const sim = new CoopSimulation();
  sim.addMember(-1, 'Driver', 1);
  sim.start();
  const starts: number[] = [];
  const connected = new Set<object>();
  const node = () => ({
    gain: { value: 0, setTargetAtTime() {} },
    connect() { connected.add(this); },
    disconnect() { connected.delete(this); },
    start(_when: number, offset: number) { starts.push(offset); },
    stop() {},
  });
  const buffer = { duration: 60 };
  const pending = Promise.withResolvers<typeof buffer>();
  let decodes = 0;
  const ctx = {
    currentTime: 0, createGain: node, createBufferSource: node,
    decodeAudioData: async () => ++decodes === 2 ? pending.promise : buffer,
  };
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(new ArrayBuffer(16)));
  const music = new BattleMusic(ctx as unknown as AudioContext, node() as unknown as GainNode);
  music.update(sim);
  music.update(sim);
  await setImmediate();
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(music.playing, 'crossing');
  ctx.currentTime = 67;
  sim.enemies = [sim.createEnemy('saw', sim.player)];
  music.update(sim);
  await setImmediate();
  sim.enemies = [sim.createEnemy('drill', sim.player)];
  music.update(sim);
  await setImmediate();
  pending.resolve(buffer);
  await setImmediate();
  assert.equal(music.playing, 'drill');
  assert.equal(connected.size, 4);
  ctx.currentTime += 3;
  music.pause();
  assert.equal(connected.size, 0);
  music.update(sim);
  sim.enemies = [];
  music.update(sim);
  assert.deepEqual(starts, [0, 0, 3, 7]);
  music.reset();
  assert.equal(connected.size, 0);
  music.update(sim);
  assert.equal(starts.at(-1), 0);
  assert.equal(fetch.mock.callCount(), 3);

  ctx.currentTime += 9;
  sim.finishWave();
  music.update(sim);
  await setImmediate();
  assert.equal(music.playing, 'breather');
  sim.advanceBreak(sim.breakTime);
  music.update(sim);
  assert.equal(music.playing, 'crossing');
  assert.equal(starts.at(-1), 9);
  assert.equal(fetch.mock.callCount(), 4);

  enter(sim,6);
  music.update(sim);
  await setImmediate();
  assert.equal(music.playing, 'nightDistrict');
  assert.equal(starts.at(-1), 0);
  sim.start();
  music.update(sim);
  await setImmediate();
  assert.equal(music.playing, 'crossing');
  assert.equal(starts.at(-1), 0);
  assert.equal(fetch.mock.callCount(), 6);

  const race = new RaceSimulation(67);
  race.start(false, [], { map: 1 });
  music.update(race);
  await setImmediate();
  assert.equal(music.playing, 'raceIce');
  ctx.currentTime += 13;
  race.enemies = [race.createEnemy('railShield', race.player)];
  music.update(race);
  await setImmediate();
  assert.equal(music.playing, 'railShield');
  ctx.currentTime += 4;
  race.enemies = [];
  music.update(race);
  assert.equal(music.playing, 'raceIce');
  assert.equal(starts.at(-1), 13);
  race.start(false, [], { map: 3 });
  music.update(race);
  await setImmediate();
  assert.equal(music.playing, 'raceFreight');
  assert.equal(starts.at(-1), 0);
  assert.equal(fetch.mock.callCount(), 9);
  music.reset();
});
