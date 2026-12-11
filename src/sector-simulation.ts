import type { Member } from './coop';
import type { Input } from './simulation';
import { PvpSimulation } from './pvp-simulation';
import { SECTOR, stationCover, type SectorState } from './sector';

export class SectorSimulation extends PvpSimulation {
  declare sector: SectorState;

  constructor(seed: number) {
    super(seed);
    this.sector = this.newMatch();
    this.obstacles = stationCover();
  }

  protected get respawns() { return this.sector.respawnAt; }
  protected get spawnPads() { return SECTOR.spawns; }

  private newMatch(): SectorState {
    return {
      site: 0, nextSite: 1, switchAt: SECTOR.rotationTime, control: {}, respawnAt: {},
      holder: null, overtime: false, overtimeHold: 0, winner: null,
    };
  }

  override start() {
    this.sector = this.newMatch();
    super.start(false);
    this.activateSite(Math.floor(this.random() * SECTOR.sites.length));
  }

  override beginWave() {
    this.obstacles = stationCover();
  }

  private activateSite(site: number) {
    const match = this.sector;
    match.site = site;
    match.nextSite = (site + 1 + Math.floor(this.random() * (SECTOR.sites.length - 1))) % SECTOR.sites.length;
    match.holder = null;
    match.overtimeHold = 0;
    this.capture = {...SECTOR.sites[site], progress: 0, hold: 0, duration: SECTOR.controlToWin, status: 'away'};
  }

  private finish(winner: number) {
    this.sector.winner = winner;
    this.phase = 'over';
    this.bullets = [];
  }

  private updateLimit(present: Member[]) {
    const match = this.sector;
    if (this.elapsed < SECTOR.duration || match.overtime) return;
    const score = (id: number) => match.control[id] ?? 0;
    const ranked = [...present].sort((a,b) => score(b.id) - score(a.id));
    if (ranked[0] && (!ranked[1] || score(ranked[0].id) > score(ranked[1].id))) {
      this.finish(ranked[0].id);
      return;
    }
    match.overtime = true;
  }

  override updateAll(dt: number, inputs: Map<number, Input>) {
    if (this.phase !== 'playing') return;
    this.tick++;
    this.elapsed += dt;
    const present = [...this.members.values()].filter(member => member.present);
    this.updateLimit(present);
    if (this.phase !== 'playing') return;
    const match = this.sector;
    if (this.elapsed >= match.switchAt) {
      this.activateSite(match.nextSite);
      match.switchAt += SECTOR.rotationTime;
    }
    this.stepDrivers(present, inputs, dt);
    this.updateBullets(dt);

    const site = this.capture;
    if (!site) return;
    const inCircle = present.filter(member => member.connected && member.tank.hp > 0
      && Math.hypot(member.tank.x - site.x, member.tank.z - site.z) <= SECTOR.radius);
    if (inCircle.length !== 1) {
      match.holder = null;
      match.overtimeHold = 0;
      site.progress = 0;
      site.status = inCircle.length ? 'contested' : 'away';
      return;
    }

    const id = inCircle[0].id;
    const score = match.control[id] = Math.min(SECTOR.controlToWin, (match.control[id] ?? 0) + dt);
    if (match.overtime) match.overtimeHold = Math.min(1, (match.holder === id ? match.overtimeHold : 0) + dt);
    match.holder = id;
    site.status = 'hold';
    site.progress = score;
    if (score >= SECTOR.controlToWin - 1e-8 || match.overtimeHold >= 1 - 1e-8) this.finish(id);
  }
}
