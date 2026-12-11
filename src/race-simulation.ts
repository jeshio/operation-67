import type { Member } from './coop';
import { CONFIG as C, type EnemyKind } from './config';
import { PvpSimulation } from './pvp-simulation';
import { raceCover } from './race-map';
import { RACE, RACE_TEAMS, gateOpen, raceBossPoint, raceCartObstacle, raceCartObstacleId,
  raceMovingCover, raceStop, raceSwitch, railPoint, type RaceCart, type RaceState } from './race';
import { circleBox, type Bullet, type Enemy, type Input, type Point } from './simulation';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const freeLanes = [1, 2, 0, 3];
const waveRosters: readonly (readonly EnemyKind[])[] = [
  ['light','shooter','flanker','light'],
  ['shooter','flanker','mortar','light','medic'],
  ['flanker','shooter','sniper','mortar','medic'],
  ['shooter','flanker','mortar','sniper','shooter','medic'],
];
const bossHpScale = [1, 1.65, 2.25, 2.85];

export class RaceSimulation extends PvpSimulation {
  declare race: RaceState;
  private readonly fixedCover = raceCover();

  constructor(seed: number) {
    super(seed);
    this.race = this.newRace();
    this.rebuildCover();
  }

  protected get respawns() { return this.race.respawnAt; }
  protected get spawnPads() { return freeLanes.map(slot => railPoint(slot, RACE.start - 3)); }
  protected override spawnAngle() { return Math.PI / 2; }

  protected override padsFor(member: Member) {
    const slot = this.race.lanes[member.id];
    if (slot === undefined) return this.spawnPads;
    const cart = this.race.carts[slot];
    const rear = railPoint(slot, Math.max(RACE.start - 4, cart.x - 3));
    const side = railPoint(slot, cart.x - .8);
    return [rear, ...[-2.8,2.8,-3.9,3.9].map(z => ({ x: side.x, z: side.z + z })), railPoint(slot, rear.x - 2)];
  }

  override findPath(from: Point, to: Point, radius = .7) { return super.findPath(from,to,radius,480); }

  private newCart(): RaceCart {
    return { x: RACE.start, active:false, moving:false, blocked:false, waveAt:this.elapsed + 3 + this.random() * 2.4, wave:0 };
  }

  private newRace(): RaceState {
    return {
      teams: false, lanes: {}, carts: RACE.lanes.map(() => this.newCart()), respawnAt: {}, winner: null,
      stops: RACE.stops.map(() => ({ bossId:null, difficulty:1, openAt:null, holder:null, hold:0, priority:null, contested:false, clamp:null })),
    };
  }

  override start(_intro = false, lineup = [...this.members.values()].filter(member => member.present && member.connected).map(member => member.id)) {
    this.elapsed = 0;
    this.race = this.newRace();
    const players = [...lineup];
    this.race.teams = players.length === 4 && this.random() < .5;
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [players[i], players[j]] = [players[j], players[i]];
    }
    players.forEach((id, i) => { this.race.lanes[id] = this.race.teams ? RACE_TEAMS[Math.floor(i / 2)] : freeLanes[i]; });
    for (const member of this.members.values()) if (member.present) this.assignLane(member.id);
    this.updateOccupiedLanes([...this.members.values()].filter(member=>member.present));
    super.start(false);
  }

  override beginWave() { this.rebuildCover(); }

  private rebuildCover() { this.obstacles = [...this.fixedCover,...raceMovingCover(this.race,this.elapsed)]; }

  private updateOccupiedLanes(members: Member[]) {
    const occupied = new Set(members.map(member=>this.race.lanes[member.id]));
    this.race.carts.forEach((cart,slot)=>{cart.active=occupied.has(slot);});
  }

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
    match.carts[slot] = this.newCart();
    this.portals = this.portals.filter(portal=>portal.lane!==slot);
    this.enemies = this.enemies.filter(enemy=>enemy.lane!==slot);
  }

  override addMember(id: number, name: string, skin: number) {
    const existing = this.members.has(id);
    if (this.phase === 'playing') this.assignLane(id);
    const member = super.addMember(id, name, skin);
    if (this.phase === 'playing' && existing && member.tank.hp <= 0) this.respawns[id] ??= this.elapsed + 1;
    return member;
  }

  private bossDifficulty(index: number, present: Member[]) {
    const x = RACE.stops[index].x;
    return Math.max(1,present.filter(member=>{
      const slot=this.race.lanes[member.id];
      return member.connected && slot!==undefined && this.race.carts[slot].x>=x-41 && this.race.carts[slot].x<=x+14
        && member.tank.x>=x-46 && member.tank.x<=x+16;
    }).length);
  }

  private strengthenBoss(boss: Enemy, index: number, difficulty: number) {
    const stop = this.race.stops[index];
    if(difficulty<=stop.difficulty && boss.maxHp>=RACE.stops[index].hp)return;
    const health = boss.hp/boss.maxHp;
    stop.difficulty = Math.max(stop.difficulty,difficulty);
    boss.maxHp = Math.round(RACE.stops[index].hp*bossHpScale[stop.difficulty-1]);
    boss.hp = boss.maxHp*health;
  }

  private beginStop(index: number, present: Member[]) {
    const definition = RACE.stops[index], stop=this.race.stops[index];
    const boss = this.createEnemy(definition.kind, raceBossPoint(index));
    boss.maxHp = boss.hp = definition.hp;
    boss.angle = boss.bodyAngle = -Math.PI / 2;
    stop.bossId = boss.id;
    this.strengthenBoss(boss,index,this.bossDifficulty(index,present));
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
      if (cart.x >= RACE.stops[index].x - RACE.switchApproach && raceStop(cart.x) === index && distance(point, member.tank) <= RACE.switchRadius) sides.add(slot);
    }
    const holder = sides.size === 1 ? [...sides][0] : null;
    stop.contested = sides.size > 1;
    stop.hold = holder === null ? 0 : Math.min(RACE.holdTime, (stop.holder === holder ? stop.hold : 0) + dt);
    stop.holder = holder;
    if (holder !== null && stop.hold >= RACE.holdTime - 1e-8) stop.priority = holder;
  }

  private updateBoss(boss: Enemy, index: number, active: Member[], present: Member[], dt: number) {
    const stop = this.race.stops[index];
    this.strengthenBoss(boss,index,this.bossDifficulty(index,present));
    const extra = stop.difficulty-1;
    boss.recoil = Math.max(0, boss.recoil - dt * 7);
    boss.cooldown -= dt;
    if (stop.clamp && stop.clamp.until <= this.elapsed) stop.clamp = null;
    if (boss.state === 'windup' || boss.state === 'recover') {
      boss.stateTime -= dt;
      if (boss.stateTime > 0) return;
      if (boss.state === 'windup') {
        const spread = (index===3 ? 2 : 1)+Math.floor(extra/2)+(boss.enraged?1:0);
        for (let shot=-spread;shot<=spread;shot++) {
          this.shoot(boss,'enemy',(index===3?19:15)+extra*1.6,false,boss.kind,boss.angle+shot*.16);
        }
        boss.state = 'recover';
        boss.stateTime = index===0 ? 2.05 : 1.03;
        return;
      }
      boss.state = 'move';
    }

    const targets = active.map(member => member.tank).filter(tank => distance(tank,boss) < 40)
      .sort((a,b) => distance(a,boss) - distance(b,boss));
    const target=targets[0];
    if (!target) return;
    boss.angle = Math.atan2(target.x - boss.x, target.z - boss.z);
    if (boss.cooldown > 0) return;
    boss.enraged = index === 3 && boss.hp <= boss.maxHp / 2;
    boss.cooldown = (boss.enraged?3.9:index===0?5.4:5.1)-extra*.37;
    boss.state = 'windup';
    boss.stateTime = 1.15;
    const gate = RACE.stops[index].x;
    const salvo = targets.slice(0,1+Math.ceil(extra/2));
    if (index === 0) this.addHazard(boss,boss,.82,1.15,0,'line',boss.angle,26);
    if (index === 1) {
      const slot=this.race.lanes[target.id];
      if(slot!==undefined && this.race.carts[slot].x>=gate-RACE.switchApproach && raceStop(this.race.carts[slot].x)===index){
        stop.clamp={slot,until:this.elapsed+3};
      }
      salvo.forEach((tank,i)=>this.addHazard(boss,tank,2.55,1.15+i*.16,27+extra*3));
    }
    if(index===2) {
      const lanes:number[]=[];
      for(const tank of salvo){
        if(lanes.some(z=>Math.abs(tank.z-z)<3.2))continue;
        lanes.push(tank.z);
      }
      lanes.forEach((z,i)=>this.addHazard(boss,{x:gate-17,z},1.95,1.15+i*.15,34+extra*3,'line',Math.PI/2,36));
    }
    if(index===3){
      salvo.forEach((tank,i)=>this.addHazard(boss,tank,2.7,1.15+i*.12,31+extra*3));
      for(const x of boss.enraged?[-5,5]:[-4])this.addHazard(boss,{x:target.x+x,z:target.z},2.45,1.6,32+extra*3);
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
    } else {
      const killer=source===undefined?undefined:this.members.get(source);
      if(killer){
        killer.kills++;
        if(killer.tank.hp>0 && killer.kills%3===0){
          const amount=Math.max(0,Math.min(12,killer.tank.maxHp-killer.tank.hp));
          if(amount){killer.tank.hp+=amount;this.emit('heal',killer.tank,undefined,'roma',{target:killer.id,amount});}
        }
      }
    }
    this.enemies = this.enemies.filter(candidate => candidate !== enemy);
    this.emit('explode', enemy, undefined, owner, { tier: stop ? 'boss' : 'regular', source, target: enemy.id, weapon: enemy.kind });
  }

  private queueWave(slot: number, cart: RaceCart, crew: Member[], living: Member[]) {
    const stage=raceStop(cart.x);
    if(stage<0 || cart.x>RACE.stops[stage].x-RACE.bossApproach-5 || this.elapsed<cart.waveAt || !crew.length)return;
    const queued=this.portals.filter(portal=>portal.lane===slot).length;
    const nearby=this.enemies.filter(enemy=>enemy.lane===slot).length+queued;
    const limit=stage===0?5+crew.length:6+crew.length;
    const count=Math.min(limit-nearby,3+(stage>0?1:0)+(crew.length>1?1:0));
    if(count<=0)return;
    const roster=waveRosters[stage], rotation=Math.floor(this.random()*roster.length);
    const offsets=this.random()<.5?[-5,5,-8,8,0]:[5,-5,8,-8,0];
    let spawned=0;
    for(const lead of [14,19,24,28]){
      const x=Math.min(RACE.stops[stage].x-2,cart.x+lead), approach=railPoint(slot,x);
      for(const offset of offsets){
        if(spawned>=count)break;
        const point={x,z:approach.z+offset};
        const kind=roster[(spawned+rotation+cart.wave)%roster.length];
        if(!this.walkable(point.x,point.z,C.enemy[kind].radius+.25)
          || living.some(member=>distance(member.tank,point)<6.5)
          || this.enemies.some(enemy=>distance(enemy,point)<2.7)
          || this.portals.some(portal=>distance(portal,point)<3.9))continue;
        this.portals.push({...point,id:this.nextId++,remaining:1+.18*spawned,kind,lane:slot});
        spawned++;
      }
      if(spawned>=count)break;
    }
    if(spawned)cart.wave++;
    cart.waveAt=this.elapsed+(spawned?Math.max(4.5,7.7-stage*.6-(crew.length-1)*.5+this.random()*1.5):1.2);
  }

  private updateWaves(present: Member[], active: Member[], dt: number) {
    this.portals=this.portals.filter(portal=>{
      if(portal.lane===undefined || !this.race.carts[portal.lane].active)return false;
      portal.remaining-=dt;
      if(portal.remaining>0)return true;
      const enemy=this.createEnemy(portal.kind,portal,portal.id);
      enemy.lane=portal.lane;this.enemies.push(enemy);return false;
    });
    for(const [slot,cart] of this.race.carts.entries()){
      if(cart.active)this.queueWave(slot,cart,present.filter(member=>member.connected&&this.race.lanes[member.id]===slot),active);
    }
    this.enemies=this.enemies.filter(enemy=>enemy.lane===undefined
      || this.race.carts[enemy.lane].active && enemy.x>=this.race.carts[enemy.lane].x-48);
  }

  private updateAmbusher(enemy: Enemy, active: Member[], dt: number) {
    if(enemy.lane===undefined)return;
    const cart=this.race.carts[enemy.lane], stats=C.enemy[enemy.kind];
    const target=active.filter(member=>this.race.lanes[member.id]===enemy.lane && Math.abs(member.tank.x-cart.x)<39)
      .map(member=>member.tank).sort((a,b)=>distance(a,enemy)-distance(b,enemy))[0];
    const anchor=railPoint(enemy.lane,Math.min(RACE.finish,cart.x+6));
    const waypoint=target??{x:anchor.x,z:anchor.z+(enemy.id%2?4:-4)};
    this.updateEnemy(enemy,dt,{target,waypoint,speed:stats.speed,attackRange:stats.range,approach:Math.max(3,stats.range-2)});
  }

  private moveCart(slot: number, active: Member[], dt: number) {
    const cart=this.race.carts[slot], point=railPoint(slot,cart.x);
    cart.moving=cart.blocked=false;
    const pushed=active.some(member=>member.tank.hp>0&&this.race.lanes[member.id]===slot
      &&distance(member.tank,point)<=RACE.pushRadius&&this.lineOfSight(member.tank,point,.12,raceCartObstacleId(slot)));
    if(!pushed)return;
    const index=raceStop(cart.x), stop=this.race.stops[index];
    if(stop?.clamp?.slot===slot&&stop.clamp.until>this.elapsed)return;
    const limit=stop&&!gateOpen(stop,slot,this.elapsed)?RACE.stops[index].x:RACE.finish;
    const before=cart.x, next=Math.min(limit,before+dt*RACE.speed);
    if(next<=before)return;
    const footprint=raceCartObstacle(slot,next);
    if(this.targetPlayers().some(tank=>circleBox(tank.x,tank.z,C.player.radius,footprint))
      ||this.enemies.some(enemy=>circleBox(enemy.x,enemy.z,C.enemy[enemy.kind].radius,footprint))){
      cart.blocked=true;
      return;
    }
    cart.x=next;cart.moving=true;
    if(next>=RACE.finish)return {slot,before};
  }

  override updateAll(dt: number, inputs: Map<number, Input>) {
    if(this.phase!=='playing')return;
    this.tick++;
    this.elapsed+=dt;
    const {race}=this;
    const present=[...this.members.values()].filter(member=>member.present);
    this.updateOccupiedLanes(present);
    this.rebuildCover();
    this.stepDrivers(present,inputs,dt);
    const active=present.filter(member=>member.connected&&member.tank.hp>0);
    for(const cart of race.carts){
      const index=raceStop(cart.x),stop=race.stops[index];
      if(cart.active&&stop?.openAt===null&&stop.bossId===null&&cart.x>=RACE.stops[index].x-RACE.bossApproach)this.beginStop(index,present);
    }
    this.updateWaves(present,active,dt);
    for(const enemy of this.enemies){
      const index=race.stops.findIndex(stop=>stop.bossId===enemy.id);
      if(index>=0)this.updateBoss(enemy,index,active,present,dt);
      else this.updateAmbusher(enemy,active,dt);
    }
    race.stops.forEach((stop,index)=>{if(stop.bossId!==null)this.updateSwitch(index,active,dt);});
    this.updateBullets(dt);
    this.updateHazards(dt);
    const finished=race.carts.flatMap((_,slot)=>{
      const result=this.moveCart(slot,active,dt);
      return result?[result]:[];
    }).sort((a,b)=>b.before-a.before);
    this.rebuildCover();
    if(finished.length){
      race.winner=finished[1]&&Math.abs(finished[0].before-finished[1].before)<1e-8?null:finished[0].slot;
      this.phase='over';
      this.bullets=[];
      this.hazards=[];
    }
  }
}
