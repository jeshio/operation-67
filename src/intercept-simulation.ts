import { CoopSimulation, type Member } from './coop';
import { CONFIG as C } from './config';
import { INTERCEPT, cargoYardCover, type InterceptState } from './intercept';
import { emptyInput, type Input, type Tank } from './simulation';

const distance = (a: {x:number; z:number}, b: {x:number; z:number}) => Math.hypot(a.x - b.x, a.z - b.z);

export class InterceptSimulation extends CoopSimulation {
  declare intercept: InterceptState;

  constructor(seed: number) {
    super(seed);
    this.intercept = this.newMatch();
  }

  private newMatch(): InterceptState {
    return {
      cargo: { ...INTERCEPT.drops[0], landsAt: INTERCEPT.dropTime, carrier: null },
      dropIndex: 0, nextSalvoAt: INTERCEPT.firstSalvo.min, deliveries: {},
      respawnAt: {}, waiting: [], overtime: false, winner: null,
    };
  }

  override start() {
    this.intercept = this.newMatch();
    super.start(false);
    this.intercept.nextSalvoAt = this.randomDelay(INTERCEPT.firstSalvo);
    this.scheduleDrop(0);
  }

  override beginWave() {
    this.obstacles = cargoYardCover();
  }

  override spawn(member: Member, hp: number) {
    const rivals = this.targetPlayers().filter(tank => tank.id !== member.id);
    // Initial placement and respawns use the same pads. Maximize separation from live rivals.
    const clearance = (pad: {x:number; z:number}) => Math.min(...rivals.map(rival => distance(pad, rival)));
    const pads = [...INTERCEPT.spawns].sort((a, b) => clearance(b) - clearance(a));
    const pad = pads.find(p => clearance(p) >= 2 * C.player.radius);
    if (!pad) return false;
    const angle = Math.atan2(-pad.x, -pad.z);
    Object.assign(member.tank, pad, {
      hp, angle, bodyAngle: angle, cooldown: 0, recoil: 0, modules: [], adrenaline: false,
      knockback: undefined, lastDamageAt: this.elapsed, controlEpoch: (member.tank.controlEpoch ?? 0) + 1,
    });
    member.shield = 1.15;
    member.dashCooldown = member.dashTime = 0;
    member.deadWave = -1;
    delete this.intercept.respawnAt[member.id];
    return true;
  }

  override addMember(id: number, name: string, skin: number) {
    const member = super.addMember(id, name, skin);
    if (this.phase === 'playing') {
      member.tank.hp = 0;
      if (!this.intercept.waiting.includes(id)) this.intercept.waiting.push(id);
    }
    return member;
  }

  override damageTank(tank: Tank, amount: number, source?: number, weapon?: string) {
    const wasAlive = tank.hp > 0;
    super.damageTank(tank, amount, source, weapon);
    if (wasAlive && tank.hp === 0) this.intercept.respawnAt[tank.id] = this.elapsed + INTERCEPT.respawnDelay;
  }

  private scheduleDrop(index: number) {
    this.intercept.dropIndex = index;
    const site = INTERCEPT.drops[index];
    this.intercept.cargo = { ...site, carrier: null, landsAt: this.elapsed + INTERCEPT.dropTime };
    this.deliveries = [{ ...site, id: this.nextId++, startAt: this.elapsed, source: 'intercept', landed: false, count: 1 }];
    this.emit('supply', site, 'Ящик в воздухе');
  }

  private end(winner: number) {
    this.intercept.winner = winner;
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
    this.hazards.push({
      id: this.nextId++, source: 0, kind: 'line', x, z: 0, angle: from * Math.PI / 2,
      radius: 3.8, length: 44, delay: INTERCEPT.warningTime, life: .65,
      damage: 75, hit: false, blockedByCover: true,
    });
    this.intercept.nextSalvoAt = this.elapsed + INTERCEPT.warningTime + this.randomDelay(INTERCEPT.salvoInterval);
  }

  override updateAll(dt: number, inputs: Map<number, Input>) {
    if (this.phase !== 'playing') return;
    this.tick++;
    this.elapsed += dt;
    const match = this.intercept;
    const present = [...this.members.values()].filter(member => member.present);
    const standing = (id: number) => match.deliveries[id] ?? 0;
    if (this.elapsed >= INTERCEPT.duration && !match.overtime) {
      const ranked = present.filter(member => !match.waiting.includes(member.id)).sort((a,b) => standing(b.id) - standing(a.id));
      if (ranked[0] && (!ranked[1] || standing(ranked[0].id) > standing(ranked[1].id))) {
        this.end(ranked[0].id);
        return;
      }
      match.overtime = true;
    }

    match.waiting = match.waiting.filter(id => this.members.get(id)?.present);
    const ready = present.filter(member => member.connected && !match.waiting.includes(member.id)).length;
    if (ready < 2) this.admitWaiting();

    for (const member of present) {
      member.shield = Math.max(0, member.shield - dt);
      const respawn = match.respawnAt[member.id];
      if (member.tank.hp === 0 && member.connected && !match.waiting.includes(member.id) && respawn !== undefined && this.elapsed >= respawn) {
        this.spawn(member, C.player.hp);
      }
      if (member.tank.hp > 0) {
        const {x,z,angle} = member.tank;
        this.inPlayer(member, () => this.updateControlled(dt, inputs.get(member.id) ?? { ...emptyInput(), aim: { x: x + Math.sin(angle), z: z + Math.cos(angle) } }));
      }
    }

    this.updateBullets(dt);
    if (this.elapsed >= match.nextSalvoAt - INTERCEPT.warningTime) this.startShelling();
    this.updateHazards(dt);
    const cargo = match.cargo;
    if (this.elapsed < cargo.landsAt) return;
    if (this.deliveries.length) {
      this.deliveries = [];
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
        const deliveries = match.deliveries[carrier.id] = standing(carrier.id) + 1;
        if (match.overtime || deliveries >= INTERCEPT.deliveriesToWin) this.end(carrier.id);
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
