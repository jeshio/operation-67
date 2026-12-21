import { serviceDrones } from './workshop';
import { ASSAULT,exposedSide,hullSide,armorMultiplier,clearAssault,recordHeat,overdrive } from './assault';
import { advanceWing } from './scout';
import { echoArmor, echoHit, rescueEcho } from './echoes';
import { mission, reduction, waveBudget } from './campaign';
import { advanceLaunch, prepareLaunch, secureLaunch } from './launch';
import { siegeDurability } from './siege-shape';
import { driveOut } from './siege';
import { advancePair, releasePair } from './omega';
import { advanceOrbit, citadelScale, orbitAge, ORBIT } from './orbit';
import { advanceMine, clearWalls, prepareMine } from './mine';
import { POLE } from './pole-shape';
import { MILL, millBudget } from './foundry-shape';
import { DOCK, freight } from './arsenal-shape';
import { trackDrivers } from './arsenal-targets';
import { advanceThunder } from './ranged';
import { advanceHurricane } from './hurricane';
import { harbourPassages, streetPassages, restorePassages } from './passages';
import { prepareStation, updateStation } from './polar';
import { advanceWorks, prepareWorks } from './works';
import { settleBatch } from './factory';
import { capacity, dockTank, reserved, steelTank } from './factory-shape';
import { rotarySpec } from './squall-shape';
import { viseSpec } from './vise-shape';
import { excavatorWave, radiusOf } from './boss-size';
import { rangedKind } from './ranged-shape';
import { advancePrincipal, cancelAttack, operation, sabotageComplete, ticks, wreckTiming } from './operation';
import { trial } from './encounters';
import { abilities,kit,barrier,roll,grow } from './skills';
import { animateDistrict, react, type WorldLife } from './living-world';
import { expireSupport, markedUntil, protector, resetSupport, supporting, SUPPORT, type SquadSupport } from './squad-support';
import { FIRST_DARK, nextBlackout, seconds, echoWaiting, isHidden, advanceEclipse, eclipse, infect, shadeDeath, stage, updateShade } from './eclipse';
import { assess, expedition, result, voting, type Expedition } from './expedition';
import { boreSpec, sawSpec } from './melee-shape';
import { arenaObstacles, arrivalAt, FIELDS, millStacks, type ArenaId } from './arenas';
import { composition,chargePercent } from './cohesion';
import { advancePairs,partner,shieldFire } from './pairings';
import { thunderFinale } from './skills';
import { absorb,interceptFlight,interceptGuard,repel } from './guardian';
import { flyDrones } from './drones';
import { areaCredit,bossCredit,contribution,reward,supportCredit } from './contribution';
import { tankStats } from './modules';
import { fortressDischarge, talentOffer, hasTalent, burstArmor, repairRadius, pilotOf, training, type Pilot, type Offer } from './roles';
import { CHOICE_SECONDS, tacticSeconds, talentWave, talentWindow, EVADE, RESCUE, offerAfter, validChoice, lastTacticWave } from './tactics';
import type { SectorState } from './sector';
import type { RaceState } from './race';
import type { InterceptState } from './intercept';
import { Simulation, emptyInput, hitDirection, type SimulationCheckpoint, type Tank, type IncomingHit, type Point, type Input, type Enemy, type Bullet, type Hazard, type GameEvent } from './simulation';
import { holidayShield, type HolidayState } from './holiday';
import { FINALE, CONFIG as C, BALANCE as B, ENEMY_META, type EnemyKind } from './config';
import { planWave, wavePacing } from './waves';
import type { Callout } from './announcer';

export const SKINS = [
  {name:'Синий',color:0x278bc4}, {name:'Жёлтый',color:0xf2c343}, {name:'Мятный',color:0x58cda7},
  {name:'Фиолетовый',color:0x9575da}, {name:'Полярный',color:0xe0eeee}, {name:'Графитовый',color:0x586879},
] as const;
const personalKeys=['charge','powerTime','dashTime','dashCooldown','rapidTime','streak','powerKills','moved','fired'] as const;
type Personal=Record<typeof personalKeys[number],number>;
export interface Member extends Personal, SquadSupport {
  id:number; name:string; skin:number; tank:Tank; connected:boolean; present:boolean; shield:number;
  vote?:0|1; droneUsed?:boolean;
  offer?:Offer; nextTalent?:0|1|2;
  away?:boolean; nextTactic?:0|1; dashRewarded?:boolean;
  rescueProgress?:number; rescuedWave?:number; rescues?:number;
  kills:number; damage:number; bestStreak:number; deadWave:number; pendingSpawnHP?:number; dashDirection:Point;
}
export interface BattleState {
  life?:WorldLife;
  expedition?:Expedition;
  holiday: HolidayState;
  intercept?: InterceptState;
  sector?: SectorState;
  race?: RaceState;
  phase:Simulation['phase']; wave:number; score:number; elapsed:number; breakTime:number; remaining:number; peak:number;
  players:Member[]; enemies:Enemy[]; bullets:Bullet[]; portals:Simulation['portals']; hazards:Simulation['hazards'];
  deliveries?:Simulation['deliveries']; repairZone?:Simulation['repairZone']; emergencyReadyAt?:number; lootBatch?:Simulation['lootBatch']; pickups:Simulation['pickups']; obstacles:Simulation['obstacles']; capture:Simulation['capture'];
}
export class CoopSimulation extends Simulation {
  campaignRound=1;
  members=new Map<number,Member>(); private roster=new Set<number>(); private lastStandWave = -1; private deaths = new Set<number>(); tick=0; private eventSequence=0;
  get eventCursor(){return this.eventSequence;}
  constructor(seed=6702,holidaySeed=seed,private readonly arena:ArenaId=0){super(seed,holidaySeed);this.network=true;}
  override exportCheckpoint(): CoopCheckpoint {
    return { ...super.exportCheckpoint(), ...(this.intercept&&{intercept:structuredClone(this.intercept)}), ...(this.sector&&{sector:structuredClone(this.sector)}), ...(this.race&&{race:structuredClone(this.race)}), coop: structuredClone({ members: [...this.members.values()], peak: this.peak, roster: [...this.roster], lastStandWave: this.lastStandWave, deaths: [...this.deaths], tick: this.tick, eventSequence: this.eventSequence }) };
  }
  override importCheckpoint(checkpoint: SimulationCheckpoint & Partial<Pick<CoopCheckpoint,'coop'|'intercept'|'sector'|'race'>>) {
    if (!checkpoint.coop) throw new Error('Missing cooperative checkpoint');
    super.importCheckpoint(checkpoint);
    this.intercept=checkpoint.intercept&&structuredClone(checkpoint.intercept);
    this.sector=checkpoint.sector&&structuredClone(checkpoint.sector);
    this.race=checkpoint.race&&structuredClone(checkpoint.race);
    const data = structuredClone(checkpoint.coop);
    this.members = new Map(data.members.map(member => [member.id, member]));
    this.peak = data.peak; this.roster = new Set(data.roster); this.lastStandWave = data.lastStandWave;
    this.deaths = new Set(data.deaths); this.tick = data.tick; this.eventSequence = data.eventSequence;
    this.network = true; this.allies = null; this.focus = undefined;
  }
  override lootParticipants(){return [...this.members.values()].filter(m=>m.present).map(m=>m.tank);}
  override creditDamage(source:number|undefined,damage:number){const m=this.members.get(source??0);if(m)m.damage+=damage;}
  override targetPlayers(){return [...this.members.values()].filter(m=>m.present&&m.tank.hp>0).map(m=>m.tank);}
  override restoreSquadDash(){
    // An ability can interrupt a combo from inside the driver's control step.
    for(const m of this.members.values())if(m.present&&m.tank.hp>0)this.inPlayer(m,()=>super.restoreSquadDash());
  }
  inPlayer<T>(m:Member,fn:()=>T):T {
    if(this.player===m.tank)return fn();
    const oldPlayer=this.player, oldDirection=this.dashDirection, old=Object.fromEntries(personalKeys.map(k=>[k,this[k]])) as Personal;
    this.player=m.tank;this.dashDirection=m.dashDirection;for(const k of personalKeys)this[k]=m[k];
    try{return fn();}finally{for(const k of personalKeys){m[k]=this[k];this[k]=old[k];}m.dashDirection=this.dashDirection;this.dashDirection=oldDirection;this.player=oldPlayer;}
  }
  override emit(type:GameEvent['type'],at:Point=this.player,text?:string,owner?:string,data:Partial<GameEvent>={}) {
    const actor=data.actorId ?? (type==='ready'||owner==='roma'||(at===this.player&&this.members.has(this.player.id))?this.player.id:undefined);
    super.emit(type,at,text,owner,{...data,actorId:actor,eventId:++this.eventSequence,tick:this.tick});
    react(this,this.events.at(-1)!);
  }
  override announce(callout:Callout){super.announce(callout);if(callout==='point')this.events.at(-1)!.actorId=undefined;}
  addMember(id:number,name:string,skin:number):Member {
    const existing=this.members.get(id);
    if(existing){existing.name=name;existing.skin=skin;existing.tank.displayName=name;existing.tank.skin=skin;existing.present=existing.connected=true;if(existing.deadWave===this.wave&&this.breakTime===0)existing.tank.hp=0;else if(existing.tank.hp<=0&&this.phase==='playing')this.spawn(existing,50);this.raiseDifficulty(id);return existing;}
    const m:Member={id,name,skin,tank:{id,x:0,z:7,hp:100,maxHp:100,angle:Math.PI,bodyAngle:Math.PI,cooldown:0,recoil:0,displayName:name,skin},connected:true,present:true,shield:2,kills:0,damage:0,bestStreak:0,deadWave:-1,dashDirection:{x:0,z:-1},charge:0,powerTime:0,dashTime:0,dashCooldown:0,rapidTime:0,streak:0,powerKills:0,moved:0,fired:0};
    if(!this.pvp&&this.wave>=2)m.tank.tactic=offerAfter(lastTacticWave(this.wave)-3)?.[0];
    this.members.set(id,m);this.spawn(m,100);m.tank.controlEpoch=0;this.raiseDifficulty(id);return m;
  }
  assignRole(m:Member,role:Pilot){
    const t=m.tank,current=pilotOf(t);
    // A late arrival still needs an initial tank. Existing tanks stay fixed for the run.
    if(this.pvp||current===role||current&&this.phase!=='menu')return;
    resetSupport(m);
    delete t.role;delete t.kit;delete t.recruit;
    if(role==='recruit')t.recruit=true;
    else{
      t.role=role;t.kit=kit();
      if(this.wave>10||this.wave===10&&!this.breakTime)t.kit.spec=0;
    }
    t.maxHp=tankStats(t).maxHp;
    if(t.hp>0)t.hp=t.maxHp;
    if(m.pendingSpawnHP)m.pendingSpawnHP=t.maxHp;
    if(role!=='recruit'&&this.breakTime>0&&talentWave(this.wave)){
      m.offer=talentOffer(role,undefined,()=>this.random());
      roll(m,this.wave,this.expedition?.arena??0,()=>this.random());
    }
  }
  spawn(m:Member,hp:number,near?:Point){
    const living=this.targetPlayers().filter(t=>t.id!==m.id), center=near??living[0]??{x:0,z:7};
    const safe:Point[]=[];
    const {halfWidth:w,halfDepth:h}=this.arenaBounds;
    for(let z=2-h;z<=h-2;z+=1.5)for(let x=2-w;x<=w-2;x+=1.5){
      const p={x,z};if(!this.walkable(x,z,C.player.radius)||living.some(t=>Math.hypot(t.x-x,t.z-z)<1.7)||this.expedition?.operation?.fort&&!this.expedition.operation.issued&&Math.hypot(x,z)<7||this.enemies.some(e=>Math.hypot(e.x-x,e.z-z)<C.enemy[e.kind].radius+3))continue;
      if(this.hazards.some(h=>{const dx=x-h.x,dz=z-h.z;return h.ring?Math.abs(Math.hypot(dx,dz)-h.radius)<2:h.kind==='circle'?Math.hypot(dx,dz)<h.radius+1:Math.abs(dx*Math.cos(h.angle)-dz*Math.sin(h.angle))<h.radius+1&&dx*Math.sin(h.angle)+dz*Math.cos(h.angle)>-1&&dx*Math.sin(h.angle)+dz*Math.cos(h.angle)<h.length+1;}))continue;
      safe.push(p);
    }
    safe.sort((a,b)=>Math.hypot(a.x-center.x,a.z-center.z)-Math.hypot(b.x-center.x,b.z-center.z));
    // Defer an unsafe spawn until a valid patch of ground is available.
    if(!safe.length){if(near)return false;m.tank.hp=0;m.deadWave=-1;m.pendingSpawnHP=hp;return false;}
    resetSupport(m);delete m.rescueProgress;delete m.tank.extraDash;if(m.tank.kit?.dodge){m.tank.kit.dodge.spare=false;m.tank.kit.dodge.double=false;}delete m.tank.cast;delete m.tank.chilled;
    Object.assign(m.tank,safe[0],{hp,recoil:0,knockback:undefined,lastDamageAt:this.elapsed,ramHits:[],adrenaline:false,controlEpoch:(m.tank.controlEpoch??0)+1});m.shield=2;m.deadWave=-1;m.pendingSpawnHP=undefined;return true;
  }
  override start(_intro=false){
    this.expedition=this.pvp?undefined:expedition(this.arena);
    if(this.expedition&&this.arena===mission(1).arena)this.expedition.operation=operation(1);
    for(const m of this.members.values()){
      resetSupport(m);delete m.vote;delete m.droneUsed;
      if(m.tank.role)m.tank.kit=kit();
      delete m.tank.cast;delete m.tank.chilled;delete m.tank.talents;delete m.offer;delete m.nextTalent;
      delete m.tank.tactic;delete m.nextTactic;delete m.rescueProgress;
      delete m.rescuedWave;delete m.rescues;delete m.dashRewarded;
    }
    this.phase='menu';this.lastStandWave=-1;this.deaths.clear();this.roster.clear();this.peak=1;for(const m of this.members.values()){m.tank.modules=[];m.tank.maxHp=tankStats(m.tank).maxHp;m.tank.lastDamageAt=0;m.tank.ramHits=[];m.tank.adrenaline=false;delete m.tank.knockback;}super.start(false);
    if(!this.pvp)this.obstacles=arenaObstacles(this.arena);
    this.resetWorld();
    for(const m of this.members.values())if(m.present){for(const k of personalKeys)m[k]=0;m.kills=m.damage=m.bestStreak=0;m.deadWave=-1;this.spawn(m,m.tank.maxHp);m.tank.controlEpoch=0;}
    this.events=this.events.filter(e=>e.type!=='line');
  }
  private travelTo(id:ArenaId){
    const run=this.expedition!;
    const pending=run.operation?this.deliveries.filter(d=>d.source==='boss'&&!d.landed):[];
    run.arena=id;
    run.recent=[...run.recent.slice(-5),id];
    this.obstacles=arenaObstacles(id);
    this.resetWorld();
    this.bullets=[];this.hazards=[];this.stopSupport();
    for(const m of this.members.values()){
      delete m.droneUsed;
      if(!m.present)continue;
      m.dashTime=0;
      this.spawn(m,m.tank.hp||m.pendingSpawnHP||50,{x:0,z:7});
      if([0,4,6].includes(id))m.tank.hp=Math.min(m.tank.maxHp,m.tank.hp+15);
      if(id===1&&m.tank.kit)m.tank.kit.next=0;
      if(id===5||id===8)this.inPlayer(m,()=>this.addCharge(12));
    }
    if(run.operation){
      const anchor=this.targetPlayers()[0]??{x:0,z:3};
      for(const delivery of pending){
        Object.assign(delivery,this.landingSpot(anchor,2,0));
        this.deliveries.push(delivery);
      }
    }
    // Keep unclaimed boss modules and their ownership on a clear patch of the new map.
    this.pickups=this.pickups.filter(p=>p.kind==='module');
    const spots:Point[]=[];
    for(const p of this.pickups){
      const origin=run.operation?this.targetPlayers()[0]:undefined;
      const spot=this.landingSpot(origin??{x:0,z:3},3,spots.length*2.4,spots);
      spots.push(spot);Object.assign(p,spot);delete p.flight;
    }
  }
  beginEclipse(standalone=false){
    const run=this.expedition!;
    delete run.operation;
    if(standalone)run.standalone=true;
    // Wave 68 is a stable internal id for one continuous survival encounter.
    this.deaths.clear();
    this.roster=new Set([...this.members.values()].filter(m=>m.present).map(m=>m.id));
    this.peak=Math.max(1,this.roster.size);run.eclipse=eclipse(this.peak);
    this.wave=FINALE+1;this.wavePlan=planWave(this.wave,run.arena);
    this.wavePlan.count=this.spawnIndex=this.remainingToSpawn=this.breakTime=this.spawnTimer=0;
    this.bullets=[];this.hazards=[];this.portals=[];this.enemies=[];this.capture=null;
    this.stopSupport();this.pickups=[];this.lootBatch=null;
    this.holiday={event:null,nextAt:20};
    for(const m of this.members.values()){
      resetSupport(m);m.dashTime=0;m.tank.controlEpoch=(m.tank.controlEpoch??0)+1;
      delete m.tank.knockback;
    }
  }
  override beginWave(destination:ArenaId|undefined=arrivalAt(this.wave+1)?.arena){
    const run=this.expedition,fork=run?.fork,previous=run?.operation;
    if(run){
      run.started=this.elapsed;run.downs=0;
      if(run.operation&&this.wave<FINALE){
        run.operation=operation(this.wave+1,run.operation.works);
        destination=mission(this.wave+1).arena;
      }
      delete run.fork;
      if(this.wave>0&&destination!==undefined&&destination!==run.arena)this.travelTo(destination);
      if(fork&&fork.wave===this.wave&&this.wave===FINALE){
        const {winner}=result(fork,this.members.values());
        for(const m of this.members.values())delete m.vote;
        if(winner)this.beginEclipse();
        else{delete run.operation;this.phase='over';this.breakTime=0;this.stopSupport();this.emit('over');}
        return;
      }
    }
    if(!this.pvp&&talentWave(this.wave))for(const m of this.members.values()){
      if(m.tank.recruit){
        if(m.present)m.tank.talents=training.slice(0,this.wave/5);
        continue;
      }
      // Keep the two most recent picks for offer rotation. Learned skills stay in the kit.
      const kept=m.present&&m.offer?m.tank.talents?.slice(-1)??[]:[];
      if(m.present&&m.offer){
        kept.push(m.offer[m.nextTalent??0]);
        if(m.tank.kit)grow(m,this.wave);
      }
      if(kept.length)m.tank.talents=kept;else delete m.tank.talents;
      delete m.offer;delete m.nextTalent;
    }
    const offer=offerAfter(this.wave);
    if(!this.pvp&&offer)for(const m of this.members.values()){
      if(m.present)m.tank.tactic=(m.tank.recruit?offerAfter(this.wave,true)!:offer)[m.nextTactic??0];
      else delete m.tank.tactic;
      delete m.nextTactic;
    }
    this.deaths.clear();this.roster=new Set([...this.members.values()].filter(m=>m.present).map(m=>m.id));this.peak=Math.max(1,this.roster.size);
    super.beginWave();
    if(run?.operation&&this.wave===9)this.obstacles=this.obstacles.filter(o=>!streetPassages.has(o.id));
    if(run?.operation&&this.wave===10)restorePassages(this,1,streetPassages);
    if(run?.operation?.boiler)this.obstacles=this.obstacles.filter(o=>o.id!==204);
    if(run?.operation?.arsenal){
      // The last port encounter uses the surviving stacks as crane loads.
      for(const o of this.obstacles)if(freight(o.id)){o.kind='crate';o.hp=180;}
    }
    if(run?.operation?.hurricane){
      this.obstacles=this.obstacles.filter(o=>!harbourPassages.has(o.id));
      for(const o of this.obstacles)if(o.id>=500&&o.id<512){o.kind='crate';o.hp=210;}
    }
    if(run?.operation&&this.wave===26){
      restorePassages(this,5,harbourPassages);
      for(const o of this.obstacles)if(o.id>=500&&o.id<512){o.kind='cover';o.hp=Infinity;}
    }
    if(run?.operation&&(this.wave===27||this.wave===28)){
      // Open a lane through the central freight. Only surviving stacks
      // become permanent again when the fight ends.
      for(const o of this.obstacles)if([500,501,502,503,506,507].includes(o.id)){
        o.kind=this.wave===27?'crate':'cover';o.hp=this.wave===27?140:Infinity;
      }
    }
    if(run?.operation&&(this.wave===18||this.wave===19||this.wave===20)){
      // Open the narrow western notch for the wider auger and its exit ring.
      if(this.wave===20)this.obstacles=this.obstacles.filter(o=>o.id!==605);
      // Never rebuild a felled stack under a player on the next wave.
      for(const o of this.obstacles){
        const stack=millStacks.find(t=>t.id===o.id);
        if(!stack)continue;
        o.kind=this.wave===19?'cover':'crate';o.hp=this.wave===19?Infinity:stack.hp;
      }
    }
    if(run?.operation?.works)prepareWorks(this,run.operation);
    if(run?.operation?.polar)prepareStation(this);
    if(run?.operation?.mine)prepareMine(this,run.operation);
    if(run?.operation&&this.wave>=61&&this.wave<=FINALE)prepareLaunch(this,run.operation,previous);
    this.remainingToSpawn=this.countFor(this.peak);this.wavePlan.count=this.remainingToSpawn;
    this.events=this.events.filter(e=>e.type!=='line');
  }
  override finishWave(){
    const op=this.expedition?.operation;
    if(this.breakTime>0||this.expedition?.eclipse||op?.settled)return;
    if(op){
      if(op.wreck&&op.tick-op.wreck.start<ticks(wreckTiming(op).choice)){
        // Once the last escort is gone, old shots must not turn the
        // victory scene into a loss. An already falling load still lands.
        if(!this.remainingToSpawn&&!this.enemies.length&&!this.portals.length){
          this.hazards=op.thunder||op.hurricane||op.pole?this.hazards.filter(h=>h.artillery?.style==='rocket'):[];
          this.bullets=this.bullets.filter(b=>b.owner!=='enemy');
        }
        return;
      }
      const row=mission(this.wave);
      if(row.finish==='timer-or-systems'&&(!sabotageComplete(op)||this.enemies.length))return;
      if(op.fort&&(!op.issued||this.enemies.length||this.portals.length))return;
      if(op.mine)clearWalls(this,op);
      op.settled=true;
      cancelAttack(op);
      this.score+=row.reward.bonus+row.reward.district;
      if(row.reward.repair){
        const wounded=this.targetPlayers().filter(t=>t.hp<t.maxHp).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0];
        if(wounded)this.launchPickup(wounded,'heal',{spot:this.landingSpot(wounded,1,0)});
      }
      if(row.reward.source==='wave'&&row.reward.family){
        const anchor=this.targetPlayers()[0]??this.lootParticipants()[0];
        if(anchor)this.dropBossLoot(anchor,row.reward.family);
      }
    }
    super.finishWave();
    const run=this.expedition;
    if(run){
      assess(run,this.wave,this.elapsed,[...this.members.values()].filter(m=>m.present&&m.connected&&!m.away));
      if(this.wave===FINALE)run.won=true;
      if(this.wave===FINALE)run.fork={wave:FINALE,maps:null,tie:0};
      for(const m of this.members.values())delete m.vote;
    }
    for(const m of this.members.values()){
      delete m.rescueProgress;delete m.tank.cast;
      if(m.tank.kit){delete m.tank.kit.circuit;clearAssault(m.tank.kit);}
      if(m.tank.kit){delete m.tank.kit.bonds;delete m.tank.kit.recentPair;delete m.tank.kit.field;delete m.tank.kit.delivery;delete m.tank.kit.airlift;delete m.tank.kit.wing;delete m.tank.kit.phantom;delete m.tank.kit.echo;}
      if(m.present&&m.tank.role&&talentWave(this.wave)){
        m.offer=talentOffer(m.tank.role,m.tank.talents?.at(-1),()=>this.random());
        if(m.tank.kit)roll(m,this.wave,run?.arena??0,()=>this.random());
      }
      if(m.present&&m.tank.hp<=0){m.charge=m.powerTime=m.rapidTime=m.streak=m.powerKills=0;this.spawn(m,50);}
    }
  }
  override advanceBreak(dt:number){
    const fork=this.expedition?.fork;
    if(this.expedition&&talentWindow(this.wave,this.breakTime)){
      const players=[...this.members.values()].filter(m=>m.present&&m.connected&&!m.away&&m.offer);
      if(players.length&&players.every(m=>m.nextTalent!==undefined))
        this.breakTime=Math.min(this.breakTime,tacticSeconds(this.wave)+2);
    }
    if(fork&&fork.locked===undefined){
      const tally=result(fork,this.members.values());
      if(tally.allVoted&&voting(this.wave,this.breakTime))
        this.breakTime=Math.min(this.breakTime,CHOICE_SECONDS.allVoted);
      if(this.breakTime-dt<=0)fork.locked=tally.winner;
    }
    super.advanceBreak(dt);
  }
  override pacing(){
    const pace=wavePacing(this.wave||1,this.peak);
    if(!this.expedition)return pace;
    // In a solo run let the first boss finish its opening move before the next portal.
    if(this.soloCrew&&!this.expedition.eclipse&&this.wave>=5&&this.spawnIndex>0&&this.spawnIndex<=this.wavePlan.bosses.length){
      pace.spawnInterval=3.5;
      return pace;
    }
    if(this.wave<6)return pace;
    const factor=(this.peak===1?1.18:this.peak>=3 ? 0.91 : 1)*(1-.05*this.expedition.pressure)*this.routeInterval();
    pace.spawnInterval*=factor;pace.captureInterval*=factor;
    return pace;
  }
  // Compensate for travel time, keeping the simultaneous enemy budget fixed.
  routeInterval(){
    if(!this.expedition)return 1;
    return 1/(1+(FIELDS[this.expedition.arena].ratio-1)*(.22+.055*this.peak));
  }
  countFor(n:number){
    const base=waveBudget(this.wave||1);
    if(!this.expedition||this.wave<6)return Math.min(24,Math.ceil(base*(1+.5*(n-1))));
    if(this.wave===FINALE)return 1;
    if(this.expedition.operation?.foundry)return millBudget(n)+this.expedition.pressure;
    if(this.expedition.operation&&this.wave===66)return 4+2*n;
    const cap=[0,18,24,28,32][n];
    const removed=reduction(this.wave);
    return Math.min(cap,Math.ceil(base*(1+.5*(n-1))))+this.expedition.pressure-removed;
  }
  multiplier(kind:EnemyKind,n=this.peak){
    if(ENEMY_META[kind].tier==='regular'){
      const massProduced=this.expedition?.operation?.foundry&&kind!=='juggernaut'&&(steelTank(kind)||dockTank(kind));
      return (this.expedition?.operation?.siege ? .56:massProduced ? 0.7 : 1)*(1+.35*(n-1));
    }
    if(!this.expedition)return 1+.65*(n-1);
    const op=this.expedition.operation;
    if(kind==='citadel'&&this.wave===FINALE)return citadelScale(n,this.expedition.pressure);
    const saw=op&&kind==='saw'?sawSpec(op.variant):undefined;
    if(this.wave<5)return saw?saw.health[n]:1+.65*(n-1);
    const solo=this.wave>30&&this.wave!==FINALE ? 0.6 : 0.78;
    const base=op?.foundry&&kind==='factory'?MILL.health[n]:op?.arsenal&&kind==='factory'?DOCK.health[n]:op?.pole&&kind==='hail'?POLE.health[n]:op?.vise&&kind==='barrier'?viseSpec(op.variant).health[n]:op&&kind==='squall'?rotarySpec(op.variant).health[n]:
      op&&kind==='drill'&&excavatorWave(this.wave)?boreSpec(op.variant).health[n]:saw?saw.health[n]:n===1?solo:1+.65*(n-1);
    return base*(1+this.expedition.pressure*(n===4 ? 0.07 : 0.035));
  }
  private raiseDifficulty(id:number){
    if(this.phase!=='playing'||this.breakTime>0||this.pvp)return;
    this.roster.add(id);const next=Math.min(4,Math.max(this.peak,this.roster.size));if(next===this.peak)return;
    if(this.expedition?.eclipse)this.expedition.eclipse.size=next;
    const siege=this.expedition?.operation?.siege;
    if(siege){
      const {hp,armor}=siegeDurability(next);
      for(const u of siege.units){
        u.hp=u.hp/siege.hp*hp;
        u.shield=u.shield/siege.armor*armor;
      }
      siege.hp=hp;siege.armor=armor;
    }
    if(!siege&&!this.capture&&!this.expedition?.eclipse&&!this.expedition?.operation?.base?.closed&&
      !((this.expedition?.operation?.foundry||this.expedition?.operation?.boiler)&&this.expedition.operation.issued))this.remainingToSpawn+=this.countFor(next)-this.countFor(this.peak);
    if(!siege?.omega?.pair)for(const e of this.enemies){const ratio=this.multiplier(e.kind,next)/this.multiplier(e.kind);e.hp*=ratio;e.maxHp*=ratio;}
    this.peak=next;
  }
  override createEnemy(kind:EnemyKind,p:Point,id?:number){
    const e=super.createEnemy(kind,p,id);
    if(this.expedition?.operation&&excavatorWave(this.wave)&&kind==='drill')e.excavator={heat:0,buried:false,vent:'closed'};
    if(this.expedition?.operation&&rangedKind(kind)){
      const target=this.targetPlayers().sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
      if(target)e.bodyAngle=e.angle=Math.atan2(target.x-p.x,target.z-p.z);
    }
    e.hp*=this.multiplier(kind);
    // Leave time for the first sweep against a solo driver with a charged weapon.
    const night=this.expedition?.eclipse;
    if(night){
      const level=stage(night);
      e.hp*=ENEMY_META[kind].tier==='regular' ? 0.55+.105*level : 0.16+.03*level;
    }else if(this.expedition&&!this.expedition.operation?.siege&&this.wave>=6&&ENEMY_META[kind].tier==='regular'&&!dockTank(kind)&&!steelTank(kind)){
      const chance=Math.min(.5,([2,3,7].includes(this.expedition.arena) ? .11:0)+.055+this.peak*.02+this.wave*.002+this.expedition.pressure*.025);
      if(this.random()<chance){
        e.elite=(['plated','swift','unstable'] as const)[Math.floor(this.random()*3)];
        if(e.elite==='plated')e.hp*=1.6;
      }
    }
    e.maxHp=e.hp;
    return e;
  }
  override addCharge(amount:number,fixed=false){
    if(this.player.hp<=0||this.powerTime>0||this.charge>=C.power.max)return;
    const k=this.player.kit;
    // Track hundredths without fractional HUD values or rounding every small hit.
    // Combo grants have an independent, fixed 2/5/8 cap.
    if(k&&this.expedition&&!fixed){
      const points=(k.hundredths??0)+amount*chargePercent(composition(this.members.values()));
      k.hundredths=points%100;
      amount+=Math.floor(points/100);
    }
    super.addCharge(amount);
    if(k&&this.charge===C.power.max)k.hundredths=0;
  }
  protected override scoutWing(dt:number,aim:Point){
    const m=this.members.get(this.player.id);
    if(!m||!supporting(m)||this.breakTime||this.opening)return [];
    return advanceWing(this,dt,aim,m);
  }
  protected override comboPierce(t:Tank){return shieldFire(this,t);}
  override creditArea(t:Tank,hits:number){
    const m=this.members.get(t.id);
    if(this.expedition&&m?.tank.kit)areaCredit(this,m,hits);
  }
  override markingScout(id:number){
    for(const m of this.members.values())if(markedUntil(m,id)>this.elapsed)return m.tank;
  }
  protected override squadTempo(){
    const k=this.player.kit;
    const rage=this.player.role==='assault'&&(k?.spec===0||this.wave>60)?1+Math.min(.4,this.streak*.04+(this.player.hp<this.player.maxHp*.4 ? .2:0)):1;
    return rage*(partner(this,this.player,7)?1.2:1);
  }
  protected override squadReloadRate(){
    if(!this.expedition||this.player.cooldown<=0)return 1;
    const m=this.members.get(this.player.id);
    const guard=m&&protector(this.members.values(),m);
    return (guard?.powerTime??0)>0?1-SUPPORT.domeSlowPercent/100:1;
  }
  protected override squadDamage(e:Enemy,source:number|undefined,direct:boolean,bullet?:Bullet,origin?:Point){
    const armor=e.shade?.type==='echo'?echoArmor(this,e):1;
    return armor*this.markBonus(e,source,direct,bullet,origin);
  }
  private markBonus(e:Enemy,source:number|undefined,direct:boolean,bullet?:Bullet,origin?:Point){
    if(!this.expedition||source===undefined)return 1;
    const shooter=this.members.get(source);
    if(!shooter)return 1;
    // A hit on a shield never reaches this hook. Splash cannot move a scout's focus.
    const own=this.soloCrew&&!this.expedition.eclipse&&markedUntil(shooter,e.id)>this.elapsed;
    if(direct&&shooter.tank.role==='scout'&&supporting(shooter))
      shooter.focusMark={id:e.id,until:this.elapsed+SUPPORT.markSeconds};
    // A hologram exposes bosses even for its owner. Multiple scouts cannot stack either bonus.
    let assist:Member|undefined, exposed=false;
    const boss=ENEMY_META[e.kind].tier!=='regular';
    for(const m of this.members.values()){
      if(markedUntil(m,e.id)<=this.elapsed)continue;
      if(boss&&m.lure&&m.lure.until>this.elapsed&&m.lure.ids.includes(e.id))exposed=true;
      if(!this.soloCrew&&m!==shooter)assist??=m;
    }
    if(assist?.tank.kit)assist.tank.kit.assists++;
    if(direct&&shooter.tank.role==='assault'&&shooter.tank.kit){
      if(boss)bossCredit(this,shooter,e.id);
      else if(shooter.tank.kit.work)shooter.tank.kit.work.chain=0;
    }
    return 1+(exposedSide(e,origin??shooter.tank,this.elapsed,bullet)?ASSAULT.bonus:0)+(own ? 0.15 : 0)+(assist?SUPPORT.mark:0)+(exposed?SUPPORT.bossMark:0);
  }
  override activatePower(predict=false){
    if(!super.activatePower())return false;
    const t=this.player;
    if(t.kit&&!predict){delete t.kit.circuit;delete t.kit.heat;}
    if(t.kit&&this.wave>20){
      t.kit.next=0;t.kit.power=0;
      if(this.wave>50)t.kit.bonus=Math.max(20,t.kit.bonus);
    }
    if(this.soloCrew&&t.role==='scout')t.hp=Math.min(t.maxHp,t.hp+20);
    if(this.expedition&&t.role==='scout'){
      const scout=this.members.get(t.id);
      if(scout&&supporting(scout)){
        const ids=this.enemies.filter(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&this.lineOfSight(t,e,.05))
          .slice(0,SUPPORT.scanLimit).map(e=>e.id);
        if(ids.length)scout.scan={ids,until:this.elapsed+SUPPORT.markSeconds};
      }
    }
    if(this.soloCrew&&t.role==='guardian'&&hasTalent(t,'canopy'))this.dashCooldown=0;
    // Client prediction only drives the player. The host owns the terrain and damage.
    if(!predict&&this.fortressActive)repel(this,t,'deploy');
    return true;
  }
  override activateDash(input:Input){
    if(!super.activateDash(input))return false;
    const m=this.members.get(this.player.id);
    if(m&&!this.pvp){delete m.dashRewarded;if(m.tank.role==='guardian')repel(this,m.tank,'dash');}
    return true;
  }
  override damagePlayer(amount:number,source?:number,weapon?:string,incoming?:IncomingHit){this.damageTank(this.player,amount,source,weapon,incoming);}
  override damageTank(t:Tank,amount:number,source?:number,weapon?:string,incomingFrom?:IncomingHit){
    const m=this.members.get(t.id);if(!m||!m.present||t.hp<=0||amount<=0||this.phase!=='playing')return;
    const gift=holidayShield(this.holiday.event??undefined,this.elapsed,t);
    if(!this.pvp&&m.dashTime>0&&!m.dashRewarded&&m.powerTime<=0&&m.shield<=0&&gift!==1){
      m.dashRewarded=true;
      if(t.role==='scout'&&t.kit){
        const d=t.kit.dodge??={ready:0,double:false,spare:false,count:0,streak:0,last:0};
        d.count++;d.double=true;
        d.streak=this.elapsed-d.last<=5?Math.min(4,d.streak+1):1;
        d.last=this.elapsed;
        this.score+=25*(d.streak-1);
        if(d.ready<=this.elapsed){
          d.spare=!!t.extraDash;t.extraDash=true;d.ready=this.elapsed+3;
        }
      }
      this.inPlayer(m,()=>{
        const before=this.charge;
        this.addCharge(EVADE.charge+(hasTalent(t,'reflex')?5:0));
        this.dashCooldown=Math.max(0,this.dashCooldown-EVADE.refund);
        this.emit('evade',t,undefined,undefined,{actorId:m.id,amount:this.charge-before});
      });
    }
    const guard=this.expedition?protector(this.members.values(),m):undefined;
    const bubble=this.expedition&&barrier(this,t);
    const assault=this.expedition&&t.role==='assault';
    const protectedByPower=m.powerTime>0&&!assault;
    const personalShield=m.shield>0||m.dashTime>0;
    if(bubble?.tank.kit&&!personalShield&&!protectedByPower){
      absorb(bubble,amount);
      this.emit('shield',t,undefined,'roma',{target:t.id,source});return;
    }
    if(guard?.tank.kit&&!personalShield&&!protectedByPower)absorb(guard,amount*(guard.powerTime>0?1:SUPPORT.guard));
    const fortress=this.expedition&&t.role==='guardian'&&m.powerTime>0;
    if(personalShield||protectedByPower&&!fortress||gift===1||(guard?.powerTime??0)>0){this.emit('shield',t,undefined,'roma',{actorId:t.id,source,target:t.id,damage:0,weapon});return;}
    if(guard&&this.elapsed>=(guard.guardReadyAt??0)){
      guard.guardReadyAt=this.elapsed+SUPPORT.chargeDelay;
      this.inPlayer(guard,()=>this.addCharge(1));
    }
    if(this.expedition?.eclipse&&source!==undefined&&source>0)
      amount=echoHit(this,t,source,weapon,amount);
    let incoming=amount*(1-gift)*(guard?1-SUPPORT.guard:1)*(this.districtBonus(t)===7 ? 0.75 : 1)*(hasTalent(t,'plating') ? 0.88 : 1)*(t.tactic==='guard' ? 0.8 : 1);
    const armorSide=assault&&incomingFrom&&(incomingFrom.x||incomingFrom.z)
      ?hullSide(t.bodyAngle,incomingFrom.x,incomingFrom.z):undefined;
    if(armorSide)incoming*=armorMultiplier(armorSide,m.powerTime>0);
    if(fortress){absorb(m,incoming*.9);incoming*=.1;}
    if(m.reserve&&m.reserve.until>this.elapsed){
      const absorbed=Math.min(incoming,m.reserve.hp);
      incoming-=absorbed;m.reserve.hp-=absorbed;
      if(m.reserve.hp<=0)delete m.reserve;
      if(!incoming){this.emit('shield',t,undefined,'roma',{actorId:t.id,source,target:t.id,damage:0,weapon});return;}
    }
    if(t.kit?.dodge)t.kit.dodge.streak=0;
    const damage=Math.min(t.hp,incoming);t.hp-=damage;t.lastDamageAt=this.elapsed;m.streak=0;
    this.emit('hit',t,undefined,'roma',{actorId:t.id,source,target:t.id,damage,weapon,hpAfter:t.hp,maxHp:t.maxHp,armorSide,...hitDirection(incomingFrom)});
    if(t.hp===0){
      if(this.expedition){
        this.expedition.downs++;
        if(this.soloCrew&&t.role==='engineer'&&!m.droneUsed){
          m.droneUsed=true;t.hp=RESCUE.hp;m.shield=RESCUE.shield;
          t.controlEpoch=(t.controlEpoch??0)+1;
          this.emit('rescue',t,'Дрон восстановил танк',undefined,{actorId:m.id,target:m.id,amount:t.hp});
          return;
        }
      }
      if(!this.pvp&&m.rescuedWave!==this.wave)m.rescueProgress=0;
      if(t.kit){t.kit.hundredths=0;if(t.role==='assault')delete t.kit.field;clearAssault(t.kit);}
      resetSupport(m);t.adrenaline=false;t.controlEpoch=(t.controlEpoch??0)+1;this.deaths.add(t.id);m.deadWave=this.wave;m.powerTime=m.charge=m.rapidTime=m.dashTime=m.powerKills=0;this.emit('explode',t,undefined,'roma',{actorId:t.id,target:t.id,tier:'mini'});}
  }
  override rewardCover(id:number){
    const m=this.members.get(id);
    if(m&&m.present&&m.tank.hp>0)this.inPlayer(m,()=>this.addCharge(7,true));
  }
  override creditHit(b:Bullet,damage:number){
    const m=this.members.get(b.source??0);
    if(m){m.damage+=damage;recordHeat(this,m,b);this.inPlayer(m,()=>this.addCharge(1));}
  }
  override killEnemy(e:Enemy,owner:'roma'|'lev'='roma',source?:number){
    if(!this.enemies.includes(e)||rescueEcho(this,e))return;
    if(e.rebuilt)return super.killEnemy(e,owner,source);
    const m=this.members.get(source??this.player.id);
    if(this.expedition&&m){
      for(const q of this.members.values())if(q!==m&&q.tank.kit&&markedUntil(q,e.id)>this.elapsed){
        contribution(q).marked++;reward(this,q,2);break;
      }
    }
    if(e.elite==='unstable')this.addHazard(e,e,2.7,1.15,20);
    if(m)this.inPlayer(m,()=>{
      super.killEnemy(e,owner,source);m.kills++;
      if(e.elite)this.addCharge(3);
      const pad=this.districtBonus(m.tank);
      if(pad===2)this.addCharge(5);
      if(pad===6&&m.tank.hp>0)m.tank.hp=Math.min(m.tank.maxHp,m.tank.hp+6);
      if(hasTalent(m.tank,'momentum'))this.addCharge(2);
      if(m.tank.hp<=0)this.streak=0;
      else if(m.tank.tactic==='energy')this.addCharge(4);
      else if(m.tank.tactic==='salvage')m.tank.hp=Math.min(m.tank.maxHp,m.tank.hp+4);
      m.bestStreak=Math.max(m.bestStreak,this.streak);
    });
    else super.killEnemy(e,owner,source);
    if(this.expedition?.eclipse)shadeDeath(this,e,this.expedition.eclipse);
  }
  override updateCapture(dt:number){
    const point=this.capture;if(!point)return;
    const m=[...this.members.values()].find(m=>m.present&&m.tank.hp>0&&Math.hypot(m.tank.x-point.x,m.tank.z-point.z)<B.capture.radius);
    if(m)this.inPlayer(m,()=>super.updateCapture(dt));
    else{point.status=this.enemies.some(e=>Math.hypot(e.x-point.x,e.z-point.z)<B.capture.radius+C.enemy[e.kind].radius)?'contested':'away';}
  }
  // One helper can cover one wreck at a time. More helpers never shorten the timer.
  private advanceRescues(dt:number){
    const fallen:Member[]=[];
    for(const m of this.members.values())if(m.rescueProgress!==undefined&&m.deadWave===this.wave&&m.tank.hp<=0)fallen.push(m);
    if(!fallen.length)return;
    const helping=new Map<Member,Member>();
    // Give engineers first choice of a nearby wreck, regardless of join order.
    const helpers=[...this.members.values()].sort((a,b)=>Number(b.tank.role==='engineer')-Number(a.tank.role==='engineer'));
    for(const helper of helpers){
      if(!helper.present||!helper.connected||helper.away||helper.tank.hp<=0)continue;
      let nearest:Member|undefined, distance:number=RESCUE.radius;
      for(const m of fallen){
        if(!m.present||!m.connected||m.away||helping.has(m))continue;
        const d=Math.hypot(m.tank.x-helper.tank.x,m.tank.z-helper.tank.z);
        if(d<=distance&&this.lineOfSight(helper.tank,m.tank,.05)){nearest=m;distance=d;}
      }
      if(nearest)helping.set(nearest,helper);
    }
    for(const m of fallen){
      const helper=helping.get(m);
      const speed=helper?.tank.role==='engineer'?SUPPORT.rescueSpeed:1;
      m.rescueProgress=helper?Math.min(RESCUE.seconds,(m.rescueProgress??0)+dt*speed):Math.max(0,(m.rescueProgress??0)-2*dt);
      if(!helper||m.rescueProgress<RESCUE.seconds-1e-8)continue;
      this.rescue(m,helper);
    }
  }
  private rescue(m:Member,helper:Member){
    if(!this.spawn(m,RESCUE.hp,m.tank))return false;
    m.rescuedWave=this.wave;m.shield=RESCUE.shield;
    helper.rescues=(helper.rescues??0)+1;
    if(this.expedition?.eclipse)this.expedition.eclipse.saves++;
    for(const ally of this.members.values())ally.tank.adrenaline=false;
    this.emit('rescue',m.tank,undefined,undefined,{actorId:helper.id,target:m.id,amount:RESCUE.hp});
    return true;
  }
  protected override blockFlight(h:Hazard,dt:number){
    return !!this.expedition&&interceptFlight(this,h,dt);
  }
  protected override blockProjectile(b:Bullet,end:Point,before:number){
    return !!this.expedition&&interceptGuard(this,b,end,before);
  }
  protected override priorityTarget(e:Enemy){
    if(!this.expedition||ENEMY_META[e.kind].tier!=='regular')return;
    let nearest:Tank|undefined,range=16;
    for(const m of this.members.values()){
      if(m.tank.role!=='guardian'||m.powerTime<=0||!supporting(m))continue;
      const d=Math.hypot(m.tank.x-e.x,m.tank.z-e.z);
      if(d<range&&this.lineOfSight(e,m.tank,.05)){nearest=m.tank;range=d;}
    }
    return nearest;
  }
  protected override concealed(t:Tank){
    if(t.role==='scout'&&(this.members.get(t.id)?.powerTime??0)>0)return true;
    for(const m of this.members.values()){
      const f=m.tank.kit?.field;
      if(f&&m.tank.role==='scout'&&m.tank.kit?.mods[50]===0&&supporting(m)&&
        f.until>this.elapsed&&Math.hypot(f.x-t.x,f.z-t.z)<=f.r)return true;
    }
    return false;
  }
  private advanceRepairs(dt:number,burst?:Member){
    for(const m of this.members.values()){
      if(!m.present)continue;
      const t=m.tank;
      if(t.hp<=0){
        if(burst&&m.connected&&!m.away&&m.rescueProgress!==undefined&&m.deadWave===this.wave&&m.rescuedWave!==this.wave)this.rescue(m,burst);
        continue;
      }
      if(t.hp>=t.maxHp&&!burst)continue;
      let rate=0,medic:Member|undefined;
      const quiet=this.elapsed-(t.lastDamageAt??0);
      if(this.breakTime<=0&&t.hp<t.maxHp){
        if(this.soloCrew&&t.role==='engineer'&&quiet>=(hasTalent(t,'field')?1:3))
          rate=hasTalent(t,'patch')?3:2;
        for(const other of this.members.values()){
          const ally=other.tank;
          if(other===m||!supporting(other)||ally.role!=='engineer')continue;
          if(Math.hypot(ally.x-t.x,ally.z-t.z)<=repairRadius(ally)&&this.lineOfSight(ally,t,.05)){medic=other;
            rate=Math.max(rate,(quiet>=3?2:1)+(hasTalent(ally,'patch')?1:0));}
        }
      }
      const heal=burst?burstArmor(burst.tank):0;
      if(heal&&!this.soloCrew){
        const excess=Math.min(SUPPORT.reserve,heal-(t.maxHp-t.hp));
        if(excess>0&&excess>=(m.reserve?.hp??0))
          m.reserve={hp:excess,until:this.elapsed+SUPPORT.reserveSeconds};
      }
      if(t.hp<t.maxHp&&(rate||heal)){
        const owner=(burst??medic)?.tank.kit;
        if(owner)owner.repaired+=Math.min(t.maxHp-t.hp,rate*dt+heal);
        t.hp=Math.min(t.maxHp,t.hp+rate*dt+heal);
        m.repairingUntil=this.elapsed+(heal ? .6 : .18);
      }
    }
  }
  protected advanceCrewHoliday(members:Iterable<Member>=this.members.values()){
    if(!this.expedition?.operation?.siege&&this.elapsed>=this.holiday.nextAt)this.updateHoliday(Array.from(members).filter(m=>m.present&&m.connected).map(m=>m.tank));
  }
  updateAll(dt:number,inputs:Map<number,Input>){
    if(this.phase==='dying'){super.update(dt,emptyInput());return;}if(this.phase!=='playing')return;
    this.tick++;this.elapsed+=dt;
    const night=this.expedition?.eclipse;
    if(night){
      if(!advanceEclipse(this,night,dt))return;
      const now=seconds(night),last=night.blackout;
      if(now>=FIRST_DARK&&(!last||now>=last.at+last.duration+2)){
        // Independent rolls keep enemy spawns and drops on the same RNG stream.
        let salt=670;
        night.blackout=nextBlackout(now,last,()=>this.holidayRandom(salt++));
      }
    }else this.advanceCrewHoliday();
    animateDistrict(this,[...this.members.values()].filter(m=>m.present&&m.connected&&!m.away&&m.tank.hp>0).map(m=>m.tank),dt);
    this.advanceSupport(dt);this.advanceLoot(dt);
    const arrival=this.expedition?.operation;
    const pair=arrival?.siege?.omega?.pair;
    if(arrival&&orbitAge(arrival)>=0&&(!pair||pair.finished)&&this.targetPlayers().length){
      // The crew can still drive, dash and collect repairs. Freeze attacks,
      // reinforcements and the ordinary end-of-wave / reward path together.
      for(const m of this.members.values())if(m.present&&m.tank.hp>0){
        expireSupport(m,this.elapsed);m.shield=Math.max(0,m.shield-dt);
        const input=inputs.get(m.id)??emptyInput();
        this.inPlayer(m,()=>{
          this.updateControlled(dt,{...emptyInput(),tankDrive:input.tankDrive,x:input.x,z:input.z,aim:input.aim,dash:input.dash});
          this.updatePickups(0);
        });
      }
      arrival.tick++;
      if(!pair){
        advanceOrbit(this,arrival);
        if(orbitAge(arrival)===ORBIT.ready+1&&arrival.siege!.omega!.crew<=2)releasePair(this,arrival);
      }
      this.bullets=[];this.hazards=[];
      return;
    }
    if(this.targetPlayers().length!==1)for(const t of this.lootParticipants())t.adrenaline=false;
    let burst:Member|undefined;
    const accelerated=this.expedition&&composition(this.members.values())===4;
    for(const m of this.members.values())if(m.present){
      if(accelerated&&m.tank.kit&&m.tank.kit.next>this.elapsed)m.tank.kit.next-=dt*.05;
      expireSupport(m,this.elapsed);m.shield=Math.max(0,m.shield-dt);
      const choice=inputs.get(m.id)?.tactic;
      if(!this.pvp&&this.breakTime>0&&m.connected&&!m.away&&validChoice(choice)&&choice.wave===this.wave){
        const talents=talentWindow(this.wave,this.breakTime);
        const ballot=this.expedition?.fork&&voting(this.wave,this.breakTime);
        if(choice.route){if(ballot)m.vote=choice.slot;}
        else if(choice.talent){
          if(talents&&m.offer)m.nextTalent=choice.slot;
        }
        else if(!ballot&&!talents)m.nextTactic=choice.slot;
      }
      let discharge=false;
      const finale=m.tank.role==='artillery'&&m.powerTime>0&&m.powerTime<=dt;
      const canTrigger=m.tank.role==='engineer'&&m.powerTime<=dt;
      if(m.tank.hp>0)this.inPlayer(m,()=>{
        const before=this.powerTime;
        this.updateControlled(dt,inputs.get(m.id)??{...emptyInput(),aim:{x:m.tank.x+Math.sin(m.tank.angle),z:m.tank.z+Math.cos(m.tank.angle)}});
        discharge=!!this.expedition&&m.tank.role==='guardian'&&fortressDischarge(before,this.powerTime)&&supporting(m);
        this.updatePickups(0);
      });
      else{m.dashCooldown=Math.max(0,m.dashCooldown-dt);if(m.deadWave<0)this.spawn(m,m.pendingSpawnHP??50);}
      if(finale)thunderFinale(this,m);
      if(discharge)repel(this,m.tank,'fortress');
      if(!this.pvp&&m.tank.kit)abilities(this,m,inputs.get(m.id));
      if(canTrigger&&m.powerTime>0&&(!burst||hasTalent(m.tank,'reboot')))burst=m;
    }
    if(!this.pvp){
      for(const m of this.members.values())if(m.tank.kit?.heat)overdrive(this,m,!!inputs.get(m.id)?.power);
      this.advanceRepairs(dt,burst);
      for(const m of this.members.values())if(m.present&&m.tank.kit?.bonds)advancePairs(this,m);
      for(const m of this.members.values())if(m.present&&m.tank.role==='engineer'&&m.tank.kit){
        serviceDrones(this,m,!!inputs.get(m.id)?.power,q=>this.rescue(q,m));
        flyDrones(this,m);
      }
    }
    this.refreshLootRights();
    if(this.targetPlayers().length!==1)for(const t of this.lootParticipants())t.adrenaline=false;
    if(this.breakTime>0){this.updateBullets(dt);this.advanceBreak(dt);return;}
    const visible=night?this.targetPlayers().filter(t=>!this.concealed(t)):undefined;
    const op=this.expedition?.operation;
    if(op)op.tick++;
    if(op?.arsenal)trackDrivers(op.arsenal,op.tick,this.targetPlayers());
    if(op?.wreck&&op.tick-op.wreck.start===ticks(wreckTiming(op).clear)){
      this.announce('boss');
      const delivery=this.deliveries.find(d=>d.source==='boss');
      if(delivery)this.emit('supply',delivery,'Ремонт с воздуха через 5 с');
    }
    if(op?.thunder)advanceThunder(this,op);
    if(op?.hurricane)advanceHurricane(this,op);
    if(op?.works)advanceWorks(this,op);
    if(op?.polar)updateStation(this,op);
    if(op?.mine)advanceMine(this,op);
    if(op?.base)advanceLaunch(this,op);
    if(op&&pair)advancePair(this,op);
    for(const e of this.enemies){
      if(pair||op?.foundry&&!this.enemies.includes(e))continue;
      if(op&&ENEMY_META[e.kind].tier!=='regular'){
        advancePrincipal(this,e,op,dt);
        continue;
      }
      if(op?.siege&&driveOut(e,op))continue;
      if((e.chilled??0)>this.elapsed&&ENEMY_META[e.kind].tier==='regular'&&this.tick%2)continue;
      if(!night&&ENEMY_META[e.kind].tier!=='regular')trial(this,e);
      if(e.shade&&visible)updateShade(this,e,dt,visible);
      else this.updateEnemy(e,dt);
    }
    for(const e of this.enemies)for(const q of this.enemies)if(q.id<e.id&&!(op?.foundry&&e.kind==='factory')&&!q.excavator?.buried&&!(op?.fort&&e.kind==='citadel')&&op?.melee?.source!==e.id&&op?.ranged?.source!==e.id&&op?.production?.cycle?.source!==e.id){const d=Math.hypot(e.x-q.x,e.z-q.z);const radius=radiusOf(e.kind,!!op,this.wave);if(d<radius+radiusOf(q.kind,!!op,this.wave))this.move(e,(e.x-q.x||.1)/Math.max(d,.1)*dt*2,(e.z-q.z)/Math.max(d,.1)*dt*2,radius);}
    this.updateBullets(dt);this.updateHazards(dt);
    const salvo=op?.ranged;
    if(op&&salvo?.kind==='hail'&&salvo.orbital&&op.tick>=salvo.end)salvo.orbital.armed=false;
    if(op?.production&&this.phase==='playing')settleBatch(this,op);
    for(const m of this.members.values())if(m.tank.role==='guardian'&&m.powerTime<=0&&supporting(m))repel(this,m.tank,'wave');
    for(const m of this.members.values())if(m.present)supportCredit(this,m);
    if(!this.targetPlayers().length){this.deaths.clear();this.phase='dying';this.stopSupport();this.deathTime=.8;return;}
    const alive=this.targetPlayers();
    if(alive.length===1&&this.lastStandWave!==this.wave&&[...this.deaths].some(id=>this.members.get(id)?.present)){
      this.lastStandWave=this.wave;alive[0].adrenaline=true;this.emit('lastStand',alive[0],undefined,undefined,{actorId:alive[0].id,callout:'lastStand'});
    }
    this.deaths.clear();
    this.advanceRescues(dt);
    this.updateCapture(dt);if(this.breakTime>0)return;
    if(op?.base&&this.wave===65)secureLaunch(this,op);
    for(const p of this.portals){
      p.remaining-=dt;
      if(p.remaining<=0){
        const e=this.createEnemy(p.kind,{x:p.x,z:p.z},p.id);
        if(night&&p.shade)infect(this,e,p.shade);
        this.enemies.push(e);
      }
    }
    this.portals=this.portals.filter(p=>p.remaining>0);
    if(night)return;
    const row=op&&mission(this.wave);
    const escort=op&&row&&this.spawnIndex>=this.wavePlan.bosses.length;
    // Hold the next escort portal during a saw or battery fight so there is room to dodge.
    const congested=(row?.boss==='saw'||!!op?.thunder||!!op?.hurricane||!!op?.pole)&&!op?.issued&&this.enemies.length+this.portals.length>this.peak;
    const supplying=op?.foundry&&!op.issued||op?.arsenal&&!op.issued&&Math.max(op.production!.batches,op.production!.built.length)<capacity(op.variant,this.peak);
    // Leave room for both conveyors and keep a batch in reserve for phase two.
    const shop=op?.boiler&&!op.issued&&(this.enemies.length+this.portals.length>this.peak+1||
      this.remainingToSpawn<=Math.max(0,capacity(1,this.peak)-op.production!.built.length-op.production!.stopped));
    const holding=escort&&(shop||supplying||congested||op.tick<op.escortsAt||row.boss&&!op.firstDone||op.changingUntil!==undefined);
    this.spawnTimer-=dt;
    const held=op?.production?reserved(op.production):0;
    const defended=row?.terrain==='supply-junction'&&this.spawnIndex>=row.escort.groupSize*2;
    const full=held>0&&this.enemies.length+this.portals.length+held>=this.pacing().maxActive;
    if(!holding&&!defended&&!full&&(this.capture||this.remainingToSpawn>held)&&this.spawnTimer<=0){
      const queued=this.queueEnemy();
      this.spawnTimer=queued?(this.capture?this.pacing().captureInterval:this.pacing().spawnInterval):.3;
      if(queued&&escort&&(this.spawnIndex-this.wavePlan.bosses.length)%row.escort.groupSize===0){
        const pause=this.soloCrew&&row.boss?1.5:row.escort.pause;
        op.escortsAt=op.tick+ticks(this.spawnTimer+pause);
      }
    }
    if(row?.finish==='timer-or-systems'){
      if(op&&sabotageComplete(op)&&!this.enemies.length)this.finishWave();
    }else if(!this.capture&&this.remainingToSpawn===0&&!this.enemies.length&&!this.portals.length
      &&!op?.works?.spans.some(t=>t>0)&&!op?.mine?.loads.some(t=>t>0))this.finishWave();
    if(orbitAge(op)<0)this.checkEmergency();
  }
  state():BattleState{return {life:this.life,...(this.expedition&&{expedition:this.expedition}),...(this.intercept&&{intercept:this.intercept}),...(this.sector&&{sector:this.sector}),...(this.race&&{race:this.race}),holiday:this.holiday,phase:this.phase,wave:this.wave,score:this.score,elapsed:this.elapsed,breakTime:this.breakTime,remaining:this.remainingToSpawn,peak:this.peak,players:[...this.members.values()].filter(m=>m.present),enemies:this.enemies,bullets:this.bullets,portals:this.portals,hazards:this.hazards,deliveries:this.deliveries,repairZone:this.repairZone,emergencyReadyAt:this.emergencyReadyAt,lootBatch:this.lootBatch,pickups:this.pickups,obstacles:this.obstacles,capture:this.capture};}
}

interface CoopCheckpointData {
  members: Member[]; peak: number; roster: number[]; lastStandWave: number;
  deaths: number[]; tick: number; eventSequence: number;
}
export type CoopCheckpoint = SimulationCheckpoint & { coop: CoopCheckpointData; intercept?: InterceptState; sector?: SectorState; race?: RaceState };
