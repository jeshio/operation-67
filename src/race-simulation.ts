import type { Member } from './coop';
import { CONFIG as C, type EnemyKind } from './config';
import { activeHoliday, chooseHoliday, holidayShield, holidayStrength, HOLIDAY, HOLIDAY_EFFECTS } from './holiday';
import { PvpSimulation } from './pvp-simulation';
import { raceCover } from './race-map';
import { bearing, bodyPoint, isRaceBossKind, makeRaceBossCombat, raceBossMuzzle, RACE_BOSSES, SHIELD_BURST,
  titanRocketMuzzle, TITAN_CHARGE, turnDistance, wreckerMortarMuzzle, type RaceBossCombat, type RaceBossKind } from './race-boss';
import { boxesOverlap, raceBossHull } from './tank-shape';
import { RACE, RACE_TEAMS, gateOpen, raceBossPoint, raceCartObstacle, raceCartObstacleId,
  raceMovingCover, raceStop, raceSwitch, railPoint, type RaceCart, type RaceState } from './race';
import { circleBox, type Bullet, type Enemy, type Input, type Point, type Tank } from './simulation';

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
      teams: false, holiday:{nextAt:HOLIDAY.first.min,event:null}, lanes: {}, carts: RACE.lanes.map(() => this.newCart()), respawnAt: {}, winner: null,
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
    this.race.holiday.nextAt=HOLIDAY.first.min+this.random()*(HOLIDAY.first.max-HOLIDAY.first.min);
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
    boss.raceBoss = makeRaceBossCombat(definition.kind,boss.bodyAngle,this.elapsed);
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

  private bossCanDrive(boss: Enemy, point: Point, angle: number, anchor: Point) {
    if(Math.abs(point.x-anchor.x)>19 || Math.abs(point.z-anchor.z)>26)return false;
    const hull=raceBossHull({...point,kind:boss.kind,bodyAngle:angle});
    return !!hull && !this.obstacles.some(obstacle=>boxesOverlap(hull,obstacle));
  }

  private advanceBoss(boss: Enemy, combat: RaceBossCombat, anchor: Point, targets: Tank[], dt: number) {
    const target=targets[0];
    if(!target){combat.move=null;return;}
    const now=this.elapsed, stats=C.enemy[boss.kind];
    if(!combat.move && now>=combat.moveAt){
      const chosen=targets[Math.floor(this.random()*Math.min(3,targets.length))];
      const angle=bearing(boss,chosen);
      const length=Math.min(stats.speed*2,Math.max(0,distance(boss,chosen)-5.8));
      for(const offset of [0,(this.random()<.5?1:-1)*.86]){
        const heading=angle+offset;
        const goal={x:boss.x+Math.sin(heading)*length,z:boss.z+Math.cos(heading)*length};
        if(length>1&&this.bossCanDrive(boss,goal,heading,anchor)){
          combat.move={...goal,until:now+2.25};
          break;
        }
      }
      combat.moveAt=now+4.4+this.random()*1.6;
    }
    const goal=combat.move;
    const aim=bearing(boss,goal??target);
    const turn=turnDistance(boss.bodyAngle,aim);
    const nextAngle=boss.bodyAngle+Math.sign(turn)*Math.min(Math.abs(turn),dt*2);
    if(this.bossCanDrive(boss,boss,nextAngle,anchor))boss.bodyAngle=nextAngle;
    if(!goal)return;
    const length=distance(boss,goal);
    if(length<.12||now>=goal.until){combat.move=null;return;}
    if(Math.abs(turnDistance(boss.bodyAngle,aim))>.34)return;
    const step=Math.min(length,dt*stats.speed);
    const next={x:boss.x+Math.sin(aim)*step,z:boss.z+Math.cos(aim)*step};
    const hull=raceBossHull({...next,kind:boss.kind,bodyAngle:boss.bodyAngle})!;
    if(!this.bossCanDrive(boss,next,boss.bodyAngle,anchor)
      || targets.some(tank=>circleBox(tank.x,tank.z,C.player.radius,hull))){combat.move=null;return;}
    Object.assign(boss,next);
  }

  private fireBossGuns(boss: Enemy, kind: RaceBossKind, combat: RaceBossCombat, targets: Tank[], extra: number, dt: number) {
    const stats=C.enemy[kind];
    RACE_BOSSES[kind].guns.forEach((mount,index)=>{
      const gun=combat.guns[index], neutral=boss.bodyAngle+mount.facing, pivot=bodyPoint(boss,mount.x,mount.z);
      gun.recoil=Math.max(0,gun.recoil-dt*7);
      const target=targets.find(tank=>distance(pivot,tank)<=stats.range
        && Math.abs(turnDistance(neutral,bearing(pivot,tank)))<=mount.arc && this.lineOfSight(pivot,tank));
      const aim=target?bearing(pivot,target):neutral;
      const turn=turnDistance(gun.angle,aim);
      gun.angle+=Math.sign(turn)*Math.min(Math.abs(turn),dt*6);
      if(!target||Math.abs(turnDistance(gun.angle,aim))>.11||this.elapsed<gun.readyAt)return;
      const tip=raceBossMuzzle(kind,boss,index,gun.angle,1);
      if(this.shoot(boss,'enemy',stats.damage+extra*1.6,false,kind,gun.angle,undefined,tip)){
        gun.recoil=1;
        if(kind==='railShield')boss.burst=(boss.burst||SHIELD_BURST.shots)-1;
      }
      const reload=stats.cooldown+(index===0?0:.32)-extra*.13-(boss.enraged?.18:0);
      gun.readyAt=this.elapsed+(kind==='railShield'&&boss.burst>0?SHIELD_BURST.interval:reload);
    });
    boss.angle=combat.guns[0].angle;
  }

  private updateTitanCharge(boss: Enemy, combat: RaceBossCombat, anchor: Point, targets: Tank[], extra: number, dt: number) {
    const now=this.elapsed;
    let charge=combat.charge;
    if(!charge&&now>=combat.chargeAt){
      const target=targets.find(tank=>distance(boss,tank)>=4 && distance(boss,tank)<=19 && this.lineOfSight(boss,tank));
      if(!target){combat.chargeAt=now+.8;return false;}
      const angle=bearing(boss,target), limit=Math.min(TITAN_CHARGE.maxDistance,distance(boss,target)+1);
      let length=0;
      for(let d=.25;d<=limit;d+=.25){
        const point={x:boss.x+Math.sin(angle)*d,z:boss.z+Math.cos(angle)*d};
        if(!this.bossCanDrive(boss,point,angle,anchor))break;
        length=d;
      }
      if(length<2.8){combat.chargeAt=now+1.25;return false;}
      const startsAt=now+TITAN_CHARGE.warning;
      charge=combat.charge={angle,startsAt,endsAt:startsAt+length/TITAN_CHARGE.speed,length,travelled:0,hit:[]};
      combat.move=null;
      boss.state='windup';
      this.addHazard(boss,boss,RACE_BOSSES.railTitan.width/2,TITAN_CHARGE.warning,0,'line',angle,length+RACE_BOSSES.railTitan.length/2);
    }
    if(!charge)return false;
    const {angle,startsAt,endsAt}=charge, turn=turnDistance(boss.bodyAngle,angle);
    if(now<startsAt){
      const yaw=boss.bodyAngle+Math.sign(turn)*Math.min(Math.abs(turn),dt*6);
      if(this.bossCanDrive(boss,boss,yaw,anchor))boss.bodyAngle=yaw;
      return true;
    }
    boss.state='execute';
    const direction={x:Math.sin(angle),z:Math.cos(angle)};
    let remaining=Math.min(charge.length-charge.travelled,TITAN_CHARGE.speed*Math.max(0,Math.min(now,endsAt)-Math.max(now-dt,startsAt)));
    let blocked=false;
    while(remaining>1e-8){
      const step=Math.min(.18,remaining);
      const next={x:boss.x+direction.x*step,z:boss.z+direction.z*step};
      if(!this.bossCanDrive(boss,next,angle,anchor)){blocked=true;break;}
      Object.assign(boss,next,{bodyAngle:angle});
      charge.travelled+=step;
      remaining-=step;
      const hull=raceBossHull(boss)!;
      for(const tank of targets){
        if(tank.hp<=0||charge.hit.includes(tank.id)||!circleBox(tank.x,tank.z,C.player.radius,hull)||!this.lineOfSight(boss,tank))continue;
        charge.hit.push(tank.id);
        this.pushTank(boss,tank,direction,boss.kind);
        this.damageTank(tank,49+extra*5,boss.id,boss.kind);
      }
    }
    if(blocked||now>=endsAt){
      combat.charge=null;
      combat.moveAt=now+TITAN_CHARGE.recover;
      combat.chargeAt=now+(boss.enraged?5.8:8.1)-extra*.4;
      boss.state='recover';
    }
    return true;
  }

  private useBossSpecial(boss: Enemy, kind: RaceBossKind, combat: RaceBossCombat, index: number, targets: Tank[], extra: number) {
    const target=targets[0];
    if(!target||this.elapsed<combat.specialAt)return;
    const stop=this.race.stops[index], gate=RACE.stops[index].x;
    const salvo=targets.slice(0,1+Math.ceil(extra/2));
    combat.specialAt=this.elapsed+(boss.enraged?3.6:5.15)-extra*.36;
    if(kind==='railWrecker'){
      const slot=this.race.lanes[target.id];
      if(slot!==undefined&&this.race.carts[slot].x>=gate-RACE.switchApproach&&raceStop(this.race.carts[slot].x)===index){
        stop.clamp={slot,until:this.elapsed+3};
      }
      const mount=RACE_BOSSES.railWrecker.mortar;
      combat.launcherAngle=bearing(bodyPoint(boss,mount.x,mount.z),target);
      this.launchArtillery(boss.id,wreckerMortarMuzzle(boss,combat.launcherAngle),target,{
        style:'shell',radius:2.55,duration:1.36,damage:27+extra*3,
      });
    }
    if(kind==='railSwitcher'){
      const lanes:number[]=[];
      for(const tank of salvo){
        if(lanes.some(z=>Math.abs(tank.z-z)<3.2))continue;
        lanes.push(tank.z);
      }
      lanes.forEach((z,i)=>this.addHazard(boss,{x:gate-17,z},1.95,1.15+i*.15,34+extra*3,'line',Math.PI/2,36));
    }
    if(kind==='railTitan'){
      const rack=RACE_BOSSES.railTitan.rack;
      combat.launcherAngle=bearing(bodyPoint(boss,rack.x,rack.z),target);
      const points:Point[]=[...salvo];
      if(points.length<4)points.push({x:target.x-5,z:target.z});
      if(boss.enraged&&points.length<4)points.push({x:target.x+5,z:target.z});
      points.forEach((point,i)=>this.launchArtillery(boss.id,titanRocketMuzzle(boss,combat.launcherAngle,i),point,{
        style:'rocket',radius:i<salvo.length?2.7:2.45,duration:1.28+i*.16,damage:31+extra*3,
      }));
    }
  }

  private updateBoss(boss: Enemy, index: number, active: Member[], present: Member[], dt: number) {
    const kind=boss.kind, combat=boss.raceBoss;
    if(!isRaceBossKind(kind)||!combat)return;
    const stop=this.race.stops[index];
    this.strengthenBoss(boss,index,this.bossDifficulty(index,present));
    if(stop.clamp&&stop.clamp.until<=this.elapsed)stop.clamp=null;
    const extra=stop.difficulty-1, anchor=raceBossPoint(index);
    const targets=active.map(member=>member.tank).filter(tank=>distance(tank,boss)<46)
      .sort((a,b)=>distance(a,boss)-distance(b,boss));
    boss.enraged=kind==='railTitan'&&boss.hp<=boss.maxHp/2;
    const charging=kind==='railTitan'&&this.updateTitanCharge(boss,combat,anchor,targets,extra,dt);
    if(!charging){
      if(this.elapsed>=combat.moveAt||boss.state!=='recover'){
        boss.state='move';
        this.advanceBoss(boss,combat,anchor,targets,dt);
      }
    }
    this.fireBossGuns(boss,kind,combat,targets,extra,dt);
    if(kind!=='railShield')this.useBossSpecial(boss,kind,combat,index,targets,extra);
  }

  override hurtEnemy(enemy: Enemy, amount: number, from: Point, owner: 'roma'|'lev', source: number|undefined, weapon: string|undefined, direct: boolean, bullet?: Bullet) {
    if(enemy.kind==='railShield'&&!enemy.raceBoss?.move){
      const impact=bearing(enemy,bullet?{x:enemy.x-bullet.vx,z:enemy.z-bullet.vz}:from);
      if(Math.abs(turnDistance(enemy.bodyAngle,impact))<.9){amount*=.42;this.emit('shield',enemy,undefined,'enemy');}
    }
    const damaged = super.hurtEnemy(enemy, amount, from, owner, source, weapon, direct, bullet);
    if (damaged && this.race.stops[1].bossId === enemy.id) this.race.stops[1].clamp = null;
    return damaged;
  }

  override killEnemy(enemy: Enemy, owner: 'roma'|'lev' = 'roma', source?: number) {
    if (this.phase !== 'playing' || !this.enemies.includes(enemy)) return;
    const stop = this.race.stops.find(item => item.bossId === enemy.id);
    const killer = source === undefined ? undefined : this.members.get(source);
    if (stop) {
      stop.bossId = null;
      stop.clamp = null;
      stop.openAt = this.elapsed;
      this.hazards = this.hazards.filter(hazard => hazard.source !== enemy.id || hazard.artillery);
    } else if (killer) {
      killer.kills++;
      if(killer.tank.hp>0 && killer.kills%3===0){
        const amount=Math.max(0,Math.min(12,killer.tank.maxHp-killer.tank.hp));
        if(amount){killer.tank.hp+=amount;this.emit('heal',killer.tank,undefined,'roma',{target:killer.id,amount});}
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

  private updateHoliday(present: Member[]) {
    const holiday=this.race.holiday;
    if(this.elapsed<holiday.nextAt)return;
    const drivers=present.filter(member=>member.connected&&member.tank.hp>0);
    if(!drivers.length)return;
    const effect=chooseHoliday(holiday.event?.effect,this.random());
    const timing={from:this.elapsed,until:this.elapsed+HOLIDAY_EFFECTS[effect].duration};
    holiday.nextAt=this.elapsed+HOLIDAY.interval.min+this.random()*(HOLIDAY.interval.max-HOLIDAY.interval.min);
    if(effect==='repair'){
      const shielded:Record<number,number>={};
      for(const driver of drivers){
        const {tank}=driver;
        tank.hp=Math.min(tank.maxHp,tank.hp+HOLIDAY.armor);
        shielded[tank.id]=tank.controlEpoch??0;
      }
      holiday.event={effect,...timing,shielded};
    }else{
      holiday.event={effect,...timing};
    }
    this.emit('holiday',drivers[0].tank,undefined,undefined,{holiday:effect});
  }

  override damageTank(tank:Tank,amount:number,source?:number,weapon?:string) {
    const shield=holidayShield(this.race.holiday.event??undefined,this.elapsed,tank);
    if(shield===1&&amount>0&&tank.hp>0&&this.phase==='playing'&&this.members.get(tank.id)?.present){
      this.emit('shield',tank,undefined,'roma',{actorId:tank.id,source,target:tank.id,damage:0,weapon});
      return;
    }
    super.damageTank(tank,amount*(1-shield),source,weapon);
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
    const holiday=activeHoliday(this.race.holiday,this.elapsed);
    const speed=RACE.speed*(1+(holiday?.effect==='express'?(HOLIDAY.cartBoost-1)*holidayStrength(holiday,this.elapsed):0));
    const before=cart.x, next=Math.min(limit,before+dt*speed);
    if(next<=before)return;
    const footprint=raceCartObstacle(slot,next);
    if(this.targetPlayers().some(tank=>circleBox(tank.x,tank.z,C.player.radius,footprint))
      ||this.enemies.some(enemy=>{
        const hull=raceBossHull(enemy);
        return hull?boxesOverlap(hull,footprint):circleBox(enemy.x,enemy.z,C.enemy[enemy.kind].radius,footprint);
      })){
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
    this.updateHoliday(present);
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
