import type { Member } from './coop';
import { PvpSimulation } from './pvp-simulation';
import { CONFIG as C } from './config';
import { INTERCEPT, cargoYardCover, type InterceptSide, type InterceptState, type InterceptTeams } from './intercept';
import type { Enemy, Input, Point } from './simulation';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export class InterceptSimulation extends PvpSimulation {
  declare intercept: InterceptState;

  constructor(seed: number) {
    super(seed);
    this.intercept = this.newMatch();
    this.obstacles = cargoYardCover();
  }

  private newMatch(): InterceptState {
    return {
      cargo: { ...INTERCEPT.drops[0], landsAt: INTERCEPT.dropTime, carrier: null },
      dropIndex: 0, nextSalvoAt: INTERCEPT.firstSalvo.min, deliveries: {}, teams: null,
      respawnAt: {}, waiting: [], overtime: false, winner: null,
    };
  }

  override start(_intro = false, lineup = [...this.members.values()].filter(member => member.present && member.connected).map(member => member.id)) {
    this.intercept = this.newMatch();
    if (lineup.length === 4 && this.random() < .5) {
      const available = [...lineup];
      const sides: InterceptTeams['sides'] = {};
      for (let i = 0; i < 2; i++) {
        const [id] = available.splice(Math.floor(this.random() * available.length), 1);
        sides[id] = 'blue';
      }
      for (const id of available) sides[id] = 'orange';
      this.intercept.teams = {sides, scores: {blue: 0, orange: 0}, winner: null};
    }
    super.start(false);
    this.intercept.nextSalvoAt = this.randomDelay(INTERCEPT.firstSalvo);
    this.scheduleDrop(0);
  }

  override beginWave() {
    this.obstacles = cargoYardCover();
  }

  protected get respawns() { return this.intercept.respawnAt; }
  protected get spawnPads() { return INTERCEPT.spawns; }

  override addMember(id: number, name: string, skin: number) {
    if (this.phase === 'playing') this.assignSide(id);
    const member = super.addMember(id, name, skin);
    if (this.phase === 'playing') {
      member.tank.hp = 0;
      if (!this.intercept.waiting.includes(id)) this.intercept.waiting.push(id);
    }
    return member;
  }

  private sideSizes(exclude?: number) {
    const sizes = {blue: 0, orange: 0};
    for (const member of this.members.values()) {
      const side = this.intercept.teams?.sides[member.id];
      if (side && member.present && member.id !== exclude) sizes[side]++;
    }
    return sizes;
  }

  private assignSide(id: number) {
    const teams = this.intercept.teams;
    if (!teams) return;
    const sizes = this.sideSizes(id);
    const previous = teams.sides[id];
    if (previous && sizes[previous] < 2) return;
    teams.sides[id] = sizes.blue <= sizes.orange ? 'blue' : 'orange';
  }

  override killEnemy(enemy: Enemy, owner: 'roma' | 'lev' = 'roma', source?: number) {
    if (this.phase !== 'playing' || !this.enemies.includes(enemy)) return;
    this.enemies = this.enemies.filter(candidate => candidate !== enemy);
    this.hazards = this.hazards.filter(hazard => hazard.source !== enemy.id);
    this.emit('explode', enemy, undefined, owner, { tier: 'boss', source, target: enemy.id, weapon: enemy.kind });
  }

  private guardPosts(cargo: Point) {
    return Array.from({ length: 8 }, (_, index) => {
      const angle = index * Math.PI / 4;
      return { x: cargo.x + Math.sin(angle) * INTERCEPT.drill.patrolRadius, z: cargo.z + Math.cos(angle) * INTERCEPT.drill.patrolRadius };
    });
  }

  private spawnDrill(cargo: Point) {
    const tanks = this.targetPlayers(), radius = C.enemy.drill.radius;
    const spawn = this.guardPosts(cargo).find(point =>
      this.walkable(point.x, point.z, radius) && tanks.every(tank => distance(tank, point) > radius + C.player.radius));
    if (!spawn) return;
    const drill = this.createEnemy('drill', spawn);
    drill.maxHp = drill.hp = INTERCEPT.drill.hp;
    this.enemies.push(drill);
  }

  private updateDrill(drill: Enemy, dt: number) {
    const cargo = this.intercept.cargo;
    const active = [...this.members.values()].filter(member => member.present && member.connected && member.tank.hp > 0);
    const carrier = active.find(member => member.id === cargo.carrier)?.tank;
    const target = carrier ?? (this.elapsed >= cargo.landsAt ? active
      .map(member => member.tank)
      .filter(tank => distance(tank, cargo) <= INTERCEPT.drill.chaseRadius)
      .sort((a,b) => distance(a, drill) - distance(b, drill))[0] : undefined);
    if (target) {
      this.updateEnemy(drill, dt, {target, waypoint: target, speed: INTERCEPT.drill.chaseSpeed, attackRange: INTERCEPT.drill.attackRange});
      return;
    }

    const posts = this.guardPosts(cargo);
    const start = Math.floor(this.elapsed / 2) % posts.length;
    const waypoint = [...posts.slice(start), ...posts.slice(0, start)].find(point => this.walkable(point.x, point.z, C.enemy.drill.radius)) ?? cargo;
    this.updateEnemy(drill, dt, {waypoint, speed: INTERCEPT.drill.patrolSpeed, attackRange: INTERCEPT.drill.attackRange});
  }

  private scheduleDrop(index: number) {
    this.intercept.dropIndex = index;
    const site = INTERCEPT.drops[index];
    this.intercept.cargo = { ...site, carrier: null, landsAt: this.elapsed + INTERCEPT.dropTime };
    this.deliveries = [{ ...site, id: this.nextId++, startAt: this.elapsed, source: 'intercept', landed: false, count: 1 }];
    this.emit('supply', site, 'Ящик в воздухе');
  }

  private end(winner: number | InterceptSide) {
    if (typeof winner === 'number') this.intercept.winner = winner;
    else if (this.intercept.teams) this.intercept.teams.winner = winner;
    this.phase = 'over';
    this.bullets = [];
    this.hazards = [];
    this.deliveries = [];
  }

  private randomDelay({ min, max }: { min: number; max: number }) {
    return min + this.random() * (max - min);
  }

  private startShelling() {
    const flankBalance = this.targetPlayers().reduce((balance, tank) => {
      return Math.abs(tank.x) < 13 ? balance : balance + Math.sign(tank.x);
    }, 0);
    const leftChance = .5 - .2 * Math.sign(flankBalance);
    const from = this.random() < leftChance ? -1 : 1;
    const x = from * 13;
    this.launchArtillery(0,{x:from*(INTERCEPT.arena.halfWidth+9),z:-12,y:4},{x,z:0},{
      style:'rocket',radius:3.8,duration:INTERCEPT.warningTime,damage:75,
      line:{angle:from*Math.PI/2,length:44},blockedByCover:true,linger:.65,
    });
    this.intercept.nextSalvoAt = this.elapsed + INTERCEPT.warningTime + this.randomDelay(INTERCEPT.salvoInterval);
  }

  private matchWinner(present: Member[]): number | InterceptSide | undefined {
    const match = this.intercept, teams = match.teams;
    if (teams) {
      const {blue,orange} = this.sideSizes();
      if (!!blue !== !!orange) return blue ? 'blue' : 'orange';
    }
    if (this.elapsed < INTERCEPT.duration || match.overtime) return undefined;
    if (teams) {
      if (teams.scores.blue !== teams.scores.orange) return teams.scores.blue > teams.scores.orange ? 'blue' : 'orange';
    } else {
      const standing = (id: number) => match.deliveries[id] ?? 0;
      const ranked = present.filter(member => !match.waiting.includes(member.id)).sort((a,b) => standing(b.id) - standing(a.id));
      if (ranked[0] && (!ranked[1] || standing(ranked[0].id) > standing(ranked[1].id))) return ranked[0].id;
    }
    match.overtime = true;
    return undefined;
  }

  override updateAll(dt: number, inputs: Map<number, Input>) {
    if (this.phase !== 'playing') return;
    this.tick++;
    this.elapsed += dt;
    const match = this.intercept;
    const present = [...this.members.values()].filter(member => member.present);
    const winner = this.matchWinner(present);
    if (winner !== undefined) {
      this.end(winner);
      return;
    }

    match.waiting = match.waiting.filter(id => this.members.get(id)?.present);
    const ready = present.filter(member => member.connected && !match.waiting.includes(member.id)).length;
    if (ready < 2) this.admitWaiting();

    this.stepDrivers(present, inputs, dt, match.waiting);

    const drill = this.enemies[0];
    if (drill) this.updateDrill(drill, dt);
    this.updateBullets(dt);
    if (this.elapsed >= match.nextSalvoAt - INTERCEPT.warningTime) this.startShelling();
    this.updateHazards(dt);
    const cargo = match.cargo;
    if (this.elapsed < cargo.landsAt) return;
    if (this.deliveries.length) {
      this.deliveries = [];
      if (!this.enemies.length) this.spawnDrill(cargo);
      this.emit('landing', cargo, 'Ящик на земле');
    }

    if (cargo.carrier !== null) {
      const carrier = this.members.get(cargo.carrier);
      if (carrier) Object.assign(cargo, { x: carrier.tank.x, z: carrier.tank.z });
      if (!carrier?.present || !carrier.connected || carrier.tank.hp === 0) {
        cargo.carrier = null;
        return;
      }
      if (INTERCEPT.exits.some(exit => distance(cargo, exit) <= INTERCEPT.gateRadius)) {
        const personal = match.deliveries[carrier.id] = (match.deliveries[carrier.id] ?? 0) + 1;
        const teams = match.teams, side = teams?.sides[carrier.id];
        const deliveries = teams && side ? ++teams.scores[side] : personal;
        if (match.overtime || deliveries >= INTERCEPT.deliveriesToWin) this.end(side ?? carrier.id);
        else {
          this.admitWaiting();
          const site = match.dropIndex;
          this.scheduleDrop((site + 1 + Math.floor(this.random() * (INTERCEPT.drops.length - 1))) % INTERCEPT.drops.length);
        }
      }
      return;
    }

    const nearest = present
      .filter(member => member.connected && member.tank.hp > 0 && distance(member.tank, cargo) < 1.45 && this.lineOfSight(member.tank, cargo))
      .sort((a,b) => distance(a.tank, cargo) - distance(b.tank, cargo))[0];
    if (nearest) cargo.carrier = nearest.id;
  }

  private admitWaiting() {
    this.intercept.waiting = this.intercept.waiting.filter(id => {
      const member = this.members.get(id);
      return !member?.connected || !this.spawn(member, C.player.hp);
    });
  }
}
