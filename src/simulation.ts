import { reservedShells, reservedZones } from './attack-capacity';
import { formation,priority } from './encounters';
import { ASSAULT,assaultShotFactor,dashRecovery,overheatLeft,sprinting,type HullSide,type Plate } from './assault';
import type { Ghost } from './scout';
import { primaryRadius,groundFire,limitTarget,decoy } from './skills';
import { aliveWorld, breakLightCover, clipScenery, damageGate, terrainSpeed, type WorldLife } from './living-world';
import { worldKey } from './world-layout';
import { SOUND_WAVE, isHidden, echoWaiting, type Mutation, type Shade } from './eclipse';
import { citadelVolley, evolution, windup } from './boss-patterns';
import { brokenFields } from './crossing-height';
import { arrivalAt,fieldFor,launchField,onField,onPad,polarFreight } from './arenas';
import { afterPairHit, pairImpact } from './omega';
import { pairWalls } from './omega-shape';
import { plinthId } from './launch-table';
import { damageFloor } from './walker';
import { finishSiege, siegeImpact } from './siege';
import { SIEGE } from './siege-shape';
import type { Elite, Expedition } from './expedition';
import { FORTRESS_SLOW_PERCENT, fortressBlast, hasTalent,fury, powerDuration, type Loadout } from './roles';
import { DRILL_OPENING, vulnerability, type Choice, type Tactic } from './tactics';
import { activeHoliday, chooseHoliday, holidayShield, holidayStrength, HOLIDAY, HOLIDAY_EFFECTS, type HolidayEffect, type HolidayState } from './holiday';
import { inSector, SECTOR, type SectorState } from './sector';
import { RACE, nearCart, type RaceState } from './race';
import { cargoSpeed, INTERCEPT, type InterceptState } from './intercept';
import { viableDrillEntry } from './melee';
import { rotarySpec, radiatorOpen } from './squall-shape';
import { principalKind, principalSize, radiusOf, sizes } from './boss-size';
import { systemHit, hitSystem } from './launch';
import { protection } from './citadel-shape';
import { clearWalls, hitMine, mineHit, shatter, tunnelEntry } from './mine';
import { loose } from './mine-shape';
import { damageFeed, stationEntry } from './polar';
import { beltBoost, boiler, hot, mill } from './works-shape';
import { hitWork, workHit } from './works';
import { dockHull } from './arsenal-shape';
import { strikeArsenal } from './arsenal';
import { dockTarget, recordAttack } from './arsenal-targets';
import { millImpact, salvage, steelUnit } from './foundry';
import { clearMillWalls } from './foundry-production';
import { chassis, MILL } from './foundry-shape';
import { berths, dockTank, firebox, shopHull, steelTank } from './factory-shape';
import { runDockTank } from './dock-tanks';
import { closeFactory, hitHinge } from './factory';
import { applyVisePull, hitVise } from './vise';
import { viseSpec } from './vise-shape';
import { panelHit, PROJECTILE, clearOfJaws, coverHitTime, enemyHitTime, enemyModelScale, obstacleClearance, obstacleHitTime, obstacleRouteClearance, raceBossHull, segmentCircle, slideAlongJaw, viseJaws } from './tank-shape';
import { artilleryImpacts, flightCount, mortarMuzzle, playerFlightTime, playerMuzzle, shellDamage, shellCooldown, type ArtilleryFlight, type ArtilleryKind, type ArtilleryOrigin, type ArtilleryStrike } from './artillery';
import { isRaceBossKind, makeRaceBossCombat, type RaceBossCombat } from './race-boss';
import { advanceKnockback, RAM_PUSH, type Knockback } from './knockback';
import { breakDuration, type Delivery, type RepairZone } from './support';
import { MODULES, hasModule, tankStats, chooseModules, type ModuleId, type BigBoss } from './modules';
import { campaignPlan, mission, nextBoss } from './campaign';
import { hitPole, poleImpact } from './pole';
import { thunderBonus } from './ranged-shape';
import { hurricaneHull, streetHull } from './tank-shape';
import { HURRICANE, huntArmor, canIntercept, seekersOf, overheated, stunned } from './hurricane-shape';
import { acceptBlast, hitBattery, hurricaneImpact, interceptSeeker } from './hurricane';
import { cancelAttack, wreckActive, wreckTiming } from './operation';
import { enemyMuzzle, BULLET_LIFETIME, HEAVY_SHELL, isHeavyShell, isSniperLine, muzzles, GUN, SNIPER, type Muzzle } from './weapons';
import { CONFIG as C, BALANCE as B, ENEMY_META, POINTS, makeObstacles, type EnemyKind, type Obstacle } from './config';
import { planWave, bossScale, bossCaption, captureDuration, wavePacing, type WavePlan } from './waves';
import { CALLOUTS, type Callout } from './announcer';
export type Phase = 'menu' | 'intro' | 'playing' | 'paused' | 'dying' | 'over';
export interface Point { x: number; z: number; }
export interface Input {
  // In tank drive, x is right steering and z is signed throttle. Otherwise
  // these are the usual world-space movement components.
  tankDrive?:true;
  skill?:boolean; skillAim?:Point|'auto'; tactic?:Choice; x: number; z: number; aim: Point; fire: boolean; firePressed?: boolean; power: boolean; dash?: boolean; shotId?: string;
}
export interface Tank extends Point, Loadout { chilled?:number; cast?:import('./skills').GroundCast; extraDash?:boolean; tactic?:Tactic; id: number; angle: number; bodyAngle: number; hp: number; maxHp: number; cooldown: number; recoil: number; displayName?: string; skin?: number; netInactive?: boolean; netRepairing?: boolean; netPower?: number; netShield?: number; modules?: ModuleId[]; lastDamageAt?: number; ramHits?: number[]; adrenaline?: boolean; controlEpoch?: number; knockback?:Knockback; }
export interface Enemy extends Tank { decoyPoint?:Point; rebuilt?:true; dockPart?:number; excavator?:import("./melee-shape").Excavator; plate?:Plate; trial?:1|2; trialUntil?:number; shade?:Mutation; elite?:Elite; kind: EnemyKind; shotDelay: number; path: Point[]; pathTimer: number; state: 'move' | 'windup' | 'execute' | 'recover'; stateTime: number; target: Point; attack: number; attackHit: boolean; enraged: boolean; burst: number; hitPlayers?: number[]; targetId?: number; lane?: number; raceBoss?: RaceBossCombat; }
interface EnemyDirective { target?: Tank; waypoint: Point; speed: number; attackRange: number; approach?: number; }

export interface Bullet extends Point { id: number; vx: number; vz: number; owner: 'roma' | 'lev' | 'enemy'; damage: number; life: number; power: boolean; weapon?: string; source?: number; y?: number; barrel?: number; hitIds?: number[]; pierce?: boolean; splash?: boolean; splashDamage?: number; assaultOrigin?: Point; predictionId?: string; }
export interface Portal extends Point { shade?:Shade; id: number; remaining: number; kind: EnemyKind; lane?: number; }
export interface Hazard extends Point { pole?:import("./pole").Warhead; echo?:'salvo'|'ice'|'storm'|'drain'; ring?:boolean; sniper?:true; id: number; source: number; kind: 'circle' | 'line'; angle: number; radius: number; length: number; delay: number; life: number; damage: number; hit: boolean; blockedByCover: boolean; hitPlayers?: number[]; artillery?: ArtilleryFlight; }
export interface Pickup extends Point { id: number; kind: 'heal' | 'charge' | 'rapid' | 'module'; life: number; module?: ModuleId; flight?: { from: Point; remaining: number; delay: number }; landedAt?: number; batchId?: number; deliveryId?:number; reward?:'mini'|'boss'|'emergency'; }
export interface LootBatch { id:number; eligible:number[]; claimed:number[]; }
export interface Capture extends Point { name: string; progress: number; hold: number; duration: number; status: 'capture' | 'hold' | 'contested' | 'away' | 'complete'; }
export interface GameEvent extends Point { incomingYaw?:number; armorSide?:HullSide; siegeHit?:'plate'|'breach'; surface?:Obstacle['kind']; shotId?: string; type: 'scenery' | 'shot' | 'launch' | 'hit' | 'explode' | 'heal' | 'power' | 'ready' | 'holiday' | 'wave' | 'over' | 'line' | 'crate' | 'shield' | 'dash' | 'pickup' | 'capture' | 'warning' | 'phase' | 'achievement' | 'lastStand' | 'landing' | 'upgrade' | 'supply' | 'supplyLand' | 'zoneRepair' | 'knockback' | 'rescue' | 'evade'; owner?: string; text?: string; source?: number; target?: number; weapon?: string; damage?: number; hpAfter?: number; maxHp?: number; tier?: 'regular' | 'mini' | 'boss'; module?: ModuleId; pickupKind?: Pickup['kind']; amount?: number; callout?: Callout; actorId?: number; eventId?: number; tick?: number; powered?: boolean; y?:number; artillery?:ArtilleryKind; holiday?:HolidayEffect; blastRadius?:number; impacts?:Point[]; muzzles?: (Muzzle & { bulletId: number; vx: number; vz: number })[]; }

// Preserve the direction of the impact even if the shooter moves or dies in flight.
export interface IncomingHit extends Point {contact?:Point;y?:number}
export function hitDirection(from?:IncomingHit){
  if(!from||(!from.x&&!from.z))return {};
  return {incomingYaw:Math.atan2(from.x,from.z),...(from.contact&&{impacts:[from.contact],y:from.y})};
}
export const emptyInput = (): Input => ({ x: 0, z: 0, aim: { x: 0, z: -4 }, fire: false, power: false, dash: false });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const tank = (id: number, x: number, z: number, hp: number): Tank => ({ id, x, z, hp, maxHp: hp, angle: Math.PI, bodyAngle: Math.PI, cooldown: 0, recoil: 0 });
export function circleBox(x: number, z: number, r: number, o: Obstacle) {
  if(o.yaw)return obstacleClearance(x,z,o)<r;
  if(x<o.x-o.w/2-r||x>o.x+o.w/2+r||z<o.z-o.d/2-r||z>o.z+o.d/2+r)return false;
  return Math.hypot(x-Math.max(o.x-o.w/2,Math.min(x,o.x+o.w/2)),z-Math.max(o.z-o.d/2,Math.min(z,o.z+o.d/2)))<r;
}
export class Simulation {
  life?:WorldLife;
  protected resetWorld(){
    const key=worldKey(this);
    this.life=key===undefined?undefined:aliveWorld(key,this.holidaySeed^Math.imul(this.wave+key,0x9e3779b9));
  }
  expedition?:Expedition;
  peak=1;
  get opening(){return (this.expedition?.eclipse?.ticks??0)<0;}
  get fortressActive(){return !!this.expedition&&this.player.role==='guardian'&&this.powerTime>0;}
  get canReleaseFortress(){return this.fortressActive&&this.powerTime>fortressBlast.lead;}
  get soloCrew(){return !!this.expedition&&this.peak===1;}
  districtBonus(t:Tank){
    const id=this.expedition?.arena;
    return id!==undefined&&this.breakTime<=0&&onPad(id,t)?id:undefined;
  }
  rescueSites:Tank[]=[];
  network = false; allies: Tank[] | null = null; focus?: Point; localId = 0;
  lootParticipants(): Tank[] { return [this.player]; }
  lootBatch: LootBatch | null = null;
  deliveries:Delivery[]=[]; repairZone:RepairZone|null=null; emergencyReadyAt=0; private bossWarned=false;
  markingScout(_id:number):Tank|undefined{return;}
  protected squadTempo(){return 1;}
  protected squadReloadRate(){return 1;}
  protected squadDamage(_enemy:Enemy,_source:number|undefined,_direct:boolean,_bullet?:Bullet,_origin?:Point){return 1;}
  rewardCover(_id:number){}
  creditDamage(_source: number | undefined, _damage:number) {}
  targetPlayers(): Tank[] { return [this.player]; }
  restoreSquadDash(){this.dashCooldown=0;}
  damageTank(t: Tank, amount: number, source?: number, weapon?: string, incoming?:IncomingHit) { if(t.id===this.player.id)this.damagePlayer(amount,source,weapon,incoming); }
  protected scoutWing(_dt:number,_aim:Point):Ghost[]{return [];}
  protected comboPierce(_t:Tank){return false;}
  creditArea(_t: Tank,_hits: number) {}
  creditHit(b: Bullet, damage: number) { if(b.owner==='roma')this.addCharge(C.power.hit); }
  phase: Phase = 'menu'; previousPhase: 'intro' | 'playing' | 'dying' = 'playing';
  player = tank(0, 0, 7, C.player.hp); lev = tank(1, 2.2, 9, 100);
  enemies: Enemy[] = []; bullets: Bullet[] = []; portals: Portal[] = []; obstacles = makeObstacles(); events: GameEvent[] = [];
  intercept?: InterceptState;
  sector?: SectorState;
  race?: RaceState;
  holiday:HolidayState={nextAt:HOLIDAY.first.min,event:null};
  hazards: Hazard[] = []; pickups: Pickup[] = []; capture: Capture | null = null; wavePlan: WavePlan = planWave(1);
  wave = 0; score = 0; elapsed = 0; charge = 0; powerTime = 0; healTimer = 0;
  breakTime = 0; spawnTimer = 0; remainingToSpawn = 0; spawnIndex = 0; introTime = 0;
  dashTime = 0; dashCooldown = 0; rapidTime = 0; deathTime = 0; streak = 0; powerKills = 0; regularKills = 0;
  protected dashDirection: Point = { x: 0, z: 1 }; protected dropIndex = 0;
  moved = 0; fired = 0; kills = 0; protected nextId = 2; private seed: number; private levPath: Point[] = []; private levPathTimer = 0;
  private holidaySeed:number;
  constructor(seed = 6702,holidaySeed=seed) { this.seed=seed;this.holidaySeed=holidaySeed; }
  /** Complete simulation data, captured only between fixed steps. No renderer or transport state. */
  exportCheckpoint() {
    return structuredClone({ version: 1 as const, core: {
      player: this.player,
      lev: this.lev,
      ...(this.expedition&&{expedition:this.expedition}),
      lootBatch: this.lootBatch,
      deliveries: this.deliveries,
      repairZone: this.repairZone,
      emergencyReadyAt: this.emergencyReadyAt,
      bossWarned: this.bossWarned,
      phase: this.phase,
      previousPhase: this.previousPhase,
      enemies: this.enemies,
      bullets: this.bullets,
      portals: this.portals,
      obstacles: this.obstacles,
      events: this.events,
      hazards: this.hazards,
      pickups: this.pickups,
      capture: this.capture,
      wavePlan: this.wavePlan,
      wave: this.wave,
      score: this.score,
      elapsed: this.elapsed,
      holiday: this.holiday,
      life:this.life,
      holidaySeed: this.holidaySeed,
      charge: this.charge,
      powerTime: this.powerTime,
      healTimer: this.healTimer,
      breakTime: this.breakTime,
      spawnTimer: this.spawnTimer,
      remainingToSpawn: this.remainingToSpawn,
      spawnIndex: this.spawnIndex,
      introTime: this.introTime,
      dashTime: this.dashTime,
      dashCooldown: this.dashCooldown,
      rapidTime: this.rapidTime,
      deathTime: this.deathTime,
      streak: this.streak,
      powerKills: this.powerKills,
      regularKills: this.regularKills,
      dashDirection: this.dashDirection,
      dropIndex: this.dropIndex,
      moved: this.moved,
      fired: this.fired,
      kills: this.kills,
      nextId: this.nextId,
      seed: this.seed,
      levPath: this.levPath,
      levPathTimer: this.levPathTimer,
    } });
  }
  importCheckpoint(checkpoint: SimulationCheckpoint) {
    if (checkpoint.version !== 1) throw new Error('Unsupported simulation checkpoint');
    const data = structuredClone(checkpoint.core);
    this.player = data.player;
    this.lev = data.lev;
    this.lootBatch = data.lootBatch;
    this.deliveries = data.deliveries;
    this.repairZone = data.repairZone;
    this.emergencyReadyAt = data.emergencyReadyAt;
    this.bossWarned = data.bossWarned;
    this.phase = data.phase;
    this.previousPhase = data.previousPhase;
    this.enemies = data.enemies;
    this.bullets = data.bullets;
    this.portals = data.portals;
    this.obstacles = data.obstacles;
    this.expedition = data.expedition;
    this.events = data.events;
    this.hazards = data.hazards;
    this.pickups = data.pickups;
    this.capture = data.capture;
    this.wavePlan = data.wavePlan;
    this.wave = data.wave;
    this.score = data.score;
    this.elapsed = data.elapsed;
    this.holiday = data.holiday;
    this.holidaySeed = data.holidaySeed;
    this.life=data.life;
    this.charge = data.charge;
    this.powerTime = data.powerTime;
    this.healTimer = data.healTimer;
    this.breakTime = data.breakTime;
    this.spawnTimer = data.spawnTimer;
    this.remainingToSpawn = data.remainingToSpawn;
    this.spawnIndex = data.spawnIndex;
    this.introTime = data.introTime;
    this.dashTime = data.dashTime;
    this.dashCooldown = data.dashCooldown;
    this.rapidTime = data.rapidTime;
    this.deathTime = data.deathTime;
    this.streak = data.streak;
    this.powerKills = data.powerKills;
    this.regularKills = data.regularKills;
    this.dashDirection = data.dashDirection;
    this.dropIndex = data.dropIndex;
    this.moved = data.moved;
    this.fired = data.fired;
    this.kills = data.kills;
    this.nextId = data.nextId;
    this.seed = data.seed;
    this.levPath = data.levPath;
    this.levPathTimer = data.levPathTimer;
  }
  random() { this.seed |= 0; this.seed = this.seed + 0x6D2B79F5 | 0; let t = Math.imul(this.seed ^ this.seed >>> 15, 1 | this.seed); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  emit(type: GameEvent['type'], at: Point = this.player, text?: string, owner?: string, data: Partial<GameEvent> = {}) { this.events.push({ type, x: at.x, z: at.z, text, owner, ...data }); }
  announce(callout: Callout) { this.emit('achievement', this.player, CALLOUTS[callout].text, undefined, { callout }); }
  drainEvents() { return this.events.splice(0); }
  start(intro = true) {
    this.player = tank(0, 0, intro ? 11.2 : 7, C.player.hp); this.lev = tank(1, 2.2, intro ? 13 : 9, 100);
    this.enemies = []; this.bullets = []; this.portals = []; this.hazards = []; this.pickups = []; this.lootBatch = null; this.deliveries=[]; this.repairZone=null; this.emergencyReadyAt=0; this.bossWarned=false; this.capture = null; this.obstacles = makeObstacles(); this.events = [];
    this.life=undefined;
    this.wave = this.score = this.elapsed = this.charge = this.powerTime = this.healTimer = this.breakTime = this.spawnTimer = this.remainingToSpawn = this.spawnIndex = this.introTime = this.moved = this.fired = this.kills = 0;
    this.dashTime = this.dashCooldown = this.rapidTime = this.deathTime = this.streak = this.powerKills = this.regularKills = this.dropIndex = 0;
    this.nextId = 2; this.levPath = []; this.levPathTimer = 0; this.wavePlan = planWave(1); this.phase = intro ? 'intro' : 'playing';
    this.holiday={nextAt:HOLIDAY.first.min+this.holidayRandom(0)*(HOLIDAY.first.max-HOLIDAY.first.min),event:null};
    if (!intro) this.beginWave();
  }
  skipIntro() { if (this.phase !== 'intro') return; this.player.z = 7; this.lev.z = 9; this.introTime = 6.5; this.phase = 'playing'; this.beginWave(); }
  pause() { if (this.phase === 'playing' || this.phase === 'intro' || this.phase === 'dying') { this.previousPhase = this.phase; this.phase = 'paused'; } }
  resume() { if (this.phase === 'paused') this.phase = this.previousPhase; }
  protected holidayRandom(salt:number) {
    // Santa's draws leave the wave and map RNG stream intact.
    let value=Math.imul(this.holidaySeed,0x9e3779b9)^this.seed^Math.floor(this.elapsed*60)^Math.imul(salt+1,0x9e3779b9);
    value=Math.imul(value^(value>>>16),0x21f0aaad);
    value=Math.imul(value^(value>>>15),0x735a2d97);
    return ((value^(value>>>15))>>>0)/4294967296;
  }
  protected updateHoliday(tanks:readonly Tank[]) {
    const holiday=this.holiday;
    if(this.elapsed<holiday.nextAt)return;
    const living=tanks.filter(tank=>tank.hp>0);
    if(!living.length)return;
    const effect=chooseHoliday(holiday.event?.effect,this.holidayRandom(1),!!this.race);
    const timing={from:this.elapsed,until:this.elapsed+HOLIDAY_EFFECTS[effect].duration};
    holiday.nextAt=this.elapsed+HOLIDAY.interval.min+this.holidayRandom(2)*(HOLIDAY.interval.max-HOLIDAY.interval.min);
    if(effect==='repair'){
      const shielded:Record<number,number>={};
      for(const tank of living){
        tank.hp=Math.min(tank.maxHp,tank.hp+HOLIDAY.armor);
        shielded[tank.id]=tank.controlEpoch??0;
      }
      holiday.event={effect,...timing,shielded};
    }else{
      holiday.event={effect,...timing};
    }
    this.emit('holiday',living[0],undefined,undefined,{holiday:effect});
  }
  beginWave() {
    this.wave++; this.wavePlan = this.expedition?.operation?campaignPlan(this.wave):planWave(this.wave,this.expedition?.arena); this.spawnIndex = 0; this.remainingToSpawn = this.wavePlan.count; this.spawnTimer = 0; this.breakTime = 0;
    this.capture = this.wavePlan.captureIndex === null ? null : { ...POINTS[this.wavePlan.captureIndex], progress: 0, hold: 0, duration: captureDuration(this.wave), status: 'away' };
    this.emit('wave', this.player, String(this.wave));
    const names = bossCaption(this.wavePlan.bosses);
    this.emit('line', this.lev, names ? `Рома, на подходе ${names}! Готовь SIX SEVEN.` : this.capture ? `Захватим точку «${this.capture.name}»! Я прикрою.` : C.lines.wave);
  }
  finishWave() {
    if (this.breakTime > 0) return;
    this.score += 250; this.remainingToSpawn = 0; this.portals = []; this.enemies = []; this.hazards = []; this.bullets = this.bullets.filter(b => b.owner !== 'enemy');
    this.breakTime = breakDuration(this.wave,!!this.expedition,this.expedition?.operation?mission(this.wave).reward.mini:undefined); this.bossWarned=false;
    for(const t of this.lootParticipants())t.adrenaline=false;
    this.emit('line', this.lev, 'Соберите ремонт и выберите модули.');
  }
  scale() { return Math.min(2, 1 + Math.max(0, this.wave - 3) * 0.05); }
  addCharge(amount: number) {
    if (this.player.recruit || this.powerTime > 0) return;
    const old = this.charge;
    this.charge = Math.min(C.power.max, this.charge + amount);
    if (old < C.power.max && this.charge === C.power.max) {
      if (this.race) this.emit('ready', this.player);
      else this.emit('ready', this.lev, C.lines.ready);
    }
  }
  activatePower(_predict=false) {
    if (this.player.recruit || this.phase !== 'playing' || this.player.hp <= 0 || (this.pvp && !this.race) || this.charge < C.power.max || this.powerTime > 0) return false;
    this.charge = 0; this.powerTime = powerDuration(this.player); this.powerKills = 0; this.player.cooldown = 0; this.emit('power', this.player, C.lines.power, undefined, { callout: 'power' }); return true;
  }
  activateDash(input: Input) {
    if (this.phase !== 'playing' || (this.dashCooldown>0&&(this.dashTime>0||!this.player.extraDash))) return false;
    if(this.player.role==='scout'){
      const dodge=this.player.kit?.dodge;
      this.player.extraDash=this.dashCooldown<=0||!!dodge?.spare;
      if(dodge)dodge.spare=false;
    }
    const len = Math.hypot(input.x, input.z);
    this.dashDirection = len ? { x: input.x / len, z: input.z / len } : { x: Math.sin(this.player.bodyAngle), z: Math.cos(this.player.bodyAngle) };
    this.dashTime = B.dash.duration; if(this.dashCooldown<=0)this.dashCooldown = tankStats(this.player).dashCooldown; this.player.ramHits = []; this.emit('dash'); return true;
  }
  damagePlayer(amount: number, source?: number, weapon?: string, incoming?:IncomingHit) {
    if (this.phase !== 'playing' || amount <= 0) return;
    const gift=holidayShield(this.holiday.event??undefined,this.elapsed,this.player);
    if (this.powerTime > 0 || this.dashTime > 0 || gift===1) { this.emit('shield', this.player, undefined, 'roma', { source, target: 0, weapon, damage: 0 }); return; }
    const damage = Math.min(this.player.hp, amount*(1-gift)); this.player.hp -= damage; this.player.lastDamageAt=this.elapsed; this.streak = 0;
    this.emit('hit', this.player, undefined, 'roma', { damage, source, target: 0, weapon, hpAfter:this.player.hp,maxHp:this.player.maxHp, ...hitDirection(incoming) });
    if (this.player.hp === 0) { this.phase = 'dying'; this.stopSupport(); this.deathTime = 0.8; this.emit('explode', this.player, undefined, 'roma', { tier: 'mini' }); }
  }
  get pvp() { return !!(this.intercept || this.sector || this.race); }
  get districtField(){
    const run=this.expedition,op=run?.operation;
    if(op?.siege)return launchField;
    if(op?.bridges?.broken!==undefined)return brokenFields[op.bridges.broken];
    return run&&fieldFor(run.arena,op&&this.wave);
  }
  get arenaBounds() { return this.race ? RACE.arena : this.sector ? SECTOR.arena : this.intercept ? INTERCEPT.arena : this.districtField??C.arena; }
  walkable(x: number, z: number, radius: number, obstacles=this.obstacles) {
    const {halfWidth, halfDepth} = this.arenaBounds;
    return Math.abs(x) <= halfWidth - radius && Math.abs(z) <= halfDepth - radius
      && (!this.expedition||onField(this.districtField!,x,z,radius))
      && !obstacles.some(o => circleBox(x, z, radius, o));
  }
  move(t: Tank, dx: number, dz: number, radius: number, steer=true) {
    const before = { x: t.x, z: t.z };
    const operation=this.expedition?.operation,pair=operation?.siege?.omega?.pair;
    const jaws=operation&&pair?.move==='vise'&&this.targetPlayers().includes(t)
      ?pairWalls(pair,operation.tick,this.enemies[1]):t===this.player?viseJaws(operation):undefined;
    if(jaws)for(const jaw of jaws)({dx,dz}=slideAlongJaw(t,dx,dz,radius,jaw));
    const deploying=this.expedition?.operation?.fort&&!this.expedition.operation.issued&&!this.enemies.some(e=>e.kind==='citadel');
    const free = (x: number, z: number) => this.walkable(x, z, radius) && (!deploying||Math.hypot(x,z)>sizes.citadel.radius+radius) && (!this.targetPlayers().some(p=>p.id===t.id) || this.enemies.every(e => {
      if(pair||isHidden(e))return true;
      const op=this.expedition?.operation;
      const hull=op?.boiler&&e.kind==='factory'?shopHull(e):op?.foundry&&e.kind==='factory'?chassis(e):op?.arsenal&&e.kind==='factory'?dockHull(e):op?.thunder&&e.kind==='hail'?streetHull(e):(op?.hurricane||op?.pole)&&e.kind==='hail'?hurricaneHull(e,!!op.pole):raceBossHull(e);
      if(hull)return !circleBox(x,z,radius,hull)||obstacleClearance(x,z,hull)>obstacleClearance(t.x,t.z,hull)+1e-8
        || (circleBox(t.x,t.z,radius,hull)&&Math.hypot(e.x-x,e.z-z)>Math.hypot(e.x-t.x,e.z-t.z)+1e-8);
      return Math.hypot(e.x-x,e.z-z)>=radius+radiusOf(e.kind,!!this.expedition?.operation,this.wave) || Math.hypot(e.x-x,e.z-z)>Math.hypot(e.x-t.x,e.z-t.z)+1e-8;
    }));
    if(jaws?.length&&free(t.x+dx,t.z+dz)&&clearOfJaws(t,t.x+dx,t.z+dz,radius,jaws)){
      t.x+=dx;t.z+=dz;
    }else{
      if (free(t.x + dx, t.z)&&(!jaws||clearOfJaws(t,t.x+dx,t.z,radius,jaws))) t.x += dx;
      if (free(t.x, t.z + dz)&&(!jaws||clearOfJaws(t,t.x,t.z+dz,radius,jaws))) t.z += dz;
    }
    if (steer && distance(before, t) > 0.001) t.bodyAngle = Math.atan2(t.x - before.x, t.z - before.z);
  }
  lineOfSight(a: Point, b: Point, radius = 0.12, ignoredId?: number, obstacles=this.obstacles) {
    for (const o of obstacles) {
      if(o.id===ignoredId)continue;
      if(o.yaw){if(obstacleHitTime(a,b,o,radius)!==undefined)return false;continue;}
      const minX=o.x-o.w/2-radius,maxX=o.x+o.w/2+radius,minZ=o.z-o.d/2-radius,maxZ=o.z+o.d/2+radius;
      if(Math.max(a.x,b.x)<minX||Math.min(a.x,b.x)>maxX||Math.max(a.z,b.z)<minZ||Math.min(a.z,b.z)>maxZ)continue;
      let near=0,far=1;
      for(const [start,delta,min,max] of [[a.x,b.x-a.x,minX,maxX],[a.z,b.z-a.z,minZ,maxZ]]){
        if(Math.abs(delta)<1e-9){if(start<min||start>max){near=2;break;}}
        else{const t1=(min-start)/delta,t2=(max-start)/delta;near=Math.max(near,Math.min(t1,t2));far=Math.min(far,Math.max(t1,t2));}
      }
      if(near<=far)return false;
    }
    return true;
  }
  // Open water blocks movement, but does not stop projectiles or conceal a target.
  canDrive(a:Point,b:Point,r:number,obstacles=this.obstacles){
    return (!this.expedition||!this.districtField!.water.some(o=>obstacleHitTime(a,b,o,r)!==undefined))
      &&this.lineOfSight(a,b,r,undefined,obstacles);
  }
  // Small bounded grid search keeps every route inside the arena and outside cover.
  findPath(from: Point, to: Point, radius = 0.7, visitLimit = Infinity, obstacles=this.obstacles,
    arrived?:(p:Point)=>boolean, size:1|1.5=1.5): Point[] {
    const {halfWidth, halfDepth} = this.arenaBounds;
    const halfCols = Math.floor(halfWidth / size - .5), halfRows = Math.floor(halfDepth / size - .5);
    const cols = halfCols * 2 + 1, rows = halfRows * 2 + 1;
    const points: Point[] = [];
    const free: boolean[] = [];
    const world = (id: number): Point => points[id] ??= { x: (id % cols - halfCols) * size, z: (Math.floor(id / cols) - halfRows) * size };
    const walkable = (id: number) => free[id] ??= this.walkable(world(id).x, world(id).z, radius, obstacles);
    const index = (p: Point) => Math.max(0, Math.min(rows - 1, Math.round(p.z / size) + halfRows)) * cols + Math.max(0, Math.min(cols - 1, Math.round(p.x / size) + halfCols));
    // A shove may leave the hull inside the route planner's extra safety margin.
    // Use its actual starting clearance for the first exit segment only.
    let clearance=Math.min(radius,halfWidth-Math.abs(from.x),halfDepth-Math.abs(from.z));
    for(const o of obstacles)clearance=Math.min(clearance,obstacleRouteClearance(from.x,from.z,o));
    if(this.expedition)for(const o of this.districtField!.water)
      clearance=Math.min(clearance,obstacleRouteClearance(from.x,from.z,o));
    const exitRadius=Math.max(0,clearance-1e-5);
    // With a finer grid a wide hull tucked into a corner may have to
    // reverse more than two cells before it has an outgoing edge.
    const span = Math.ceil(3 / size);
    const nearest = (point: Point, requireConnection: boolean) => {
      const center = index(point), candidates: number[] = [];
      for (let dz=-span;dz<=span;dz++) for (let dx=-span;dx<=span;dx++) { const col=center%cols+dx,row=Math.floor(center/cols)+dz; if(col>=0&&col<cols&&row>=0&&row<rows)candidates.push(row*cols+col); }
      candidates.sort((a,b)=>distance(world(a),point)-distance(world(b),point));
      return candidates.find(id=>{
        const p=world(id);
        // A firing route needs an outgoing edge even at a rounded corner.
        return this.walkable(p.x,p.z,radius,obstacles)&&(!arrived||!requireConnection||this.canDrive(p,p,radius,obstacles))
          &&(!requireConnection||this.canDrive(point,p,exitRadius,obstacles));
      }) ?? center;
    };
    const start = nearest(from,true), goal = nearest(to,false), open = [start], came = new Map<number, number>(), cost = new Map([[start, 0]]), closed = new Set<number>();
    let best = start, bestDist = distance(world(start), to);
    const priority = new Map([[start, bestDist]]);
    const moves = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    while (open.length && closed.size<visitLimit) {
      open.sort((a, b) => priority.get(a)! - priority.get(b)!);
      const current = open.shift()!; if (closed.has(current)) continue; closed.add(current);
      const p = world(current), d = distance(p, to); if (d < bestDist) { best = current; bestDist = d; }
      // A large gun platform can finish at a reachable firing position
      // even when the driver is parked inside a much narrower alley.
      if (arrived ? arrived(p) : current === goal) { best = current; break; }
      for (const [dx, dz] of moves) {
        const col = current % cols + dx, row = Math.floor(current / cols) + dz;
        if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
        const next = row * cols + col, q = world(next);
        if (closed.has(next) || !walkable(next) || !this.canDrive(p, q, radius, obstacles)) continue;
        const nc = cost.get(current)! + Math.hypot(dx, dz) * size;
        if (nc < (cost.get(next) ?? Infinity)) {
          cost.set(next, nc);
          priority.set(next, nc + distance(q, to));
          came.set(next, current);
          open.push(next);
        }
      }
    }
    const path: Point[] = []; let at = best;
    while (at !== start && came.has(at)) { path.unshift(world(at)); at = came.get(at)!; }
    if(arrived&&!path.length&&arrived(world(start))&&walkable(start))path.push(world(start));
    if (path.length && !this.canDrive(from,path[0],radius,obstacles) && distance(from,world(start)) > 0.3) path.unshift(world(start));
    return path;
  }
  follow(t: Tank, path: Point[], speed: number, radius: number, dt: number) {
    while (path.length && distance(t, path[0]) < 0.3) path.shift();
    if (!path.length) return;
    const p = path[0], len = distance(t, p), step = Math.min(speed * dt, len);
    this.move(t, (p.x - t.x) / len * step, (p.z - t.z) / len * step, radius);
  }
  shoot(t: Tank, owner: Bullet['owner'], damage: number, power = false, weapon: string = owner, angle = t.angle, predictionId?: string, enemyTip?:Muzzle&{speed?:number}) {
    const heavy=isHeavyShell({owner,weapon});
    const sx=Math.sin(angle),sz=Math.cos(angle);
    const high=heavy&&this.expedition?.operation?.siege?.source===t.id;
    const speed=high?SIEGE.shellSpeed:heavy?HEAVY_SHELL.speed:owner==='enemy'?(enemyTip?.speed??(enemyTip?15:10)):tankStats(t).bulletSpeed;
    const assaultOrigin=this.expedition&&owner==='roma'&&weapon==='roma'&&t.role==='assault'?{x:t.x,z:t.z}:undefined;
    const impactDamage=heavy?damage*HEAVY_SHELL.damageMultiplier:damage;
    const tips = owner === 'enemy' ? [enemyTip??enemyMuzzle(t,angle)]
      : muzzles({ ...t, angle, recoil: 1 }, power, owner === 'lev' ? GUN.levScale : 1);
    const shots: NonNullable<GameEvent['muzzles']> = [];
    const limit=C.limits.bullets-reservedShells(this.expedition?.operation,t.id);
    for (let tip of tips) {
      if (this.bullets.length >= limit) break;
      const op=this.expedition?.operation;
      if(owner!=='enemy'&&op?.siege){
        for(const boss of this.enemies)if(boss.kind==='citadel'&&boss.hp>0){
          const u=enemyHitTime(t,tip,boss,op);
          if(u!==undefined)tip={...tip,x:t.x+(tip.x-t.x)*u,z:t.z+(tip.z-t.z)*u};
        }
      }
      if(owner!=='enemy'&&op?.vise&&op.ranged?.kind==='barrier'){
        // A driver against a moving plate can have the barrel through it.
        const u=panelHit(t,tip,op.ranged,op.tick,op.vise);
        if(u!==undefined)tip={...tip,x:t.x+(tip.x-t.x)*u,z:t.z+(tip.z-t.z)*u};
      }
      // A swivelling Citadel barrel can fire from above the plinth.
      const onTable=owner==='enemy'&&(t.id===op?.siege?.source||weapon==='omega-plasma');
      if (!onTable&&!this.lineOfSight(t,tip,heavy?HEAVY_SHELL.radius:undefined)) {
        if(!(owner==='enemy'&&weapon==='squall'&&this.wave===45&&this.expedition?.operation?.polar)){
          this.emit('hit', t); continue;
        }
        // A long barrel can overlap a wall. Start the round at first contact
        // so the normal projectile sweep hits that wall even at point blank.
        let contact=1;
        for(const o of this.obstacles)contact=Math.min(contact,coverHitTime(t,tip,o)??1);
        const u=Math.min(1,contact+1e-6);
        tip={...tip,x:t.x+(tip.x-t.x)*u,z:t.z+(tip.z-t.z)*u};
      }
      const id = this.nextId++, vx = sx * speed, vz = sz * speed;
      this.bullets.push({ ...tip, id, vx, vz, owner, ...(assaultOrigin?{assaultOrigin}:{}), damage:impactDamage, life: BULLET_LIFETIME, power, weapon, source: t.id, pierce:hasModule(t,'pierce')||owner==='roma'&&t.role==='assault'&&this.comboPierce(t), splash:hasModule(t,'splash')||(power&&t.role==='assault'), splashDamage:12*tankStats(t).damageMultiplier, hitIds:[], ...(predictionId ? {predictionId: `${predictionId}:${tip.barrel}`} : {}) });
      shots.push({ ...tip, bulletId: id, vx, vz });
    }
    if (shots.length) { t.recoil = 1; this.emit('shot', t, undefined, owner, { source: t.id, weapon, powered: power, muzzles: shots, ...(predictionId ? {shotId: predictionId} : {}) }); }
    return shots.length;
  }
  pacing() { return wavePacing(this.wave || 1); }

  createEnemy(kind: EnemyKind, p: Point, id = this.nextId++): Enemy {
    const hp = C.enemy[kind].hp * (ENEMY_META[kind].tier === 'regular' ? this.scale() : bossScale(this.wave).hp);
    const base=tank(id,p.x,p.z,hp);
    return { ...base, kind, shotDelay: 0, cooldown: 1.5, path: [], pathTimer: 0, state: 'move', stateTime: 0, target: { ...p }, attack: 0, attackHit: false, enraged: false, burst: 0,
      ...(isRaceBossKind(kind)&&{raceBoss:makeRaceBossCombat(kind,base.bodyAngle,this.elapsed)}) };
  }
  private entryPoint(radius:number,kind:EnemyKind){
    const field=this.districtField!,targets=this.targetPlayers();
    const occupied=[...this.portals,...this.enemies];
    if(this.expedition?.operation?.fort){
      if(kind==='citadel')return {x:0,z:0};
      const points=[{x:-14,z:3},{x:14,z:-3},{x:-11,z:12},{x:11,z:-12},{x:0,z:14},{x:0,z:-14}];
      const spot=points.find(q=>this.walkable(q.x,q.z,radius)&&targets.every(t=>distance(t,q)>6)&&occupied.every(p=>distance(p,q)>3));
      if(spot)return spot;
    }
    if(this.expedition?.operation?.mine){
      const site=tunnelEntry(this,radius,targets,occupied);
      if(site)return site;
    }
    if(this.expedition?.operation?.polar){
      const site=stationEntry(this,radius,targets,occupied);
      if(site)return site;
    }
    let best:Point|undefined,score=-Infinity;
    // Sample all directions around a driver. Prefer an unoccupied side at a
    // moderate distance, so a crew in a far corner cannot outrun every wave.
    const start=this.random()*Math.PI*2;
    const anchor=targets[Math.floor(this.random()*targets.length)]??{x:0,z:0};
    // The works have pockets wide enough to spawn the saw but too narrow
    // for its tracks to get out. Check the route back to the central aisle.
    const worksWalls=kind==='saw'&&this.wave===35&&this.expedition?.operation?
      this.obstacles.filter(o=>o.kind==='cover'):undefined;
    const connected=(q:Point)=>{
      if(!worksWalls)return true;
      const center={x:0,z:0},r=sizes.saw.radius+.05;
      if(this.canDrive(q,center,r,worksWalls))return true;
      const end=this.findPath(q,center,r,Infinity,worksWalls).at(-1);
      return !!end&&distance(end,center)<.3;
    };
    // A melee portal still respects the six-metre spawn exclusion. Look for
    // a clear approach first so the saw can actually show its swing.
    if(this.expedition?.operation&&kind==='saw'){
      for(let i=0;i<32;i++){
        const a=start+i*2.399963,d=6.25+i%4*.3;
        const q={x:anchor.x+Math.sin(a)*d,z:anchor.z+Math.cos(a)*d};
        if(this.walkable(q.x,q.z,radius)&&this.canDrive(q,anchor,radius+.05)
          &&targets.every(t=>distance(q,t)>6)&&occupied.every(t=>distance(q,t)>=2.8)&&connected(q))return q;
      }
    }
    if(this.expedition?.operation&&principalKind(kind)){
      // A wide chassis must start in a clearing. Prefer a direct approach,
      // even if a narrow street would make the shorter path impassable.
      const clearance=principalSize(kind,this.wave).clearance;
      if(kind==='factory'&&this.wave===15){
        for(const z of [-4.25,9.4])if(this.walkable(0,z,clearance)&&targets.every(p=>distance(p,{x:0,z})>8))return {x:0,z};
      }
      if(kind==='factory'&&this.wave===40)return {...mill};
      if(kind==='factory'&&this.wave===30){
        const dock=berths.filter(q=>this.walkable(q.x,q.z,clearance)&&targets.every(t=>distance(q,t)>7))
          .sort((a,b)=>distance(a,anchor)-distance(b,anchor))[0];
        if(dock)return {x:dock.x,z:dock.z};
      }
      if(kind==='drill'){
        for(const driver of [anchor,...targets.filter(t=>t!==anchor)])for(let i=0;i<160;i++){
          const a=start+i*2.399963,d=i<128?7.3+i%5*.84:6.3;
          const q={x:driver.x+Math.sin(a)*d,z:driver.z+Math.cos(a)*d};
          if(targets.every(t=>distance(t,q)>6)&&this.walkable(q.x,q.z,clearance)
            &&viableDrillEntry(this,q,driver))return q;
        }
      }
      const near=kind==='saw'?6.4:kind==='barrier'?(this.wave===55?11:8):kind==='squall'?10:kind==='drill'?11:15;
      for(let i=0;i<192;i++){
        const a=start+i*2.399963,d=near+(i%8)*1.12;
        const q={x:anchor.x+Math.sin(a)*d,z:anchor.z+Math.cos(a)*d};
        if(!this.walkable(q.x,q.z,clearance)||targets.some(t=>distance(q,t)<=Math.max(6,clearance+3)))continue;
        const direct=this.lineOfSight(q,anchor,.55);
        const value=(direct?20:0)+(this.canDrive(q,anchor,radius+.05)?16:0)-Math.abs(d-near);
        if(value>score&&connected(q)){score=value;best=q;}
        if(score>=35)break;
      }
      if(best)return best;
    }
    for(let i=0;i<64;i++){
      const angle=start+i*2.399963,dx=Math.sin(angle),dz=Math.cos(angle);
      let range=Infinity;
      for(const s of field.sides){
        const outward=-s.nx*dx-s.nz*dz;
        if(outward>0)range=Math.min(range,(anchor.x*s.nx+anchor.z*s.nz-s.offset-radius-.45)/outward);
      }
      if(range<6)continue;
      const d=Math.min(range,12+this.random()*10);
      const q={x:anchor.x+dx*d,z:anchor.z+dz*d};
      if(!this.walkable(q.x,q.z,radius)||targets.some(t=>distance(q,t)<=6)
        ||this.capture&&distance(q,this.capture)<=B.capture.radius+radius)continue;
      let gap=14;
      for(const other of occupied)gap=Math.min(gap,distance(q,other));
      if(gap<2.8)continue;
      const value=gap+this.random()*3-Math.abs(15-d)*.27;
      if(value>score){best=q;score=value;}
      if(i>=11&&best)break;
    }
    return best;
  }
  queueEnemy(forced?: EnemyKind) {
    if(forced&&this.expedition?.operation&&ENEMY_META[forced].tier!=='regular')return false;
    const reserved = forced ? Math.max(0, this.wavePlan.bosses.length - this.spawnIndex) : 0;
    if (this.enemies.length + this.portals.length + reserved >= this.pacing().maxActive) return false;
    const kind = forced ?? this.wavePlan.bosses[this.spawnIndex] ?? this.wavePlan.roster[(this.spawnIndex - this.wavePlan.bosses.length + this.wavePlan.roster.length) % this.wavePlan.roster.length];
    const radius=radiusOf(kind,!!this.expedition?.operation,this.wave); let p:Point|undefined;
    if(this.expedition)p=this.entryPoint(radius,kind);
    else for (let i = 0; i < 100; i++) {
      const side = Math.floor(this.random() * 4), f = this.random() * 2 - 1;
      const q = side === 0 ? { x: -17.5, z: f * 12.5 } : side === 1 ? { x: 17.5, z: f * 12.5 } : side === 2 ? { x: f * 16, z: -13.5 } : { x: f * 16, z: 13.5 };
      if (this.targetPlayers().every(p=>distance(q,p) > (this.network ? 6 : 11)) && (!this.capture || distance(q, this.capture) > B.capture.radius + radius) && [...this.portals, ...this.enemies].every(e => distance(e, q) > 2.7) && this.walkable(q.x, q.z, radius)) { p = q; break; }
    }
    if (!p) return false;
    this.portals.push({ ...p, id: this.nextId++, remaining: C.waves.warning, kind });
    if(this.expedition?.operation&&(kind==='saw'||kind==='drill'||kind==='barrier'||kind==='factory'||kind==='hail'&&(this.wave===10||this.wave===25)))
      this.emit('scenery',p,undefined,kind,{weapon:'entry'});
    if (!forced) { this.remainingToSpawn = Math.max(0, this.remainingToSpawn - 1); this.spawnIndex++; } return true;
  }
  addHazard(e: Enemy, p: Point, radius: number, delay: number, damage: number, kind: Hazard['kind']|'ring' = 'circle', angle = 0, length = 0, blockedByCover = false) {
    if (this.hazards.length+reservedZones(this.expedition?.operation,e.id,this.hazards)>=B.hazards) return;
    const wave=kind==='ring'?(e.shade?.type==='bell'?'bell':'mourner'):undefined;
    const sniper=e.kind==='sniper'&&kind==='line'&&blockedByCover;
    this.hazards.push({ x:p.x,z:p.z, id:this.nextId++, source:e.id, kind:kind==='ring'?'circle':kind,
      radius,delay,damage,angle,length,hit:false,blockedByCover,
      ...(wave?{ring:true,life:SOUND_WAVE[wave]/SOUND_WAVE.speed}:sniper?{sniper:true,life:SNIPER.duration}:{life:.24}) });
    const area=kind==='circle'&&this.expedition?.eclipse;
    this.emit('warning',p,undefined,'enemy',{source:e.id,weapon:wave??(area?'circle':e.kind)});
    return this.hazards.at(-1);
  }
  launchArtillery(source:number,from:ArtilleryOrigin,at:Point,strike:ArtilleryStrike) {
    if(this.hazards.length+reservedZones(this.expedition?.operation,source,this.hazards)>=B.hazards)return;
    const {style,radius,duration,damage,line,blockedByCover=false,linger=.3}=strike;
    this.hazards.push({x:at.x,z:at.z,id:this.nextId++,source,kind:line?'line':'circle',angle:line?.angle??0,length:line?.length??0,
      radius,delay:duration,damage,life:linger,hit:false,blockedByCover,artillery:{from:{x:from.x,z:from.z,y:from.y},duration,style}});
    this.emit('launch',from,undefined,'enemy',{y:from.y,artillery:style,source});
    return this.hazards.at(-1);
  }
  // Split pursuers between the two shoulders of the moving convoy. The final
  // approach switches back to the driver, including in narrow corridors.
  flank(e:Enemy,t:Tank){
    const side=e.id%2?1:-1;
    const a=t.bodyAngle+side*.96;
    const p={x:t.x+Math.sin(a)*5.5,z:t.z+Math.cos(a)*5.5};
    return this.walkable(p.x,p.z,C.enemy[e.kind].radius+.06)?p:t;
  }
  steer(e: Enemy, goal: Point, dt: number, speed: number = C.enemy[e.kind].speed) {
    if(e.knockback)return;
    if(e.elite==='swift')speed*=1.5;
    const r=radiusOf(e.kind,!!this.expedition?.operation,this.wave), len = distance(e, goal);
    if (len < 0.25) return;
    if (this.canDrive(e, goal, r + 0.05)) this.move(e, (goal.x - e.x) / len * Math.min(len, speed * dt), (goal.z - e.z) / len * Math.min(len, speed * dt), r);
    else {
      if(e.pathTimer<=0){
        // The drill's usual 2.50 m margin lies exactly on a closed grid edge
        // at the north pillar. Retain 4 cm clearance over the full hull.
        const padding=this.expedition?.operation?.mine&&e.kind==='drill' ? .04 : .05;
        e.path=this.findPath(e,goal,r+padding);
        e.pathTimer=.7+(e.id%3)*.08;
      }
      this.follow(e,e.path,speed,r,dt);
    }
  }
  protected priorityTarget(_e:Enemy):Tank|undefined{return;}
  protected concealed(_t:Tank){return false;}
  updateEnemy(e: Enemy, dt: number, directive?: EnemyDirective) {
    const pushed=advanceKnockback(e,dt,C.enemy[e.kind].radius,(x,z,r)=>this.walkable(x,z,r));
    const op=this.expedition?.operation;
    const available=this.targetPlayers().filter(p=>p.hp>0);
    const regular=ENEMY_META[e.kind].tier==='regular';
    const mode=regular&&!directive&&this.expedition&&!this.expedition.eclipse&&this.wave>=16?
      formation(available):undefined;
    const locked=e.state==='windup'||e.state==='execute'||e.burst>0;
    let target=directive?.target;
    if(e.decoyPoint)delete e.decoyPoint;
    if(!directive){
      if(locked)target=available.find(p=>p.id===e.targetId);
      else target=this.priorityTarget(e);
      if(!target&&!locked&&regular&&e.state==='move'&&!(mode==='watch'&&e.kind==='light'&&e.id%2===0)){
        target=decoy(this,e);
        if(target)e.decoyPoint={x:target.x,z:target.z};
      }
      if(!target){
        const visible=available.filter(p=>!this.concealed(p));
        target=op?.arsenal&&dockTank(e.kind)?dockTarget(this,op,e,e.kind,visible):
          visible.sort((a,b)=>priority(e,a,visible,mode)-priority(e,b,visible,mode))[0];
      }
    }
    if(op?.foundry&&steelTank(e.kind))return steelUnit(this,e,e.kind,target,op,dt);
    if((op?.arsenal||op?.foundry)&&dockTank(e.kind))return runDockTank(this,e,e.kind,op,target,dt);
    if (!target && !directive) return;
    const cfg = C.enemy[e.kind], tier = ENEMY_META[e.kind].tier, scaling = bossScale(this.wave);
    const damage = cfg.damage * (tier === 'regular' ? 1 : scaling.damage);
    const interval = cfg.cooldown * (tier === 'regular' ? (op?.siege?1:1/this.scale()) : scaling.interval);
    const range = directive?.attackRange ?? cfg.range;
    e.cooldown -= dt; e.pathTimer -= dt; e.recoil = Math.max(0, e.recoil - dt * 7); e.shotDelay -= dt;
    if (tier === 'boss' && e.kind!=='citadel' && !e.enraged && e.hp <= e.maxHp / 2) { e.enraged = true; this.emit('phase', e, `${ENEMY_META[e.kind].name}: ВТОРАЯ ФАЗА`, 'enemy', { tier, weapon: e.kind }); }
    if (e.state === 'windup') {
      e.stateTime -= dt;
      if (e.stateTime > 0) return;
      e.state = 'execute'; e.stateTime = e.kind === 'drill' ? 0.65 : 0.5; e.attackHit = false; e.hitPlayers=[];
      if(e.kind==='citadel'){citadelVolley(this,e,damage);return;}
      if (e.kind === 'saw' || e.kind === 'drill') { this.emit('dash', e, undefined, 'enemy'); return; }
      if (e.kind === 'squall' || e.kind === 'barrier') for (const a of e.kind === 'squall' ? [-0.32, 0, 0.32] : [-0.14, 0.14]) this.shoot(e, 'enemy', damage, false, e.kind, e.angle + a);
      if (e.kind === 'factory') {
        for (let i = 0; i < (e.enraged ? 16 : 10); i++) this.shoot(e, 'enemy', damage, false, e.kind, i * Math.PI * 2 / (e.enraged ? 16 : 10));
        for (let i = 0; i < (e.enraged ? 3 : 2); i++) this.queueEnemy(i % 2 ? 'flanker' : 'light');
      }
      e.state = 'recover'; e.stateTime = 0.8; return;
    }
    if (e.state === 'execute') {
      e.stateTime -= dt;
      if(pushed){e.state='recover';e.stateTime=1.2;return;}
      if(e.kind==='drill')breakLightCover(this,{x:e.x+Math.sin(e.angle),z:e.z+Math.cos(e.angle)},cfg.radius+.42);
      const before = { x: e.x, z: e.z }, steps=Math.max(1,Math.ceil(18*dt/.15));
      for(let i=0;i<steps;i++){
        this.move(e,Math.sin(e.angle)*18*dt/steps,Math.cos(e.angle)*18*dt/steps,cfg.radius);
        const contacts=[...available,...this.enemies.filter(q=>q.id!==e.id),...(!this.network?[this.lev]:[])];
        for(const p of contacts){
          const radius=p===this.lev&&!this.network? .52:'kind' in p?C.enemy[(p as Enemy).kind].radius:C.player.radius;
          if(p.hp<=0||distance(e,p)>=cfg.radius+radius+.15||!this.lineOfSight(e,p,.05))continue;
          if(available.some(t=>t.id===p.id)&&!e.hitPlayers?.includes(p.id)){
            const hp=p.hp;
            this.damageTank(p,damage,e.id,e.kind,{x:e.x-p.x,z:e.z-p.z});
            e.attackHit ||= p.hp<hp;
            (e.hitPlayers??=[]).push(p.id);
          }
          this.pushTank(e,p,{x:Math.sin(e.angle),z:Math.cos(e.angle)},e.kind);
        }
      }
      if (e.stateTime <= 0 || distance(before, e) < 0.005) {
        if (e.kind === 'drill') this.addHazard(e, e, 3.2, 0.85, damage * 0.6);
        e.state = 'recover'; e.stateTime = e.kind==='drill'&&!e.attackHit ? DRILL_OPENING : 1.2;
        if (e.kind === 'drill' && e.enraged && e.attack % 2 === 1) e.cooldown = 0;
      } return;
    }
    if (e.state === 'recover') { e.stateTime -= dt; if (e.stateTime <= 0) e.state = 'move'; else return; }
    if (directive) {
      e.targetId = target?.id;
      if (!target) {
        const {x,z} = directive.waypoint;
        e.angle = Math.atan2(x - e.x, z - e.z);
        this.steer(e, directive.waypoint, dt, directive.speed);
        return;
      }
    }
    if (!target) return;
    const d = distance(e, target), sight = this.lineOfSight(e, target);
    e.angle = Math.atan2(target.x - e.x, target.z - e.z);
    const goal = directive?.waypoint ?? (this.capture && e.id % 3 === 0 ? this.capture : target);
    const approach = directive?.approach ?? (directive ? cfg.radius + C.player.radius + .55 : range - 1);
    if (e.kind === 'medic') {
      // Only a medic fresh off these conveyors can weld the boiler. Its
      // first three actions share the normal attack timer with the welder.
      if(op?.boiler&&e.attack<3&&op.production!.built.includes(e.id)){
        const boss=this.enemies.find(q=>q.kind==='factory'&&q.hp<q.maxHp);
        if(boss&&distance(boss,e)<6.5&&this.lineOfSight(e,boss)){
          e.angle=Math.atan2(boss.x-e.x,boss.z-e.z);
          if(e.cooldown<=0){
            boss.hp=Math.min(boss.maxHp,boss.hp+24);
            e.cooldown=2;e.shotDelay=.4;e.attack++;
            this.emit('heal',boss,undefined,'enemy',{source:e.id,target:boss.id});
          }
          return;
        }
      }
      const ally = this.enemies.filter(q => q.id !== e.id && ENEMY_META[q.kind].tier === 'regular' && q.hp < q.maxHp).sort((a, b) => distance(e, a) - distance(e, b))[0];
      if (ally) { this.steer(e, ally, dt); if (distance(e, ally) < 5 && this.lineOfSight(e, ally) && e.cooldown <= 0) { ally.hp = Math.min(ally.maxHp, ally.hp + 15); e.cooldown = interval; this.emit('heal', ally, undefined, 'enemy', { source: e.id, target: ally.id }); } return; }
    }
    const veteran=this.expedition&&!this.expedition.eclipse&&this.wave>=20;
    const threat=veteran&&tier==='regular'&&(e.chilled??0)<=this.elapsed&&e.kind!=='medic'&&available.find(t=>{
      const f=t.kit?.field;
      return t.role==='artillery'&&f&&f.until>this.elapsed&&distance(e,f)<f.r&&this.wave>=35&&e.id%2===0;
    })?.kit?.field;
    if(threat){
      const dx=e.x-threat.x,dz=e.z-threat.z;
      this.steer(e,{x:e.x+(dx||1)*2,z:e.z+dz*2},dt);
    }else if(mode==='scatter'&&e.kind==='shooter'&&sight&&d<13&&goal===target){
      const offset=e.id%2?1:-1;
      this.steer(e,{x:target.x+Math.sin(e.angle+offset*.72)*-8,z:target.z+Math.cos(e.angle+offset*.72)*-8},dt);
    }else if(mode==='rush'&&target.role==='artillery'&&goal===target&&e.kind==='light'){
      if(d>3.5)this.steer(e,target,dt);
    }else if(this.expedition&&this.wave>=6&&goal===target&&d>9&&(e.kind==='flanker'||e.kind==='light'&&e.id%3!==0||veteran&&e.kind==='shooter'&&e.id%2===1)){
      this.steer(e,this.flank(e,target),dt);
    }else if ((e.kind === 'flanker' || e.kind === 'squall') && sight && d < 15) {
      const a = Math.atan2(e.x - goal.x, e.z - goal.z) + (e.id % 2 ? 0.55 : -0.55);
      this.steer(e, { x: goal.x + Math.sin(a) * 7, z: goal.z + Math.cos(a) * 7 }, dt);
    } else if (goal !== target || !sight || d > approach) this.steer(e, goal, dt, directive?.speed);
    else if (['shooter', 'sniper', 'mortar', 'medic'].includes(e.kind) && d < 5) this.steer(e, { x: e.x + Math.sin(e.angle + Math.PI) * 2, z: e.z + Math.cos(e.angle + Math.PI) * 2 }, dt);
    if (e.burst > 0 && e.shotDelay <= 0) { if (sight) this.shoot(e, 'enemy', damage, false, e.kind); e.burst--; e.shotDelay = 0.18; }
    if (e.cooldown > 0 || d > range + 1 || (!sight && !['mortar', 'hail', 'citadel'].includes(e.kind))) return;
    e.cooldown = interval; e.target = { x: target.x, z: target.z }; e.attack++; e.targetId=target.id;
    if (['light', 'shooter', 'flanker', 'medic'].includes(e.kind)) { this.shoot(e, 'enemy', damage, false, e.kind); if (e.kind === 'shooter') { e.burst = op?.siege?1:veteran&&this.wave>=45?3:2; e.shotDelay = 0.18; } return; }
    e.state = 'windup'; e.stateTime = e.kind==='sniper'?SNIPER.charge:.9;
    if(this.expedition&&tier!=='regular')windup(this,e,damage);
    if(e.kind==='citadel')return;
    if (e.kind === 'sniper') this.addHazard(e,e,SNIPER.radius,e.stateTime,damage,'line',e.angle,SNIPER.length,true);
    else if (e.kind === 'mortar') this.launchArtillery(e.id,mortarMuzzle(e),e.target,{style:'shell',radius:1.8,duration:1.2,damage});
    else if (e.kind === 'saw' || e.kind === 'drill') this.addHazard(e, e, cfg.radius, 0.9, 0, 'line', e.angle, e.kind === 'drill' ? 12 : 9);
    else if (e.kind === 'hail') {
      const salvos = e.enraged ? 2 : 1;
      for (let salvo = 0; salvo < salvos; salvo++) {
        for(let i=-1;i<=1;i++) {
          const scale=enemyModelScale(e.kind),s=Math.sin(e.angle),c=Math.cos(e.angle),side=(i<=0?-.65:.65)*scale;
          const from={x:e.x+s*.76*scale+c*side,z:e.z+c*.76*scale-s*side,y:GUN.rootY+(GUN.turretY+.55)*scale};
          if(e.attack%2)this.launchArtillery(e.id,from,{x:e.target.x+i*3.4,z:e.target.z+salvo*2},{style:'rocket',radius:1.8,duration:1.1+salvo*.45,damage});
          else {
            const {halfWidth:w,halfDepth:h}=this.arenaBounds;
            this.launchArtillery(e.id,from,{x:Math.max(3-w,Math.min(w-3,e.target.x+i*4)),z:1-h},
              {style:'rocket',radius:.75,duration:1.2+salvo*.5,damage,line:{angle:0,length:2*h-2}});
          }
        }
      }
    } else this.emit('warning', e, undefined, 'enemy', { weapon: e.kind });
  }
  protected blockFlight(_h:Hazard,_dt:number){return false;}
  updateHazards(dt: number) {
    for (const h of this.hazards) {
      if (this.phase !== 'playing') break;
      if(h.artillery&&h.delay>0&&this.blockFlight(h,dt)){
        const siege=this.expedition?.operation?.siege;
        if(siege)siege.locks=siege.locks.filter(q=>q.id!==h.id);
        h.delay=h.life=0;continue;
      }
      h.delay -= dt;
      if(this.expedition?.operation&&h.artillery&&Math.abs(h.delay)<1e-9)h.delay=0;
      if (h.delay > 0) continue;
      h.life -= dt;
      if(h.ring)h.radius+=SOUND_WAVE.speed*dt;
      const impact=!h.hit;
      const op=this.expedition?.operation;
      const storm=op?.hurricane&&h.artillery?.style==='rocket';
      if(storm&&impact&&!hurricaneImpact(this,op!,h)){
        h.hit=true;h.life=0;continue;
      }
      if(impact){
        if(h.pole&&op?.pole)poleImpact(this,op,h);
        if(h.artillery){
          const impacts=artilleryImpacts(h);
          const center={x:(impacts[0].x+impacts.at(-1)!.x)/2,z:(impacts[0].z+impacts.at(-1)!.z)/2};
          this.emit('explode',center,undefined,'hazard',{tier:'regular',weapon:h.kind,source:h.source,artillery:h.artillery.style,blastRadius:h.radius,impacts});
        }else if(this.expedition?.eclipse&&h.kind==='circle'){
          this.emit('explode',h,undefined,'hazard',{tier:'regular',source:h.source,weapon:h.ring?'ring':'circle'});
        }else if(isSniperLine(h)){
          this.emit('explode',h,undefined,'hazard',{tier:'regular',source:h.source,weapon:'sniper'});
        }else this.emit('explode',h,undefined,'hazard',{tier:'regular',weapon:h.kind});
        h.hit=true;
      }
      if(h.pole||h.artillery&&!impact)continue;
      for(const p of this.targetPlayers()) {
        const dx=p.x-h.x,dz=p.z-h.z,along=dx*Math.sin(h.angle)+dz*Math.cos(h.angle),side=Math.abs(dx*Math.cos(h.angle)-dz*Math.sin(h.angle));
        const margin=h.artillery?0:C.player.radius;
        const inside=h.ring?Math.abs(distance(h,p)-h.radius)<=SOUND_WAVE.halfWidth+margin:h.kind==='circle'?distance(h,p)<=h.radius+margin:along>=0&&along<=h.length&&side<=h.radius+margin;
        if(inside&&h.artillery?.intercepted){
          const count=flightCount(h),index=Math.min(count-1,Math.floor(along/h.length*count));
          if(h.artillery.intercepted&(1<<index))continue;
        }
        if(p.hp>0 && inside && h.damage>0 && !h.hitPlayers?.includes(p.id) && (!h.blockedByCover||this.lineOfSight(h,p))) {
          if((storm||op?.thunder&&h.artillery?.style==='rocket')&&!acceptBlast(op!,p.id))continue;
          if(op?.siege&&h.source===op.siege.source){
            // All circles from a single missile volley share a damage cap.
            for(const other of this.hazards)if(other!==h&&other.source===h.source)
              (other.hitPlayers??=[]).push(p.id);
          }
          this.damageTank(p,h.damage,h.source,h.echo??h.kind,h.kind==='line'&&!h.artillery?{x:-Math.sin(h.angle),z:-Math.cos(h.angle)}:undefined);(h.hitPlayers??=[]).push(p.id); }
      }
    }
    this.hazards = this.hazards.filter(h => h.delay > 0 || h.life > 0);
  }
  killEnemy(e: Enemy, owner: 'roma' | 'lev' = 'roma', source?: number) {
    if (this.phase !== 'playing' || !this.enemies.includes(e)) return;
    const tier = ENEMY_META[e.kind].tier;
    this.enemies = this.enemies.filter(q => q.id !== e.id);
    if(e.rebuilt){
      this.emit('explode',e,undefined,owner,{tier,target:e.id,weapon:e.kind});
      return;
    }
    this.score += tier === 'boss' ? 1500 : tier === 'mini' ? 500 : 100;
    this.kills++; this.streak++;
    const reward = this.expedition?.eclipse ? C.power.eclipse : C.power;
    this.addCharge(reward.kill + (hasModule(this.player,'capacitor') ? reward.capacitor : 0));
    this.emit('explode', e, undefined, owner, { tier, target: e.id, weapon: e.kind });
    const threshold = ({ 7: 'steel', 15: 'unstoppable', 30: 'master', 67: 'legend' } as Record<number, Callout>)[this.streak]; if (threshold) this.announce(threshold);
    if (this.powerTime > 0 && ++this.powerKills === 6) this.announce('six');
    if(this.expedition?.eclipse)return;
    const op=this.expedition?.operation;
    if(op?.foundry&&tier==='regular')salvage(this,op,e);
    if(op&&tier!=='regular'){
      if(e.kind==='factory')closeFactory(this,op);
      if(op.foundry||op.boiler){
        if(op.foundry)clearMillWalls(this);
        this.spawnIndex+=this.remainingToSpawn;this.remainingToSpawn=0;
      }
      if(op.mine)clearWalls(this,op);
      cancelAttack(op);
      const {reward,boss}=mission(this.wave);
      if(!op.issued&&boss===e.kind){
        if(e.kind==='factory'||this.wave===60&&e.kind==='drill'||(op.thunder||op.hurricane||op.pole)&&e.kind==='hail'){
          if(op.hurricane){op.hurricane.burns=[];op.hurricane.guided=[];op.hurricane.stunUntil=0;delete op.hurricane.motion;}
          op.wreck={id:e.id,x:e.x,z:e.z,angle:e.bodyAngle,start:op.tick};
        }else if(tier==='boss')this.announce('boss');
        if(reward.source==='boss'&&reward.family)this.dropBossLoot(e,reward.family);
        if(reward.mini)this.scatterRepair(e,this.lootParticipants().length,{reward:'mini'});
        op.issued=true;
      }
      return;
    }
    if (tier === 'boss') { this.announce('boss'); if (e.kind!=='citadel'&&!isRaceBossKind(e.kind)) this.dropBossLoot(e, e.kind as BigBoss); }
    if (tier === 'mini') this.scatterRepair(e,this.lootParticipants().length,{reward:'mini'});
    if (tier === 'regular' && ++this.regularKills % 4 === 0)
      this.launchPickup(e, (['heal', 'charge', 'rapid'] as const)[this.dropIndex++ % 3]);
  }
  landingSpot(from:Point, radius:number, angle:number, occupied:Point[]=[]):Point {
    // Sweep the entire route as well as the footprint. The dead body/crate has
    // already been removed, so its origin is free and no arc cuts through cover.
    for(const separation of [2.7])for(let ring=0;ring<48;ring++)for(let i=0;i<64;i++){
      const a=angle+i*Math.PI*2/64, r=radius+ring*.45;
      const p={x:from.x+Math.sin(a)*r,z:from.z+Math.cos(a)*r};
      if(this.walkable(p.x,p.z,.8)&&this.lineOfSight(from,p,.55)&&occupied.every(q=>distance(q,p)>=separation))return p;
    }
    return {...from};
  }
  launchPickup(from:Point,kind:Pickup['kind'],options:{module?:ModuleId;batchId?:number;delay?:number;spot?:Point;life?:number;deliveryId?:number;reward?:Pickup['reward']}={}) {
    if(this.pickups.length>=B.pickupLimit){let index=this.pickups.findIndex(p=>p.kind!=='module'&&!p.reward&&!p.batchId);if(index<0)index=this.pickups.findIndex(p=>p.kind==='heal');if(index<0)return;this.pickups.splice(index,1);}
    const spot=options.spot??this.landingSpot(from,1+this.random(),this.random()*Math.PI*2);
    this.pickups.push({...spot,id:this.nextId++,kind,module:options.module,batchId:options.batchId,deliveryId:options.deliveryId,reward:options.reward,
      life:options.life??B.pickups.life,flight:{from:{x:from.x,z:from.z},remaining:.65,delay:options.delay??0}});
  }
  dropBossLoot(from:Point,boss:BigBoss) {
    this.pickups=this.pickups.filter(p=>!p.batchId);this.deliveries=this.deliveries.filter(d=>d.source!=='boss');
    const players=this.lootParticipants(), n=players.length, id=this.nextId++;
    this.lootBatch={id,eligible:players.map(p=>p.id),claimed:[]};
    const modules=chooseModules(boss,players,()=>this.random()), occupied:Point[]=[];
    const start=this.random()*Math.PI*2;
    // Reserve the outer choices first, leaving a separate inner ring for repairs.
    const spots=modules.map((_,i)=>{const p=this.landingSpot(from,4,start+i*Math.PI*2/Math.max(1,modules.length),occupied);occupied.push(p);return p;});
    // Reserve the same loot for the same crew on the lethal tick, even
    // when the rig is still visible and the host is about to change.
    const op=this.expedition?.operation;
    const wait=op&&wreckActive(op)?wreckTiming(op).clear:0;
    modules.forEach((module,i)=>this.launchPickup(from,'module',{module,batchId:id,spot:spots[i],delay:wait+i*.04,life:1e9}));
    this.scheduleDelivery('boss',2*n+1-modules.length,5+wait,id);
  }
  scatterRepair(from:Point,count:number,options:{batchId?:number;deliveryId?:number;reward?:Pickup['reward']}={}) {
    const occupied:Point[]=this.pickups.filter(p=>p.kind==='module').map(p=>({x:p.x,z:p.z}));
    const start=this.random()*Math.PI*2;
    for(let i=0;i<count;i++){const spot=this.landingSpot(from,1.5,start+i*Math.PI*2/count,occupied);occupied.push(spot);this.launchPickup(from,'heal',{...options,spot,delay:i*.04,life:30});}
  }
  scheduleDelivery(source:Delivery['source'],count:number,delay=0,batchId?:number) {
    let spot:Point={x:0,z:0};
    if(!this.walkable(0,0,.8)){
      const {halfWidth:w,halfDepth:h}=this.arenaBounds;
      const free:Point[]=[];for(let z=2-h;z<=h-2;z+=.5)for(let x=2-w;x<=w-2;x+=.5)if(this.walkable(x,z,.8))free.push({x,z});
      free.sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z));if(!free.length)return;spot=free[0];
    }
    const startAt=Math.max(this.elapsed+delay,...this.deliveries.filter(d=>!d.landed).map(d=>d.startAt+3.01));
    const delivery:Delivery={...spot,id:this.nextId++,source,count,startAt,batchId,landed:false};this.deliveries.push(delivery);
    if(source==='boss'&&wreckActive(this.expedition?.operation))return;
    this.emit('supply',spot,source==='boss'?'Ремонт с воздуха через 5 с':'Экстренная помощь в пути');
  }
  checkEmergency() {
    if(this.phase!=='playing'||this.breakTime>0||this.elapsed<this.emergencyReadyAt)return;
    if(this.deliveries.some(d=>d.source==='boss'||!d.landed))return;
    if(this.targetPlayers().some(t=>t.hp>0&&t.hp/t.maxHp<=.2)){
      this.emergencyReadyAt=this.elapsed+90;this.scheduleDelivery('emergency',this.lootParticipants().length);
    }
  }
  advanceSupport(dt:number) {
    for(const d of this.deliveries)if(d.source!=='intercept'&&!d.landed&&this.elapsed>=d.startAt+3){
      d.landed=true;this.scatterRepair(d,d.count,{deliveryId:d.id,batchId:d.batchId,reward:d.source});this.emit('supplyLand',d);
    }
    this.deliveries=this.deliveries.filter(d=>!d.landed||this.pickups.some(p=>p.deliveryId===d.id));
    const zone=this.repairZone;if(!zone)return;
    const active=Math.max(0,Math.min(dt,zone.until-(this.elapsed-dt)));
    for(const t of this.targetPlayers()){
      const id=t.id,used=zone.healed[id]??0;
      if(t.hp>0&&distance(t,zone)<=B.capture.radius){
        const amount=Math.max(0,Math.min(2*active,20-used,t.maxHp-t.hp));t.hp+=amount;zone.healed[id]=used+amount;zone.pending[id]=(zone.pending[id]??0)+amount;
      }
      if((zone.pending[id]??0)>0&&(this.elapsed>=(zone.noticeAt[id]??zone.until-9)||this.elapsed>=zone.until)){
        this.emit('zoneRepair',t,`+${Math.round(zone.pending[id]*10)/10} К БРОНЕ`,'roma',{actorId:id,target:id,amount:zone.pending[id]});zone.pending[id]=0;zone.noticeAt[id]=this.elapsed+1;
      }
    }
    if(this.elapsed>=zone.until)this.repairZone=null;
  }
  advanceBreak(dt:number) {
    this.breakTime=Math.max(0,this.breakTime-dt);
    if(!this.expedition?.eclipse&&this.wave>0){
      const next=nextBoss(this.wave);
      if(!this.bossWarned&&next&&this.breakTime<=5){
        this.bossWarned=true;
        this.emit('line',this.lev,'На подходе '+ENEMY_META[next].name+'!');
      }
    }
    if(this.breakTime<=1e-8)this.beginWave();
  }
  stopSupport(){this.deliveries=[];this.repairZone=null;for(const t of this.lootParticipants())t.adrenaline=false;}
  moduleBlock(p:Pickup,t:Tank):string {
    if(!p.module)return '';
    if(t.recruit&&p.module==='capacitor')return 'Для танка с 67';
    if(hasModule(t,p.module))return 'Уже установлен';
    if(this.lootBatch?.claimed.includes(t.id))return 'Модуль с этого босса получен';
    if(!this.lootBatch?.eligible.includes(t.id)||p.batchId!==this.lootBatch.id)return 'Со следующего босса';
    return '';
  }
  refreshLootRights() {
    const batch=this.lootBatch;if(!batch)return;
    const eligible=this.lootParticipants().filter(t=>batch.eligible.includes(t.id)&&!batch.claimed.includes(t.id));
    for(const p of this.pickups)if(p.kind==='module'&&p.module&&!eligible.some(t=>!hasModule(t,p.module!)&&!(t.recruit&&p.module==='capacitor'))){p.kind='heal';delete p.module;p.life=30;}
  }
  advanceLoot(dt:number) {
    this.refreshLootRights();
    for(const p of this.pickups){
      let rest=dt;
      if(p.flight){
        const delay=Math.min(rest,Math.max(0,p.flight.delay));p.flight.delay-=delay;rest-=delay;
        const flight=Math.min(rest,p.flight.remaining);p.flight.remaining-=flight;rest-=flight;
        if(p.flight.remaining<=1e-8){p.landedAt=this.elapsed-rest;delete p.flight;this.emit('landing',p);}
      }
      // A three-step vote outlasts the boss repair drop. Travel clears it with the old map.
      if(!p.flight&&p.kind!=='module'&&!(p.batchId&&this.expedition&&this.breakTime>0&&arrivalAt(this.wave+1)))p.life-=rest;
    }
    this.pickups=this.pickups.filter(p=>p.life>0);
  }

  updateCapture(dt: number) {
    const c = this.capture; if (!c || c.status === 'complete') return;
    const old = c.status, contested = this.enemies.some(e => distance(e, c) < B.capture.radius + C.enemy[e.kind].radius);
    if (contested) c.status = 'contested'; else if (distance(this.player, c) > B.capture.radius) c.status = 'away';
    else if (c.progress < B.capture.capture) { c.status = 'capture'; c.progress = Math.min(B.capture.capture, c.progress + dt); }
    else { c.status = 'hold'; c.hold = Math.min(c.duration - B.capture.capture, c.hold + dt); }
    if (old !== c.status) this.emit('capture', c, c.status);
    if (c.progress + c.hold >= c.duration) { c.status = 'complete'; this.score += 500; if (this.wave === 2) this.addCharge(B.capture.firstChargeBonus); this.announce('point'); this.emit('capture', c, 'complete'); this.repairZone={x:c.x,z:c.z,until:this.elapsed+10,healed:{},pending:{},noticeAt:{}}; this.finishWave(); }
  }
  update(dt: number, input: Input) {
    if (this.phase === 'dying') { this.deathTime -= dt; if (this.deathTime <= 0) { this.phase = 'over'; this.emit('over'); } return; }
    if (this.phase === 'intro') {
      const old = this.introTime; this.introTime += dt; const p = Math.min(1, Math.max(0, (this.introTime - 1.6) / 3));
      this.player.z = 11.2 - p * 4.2; this.lev.z = 13 - Math.max(0, Math.min(1, (this.introTime - 2.4) / 3)) * 4;
      if (old < 2.6 && this.introTime >= 2.6) this.emit('line', this.lev, C.lines.hello);
      if (this.introTime >= 6.5) this.skipIntro(); return;
    }
    if (this.phase !== 'playing') return;
    this.elapsed += dt;this.updateHoliday([this.player]);this.advanceSupport(dt);
    this.updateControlled(dt,input);
    this.updateLev(dt);
    this.updatePickups(dt);
    if (this.breakTime > 0) { this.updateBullets(dt); this.advanceBreak(dt); return; }
    for (const e of this.enemies) { this.updateEnemy(e, dt); if (this.phase !== 'playing') return; }
    for (const e of this.enemies) for (const q of this.enemies) if (q.id < e.id) { const d = distance(e, q); if (d < C.enemy[e.kind].radius + C.enemy[q.kind].radius) this.move(e, (e.x - q.x || 0.1) / Math.max(d, 0.1) * dt * 2, (e.z - q.z) / Math.max(d, 0.1) * dt * 2, C.enemy[e.kind].radius); }
    this.updateBullets(dt); if (this.phase !== 'playing') return; this.updateHazards(dt); if (this.phase !== 'playing') return;
    this.updateCapture(dt); if (this.breakTime > 0) return;
    for (const p of this.portals) { p.remaining -= dt; if (p.remaining <= 0) this.enemies.push(this.createEnemy(p.kind, p, p.id)); }
    this.portals = this.portals.filter(p => p.remaining > 0); this.spawnTimer -= dt;
    if ((this.capture || this.remainingToSpawn > 0) && this.spawnTimer <= 0) { if (this.queueEnemy()) this.spawnTimer = this.capture ? this.pacing().captureInterval : this.pacing().spawnInterval; else this.spawnTimer = 0.3; }
    if (!this.capture && this.remainingToSpawn === 0 && this.enemies.length === 0 && this.portals.length === 0) this.finishWave();
    this.checkEmergency();
  }
  pushTank(source:Tank,target:Tank,direction:Point,weapon:string,impulse:{speed:number;duration:number}=RAM_PUSH) {
    if(this.expedition?.operation?.fort&&'kind' in target&&target.kind==='citadel')return;
    if(target.hp<=0||(target.knockback?.source===source.id&&target.knockback.remaining>=.12))return;
    const dx=target.x-source.x,dz=target.z-source.z,len=Math.max(.001,Math.hypot(dx,dz));
    const under=weapon==='burrow',bias=under||weapon==='bridge'?0:.55;
    const x=direction.x+dx/len*bias,z=direction.z+dz/len*bias,n=Math.hypot(x,z);
    if(n<.001)return;
    const speed=under?17.5:impulse.speed;
    target.knockback={x:x/n*speed,z:z/n*speed,remaining:impulse.duration,source:source.id};
    this.emit('knockback',target,undefined,undefined,{source:source.id,target:target.id,weapon});
  }
  updateControlled(dt: number,input: Input,predict=false) {
    const tankDrive=input.tankDrive===true;
    if(tankDrive){
      // Rotate the hull even at zero throttle. Resolve signed travel before
      // dash and terrain checks, without modifying the queued input for replay.
      const heading=this.player.bodyAngle-input.x*(2*Math.PI/3)*dt;
      const forwardX=Math.sin(heading),forwardZ=Math.cos(heading);
      if(input.x)this.player.bodyAngle=Math.atan2(forwardX,forwardZ);
      input={...input,x:forwardX*input.z,z:forwardZ*input.z};
    }
    for (const key of ['powerTime', 'healTimer', 'dashTime', 'rapidTime'] as const) this[key] = Math.max(0, this[key] - dt);
    this.dashCooldown=Math.max(0,this.dashCooldown-dt*dashRecovery(this.player,this.elapsed));
    if(input.power){
      // Skip to the normal retraction on both host and client. Only the host emits the wave.
      if(this.canReleaseFortress)this.powerTime=fortressBlast.lead;
      else this.activatePower(predict);
    }
    if (input.dash) this.activateDash(input);
    const stats=tankStats(this.player,!!this.expedition);
    // Shared by host and prediction. PvP jobs never grant expedition equipment.
    const pvpMatch=this.intercept??this.sector??this.race;
    if(pvpMatch){
      const id=this.player.id,role=pvpMatch.roles[id];
      if(this.intercept){
        stats.speed*=cargoSpeed(this.intercept,id);
        if(role==='assault'&&this.intercept.cargo.carrier!==id)stats.cooldown*=.9;
      }else if(this.race){
        if(role==='scout')stats.speed*=1.12;
        if(role==='assault'&&this.enemies.some(e=>e.raceBoss&&e.hp>0&&distance(e,this.player)<30))stats.cooldown*=.9;
      }else if(this.sector){
        if(role==='scout')stats.speed*=1.12;
        if(role==='assault'&&!inSector(this.sector,this.elapsed,this.player))stats.cooldown*=.9;
        if(this.sector.boostUntil[id]>this.elapsed){stats.speed*=1.18;stats.cooldown*=.85;}
      }
      if(role==='engineer'&&(!this.race||nearCart(this.race,this.player))&&this.player.hp>0&&this.elapsed-(this.player.lastDamageAt??0)>=5)
        this.player.hp=Math.min(this.player.maxHp,this.player.hp+3*dt);
    }
    switch(this.districtBonus(this.player)){
      case 0:stats.speed*=1.3;break;
      case 1:stats.cooldown/=1.2;break;
      case 3:stats.damage*=1.25;break;
      case 4:this.player.hp=Math.min(this.player.maxHp,this.player.hp+3*dt);break;
      case 5:this.dashCooldown=Math.max(0,this.dashCooldown-dt);break;
      case 8:if(Math.floor(this.elapsed*2)>Math.floor((this.elapsed-dt)*2))this.addCharge(1);break;
    }
    if(hasModule(this.player,'repair')&&this.player.hp>0&&this.elapsed-(this.player.lastDamageAt??0)>=5)this.player.hp=Math.min(this.player.maxHp,this.player.hp+2*dt);
    if(this.dashTime>0&&hasModule(this.player,'ram')){
      const contacts=[...this.enemies,...this.targetPlayers().filter(t=>t.id!==this.player.id),...(!this.network?[this.lev]:[])];
      for(const target of contacts){
        const enemy='kind' in target?target as Enemy:undefined;
        if(enemy&&(isHidden(enemy)||echoWaiting(enemy)))continue;
        const radius=enemy?C.enemy[enemy.kind].radius:target===this.lev&&!this.network ? 0.52 : C.player.radius;
        const dx=target.x-this.player.x,dz=target.z-this.player.z,len=Math.hypot(dx,dz);
        if(target.hp<=0||len>=C.player.radius+radius+B.dash.speed*dt+.12||(dx*this.dashDirection.x+dz*this.dashDirection.z)/Math.max(.01,len)<=.35||!this.lineOfSight(this.player,target,.05))continue;
        if(enemy&&!(this.player.ramHits??=[]).includes(enemy.id)){
          this.player.ramHits.push(enemy.id);this.hurtEnemy(enemy,40*stats.damageMultiplier,this.player,'roma',this.player.id,'ram',false);
        }
        this.pushTank(this.player,target,this.dashDirection,'ram');
      }
    }
    const jaws=this.player.knockback&&viseJaws(this.expedition?.operation);
    const pushed=advanceKnockback(this.player,dt,C.player.radius,(x,z,r)=>this.walkable(x,z,r)&&
      (!jaws||clearOfJaws(this.player,x,z,r,jaws)));
    const holiday=activeHoliday(this.holiday,this.elapsed);
    const holidayLevel=holidayStrength(holiday,this.elapsed);
    const speedBonus=holiday?.effect==='blizzard'?HOLIDAY.snowSpeed-1:holiday?.effect==='tailwind'?HOLIDAY.driveBoost-1:0;
    const terrain=this.expedition?.eclipse||this.expedition?.operation?.polar||this.expedition?.operation?.mine||this.expedition?.operation?.base||this.breakTime>0?1:terrainSpeed(this.life,this.player);
    const frost=this.expedition?.eclipse&&(this.player.chilled??0)>this.elapsed ? .82 : 1;
    const fortress=this.fortressActive;
    const driveFactor=fortress?1-FORTRESS_SLOW_PERCENT/100:this.player.role==='scout'&&this.powerTime>0?1.45:
      sprinting(this.player,this.elapsed)?ASSAULT.boost:1;
    const overheated=overheatLeft(this.player,this.elapsed)>0;
    const heatFactor=overheated?ASSAULT.hotSpeed:1;
    const drivingSpeed=stats.speed*terrain*beltBoost(this.wave,this.expedition?.operation,this.player,input.z)*frost*(1+speedBonus*holidayLevel)*driveFactor*heatFactor;
    const op=this.expedition?.operation;
    if(op?.vise&&!pushed&&this.dashTime<=0)applyVisePull(this,op,dt);
    const norm = Math.hypot(input.x, input.z), start = { x: this.player.x, z: this.player.z };
    if (!pushed && this.dashTime > 0) {
      this.move(this.player, this.dashDirection.x * B.dash.speed * dt, this.dashDirection.z * B.dash.speed * dt, C.player.radius, !tankDrive);
    }
    else if (!pushed && norm) this.move(this.player, input.x / Math.max(1, norm) * drivingSpeed * dt, input.z / Math.max(1, norm) * drivingSpeed * dt, C.player.radius, !tankDrive);
    this.moved += distance(start, this.player);
    const origin=tankDrive?start:this.player;
    this.player.angle = Math.atan2(input.aim.x - origin.x, input.aim.z - origin.z);
    // Crossing a dome changes the remaining reload for both guns and artillery.
    this.player.cooldown -= dt*(overheated?ASSAULT.hotRate:1)*this.squadReloadRate();
    this.player.recoil = Math.max(0, this.player.recoil - dt * 7);
    const wing=!predict&&this.player.role==='scout'&&this.powerTime>0?this.scoutWing(dt,input.aim):undefined;
    const artillery=(this.player.role??pvpMatch?.roles[this.player.id])==='artillery';
    if(!predict&&artillery&&!this.breakTime)groundFire(this,this.player);
    // The periscope still tracks aim. Leave the core's next shot armed until the hull reopens.
    if (!fortress && (input.fire || input.firePressed) && this.player.cooldown <= 0) {
      if(artillery){
        if(this.breakTime||this.player.cast)return;
        const from=playerMuzzle(this.player);
        this.player.recoil=1;
        this.emit('shot',from,undefined,'roma',{source:this.player.id,y:from.y,artillery:'shell',weapon:'arc',shotId:input.shotId});
        const target=limitTarget(this.player,input.aim);
        const duration=playerFlightTime(this.pvp,distance(this.player,target));
        this.player.cast={from,...target,duration,until:this.elapsed+duration,
          r:primaryRadius(this.player),damage:this.pvp?38:shellDamage(stats.damage,this.soloCrew&&!this.expedition?.eclipse)};
        if(this.player.kit?.storm)this.player.kit.storm.wide=false;
        this.player.cooldown=shellCooldown(stats.cooldown,this.rapidTime>0);
        this.fired++;return;
      }
      const boosted=this.powerTime>0&&fury(this.player);
      const core=this.player.kit?.core,dodge=this.player.kit?.dodge;
      const shots = this.shoot(this.player, 'roma', stats.damage*(core?.shot||dodge?.double?2:1), boosted, 'roma', this.player.angle, input.shotId);
      const fireRate=boosted||this.rapidTime>0 ? 2 : 1+(holiday?.effect==='rapid'?(HOLIDAY.rapidBoost-1)*holidayLevel:0);
      this.player.cooldown=stats.cooldown/(fireRate*this.squadTempo());
      if(shots){
        this.fired++;if(core)core.shot=false;if(dodge)dodge.double=false;
        if(wing)for(const g of wing)if(!g.hidden)
          this.shoot({...this.player,x:g.x,z:g.z,modules:[]},'roma',stats.damage*.2,false,'copy',g.angle);
      }
    }
  }
  updatePickups(dt: number) {
    this.advanceLoot(dt);
    for (const p of this.pickups) {
      if(p.life<=0||p.flight||this.player.hp<=0)continue;
      if (distance(p, this.player) < (p.kind==='module'?B.pickups.radius:tankStats(this.player).pickupRadius)) {
        if(p.kind==='module'){
          if(!p.module||this.moduleBlock(p,this.player))continue;
          (this.player.modules??=[]).push(p.module);this.lootBatch!.claimed.push(this.player.id);
          this.player.maxHp=tankStats(this.player).maxHp;
          if(p.module==='armor')this.player.hp=Math.min(this.player.maxHp,this.player.hp+30);
          if(p.module==='repair')this.player.lastDamageAt=this.elapsed;
          p.life=0;this.emit('upgrade',this.player,`Установлено: ${MODULES[p.module].name}`,'roma',{target:this.player.id,module:p.module,pickupKind:'module'});continue;
        }
        if(p.kind==='charge'&&this.player.recruit)continue;
        if(p.kind==='heal'&&this.player.hp>=this.player.maxHp)continue;
        let amount = 0, text = '';
        if (p.kind === 'heal') { amount = Math.max(0, Math.min(20, this.player.maxHp - this.player.hp)); this.player.hp += amount; text = amount ? `+${Math.round(amount)} К БРОНЕ` : 'БРОНЯ ПОЛНА'; }
        else if (p.kind === 'charge') { const before = this.charge; this.addCharge(15); amount = this.charge - before; text = amount ? `+${amount} К ЗАРЯДУ` : this.powerTime > 0 ? 'SIX SEVEN · ЗАРЯД НЕ КОПИТСЯ' : 'ЗАРЯД ПОЛОН'; }
        else { this.rapidTime = B.pickups.rapidDuration; amount = B.pickups.rapidDuration; text = 'ОГОНЬ ×2 · 6 СЕК'; }
        p.life = 0; this.emit('pickup', this.player, text, 'roma', { pickupKind: p.kind, amount, impacts:[{x:p.x,z:p.z}] });
      }
    }
    this.pickups = this.pickups.filter(p => p.life > 0);
  }
  updateLev(dt: number) {
    this.levPathTimer -= dt; this.lev.cooldown -= dt; this.lev.recoil = Math.max(0, this.lev.recoil - dt * 7);
    const pushed=advanceKnockback(this.lev,dt,.52,(x,z,r)=>this.walkable(x,z,r));
    const followDistance = distance(this.lev, this.player);
    if (!pushed && followDistance > 2.8) {
      if (this.lineOfSight(this.lev, this.player, 0.55)) {
        this.move(this.lev, (this.player.x - this.lev.x) / followDistance * C.lev.speed * dt, (this.player.z - this.lev.z) / followDistance * C.lev.speed * dt, 0.52);
      } else { if (this.levPathTimer <= 0) { this.levPath = this.findPath(this.lev, this.player, 0.6); this.levPathTimer = 0.6; } this.follow(this.lev, this.levPath, C.lev.speed, 0.52, dt); }
    }
    const target = this.enemies.filter(e => distance(e, this.lev) < 12 && this.lineOfSight(this.lev, e)).sort((a, b) => distance(a, this.lev) - distance(b, this.lev))[0];
    if (target) { this.lev.angle = Math.atan2(target.x - this.lev.x, target.z - this.lev.z); if (this.lev.cooldown <= 0) { this.shoot(this.lev, 'lev', C.lev.damage); this.lev.cooldown = C.lev.cooldown; } }
    else this.lev.angle = this.player.angle;
    if (this.player.hp <= C.lev.healThreshold/C.player.hp*this.player.maxHp && this.healTimer === 0 && followDistance < 6) { this.player.hp = Math.min(this.player.maxHp, this.player.hp + C.lev.heal); this.healTimer = C.lev.healCooldown; this.emit('heal', this.player, C.lines.heal); }
  }
  dropCrateBonus(at: Point) {
    if(this.random()>=1/3)return;
    const kind=(['heal','charge','rapid'] as const)[Math.floor(this.random()*3)];
    this.launchPickup(at,kind);
  }
  blocksHit(e:Enemy,from:Point,b?:Bullet) {
    const op=this.expedition?.operation;
    if(op&&e.kind==='barrier'){
      const g=op.ranged;
      return g?.kind==='barrier'&&panelHit(from,b?from:e,g,op.tick,op.vise)!==undefined;
    }
    const dx=e.x-from.x,dz=e.z-from.z,len=Math.hypot(dx,dz);
    const front=b?(b.vx*Math.sin(e.angle)+b.vz*Math.cos(e.angle))/Math.hypot(b.vx,b.vz):(dx*Math.sin(e.angle)+dz*Math.cos(e.angle))/Math.max(.001,len);
    return (e.kind==='barrier'&&e.state!=='recover'&&front<-.45)
      ||!!e.shade&&(isHidden(e)||echoWaiting(e)||e.role==='guardian'&&!!e.shade.power);
  }
  hurtEnemy(e:Enemy,amount:number,from:Point,owner:'roma'|'lev',source:number|undefined,weapon:string|undefined,direct:boolean,b?:Bullet) {
    const op=this.expedition?.operation;
    if(e.excavator?.buried)return false;
    if(op?.arsenal&&e.kind==='factory'){
      if((b||weapon==='breaker')&&strikeArsenal(this,op,e,from,PROJECTILE.radius,source??this.player.id,amount))return false;
      if(op.arsenal.hot>op.tick)amount*=2;
    }
    if(e.kind==='factory'&&op&&(b||weapon==='breaker')&&hitHinge(this,from,PROJECTILE.radius))return false;
    if(op?.boiler&&e.kind==='factory'&&op.boiler.hot>op.tick&&(b||weapon==='breaker'||weapon==='arc')&&
        distance(from,firebox(e))<=1.28+PROJECTILE.radius)amount*=2;
    if(op?.foundry&&e.kind==='factory'){
      const a=op.foundry;
      if(b||weapon==='breaker'||weapon==='arc'){
        const boilerHit=hot(op)&&distance(from,boiler)<=1.2+PROJECTILE.radius;
        const overhead=weapon==='arc'&&this.targetPlayers().some(p=>p.id===source&&p.role==='artillery');
        amount*=boilerHit?2:millImpact(this,op,e,from,amount,overhead);
      }
      if(a.free&&op.tick<a.free+MILL.breakout)amount*=.28;
    }
    if(op?.foundry&&e.kind==='bastion'&&b&&Math.cos(Math.atan2(-b.vx,-b.vz)-e.angle)>.42){
      amount*=.3;b.pierce=false;
      this.emit('shield',from,undefined,'enemy',{target:e.id,weapon:e.kind});
    }
    if(op?.vise&&e.kind==='barrier'){
      const multiplier=hitVise(this,op,e,b??from,amount,!!b||weapon==='breaker');
      if(!multiplier)return false;
      amount*=multiplier;
    }else if(this.blocksHit(e,from,b)){
      if(!isHidden(e)&&!echoWaiting(e))this.emit('shield',e,undefined,'enemy');
      return false;
    }
    if(op?.thunder&&e.kind==='hail')amount*=thunderBonus(op);
    if(op?.pole&&e.kind==='hail')amount*=hitPole(this,op,e,b??from,amount,!!b||weapon==='breaker'||weapon==='arc');
    if(op?.hurricane&&e.kind==='hail'){
      if(overheated(op)||stunned(op))amount*=2;
      else if(b||weapon==='breaker'||weapon==='arc')amount*=hitBattery(this,op,e,b??from,amount);
      else amount*=huntArmor(op);
    }
    const siege=op?.siege&&e.kind==='citadel';
    let siegeHit:GameEvent['siegeHit'];
    if(siege&&op.siege?.omega?.pair){
      amount=pairImpact(this,op,e,from,amount);
      if(!amount)return false;
      siegeHit=op.siege.omega.pair.move==='stun'?'breach':'plate';
    }else if(siege){
      const impact=siegeImpact(this,op,from,amount);
      if(!impact||impact.damage<=0)return false;
      amount=impact.damage;
      siegeHit=impact.siegeHit;
    }else if(op?.fort&&e.kind==='citadel')amount*=protection(op,e,from);
    const previous=!op&&e.kind==='citadel'&&!e.shade?evolution(this.wave,e):0;
    // Only shots into the exposed rear reach the engine.
    const rear=(from.x-e.x)*Math.sin(e.bodyAngle)+(from.z-e.z)*Math.cos(e.bodyAngle)<0;
    const bonus=radiatorOpen(op,e.id,e.kind)?1.75:e.excavator?.vent==='engine'&&this.wave!==5&&!rear?1:vulnerability(e);
    const available=siege?Math.max(0,e.hp-e.maxHp*damageFloor(op)):e.hp;
    const damage=Math.min(available,amount*bonus*this.squadDamage(e,source,direct&&weapon!=='copy',b,weapon==='breaker'?from:undefined));e.hp-=damage;
    if(siege&&op.siege?.omega?.pair)afterPairHit(this,op,e);
    else if(siege&&damage>=available)finishSiege(this,e,op);
    if(e.kind==='factory'&&op?.arsenal)recordAttack(this,source,damage);
    if(e.kind==='squall'&&op?.polar&&direct&&b&&e.hp>0)damageFeed(this,op,e,b,damage);
    if(previous&&e.hp>0&&evolution(this.wave,e)>previous){
      e.enraged=true;
      this.emit('phase',e,'ЦИТАДЕЛЬ · ФАЗА '+evolution(this.wave,e),'enemy',{tier:'boss',weapon:e.kind});
    }
    if(!e.rebuilt){
      if(direct&&b)this.creditHit(b,damage);else this.creditDamage(source,damage);
    }
    // Keep the hull centre for existing listeners and copy the swept contact
    // before a piercing shell advances to the next target.
    this.emit('hit',siege?from:e,undefined,owner,{source,target:e.id,damage,weapon,hpAfter:e.hp,
      ...(direct&&b&&{impacts:[{x:b.x,z:b.z}],y:b.y}),...(siegeHit&&{siegeHit})});
    if(e.hp<=0&&!siege)this.killEnemy(e,owner,source);return true;
  }
  burstBullet(b:Bullet) {
    if(!b.splash||b.owner==='enemy')return;
    this.emit('explode',b,undefined,'splash',{tier:'regular',source:b.source});
    for(const e of [...this.enemies])if(!b.hitIds?.includes(e.id)&&distance(b,e)<=1.5&&this.lineOfSight(b,e))this.hurtEnemy(e,b.splashDamage??12,b,b.owner,b.source,'splash',false);
  }

  private detonateHeavyShell(shell:Bullet,directTarget:number|undefined) {
    this.emit('explode',shell,undefined,'enemy',{
      tier:'regular',source:shell.source,weapon:shell.weapon,y:shell.y,blastRadius:HEAVY_SHELL.blastRadius,
    });
    for(const tank of this.targetPlayers()){
      if(tank.id===directTarget||tank.hp<=0||distance(shell,tank)>HEAVY_SHELL.blastRadius||!this.lineOfSight(shell,tank))continue;
      this.damageTank(tank,shell.damage*HEAVY_SHELL.splashFraction,shell.source,shell.weapon);
    }
  }

  protected blockProjectile(_b:Bullet,_end:Point,_before:number){return false;}
  updateBullets(dt: number) {
    const keep: Bullet[] = [],active=this.bullets,siege=this.expedition?.operation?.siege;
    // Crossing a hull threshold retires the entire previous salvo, including
    // shots already visited in this pass. Never put them back into the world.
    for (const b of active) {
      if (this.phase !== 'playing'||siege&&(siege.done&&!siege.omega?.pair||active!==this.bullets)) break;
      b.life-=dt;
      const rotary=b.owner==='enemy'&&b.weapon==='squall'&&this.expedition?.operation
        ?rotarySpec(this.expedition.operation.variant):undefined;
      // Sweep the falling round through the guardian's curved wall in 3D.
      const elevation=b.owner==='enemy'&&b.weapon==='factory'&&this.expedition?.operation?.boiler?3.42:b.owner==='enemy'&&b.weapon==='factory'&&this.expedition?.operation?.arsenal?(b.barrel===2?4.36:2.68):rotary?rotary.height+rotary.drumRadius:
        b.owner==='enemy'&&b.weapon==='barrier'&&this.expedition?.operation?.vise?viseSpec(this.expedition.operation.variant).height:undefined;
      const outgoing=siege&&b.owner==='enemy'&&(b.source===siege.source||b.weapon==='omega-plasma');
      const high=outgoing&&b.weapon==='citadel-shell';
      const height=high?Math.max(2.9,(b.y??4.58)-8*dt):
        outgoing?1.1+1.97*Math.max(0,1-(BULLET_LIFETIME-b.life)/.17):
        elevation===undefined?undefined:1.1+(elevation+GUN.rootY-1.1)*Math.max(0,1-(BULLET_LIFETIME-b.life)/.22);
      let hit=false, directTarget:number|undefined;
      const heavy=isHeavyShell(b), radius=heavy?HEAVY_SHELL.radius:PROJECTILE.radius;
      const coverRadius=heavy?HEAVY_SHELL.radius:PROJECTILE.coverRadius;
      const end={x:b.x+b.vx*dt,z:b.z+b.vz*dt,y:height};
      const teams=b.owner==='enemy'?undefined:this.intercept?.teams?.sides ?? this.sector?.teams?.sides ?? (this.race?.teams ? this.race.lanes : undefined);
      const side=b.source===undefined?undefined:teams?.[b.source];
      // Sweep the complete segment, choosing the nearest surface, not array order.
      // A piercing shot can continue through one tank; cover and shields always stop it.
      for(let pass=0;pass<2&&!hit;pass++) {
        const from={x:b.x,z:b.z};let time=1,found=false;
        let obstacle:Obstacle|undefined,enemy:Enemy|undefined,player:Tank|undefined;
        for(const o of this.obstacles){
          if(high||outgoing&&o.id>=plinthId)continue;
          const t=coverHitTime(from,end,o,coverRadius);if(t!==undefined&&(!found||t<time)){time=t;found=true;obstacle=o;}
        }
        if(b.owner==='enemy'||this.pvp)for(const p of this.targetPlayers()){
          if(p.hp<=0||p.id===b.source||side!==undefined&&side===teams?.[p.id])continue;
          const t=segmentCircle(from,end,p,C.player.radius+radius);
          if(t!==undefined&&(!found||t<time)){time=t;found=true;player=p;obstacle=undefined;}
        }
        if(b.owner!=='enemy')for(const e of this.enemies){
          if(e.hp<=0||isHidden(e)||b.hitIds?.includes(e.id))continue;const t=enemyHitTime(from,end,e,this.expedition?.operation);
          if(t!==undefined&&(!found||t<time)){time=t;found=true;enemy=e;player=undefined;obstacle=undefined;}
        }
        const op=this.expedition?.operation;
        const work=op&&b.owner!=='enemy'&&(op.base?systemHit(op,from,end,radius):op.mine?mineHit(this.wave,op,from,end,radius):op.works&&workHit(this.wave,op,from,end,radius));
        const machine=work&&(!found||work.time<time)?work:undefined;
        if(machine){time=machine.time;found=true;}
        let seeker=-1;
        const guided=seekersOf(op);
        if(op&&guided&&b.owner!=='enemy')for(const [i,q] of guided.entries()){
          if(!canIntercept(q,op.tick))continue;
          const t=segmentCircle(from,end,q,radius+HURRICANE.seekerRadius);
          if(t!==undefined&&(!found||t<time)){time=t;found=true;seeker=i;}
        }
        if(b.owner==='enemy'&&this.blockProjectile(b,end,found?time:Infinity)){
          clipScenery(this,from,b);
          b.life=0;
          break;
        }
        if(height!==undefined)b.y=found&&b.y!==undefined?b.y+(height-b.y)*time:height;
        b.x=from.x+(end.x-from.x)*time;b.z=from.z+(end.z-from.z)*time;
        clipScenery(this,from,b);
        if(!found)break;
        hit=true;
        if(seeker>=0){
          interceptSeeker(this,seeker,b.source,from);
        }else if(machine){
          if(op?.base)hitSystem(this,machine.index);
          else if(op?.mine)hitMine(this,machine.index,b.source??this.player.id);
          else hitWork(this,machine);
        }else if(obstacle){
          const breaching=rotary&&op?.polar&&this.wave===45;
          const steel=breaching&&polarFreight.some(o=>o.id===obstacle.id);
          if(rotary)this.emit('hit',b,undefined,'enemy',{weapon:b.weapon,y:b.y,surface:steel?'cover':obstacle.kind});
          else if(b.owner==='enemy'&&this.expedition?.eclipse)this.emit('hit',b,undefined,'enemy',{weapon:b.weapon,y:b.y});
          else this.emit('hit',b);
          if(op?.mine&&loose(obstacle.id)&&b.owner!=='enemy')shatter(this,obstacle);
          // A station shelter absorbs 120–144 rounds at 50–60 rounds/s.
          else damageGate(this,obstacle,steel?1:breaching?b.damage*3:b.damage);
          // Keep a splash on the near side of the surface.
          b.x=from.x+(end.x-from.x)*Math.max(0,time-1e-6);b.z=from.z+(end.z-from.z)*Math.max(0,time-1e-6);
        }else if(player){
          directTarget=player.id;
          if(high)b.y=1.1;
          this.damageTank(player,b.damage,b.source,b.weapon,{x:-b.vx,z:-b.vz,contact:{x:b.x,z:b.z},y:b.y});
        }else if(enemy){
          const scale=b.assaultOrigin?assaultShotFactor(distance(b.assaultOrigin,enemy)):1;
          const damaged=this.hurtEnemy(enemy,b.damage*scale,b,b.owner as 'roma'|'lev',b.source,b.weapon,true,b);
          (b.hitIds??=[]).push(enemy.id);
          if(damaged&&b.pierce&&b.hitIds.length===1&&(!siege||enemy.kind!=='citadel')){hit=false;b.damage*=.5;}
        }
      }
      if(hit){
        if(heavy)this.detonateHeavyShell(b,directTarget);
        else this.burstBullet(b);
      }
      if (!hit && b.life > 0 && Math.abs(b.x) < this.arenaBounds.halfWidth + 3 && Math.abs(b.z) < this.arenaBounds.halfDepth + 3) keep.push(b);
    }
    if(!siege||this.bullets===active)this.bullets=keep;
  }
}

export type SimulationCheckpoint = ReturnType<Simulation['exportCheckpoint']>;
