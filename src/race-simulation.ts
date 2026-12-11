import type { Member } from './coop';
import { CONFIG as C } from './config';
import { PvpSimulation } from './pvp-simulation';
import { RACE, RACE_TEAMS, gateOpen, raceCover, raceStop, raceSwitch, railPoint, type RaceCart, type RaceState } from './race';
import type { Bullet, Enemy, Input, Point } from './simulation';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const freeLanes = [1, 2, 0, 3];
const patrolKinds = ['light', 'shooter', 'flanker', 'mortar'] as const;

export class RaceSimulation extends PvpSimulation {
  declare race: RaceState;

  constructor(seed: number) {
    super(seed);
    this.race = this.newRace();
    this.obstacles = raceCover();
  }

  protected get respawns() { return this.race.respawnAt; }
  protected get spawnPads() { return freeLanes.map(slot => railPoint(slot, RACE.start - 3)); }
  protected override spawnAngle() { return Math.PI / 2; }

  protected override padsFor(member: Member) {
    const slot = this.race.lanes[member.id];
    if (slot === undefined) return this.spawnPads;
    const cart = this.race.carts[slot];
    const point = railPoint(slot, Math.max(RACE.start - 3, cart.x - 3));
    return [point, ...[2.2,-2.2,3.8,-3.8].map(z => ({ x: point.x - 1, z: point.z + z })), railPoint(slot, point.x - 2.5)];
  }

  private newCart(): RaceCart { return { x: RACE.start, moving: false, patrolAt: 6 + this.random() * 4 }; }

  private newRace(): RaceState {
    return {
      teams: false, lanes: {}, carts: RACE.lanes.map(() => this.newCart()), respawnAt: {}, winner: null,
      stops: RACE.stops.map(() => ({ bossId: null, openAt: null, holder: null, hold: 0, priority: null, contested: false, clamp: null })),
    };
  }

  override start(_intro = false, lineup = [...this.members.values()].filter(member => member.present && member.connected).map(member => member.id)) {
    this.race = this.newRace();
    const players = [...lineup];
    this.race.teams = players.length === 4 && this.random() < .5;
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [players[i], players[j]] = [players[j], players[i]];
    }
    players.forEach((id, i) => { this.race.lanes[id] = this.race.teams ? RACE_TEAMS[Math.floor(i / 2)] : freeLanes[i]; });
    for (const member of this.members.values()) if (member.present) this.assignLane(member.id);
    super.start(false);
  }

  override beginWave() { this.obstacles = raceCover(); }

  private assignLane(id: number) {
    const match = this.race;
    const counts = RACE.lanes.map(() => 0);
    for (const member of this.members.values()) {
      const slot = match.lanes[member.id];
      if (member.present && member.id !== id && slot !== undefined) counts[slot]++;
    }
    const previous = match.lanes[id];
    if (previous !== undefined && counts[previous] < (match.teams ? 2 : 1)) return;
    if (match.teams) {
      const [a,b] = RACE_TEAMS;
      match.lanes[id] = counts[a] <= counts[b] ? a : b;
      return;
    }
    const slot = freeLanes.find(lane => counts[lane] === 0);
    if (slot === undefined) return;
    for (const [player, lane] of Object.entries(match.lanes)) if (lane === slot) delete match.lanes[Number(player)];
    match.lanes[id] = slot;
    match.carts[slot] = { ...this.newCart(), patrolAt: this.elapsed + 5 };
  }

  override addMember(id: number, name: string, skin: number) {
    const existing = this.members.has(id);
    if (this.phase === 'playing') this.assignLane(id);
    const member = super.addMember(id, name, skin);
    if (this.phase === 'playing' && existing && member.tank.hp <= 0) this.respawns[id] ??= this.elapsed + 1;
    return member;
  }

  private beginStop(index: number, drivers: number) {
    const stop = RACE.stops[index];
    const boss = this.createEnemy(stop.kind, { x: stop.x + 5, z: 0 });
    boss.hp = boss.maxHp = Math.round(stop.hp * (1 + .26 * (Math.max(1, drivers) - 1)));
    boss.angle = boss.bodyAngle = -Math.PI / 2;
    this.race.stops[index].bossId = boss.id;
    this.enemies.push(boss);
  }

  private updateSwitch(index: number, active: Member[], dt: number) {
    const stop = this.race.stops[index];
    const point = raceSwitch(index);
    const sides = new Set<number>();
    for (const member of active) {
      const slot = this.race.lanes[member.id];
      if (slot === undefined) continue;
      const cart = this.race.carts[slot];
      if (cart.x >= RACE.stops[index].x - 9 && raceStop(cart.x) === index && distance(point, member.tank) <= RACE.switchRadius) sides.add(slot);
    }
    const holder = sides.size === 1 ? [...sides][0] : null;
    stop.contested = sides.size > 1;
    stop.hold = holder === null ? 0 : Math.min(RACE.holdTime, (stop.holder === holder ? stop.hold : 0) + dt);
    stop.holder = holder;
    if (holder !== null && stop.hold >= RACE.holdTime - 1e-8) stop.priority = holder;
  }

  private updateBoss(boss: Enemy, index: number, active: Member[], dt: number) {
    const stop = this.race.stops[index];
    boss.recoil = Math.max(0, boss.recoil - dt * 7);
    if (stop.clamp && stop.clamp.until <= this.elapsed) stop.clamp = null;
    if (boss.state === 'windup' || boss.state === 'recover') {
      boss.stateTime -= dt;
      if (boss.stateTime > 0) return;
      if (boss.state === 'windup') {
        const angles = index === 3 ? [-.36,-.18,0,.18,.36] : [-.16,0,.16];
        for (const offset of angles) this.shoot(boss, 'enemy', index === 3 ? 17 : 13, false, boss.kind, boss.angle + offset);
        boss.state = 'recover';
        boss.stateTime = index === 0 ? 2.4 : 1.15;
        return;
      }
      boss.state = 'move';
    }

    const target = active.map(member => member.tank).filter(tank => distance(tank, boss) < 27)
      .sort((a,b) => distance(a,boss) - distance(b,boss))[0];
    if (!target) return;
    boss.angle = Math.atan2(target.x - boss.x, target.z - boss.z);
    boss.cooldown -= dt;
    if (boss.cooldown > 0) return;
    boss.enraged = index === 3 && boss.hp <= boss.maxHp / 2;
    boss.cooldown = boss.enraged ? 2 : 3.75;
    boss.state = 'windup';
    boss.stateTime = 1.05;
    const gate = RACE.stops[index].x;
    if (index === 0) this.addHazard(boss, boss, .7, 1.05, 0, 'line', boss.angle, 18);
    if (index === 1) {
      const slot = this.race.lanes[target.id];
      if (slot !== undefined && this.race.carts[slot].x >= gate - 8 && raceStop(this.race.carts[slot].x) === index) {
        stop.clamp = { slot, until: this.elapsed + 2.6 };
      }
      this.addHazard(boss, target, 2, 1.05, 24);
    }
    if (index === 2) {
      const z = target.z;
      this.addHazard(boss, { x: gate - 11, z }, 1.6, 1.05, 29, 'line', Math.PI / 2, 23);
    }
    if (index === 3) {
      for (const x of boss.enraged ? [-4,0,4] : [-2.4,2.4]) this.addHazard(boss, { x: target.x + x, z: target.z }, 2.25, 1.05, 28);
    }
  }

  override hurtEnemy(enemy: Enemy, amount: number, from: Point, owner: 'roma'|'lev', source: number|undefined, weapon: string|undefined, direct: boolean, bullet?: Bullet) {
    const damaged = super.hurtEnemy(enemy, amount, from, owner, source, weapon, direct, bullet);
    if (damaged && this.race.stops[1].bossId === enemy.id) this.race.stops[1].clamp = null;
    return damaged;
  }

  override killEnemy(enemy: Enemy, owner: 'roma'|'lev' = 'roma', source?: number) {
    if (this.phase !== 'playing' || !this.enemies.includes(enemy)) return;
    const stop = this.race.stops.find(item => item.bossId === enemy.id);
    if (stop) {
      stop.bossId = null;
      stop.clamp = null;
      stop.openAt = this.elapsed;
      this.hazards = this.hazards.filter(hazard => hazard.source !== enemy.id);
    }
    this.enemies = this.enemies.filter(candidate => candidate !== enemy);
    this.emit('explode', enemy, undefined, owner, { tier: stop ? 'boss' : 'regular', source, target: enemy.id, weapon: enemy.kind });
  }

  private patrol(slot: number, cart: RaceCart, active: Member[]) {
    if (this.elapsed < cart.patrolAt) return;
    const stage = raceStop(cart.x);
    if (stage < 0 || cart.x + 11 >= RACE.stops[stage].x) return;
    const enemies = this.enemies.filter(enemy => !this.race.stops.some(stop => stop.bossId === enemy.id));
    if (enemies.length >= 4 + active.length * 2) return;
    const kind = patrolKinds[Math.floor(this.random() * patrolKinds.length)];
    const lane = railPoint(slot, cart.x + 10);
    const sign = this.random() < .5 ? 1 : -1;
    const point = [4 * sign, -4 * sign, 0, 2 * sign].map(offset => ({ x: lane.x, z: lane.z + offset }))
      .find(p => this.walkable(p.x, p.z, C.enemy[kind].radius) && active.every(member => distance(member.tank,p) > 5)
        && this.enemies.every(enemy => distance(enemy,p) > 2.5));
    cart.patrolAt = this.elapsed + (point ? 9 + this.random() * 6 : 1.2);
    if (point) this.enemies.push(this.createEnemy(kind, point));
  }

  override updateAll(dt: number, inputs: Map<number, Input>) {
    if (this.phase !== 'playing') return;
    this.tick++;
    this.elapsed += dt;
    const match = this.race;
    const present = [...this.members.values()].filter(member => member.present);
    this.stepDrivers(present, inputs, dt);
    const active = present.filter(member => member.connected && member.tank.hp > 0);
    const occupied = new Set(present.map(member => match.lanes[member.id]));
    for (let slot = 0; slot < match.carts.length; slot++) {
      const cart = match.carts[slot];
      cart.moving = false;
      if (!occupied.has(slot)) continue;
      const index = raceStop(cart.x), stop = match.stops[index];
      if (stop?.openAt === null && stop.bossId === null && cart.x >= RACE.stops[index].x - 5) this.beginStop(index, present.length);
    }
    for (const enemy of this.enemies) {
      const index = match.stops.findIndex(stop => stop.bossId === enemy.id);
      if (index >= 0) this.updateBoss(enemy, index, active, dt);
      else this.updateEnemy(enemy, dt);
    }
    match.stops.forEach((stop, index) => {
      if (stop.bossId !== null) this.updateSwitch(index, active, dt);
    });
    this.updateBullets(dt);
    this.updateHazards(dt);

    const finished: { slot: number; before: number }[] = [];
    for (let slot = 0; slot < match.carts.length; slot++) {
      const cart = match.carts[slot];
      const point = railPoint(slot, cart.x);
      const pushed = active.some(member => member.tank.hp > 0 && match.lanes[member.id] === slot
        && distance(member.tank, point) <= RACE.pushRadius && this.lineOfSight(member.tank,point));
      if (!pushed) continue;
      const index = raceStop(cart.x), stop = match.stops[index];
      if (stop?.clamp?.slot === slot && stop.clamp.until > this.elapsed) continue;
      const limit = stop && !gateOpen(stop,slot,this.elapsed) ? RACE.stops[index].x : RACE.finish;
      const before = cart.x;
      const next = Math.min(limit, before + dt * RACE.speed);
      cart.moving = next > before;
      cart.x = next;
      if (next >= RACE.finish) {
        finished.push({ slot, before });
        continue;
      }
      if (cart.moving) this.patrol(slot, cart, active);
    }
    if (finished.length) {
      finished.sort((a,b) => b.before - a.before);
      match.winner = finished[1] && Math.abs(finished[0].before-finished[1].before) < 1e-8 ? null : finished[0].slot;
      this.phase = 'over';
      this.bullets = [];
      this.hazards = [];
    }
  }
}
