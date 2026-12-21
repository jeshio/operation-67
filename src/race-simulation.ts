import type { Member } from './coop';
import { CONFIG as C, type EnemyKind } from './config';
import { activeHoliday, holidayStrength, HOLIDAY } from './holiday';
import { PvpSimulation } from './pvp-simulation';
import type { YardSetup } from './intercept';
import { raceSnapshotCover } from './race-map';
import { bearing, bodyPoint, isRaceBossKind, makeRaceBossCombat, raceBossMuzzle, RACE_BOSSES, SHIELD_BURST,
  titanRocketMuzzle, TITAN_CHARGE, turnDistance, wreckerMortarMuzzle, type RaceBossCombat, type RaceBossKind } from './race-boss';
import { boxesOverlap, raceBossHull } from './tank-shape';
import { AMBUSH_MARKS, PRIZE, catchUp, raceLead, racePrize, RACE, RACE_TEAMS, RACE_ROUTES, SUPPLY, gateOpen, legBonus, nearCart, raceLeg, raceStart, raceSupply, raceSupplyX, raceBossPoint, raceCartObstacle, raceCartObstacleId,
  raceStop, raceSwitch, railPoint, rockSource, type RaceCart, type RaceState } from './race';
import { circleBox, type Bullet, type Enemy, type Input, type IncomingHit, type Point, type Tank } from './simulation';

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
    const rear = railPoint(slot, Math.max(RACE.start - 4, cart.x - 3),this.race.map);
    const side = railPoint(slot, cart.x - .8,this.race.map);
    return [rear, ...[-2.8,2.8,-3.9,3.9].map(z => ({ x: side.x, z: side.z + z })), railPoint(slot, rear.x - 2,this.race.map)];
  }

  override findPath(from: Point, to: Point, radius = .7) { return super.findPath(from,to,radius,480); }

  private newCart(): RaceCart {
    return { x: RACE.start, startX:RACE.start, active:false, moving:false, blocked:false,
      kits:Array(RACE.stops.length+1).fill(null),boostUntil:0,guardUntil:0,streak:0,splits:[] };
  }

  private newRace(): RaceState {
    return {
      map:0,field:1,roles:{},front:RACE.start,prizes:RACE.stops.map(()=>null),crossings:Array(RACE.stops.length*3).fill(75),teams: false, lanes: {}, carts: RACE.lanes.map(() => this.newCart()), respawnAt: {}, winner: null,
      stops: RACE.stops.map(() => ({ bossId:null, difficulty:1, openAt:null, holder:null, hold:0, priority:null, contested:false, late:[], clamp:null })),
    };
  }

  override start(_intro=false,lineup=[...this.members.values()].filter(p=>p.present&&p.connected).map(p=>p.id),setup?:YardSetup){
    this.elapsed=0;
    const roles=this.race.roles;
    const race=this.race=this.newRace();
    race.map=setup?.map??0;
    race.field=Math.max(1,lineup.length);
    const blue=setup?.blue;
    race.teams=!!blue&&lineup.length===4&&blue[0]!==blue[1]&&blue.every(id=>lineup.includes(id));
    const players=[...lineup];
    for(let i=players.length-1;i>0;i--){
      const j=Math.floor(this.random()*(i+1));
      [players[i],players[j]]=[players[j],players[i]];
    }
    players.forEach((id,i)=>{race.lanes[id]=race.teams?RACE_TEAMS[blue!.includes(id)?0:1]:freeLanes[i];});
    for(const member of this.members.values())if(member.present){
      this.assignLane(member.id);
      race.roles[member.id]=roles[member.id]??'assault';
      member.tank.hp=0;
    }
    this.updateOccupiedLanes([...this.members.values()].filter(p=>p.present));
    super.start(false);
  }

  override beginWave() { this.rebuildCover(); }

  private rebuildCover() { this.obstacles=raceSnapshotCover(this.race,this.elapsed); }

  private updateOccupiedLanes(members: Member[]) {
    this.race.field=Math.max(this.race.field,members.length);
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
    const cart=match.carts[slot]=this.newCart();
    if(this.phase!=='playing')return;
    // Never skip a closed gate or put a cart on a driver.
    const closed=RACE.stops.find((_,i)=>!gateOpen(match.stops[i],slot,this.elapsed));
    const drivers=this.targetPlayers();
    for(let x=Math.min(raceLead(match)-RACE.joinGap,closed?.x??RACE.finish);x>RACE.start;x-=2){
      const body=raceCartObstacle(slot,x,match.map);
      if(drivers.some(t=>circleBox(t.x,t.z,C.player.radius+.2,body))||
        this.enemies.some(e=>{
          const hull=raceBossHull(e);
          return hull?boxesOverlap(hull,body):circleBox(e.x,e.z,C.enemy[e.kind].radius,body);
        }))continue;
      cart.x=cart.startX=x;
      break;
    }
  }

  override addMember(id: number, name: string, skin: number) {
    const existing = this.members.has(id);
    if (this.phase === 'playing') this.assignLane(id);
    const member = super.addMember(id, name, skin);
    if(this.phase==='playing'){
      this.updateOccupiedLanes([...this.members.values()].filter(p=>p.present));
      this.rebuildCover();
    }
    if (this.phase === 'playing' && existing && member.tank.hp <= 0) this.respawns[id] ??= this.elapsed + 1;
    return member;
  }

  override spawn(member:Member,hp:number){
    const returning=this.respawns[member.id]!==undefined;
    const placed=super.spawn(member,hp);
    if(placed&&returning)member.shield=5;
    return placed;
  }

  override damageTank(tank:Tank,amount:number,source?:number,weapon?:string,incoming?:IncomingHit){
    const protectedByCart=this.race.roles[tank.id]==='guardian'&&nearCart(this.race,tank);
    super.damageTank(tank,protectedByCart?amount*.85:amount,source,weapon,incoming);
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
    if(holder===null||stop.priority===holder||stop.hold<RACE.holdTime-1e-8)return;
    stop.priority=holder;
    if(this.race.field===1){
      const driver=active.find(p=>this.race.lanes[p.id]===holder)!;
      driver.shield=Math.max(driver.shield,RACE.soloShield);
      this.emit('pickup',point,'Щит · '+RACE.soloShield+' с',undefined,{actorId:driver.id,pickupKind:'heal'});
    }
  }

  private bossCanDrive(boss: Enemy, point: Point, angle: number, anchor: Point) {
    if(point.x<anchor.x-12||point.x>anchor.x+3||Math.abs(point.z)>6)return false;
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
      const reload=stats.cooldown+(index===0?0:.32)-extra*.13-(boss.enraged ? 0.18 : 0);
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
      const station=RACE.stops[this.race.stops.indexOf(stop)].x;
      stop.late=this.race.carts.flatMap((cart,lane)=>cart.active&&cart.x<station-RACE.switchApproach?[lane]:[]);
      // Once the station falls, stragglers have a clear run to it.
      this.portals=this.portals.filter(p=>p.x>station);
      this.enemies=this.enemies.filter(e=>e.lane===undefined||e.x>station+RACE.gate.offset);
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

  // One encounter for the whole field, even if the leader disconnects.
  private advanceFront(lead:number,active:Member[]){
    const race=this.race;
    if(lead<=race.front)return;
    const leg=raceLeg(race.front),start=raceStart(leg),before=race.front;
    race.front=lead;
    if(leg===RACE.stops.length||race.stops[leg].openAt!==null)return;
    const crossed=(d:number)=>before<start+d&&lead>=start+d;
    const raid=RACE_ROUTES[race.map].legs[leg]==='raid'&&crossed(38);
    const mark=AMBUSH_MARKS.findIndex(crossed);
    if(!raid&&mark<0)return;
    const lanes=race.carts.flatMap((cart,i)=>cart.active&&lead-cart.x<32?[i]:[]);
    const roster=waveRosters[leg],rotation=Math.floor(this.random()*roster.length);
    const existing=this.portals.length+this.enemies.filter(e=>e.lane!==undefined).length;
    const count=Math.min(raid?2:lanes.length+(leg?2:1),4+3*lanes.length-existing);
    let spawned=0;
    for(const offset of raid?[-13,-17]:[10,15,20]){
      const x=Math.min(RACE.stops[leg].x-5,lead+offset);
      for(const side of [-1,1])for(const lane of lanes){
        if(spawned>=count)return;
        const p=railPoint(lane,x,race.map);
        p.z+=side*2.35;
        const kind=raid?'flanker':roster[(spawned+rotation+mark)%roster.length];
        if(!this.walkable(x,p.z,C.enemy[kind].radius+.25)||active.some(m=>distance(m.tank,p)<6.5)
          ||this.enemies.some(e=>distance(e,p)<2.7)||this.portals.some(q=>distance(q,p)<3.1))continue;
        this.portals.push({...p,id:this.nextId++,remaining:raid?1.6:1+.15*spawned,kind,lane});
        if(raid&&!spawned)this.emit('warning',p,undefined,'enemy');
        spawned++;
      }
    }
  }

  private updateWaves(dt:number){
    this.portals=this.portals.filter(portal=>{
      portal.remaining-=dt;
      if(portal.remaining>0)return true;
      const enemy=this.createEnemy(portal.kind,portal,portal.id);
      enemy.lane=portal.lane;
      this.enemies.push(enemy);
      return false;
    });
    this.enemies=this.enemies.filter(enemy=>enemy.lane===undefined||enemy.x>=this.race.front-42);
  }

  private updateAmbusher(enemy:Enemy,active:Member[],dt:number){
    if(enemy.lane===undefined)return;
    // The original lane identifies a spawn, not a private opponent.
    let target:Tank|undefined,nearest=32;
    for(const {tank} of active){
      const d=distance(enemy,tank);
      if(d<nearest){target=tank;nearest=d;}
    }
    const stats=C.enemy[enemy.kind];
    this.updateEnemy(enemy,dt,{target,waypoint:target??{x:enemy.x,z:enemy.z},speed:stats.speed,
      attackRange:stats.range,approach:Math.max(3,stats.range-2)});
  }

  private claimPrize(active:Member[]){
    const race=this.race;
    if(race.field<2)return;
    for(const [leg,owner] of race.prizes.entries()){
      if(owner!==null||race.stops[leg].openAt!==null)continue;
      const x=raceStart(leg)+PRIZE.offset;
      let winner:Member|undefined,nearest:number=PRIZE.radius;
      for(const driver of active){
        if(driver.tank.hp<=0)continue;
        const cart=race.carts[race.lanes[driver.id]!];
        if(Math.abs(cart.x-x)>PRIZE.reach||Math.abs(driver.tank.x-x)>PRIZE.radius)continue;
        const d=distance(driver.tank,racePrize(race.map,leg));
        if(d<=nearest){winner=driver;nearest=d;}
      }
      if(!winner)continue;
      const slot=race.lanes[winner.id]!,cart=race.carts[slot];
      race.prizes[leg]=slot;
      cart.boostUntil=Math.max(cart.boostUntil,this.elapsed+PRIZE.duration);
      this.emit('pickup',winner.tank,'Общий форсаж · '+PRIZE.duration+' с',undefined,
        {actorId:winner.id,pickupKind:'rapid'});
    }
  }

  private supply(slot:number,cart:RaceCart,crew:Member[]){
    const leg=raceLeg(cart.x),at=raceSupplyX(leg);
    if(cart.kits[leg]||Math.abs(cart.x-at)>RACE.pushRadius)return;
    for(const kit of ['turbo','repair'] as const){
      const pad=raceSupply(this.race,slot,leg,kit);
      const driver=crew.find(p=>distance(p.tank,pad)<=SUPPLY.radius);
      if(!driver)continue;
      cart.kits[leg]=kit;
      if(kit==='turbo')cart.boostUntil=this.elapsed+SUPPLY.boost;
      else{
        cart.guardUntil=this.elapsed+SUPPLY.shield;
        for(const p of crew){
          p.tank.hp=Math.min(p.tank.maxHp,p.tank.hp+SUPPLY.repair);
          p.shield=Math.max(p.shield,SUPPLY.shield);
        }
      }
      this.emit('pickup',pad,kit==='turbo'?'Форсаж · 12 с':'Ремонт и щит',undefined,
        {actorId:driver.id,pickupKind:kit==='turbo'?'rapid':'heal'});
      return;
    }
  }

  // Crossings, rather than a timer, keep a stopped cart from repeatedly triggering an event.
  private crossTrack(slot:number,cart:RaceCart,before:number){
    const leg=raceLeg(before);
    if(leg===RACE.stops.length)return;
    const start=raceStart(leg),event=RACE_ROUTES[this.race.map].legs[leg];
    const crossed=(offset:number)=>before<start+offset&&cart.x>=start+offset;
    if(event==='fall'){
      for(const [i,mark] of [34,44,54,64].entries()){
        if(!crossed(mark))continue;
        const p=railPoint(slot,cart.x+3,this.race.map);
        p.z+=i%2?2.45:-2.45;
        this.hazards.push({...p,id:this.nextId++,source:rockSource(slot),kind:'circle',
          radius:3,delay:1.75,life:.2,angle:0,length:0,damage:24,hit:false,blockedByCover:false});
        this.emit('warning',p,undefined,'hazard');
      }
    }
    if(crossed(RACE.stops[leg].x-start-RACE.switchApproach)&&this.race.stops[leg].late.includes(slot)){
      cart.boostUntil=Math.max(cart.boostUntil,this.elapsed+8);
    }
    if(before<RACE.stops[leg].x&&cart.x>=RACE.stops[leg].x)cart.splits.push(this.elapsed);
  }

  private moveCart(slot: number, active: Member[], dt: number, lead:number) {
    const cart=this.race.carts[slot],point=railPoint(slot,cart.x,this.race.map);
    cart.moving=cart.blocked=false;
    const crew=active.filter(p=>p.tank.hp>0&&this.race.lanes[p.id]===slot);
    if(!crew.length)return;
    this.supply(slot,cart,crew);
    const pushed=crew.some(member=>distance(member.tank,point)<=RACE.pushRadius&&this.lineOfSight(member.tank,point,.12,raceCartObstacleId(slot)));
    if(!pushed)return;
    const index=raceStop(cart.x), stop=this.race.stops[index];
    if(stop?.clamp?.slot===slot&&stop.clamp.until>this.elapsed)return;
    const limit=stop&&!gateOpen(stop,slot,this.elapsed)?RACE.stops[index].x:RACE.finish;
    const holiday=activeHoliday(this.holiday,this.elapsed);
    const seasonal=holiday?.effect==='express'?(HOLIDAY.cartBoost-1)*holidayStrength(holiday,this.elapsed):0;
    const speed=RACE.speed*(1+seasonal+catchUp(lead-cart.x)+legBonus(this.race,cart)+(cart.boostUntil > this.elapsed ? 0.5 : 0));
    const before=cart.x, next=Math.min(limit,before+dt*speed);
    if(next<=before)return;
    const footprint=raceCartObstacle(slot,next,this.race.map);
    if(this.targetPlayers().some(tank=>circleBox(tank.x,tank.z,C.player.radius,footprint))
      ||this.enemies.some(enemy=>{
        const hull=raceBossHull(enemy);
        return hull?boxesOverlap(hull,footprint):circleBox(enemy.x,enemy.z,C.enemy[enemy.kind].radius,footprint);
      })){
      cart.blocked=true;
      return;
    }
    cart.x=next;cart.moving=true;
    this.crossTrack(slot,cart,before);
    if(next>=RACE.finish)return {slot,time:(RACE.finish-before)/speed};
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
    const active=present.filter(member=>member.connected&&!member.away&&member.tank.hp>0);
    for(const cart of race.carts){
      const index=raceStop(cart.x),stop=race.stops[index];
      if(cart.active&&stop?.openAt===null&&stop.bossId===null&&cart.x>=RACE.stops[index].x-RACE.bossApproach)this.beginStop(index,present);
    }
    this.updateWaves(dt);
    for(const enemy of this.enemies){
      const index=race.stops.findIndex(stop=>stop.bossId===enemy.id);
      if(index>=0)this.updateBoss(enemy,index,active,present,dt);
      else this.updateAmbusher(enemy,active,dt);
    }
    race.stops.forEach((stop,index)=>{if(stop.bossId!==null)this.updateSwitch(index,active,dt);});
    this.updateBullets(dt);
    this.updateHazards(dt);
    const lead=raceLead(race);
    this.claimPrize(active);
    const finished=race.carts.flatMap((_,slot)=>{
      const cart=race.carts[slot];
      const result=this.moveCart(slot,active,dt,lead);
      const leg=raceLeg(cart.x),at=cart.x-raceStart(leg);
      cart.streak=cart.moving&&at>=32&&at<=69&&RACE_ROUTES[race.map].legs[leg]==='chain'
        ?Math.min(4,cart.streak+dt):0;
      return result?[result]:[];
    }).sort((a,b)=>a.time-b.time);
    this.rebuildCover();
    race.front=Math.max(race.front,lead);
    this.advanceFront(raceLead(race),active);
    if(finished.length){
      race.winner=finished[1]&&Math.abs(finished[0].time-finished[1].time)<1e-8?null:finished[0].slot;
      this.phase='over';
      this.bullets=[];
      this.hazards=[];
    }
  }
}
