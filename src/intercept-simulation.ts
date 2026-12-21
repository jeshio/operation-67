import type { Member } from './coop';
import { PvpSimulation } from './pvp-simulation';
import { CONFIG as C } from './config';
import { INTERCEPT, yardObstacles, requiredHits, passTarget, personalPoints, yardGate, type YardSetup, type InterceptSide, type InterceptState, type InterceptTeams } from './intercept';
import { circleBox, type Enemy, type Input, type IncomingHit, type Point, type Tank } from './simulation';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export class InterceptSimulation extends PvpSimulation {
  declare intercept: InterceptState;

  constructor(seed: number) {
    super(seed);
    this.intercept = this.newMatch();
    this.obstacles = yardObstacles();
  }

  private newMatch(): InterceptState {
    return {
      map:0, roles:{}, kind:'normal', hits:0, hitUntil:0, fuseUntil:0, locked:null, unlockAt:0,
      passAt:0, passes:{}, steals:{}, bonus:{}, gate:{side:1,closesAt:15,closed:false},
      cargo: { ...INTERCEPT.drops[0], landsAt: INTERCEPT.dropTime, carrier: null },
      dropIndex: 0, nextSalvoAt: INTERCEPT.firstSalvo.min, deliveries: {}, teams: null,
      respawnAt: {}, waiting: [], overtime: false, winner: null,
    };
  }

  override start(_intro = false, lineup = [...this.members.values()].filter(member => member.present && member.connected).map(member => member.id), setup?: YardSetup) {
    const roles=this.intercept.roles;
    const match=this.intercept=this.newMatch();
    match.roles=roles;
    match.map=setup?.map??0;
    const blue=setup?setup.blue:[lineup[0],lineup[1]];
    if (lineup.length===4 && blue && blue[0]!==blue[1] && blue.every(id=>lineup.includes(id))) {
      const sides:InterceptTeams['sides']={};
      for(const id of lineup)sides[id]=blue.includes(id)?'blue':'orange';
      match.teams={sides,scores:{blue:0,orange:0},winner:null};
    }
    super.start(false);
    match.gate.side=this.random()<.5?-1:1;
    this.intercept.nextSalvoAt = this.randomDelay(INTERCEPT.firstSalvo);
    this.scheduleDrop(0);
  }

  override beginWave() {
    this.obstacles = yardObstacles(this.intercept.map);
  }

  protected get respawns() { return this.intercept.respawnAt; }
  protected get spawnPads() { return INTERCEPT.spawns; }

  protected override padsFor(member:Member){
    if(this.phase!=='playing'||this.elapsed===0)return this.spawnPads;
    const {cargo}=this.intercept;
    const forward=cargo.carrier!==null&&Math.abs(cargo.x)>6?Math.sign(cargo.x):0;
    const ahead=forward?this.approachPads(member,[cargo],forward)
      .filter(p=>Math.abs(p.x)<INTERCEPT.exits[1].x-4):[];
    const pads=ahead.length?ahead:this.approachPads(member,[cargo]);
    return pads.length?pads:this.spawnPads;
  }

  override addMember(id: number, name: string, skin: number) {
    if (this.phase === 'playing') this.assignSide(id);
    const member = super.addMember(id, name, skin);
    if (this.phase === 'playing') {
      member.tank.hp = 0;
      this.respawns[id]=this.elapsed+INTERCEPT.joinDelay;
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
    const m=this.intercept;
    const number=Object.values(m.deliveries).reduce((a,b)=>a+b,0);
    if(!number)m.kind='normal';
    else if(number===2)m.kind='premium';
    else if(m.kind==='heavy')m.kind='unstable';
    else if(m.kind==='unstable')m.kind='heavy';
    else m.kind=this.random()<.5?'heavy':'unstable';
    m.hits=m.hitUntil=m.fuseUntil=m.passAt=0;
    m.locked=null;delete m.transfer;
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
      const standing = (id: number) => personalPoints(match,id);
      const ranked = present.filter(member => !match.waiting.includes(member.id)).sort((a,b) => standing(b.id) - standing(a.id));
      if (ranked[0] && (!ranked[1] || standing(ranked[0].id) > standing(ranked[1].id))) return ranked[0].id;
    }
    // Keep an earned lead on the road, but remove every previous cargo modifier.
    match.overtime = true;
    match.kind='gold';
    this.emit('supply',match.cargo,'Золотой ящик');
    match.hits=match.fuseUntil=match.hitUntil=0;
    match.locked=null;
    return undefined;
  }

  private hold(id:number|null) {
    const m=this.intercept;
    m.cargo.carrier=id;
    m.hits=m.hitUntil=0;
    m.fuseUntil=id!==null&&m.kind==='unstable'?this.elapsed+INTERCEPT.fuse:0;
    if(id!==null) {
      const {x,z}=this.members.get(id)!.tank;
      Object.assign(m.cargo,{x,z});
    }
  }

  private loose(t:Tank,reason:string) {
    const m=this.intercept;
    Object.assign(m.cargo,{x:t.x,z:t.z});
    this.hold(null);
    m.locked=t.id;m.unlockAt=this.elapsed+1.35;
    delete m.transfer;
    this.emit('landing',m.cargo,reason);
  }

  override damageTank(t:Tank,amount:number,source?:number,weapon?:string,incoming?:IncomingHit){
    const before=t.hp;
    super.damageTank(t,amount,source,weapon,incoming);
    const m=this.intercept;
    if(t.hp>=before||m.cargo.carrier!==t.id||source===undefined||source===t.id||!this.members.has(source))return;
    if(m.teams&&m.teams.sides[source]===m.teams.sides[t.id])return;
    m.hits=(this.elapsed<m.hitUntil?m.hits:0)+1;
    m.hitUntil=this.elapsed+INTERCEPT.pressureWindow;
    if(t.hp<=0||m.hits>=requiredHits(m,t.id)){
      m.steals[source]=(m.steals[source]??0)+1;
      this.loose(t,'Груз выбит!');
    }
  }

  private pass(from:Member,players:Member[]){
    const m=this.intercept;
    const tanks=players.filter(p=>p.connected&&!p.away).map(p=>p.tank);
    const ally=passTarget(m,this.elapsed,from.tank,tanks,this);
    if(!ally||from.away)return;
    m.transfer={x:from.tank.x,z:from.tank.z,at:this.elapsed,to:ally.id};
    m.passes[from.id]=(m.passes[from.id]??0)+1;
    m.passAt=this.elapsed+INTERCEPT.passDelay;
    this.hold(ally.id);
    this.emit('landing',m.cargo,'Пас принят!',undefined,{source:from.id,target:ally.id});
  }

  private updateGate(){
    const m=this.intercept,g=m.gate;
    if(this.elapsed<g.closesAt)return;
    const barrier=yardGate(g.side);
    if(this.elapsed>=g.closesAt+INTERCEPT.gateClosed){
      this.obstacles=this.obstacles.filter(o=>o.id!==barrier.id);
      g.closed=false;g.side=g.side===1?-1:1;
      g.closesAt+=INTERCEPT.gatePeriod;
    }else if(!g.closed){
      // Never seal a player, the guard or an unclaimed objective inside a shutter.
      if([m.cargo,...this.targetPlayers(),...this.enemies].some(p=>circleBox(p.x,p.z,1.3,barrier)))return;
      this.obstacles.push(barrier);g.closed=true;
    }else return;
    for(const enemy of this.enemies){enemy.path=[];enemy.pathTimer=0;}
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
    if(match.waiting.length){
      const ready=present.filter(member=>member.connected&&!member.away&&!match.waiting.includes(member.id));
      this.admitWaiting(ready.length<2);
    }

    if(this.elapsed>=match.hitUntil)match.hits=0;
    if(this.elapsed>=match.unlockAt)match.locked=null;
    if(match.transfer&&this.elapsed-match.transfer.at>.45)delete match.transfer;
    this.updateGate();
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
      if (!carrier?.present || !carrier.connected || carrier.away || carrier.tank.hp === 0) {
        this.hold(null);delete match.transfer;
        return;
      }
      if(match.fuseUntil&&this.elapsed>=match.fuseUntil){
        this.loose(carrier.tank,'Перегрев! Ящик выпал');
        return;
      }
      if (INTERCEPT.exits.some(exit => distance(cargo, exit) <= INTERCEPT.gateRadius)) {
        match.deliveries[carrier.id]=(match.deliveries[carrier.id]??0)+1;
        const value=match.kind==='premium'?2:1;
        if(value===2)match.bonus[carrier.id]=1;
        const teams = match.teams, side = teams?.sides[carrier.id];
        const points=teams&&side
          ? (teams.scores[side]=Math.min(INTERCEPT.pointsToWin,teams.scores[side]+value))
          : personalPoints(match,carrier.id);
        if (match.overtime || points >= INTERCEPT.pointsToWin) this.end(side ?? carrier.id);
        else {
          this.admitWaiting();
          const site = match.dropIndex;
          this.scheduleDrop((site + 1 + Math.floor(this.random() * (INTERCEPT.drops.length - 1))) % INTERCEPT.drops.length);
        }
      }else if(inputs.get(carrier.id)?.power)this.pass(carrier,present);
      return;
    }

    const nearest = present
      .filter(member => member.id!==match.locked && member.connected && !member.away && member.tank.hp > 0 && distance(member.tank, cargo) < 1.45 && this.lineOfSight(member.tank, cargo))
      .sort((a,b) => distance(a.tank, cargo) - distance(b.tank, cargo))[0];
    if (nearest)this.hold(nearest.id);
  }

  private admitWaiting(immediate=true) {
    this.intercept.waiting = this.intercept.waiting.filter(id => {
      const member = this.members.get(id);
      return !member?.connected || (!immediate&&this.elapsed+1e-8<this.respawns[id]) || !this.spawn(member, C.player.hp);
    });
  }
}
