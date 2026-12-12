import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { ENEMY_META, type EnemyKind } from '../src/config';
import { InterceptSimulation } from '../src/intercept-simulation';
import { BattleMusic, battleTrack } from '../src/music';
import { RaceSimulation } from '../src/race-simulation';
import { Simulation } from '../src/simulation';

test('battle, intermission and every boss and mini have distinct local music', () => {
  const sim = new Simulation();
  assert.equal(battleTrack(sim), undefined);
  sim.start(true);
  assert.equal(battleTrack(sim), 'breather');
  sim.skipIntro();
  assert.equal(battleTrack(sim), 'battle');
  const tracks = ['battle', 'breather', 'intercept', 'sector', 'race'];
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
  for (const sim of [new RaceSimulation(67), new InterceptSimulation(67)]) {
    sim.phase = 'playing';
    const kind = sim.race ? 'railShield' : 'drill';
    const boss = sim.createEnemy(kind, { x: sim.player.x + 32, z: sim.player.z });
    sim.enemies = [boss];
    const main=sim.race?'race':'intercept';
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

test('music resumes in time, cancels stale decodes, and stops both sides of a fade on pause', async t => {
  const sim = new Simulation();
  sim.start(false);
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
  assert.equal(music.playing, 'battle');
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
});
