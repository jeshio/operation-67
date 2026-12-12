import { darkness, stage } from './eclipse';
import { ENEMY_META, type EnemyKind } from './config';
import type { Simulation } from './simulation';

type Track = 'sector' | 'intercept' | 'eclipse' | 'battle' | 'breather' | EnemyKind;

export function battleTrack(sim: Simulation, current?: Track): Track | undefined {
  if (sim.phase === 'intro') return 'breather';
  if (sim.phase !== 'playing') return;
  if(sim.expedition?.eclipse){
    if(sim.opening||sim.allies?.some(t=>t.hp>0&&t.adrenaline))return;
    return 'eclipse';
  }
  if (sim.breakTime > 0) return 'breather';
  if (sim.sector) return 'sector';

  const listener = sim.focus ?? sim.player;
  let selected: EnemyKind | undefined;
  let priority = 0, nearest = Infinity;
  for (const enemy of sim.enemies) {
    const tier = ENEMY_META[enemy.kind].tier;
    if (enemy.hp <= 0 || tier === 'regular') continue;
    const distance = Math.hypot(listener.x - enemy.x, listener.z - enemy.z);
    // Keep a little headroom at the edge of a checkpoint to avoid restarting the cue.
    if ((sim.race || sim.intercept) && distance > (enemy.kind === current ? 36 : 30)) continue;
    // Prefer a full boss over a mini, then keep the current cue within the same tier.
    const rank = (tier === 'boss' ? 2 : 1) + (enemy.kind === current ? 0.5 : 0);
    if (rank < priority || (rank === priority && distance >= nearest)) continue;
    priority = rank;
    selected = enemy.kind;
    nearest = distance;
  }
  return selected ?? (sim.intercept?'intercept':'battle');
}

interface Loop {
  track: Track;
  source: AudioBufferSourceNode;
  gain: GainNode;
  started: number;
}

export class BattleMusic {
  private level = .14;
  private buffers = new Map<Track, AudioBuffer>();
  private requested?: Track;
  private loading?: AbortController;
  private retryAt = 0;
  private current?: Loop;
  private fading = new Set<Loop>();
  private offsets = new Map<Track, number>();

  constructor(private ctx: AudioContext, private output: GainNode) {
    output.gain.value = 0.14;
  }

  get playing() { return this.current?.track; }

  update(sim: Simulation, ducked = false) {
    const night=sim.expedition?.eclipse;
    const silent=night&&(darkness(night)?.remaining??0)>0;
    const level=silent?0:ducked?.035:night?Math.min(.21,.08+stage(night)*.017):.14;
    if(level!==this.level){
      this.output.gain.setTargetAtTime(level,this.ctx.currentTime,silent||ducked?.035:this.level===0?.065:.3);
      this.level=level;
    }
    const track = battleTrack(sim, this.requested);
    if (track === this.requested && (this.loading || this.playing === track || this.ctx.currentTime < this.retryAt)) return;
    this.cancelLoad();
    this.requested = track;
    if (track === this.playing) return;
    if (!track) { this.fadeOut(); return; }
    const buffer = this.buffers.get(track);
    if (buffer) this.start(track, buffer);
    else void this.load(track);
  }

  private cancelLoad() {
    this.loading?.abort();
    this.loading = undefined;
    this.retryAt = 0;
  }

  private async load(track: Track) {
    const pending = this.loading = new AbortController();
    try {
      const response = await fetch(`./audio/music/${track}.mp3`, { signal: pending.signal });
      if (!response.ok) throw Error('Music unavailable');
      const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
      // Decoding may finish after a pause, a new boss, or an audio context replacement.
      if (pending.signal.aborted) return;
      if (track !== 'battle' && track !== 'breather' && track !== 'intercept' && track !== 'sector') {
        for (const key of this.buffers.keys()) {
          if (key !== 'battle' && key !== 'breather' && key !== 'intercept' && key !== 'sector') this.buffers.delete(key);
        }
      }
      this.buffers.set(track, buffer);
      this.start(track, buffer);
    } catch {
      if (!pending.signal.aborted) {
        this.retryAt = this.ctx.currentTime + 10;
        if (this.playing !== 'battle') this.fadeOut();
      }
    } finally {
      if (this.loading === pending) this.loading = undefined;
    }
  }

  private start(track: Track, buffer: AudioBuffer) {
    this.fadeOut();
    const now = this.ctx.currentTime;
    const offset = this.offsets.get(track) ?? 0;
    for (const key of this.offsets.keys()) if (key !== 'battle'&&key!=='intercept'&&key!=='sector') this.offsets.delete(key);
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    gain.connect(this.output);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, now, track === 'breather' ? 0.12 : 0.025);
    source.start(now, offset);
    this.current = { track, source, gain, started: now - offset };
  }

  private remember(loop: Loop) {
    this.offsets.set(loop.track, (this.ctx.currentTime - loop.started) % loop.source.buffer!.duration);
  }

  private disconnect(loop: Loop) {
    loop.source.onended = null;
    loop.source.disconnect();
    loop.gain.disconnect();
    this.fading.delete(loop);
  }

  private fadeOut() {
    const loop = this.current;
    if (!loop) return;
    if (loop.track === 'battle'||loop.track==='intercept'||loop.track==='sector') this.remember(loop);
    else this.offsets.delete(loop.track);
    this.current = undefined;
    this.fading.add(loop);
    loop.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    loop.source.onended = () => this.disconnect(loop);
    loop.source.stop(this.ctx.currentTime + 0.45);
  }

  pause() {
    this.cancelLoad();
    if (this.current) {
      this.remember(this.current);
      this.fading.add(this.current);
      this.current = undefined;
    }
    for (const loop of this.fading) {
      loop.source.stop();
      this.disconnect(loop);
    }
  }

  reset() {
    this.pause();
    this.requested = undefined;
    this.offsets.clear();
  }
}
