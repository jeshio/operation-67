import { readPlan } from '../src/challenge';
import { RACE, RACE_TEAMS, raceCategory } from '../src/race';
import { isYard, yardSetup, type YardSetup } from '../src/intercept';
import { available, isPilot, isRole, rewardRole, validUnlocks, type Pilot, type Role } from '../src/roles';
import { isBattleMode, minPlayers, type BattleMode } from '../src/battle-mode';
import { randomBytes } from 'node:crypto';
import { NET } from '../src/net/config';
import { validCheckpoint } from '../src/net/host';
import { matches, type Envelope, type BattleCheckpoint, type Commit, type HealthReport, type HostAssignment, type Participant, type PresenceEvent, type RoomInfo } from '../src/protocol';
export interface CoordinatorHooks {
  send(id:number,type:string,payload:unknown):void;
  broadcast(type:string,payload:unknown):void;
  changed(info:RoomInfo):void;
  closed():void;
}
interface Seat extends Participant {unlockedRoles:Role[]; campaignRole:Pilot; identity:string; disconnectedAt:number|null; health:HealthReport; healthAt?:number; failedAt:number; benchmarkAt?:number; jitterMs?:number;}
export class BattleCoordinator {
  readonly seats=new Map<number,Seat>();readonly checkpoints:BattleCheckpoint[]=[];
  readonly info:RoomInfo; private nextId=-1;private presence=0;
  leaseUntil=0;private inactiveAt:number|null=null;private recoveringAt:number|null=null;
  private prepareAt=0;private prepareNonce='';private soloRetry=false;private handoffTarget=0;private nextRound:number|null=null;
  private victors?:number[];
  private countdownAt:number|null=null;private bestSince=0;private bestId=0;private lastHostChange=-Infinity;
  private currentYard?:YardSetup;
  checkpointAt=0;lastReason='created';
  constructor(matchId:string,code:string,isPublic:boolean,private hooks:CoordinatorHooks,private now=()=>performance.now(),battleMode:BattleMode='coop'){
    const autoCountdown=isPublic&&battleMode==='coop';
    this.info={revision:0,reason:'created',matchId,code,public:isPublic,owner:0,round:0,battleMode,yardFormat:'pairs',yardPartner:0,nextMode:null,countdown:autoCountdown?3:null,host:0,backup:0,hostEpoch:0,stage:'waiting',players:[]};
    if(autoCountdown)this.countdownAt=this.now()+3000;
  }
  private publish(){this.info.reason=this.lastReason;this.info.revision++;this.info.players=[...this.seats.values()].filter(p=>p.present).map(({id,name,skin,role,plan,connected,foreground,present,sessionId,yardVote})=>({id,name,skin,role,plan,connected,foreground,present,sessionId,yardVote:yardVote??-1}));this.hooks.changed(structuredClone(this.info));}
  private announce(p:Seat,kind:PresenceEvent['kind']){this.hooks.broadcast('presence',{id:++this.presence,playerId:p.id,name:p.name,kind});}
  join(identity:string,name:string,skin:number,foreground=true,sessionId?:string,role:Pilot='recruit',unlockedRoles:Role[]=[]):number {
    let p=[...this.seats.values()].find(p=>p.identity===identity);
    if(!p?.present&&this.presentCount>=NET.players)throw Error('FULL');
    if(!p&&this.seats.size>=NET.maxIdentities)throw Error('FULL');
    const used=new Set([...this.seats.values()].filter(s=>s.present&&s!==p).map(s=>s.name));let display=name;
    for(let n=2;used.has(display);n++)display=`${name.slice(0,12)} ·${n}`;
    const returning=!!p?.present;
    if(!validUnlocks(unlockedRoles))throw Error('INVALID');
    const campaignRole=available(role,unlockedRoles)?role:'recruit';
    role=this.info.battleMode==='coop'?campaignRole:isRole(role)?role:'assault';
    if(!p){p={id:this.nextId--,identity,name:display,skin,role,campaignRole,unlockedRoles:[...unlockedRoles],connected:true,foreground,present:true,disconnectedAt:null,health:{foreground,stepP95:null,serverRtt:null,links:[]},failedAt:-Infinity};this.seats.set(p.id,p);}
    Object.assign(p,{name:display,skin,connected:true,foreground,present:true,disconnectedAt:null,sessionId});p.health.foreground=foreground;
    if(!this.seats.get(this.info.owner)?.connected)this.info.owner=p.id;
    if(!returning&&this.info.battleMode==='eclipse'&&this.countdownAt!==null&&this.countdownAt-this.now()>3000){
      this.countdownAt=this.now()+60000;this.info.countdown=60;
    }
    delete p.benchmarkAt;delete p.healthAt;delete p.jitterMs;
    p.health={foreground,stepP95:null,serverRtt:null,links:[]};
    this.inactiveAt=null;this.publish();this.announce(p,returning?'returned':'joined');
    return p.id;
  }
  get presentCount(){return [...this.seats.values()].filter(p=>p.present).length;}
  recentSeat(identity:string){
    if(this.info.stage==='closed')return;
    const seat=[...this.seats.values()].find(p=>p.identity===identity);
    if(!seat)return;
    if(seat.present&&(seat.connected||seat.disconnectedAt!==null&&this.now()-seat.disconnectedAt<NET.reconnectMs))return 'reserved';
    if(seat.disconnectedAt!==null)return 'released';
  }
  disconnect(id:number,leave=false){const p=this.seats.get(id);if(!p)return;p.connected=false;p.foreground=false;p.disconnectedAt=leave?null:this.now();if(leave)p.present=false;
    if(this.info.owner===id)this.info.owner=[...this.seats.values()].find(q=>q.connected&&q.present)?.id??id;
    this.announce(p,leave?'left':'lost');this.publish();if(this.info.host===id)this.recover('host-disconnected');}
  health(id:number,report:HealthReport){const p=this.seats.get(id);if(!p||!p.connected)return;
    const prev=p.health.serverRtt;
    if(prev!==null&&report.serverRtt!==null&&p.healthAt!==undefined&&this.now()-p.healthAt<=NET.sampleWindowMs){
      p.jitterMs=.7*(p.jitterMs??0)+.3*Math.abs(report.serverRtt-prev);
    }else delete p.jitterMs;
    const changed=p.foreground!==report.foreground;p.health=report;p.healthAt=this.now();p.foreground=report.foreground;
    if(changed){this.publish();if(!p.foreground&&this.info.host===id)this.handoff(0,'host-background');}
  }
  start(id:number){
    if(id!==this.info.owner||this.countdownAt!==null||this.nextRound!==null)return;
    const phase=this.roundCore()?.phase??'menu';
    if(!['menu','over'].includes(phase)||!this.canPlay(this.info.nextMode??this.info.battleMode))return;
    this.beginCountdown(this.info.battleMode==='eclipse'?60:3);
  }
  private beginCountdown(seconds=3){this.countdownAt=this.now()+seconds*1000;this.info.countdown=seconds;this.publish();}
  chooseYard(id:number,request:unknown){
    const p=this.seats.get(id);
    if(!p?.connected||!p.present||!p.foreground||this.nextRound!==null||this.info.stage!=='running'
      ||this.info.nextMode||!['intercept','sector','race'].includes(this.info.battleMode??'')||(this.info.round!==0&&this.roundCore()?.phase!=='over'))return;
    const c=request as (Pick<RoomInfo,'matchId'|'round'|'hostEpoch'>&{vote?:unknown;format?:unknown;partner?:unknown})|null;
    if(!c||!matches(c,this.context))return;
    if(isYard(c.vote)){
      if(p.yardVote===c.vote)return;
      p.yardVote=c.vote;
      if(this.countdownAt!==null&&this.countdownAt-this.now()>3000&&this.active().every(q=>isYard(q.yardVote))){
        this.beginCountdown();return;
      }
    }else if(id===this.info.owner&&this.active().length===4){
      if(c.format==='solo'||c.format==='pairs')this.info.yardFormat=c.format;
      else if(this.info.yardFormat==='pairs'&&typeof c.partner==='number'&&c.partner!==id&&this.active().some(q=>q.id===c.partner))
        this.info.yardPartner=c.partner;
      else return;
    }else return;
    this.publish();
  }
  selectPlan(id:number,request:unknown){
    const player=this.seats.get(id),choice=request as (typeof this.context & {plan?:unknown})|null;
    if(!player?.connected||!player.present||this.info.stage!=='running'||this.info.battleMode!=='eclipse'
      ||this.countdownAt===null||this.countdownAt<=this.now()||this.nextRound!==null||!choice||!matches(choice,this.context))return;
    const plan=readPlan(choice.plan);
    if(!plan)return;
    player.plan=plan;
    player.role=plan.role;
    this.publish();
  }
  selectRole(id:number,request:unknown){
    const player=this.seats.get(id);
    if(!player?.connected||!player.present||this.nextRound!==null||this.info.stage!=='running')return;
    const mode=this.info.nextMode??this.info.battleMode;
    const phase=this.roundCore()?.phase??'menu';
    if(!mode||mode==='eclipse'||phase!==(this.info.round===0?'menu':'over'))return;
    const choice=request as (Envelope & {role?:unknown;wave?:unknown})|null;
    if(!choice||choice.wave!==undefined||!matches(choice,this.context)||!isPilot(choice.role)||choice.role===player.role)return;
    if(mode==='coop'){
      if(!available(choice.role,player.unlockedRoles))return;
      player.campaignRole=choice.role;
    }else if(!isRole(choice.role))return;
    player.role=choice.role;
    this.publish();
  }
  selectMode(id:number,request:unknown){
    if(id!==this.info.owner||!this.seats.get(id)?.connected||this.nextRound!==null||this.info.stage!=='running')return;
    const choice=request as Partial<RoomInfo>|null;
    if(this.info.battleMode==='eclipse'||choice?.battleMode==='eclipse')return;
    if(!choice||!isBattleMode(choice.battleMode)||!matches(choice as RoomInfo,this.context)||!this.canPlay(choice.battleMode))return;
    if(choice.battleMode===this.info.battleMode){
      if(this.info.nextMode===null)return;
      this.info.nextMode=null;this.countdownAt=null;this.info.countdown=null;this.publish();return;
    }
    const core=this.roundCore();
    if(!core)return;
    this.info.nextMode=choice.battleMode;
    if(core.phase==='menu'||core.phase==='over')this.beginCountdown();
    else this.publish();
  }
  private canPlay(mode?:BattleMode|null){return !mode||mode==='coop'||this.active().length>=minPlayers(mode);}
  private roundCore(){
    const checkpoint=this.checkpoints.at(-1);
    return checkpoint?.round===this.info.round?checkpoint.simulation.core:undefined;
  }
  private active(){return [...this.seats.values()].filter(p=>p.present&&p.connected&&p.foreground);}
  private score(p:Seat){
    const h=p.health;
    if(h.stepP95!==null&&h.stepP95>1000/NET.tickRate)return Infinity;
    let worst=0,direct=0,relay=false;
    for(const q of this.active()){
      if(q.id===p.id)continue;
      const link=h.links.find(l=>l.peerId===q.id);
      const viaServer=link?.relayRtt??((h.serverRtt??150)+(q.health.serverRtt??150));
      if(link?.route==='direct'&&link.directRtt!==null&&link.loss<=.05){
        direct++;worst=Math.max(worst,link.directRtt+link.loss*500);
      }else{
        relay=true;worst=Math.max(worst,viaServer);
      }
    }
    // Millisecond-equivalent penalties are advisory. Missing WebRTC throughput
    // is normal on some browsers and must never disqualify a candidate.
    const host=this.seats.get(this.info.host)?.health;
    const required=(host?.frameBps??0)*(direct+Number(relay))+(host?.checkpointBps??0);
    const bandwidth=h.capacityBps?Math.min(300,Math.max(0,required/h.capacityBps-.75)*250):0;
    const frames=Math.min(180,Math.max(0,(h.frameP95Ms??0)-25)*1.5);
    const queue=Math.min(250,(h.queuePeakBytes??0)/NET.snapshotQueueBytes*25);
    const stale=p.healthAt===undefined||this.now()-p.healthAt>NET.sampleWindowMs?100:0;
    return worst+(h.stepP95??0)+frames+queue+bandwidth+Math.min(200,p.jitterMs??0)+stale;
  }
  private best(exclude=0){const all=this.active().filter(p=>p.id!==exclude&&this.now()-p.failedAt>5000);return all.sort((a,b)=>this.score(a)-this.score(b)||b.id-a.id).find(p=>Number.isFinite(this.score(p)));}
  private recover(reason:string){if(this.info.stage==='closed'||this.info.stage==='recovering'&&this.lastReason===reason)return;this.lastReason=reason;this.info.stage='recovering';this.recoveringAt??=this.now();this.publish();}
  private prepare(target=0,soloRetry=false){
    if(this.now()<this.leaseUntil)return;
    const candidate=this.active().find(p=>p.id===target&&this.now()-p.failedAt>5000&&Number.isFinite(this.score(p)))??this.best();
    if(!candidate){this.recover('no-host');return;}
    this.soloRetry=soloRetry&&candidate.id===this.info.host;
    this.info.host=candidate.id;this.info.hostEpoch++;
    if(this.nextRound!==null){
      const mode=this.info.nextMode??this.info.battleMode;
      if(this.canPlay(mode)){
        const same=mode===this.info.battleMode;
        const ballot=same?this.info:{...this.info,players:this.info.players.map(p=>({...p,yardVote:-1}))};
        this.currentYard=mode==='intercept'||mode==='sector'||mode==='race'?yardSetup(ballot,same?this.currentYard?.map:undefined):undefined;
        for(const p of this.seats.values()){
          delete p.yardVote;
          if(mode==='coop')p.role=p.campaignRole;
          else if(!isRole(p.role))p.role='assault';
        }
        this.victors=undefined;
        for(const p of this.seats.values())if(p.plan)p.plan.ready=false;
        this.info.round=this.nextRound;this.info.battleMode=mode;
      }
      this.nextRound=null;this.info.nextMode=null;
    }
    this.info.stage='preparing';this.prepareAt=this.now();this.prepareNonce=randomBytes(12).toString('hex');
    this.info.backup=this.best(candidate.id)?.id??0;this.publish();
    const assignment:HostAssignment={...this.context,host:candidate.id,yard:this.currentYard,battleMode:this.info.battleMode,checkpoint:this.checkpoints.at(-1)??null,players:this.info.players,nonce:this.prepareNonce};
    this.hooks.send(candidate.id,'prepare',assignment);
  }
  ready(id:number,nonce:string){if(id!==this.info.host||nonce!==this.prepareNonce||this.info.stage!=='preparing')return;
    const seat=this.seats.get(id);if(!seat?.connected||!seat.foreground||!seat.present){this.recover('candidate-unavailable');return;}
    this.info.stage='running';this.lastHostChange=this.now();this.recoveringAt=null;this.bestSince=0;this.bestId=0;this.publish();
    this.hooks.send(id,'activate',{...this.context,nonce});
  }
  renew(id:number,request:{hostEpoch:number;round:number;nonce:number}){
    if(id!==this.info.host||request.hostEpoch!==this.info.hostEpoch||request.round!==this.info.round||this.info.stage!=='running'||!this.seats.get(id)?.foreground)return;
    this.leaseUntil=this.now()+NET.leaseMs;
    this.hooks.send(id,'lease',{...this.context,nonce:request.nonce,duration:NET.leaseMs});
    this.hooks.broadcast('authority',{...this.context,remaining:NET.leaseMs});
  }
  get context(){const {matchId,round,hostEpoch}=this.info;return{matchId,round,hostEpoch};}
  authorized(id:number){return id===this.info.host&&this.now()<this.leaseUntil&&['running','handoff'].includes(this.info.stage);}
  checkpoint(id:number,cp:BattleCheckpoint,stopped=false){
    if(id!==this.info.host||!validCheckpoint(cp,this.info)||(!stopped&&!this.authorized(id)))return false;
    const latest=this.checkpoints.at(-1);
    if(this.currentYard){
      const match=cp.simulation.intercept??cp.simulation.sector??cp.simulation.race;
      if(match?.map!==this.currentYard.map)return false;
      const race=cp.simulation.race;
      if(race){
        if(race.teams!==!!this.currentYard.blue)return false;
        const prior=latest?.round===cp.round?latest.simulation:undefined;
        if(prior?.race&&race.field<prior.race.field)return false;
        for(const p of cp.simulation.coop.members)if(p.present){
          const expected=prior
            ?prior.coop.members.some(q=>q.present&&q.id===p.id)?prior.race?.lanes[p.id]:undefined
            :race.teams?RACE_TEAMS[this.currentYard.blue?.includes(p.id)?0:1]:undefined;
          if(expected!==undefined&&race.lanes[p.id]!==expected)return false;
          if(expected!==undefined&&prior?.race&&prior.race.carts[expected].startX!==race.carts[expected].startX)return false;
        }
      }
      const sector=cp.simulation.sector;
      if(sector){
        if(!!sector.teams!==!!this.currentYard.blue)return false;
        if(sector.teams){
          const prior=latest?.round===cp.round?latest.simulation:undefined;
          for(const p of cp.simulation.coop.members)if(p.present){
            // A replacement may take the open slot. Continuing players keep their side.
            const expected=prior
              ?prior.coop.members.some(q=>q.present&&q.id===p.id)&&prior.sector?.teams?.sides[p.id]
              :this.currentYard.blue?.includes(p.id)?'blue':'orange';
            if(expected&&sector.teams.sides[p.id]!==expected)return false;
          }
        }
      }
    }
    if(latest&&matches(latest,cp)&&cp.tick<latest.tick)return false;
    if(!latest||!matches(latest,cp)||cp.tick>latest.tick){this.checkpoints.push(structuredClone(cp));if(this.checkpoints.length>2)this.checkpoints.shift();this.checkpointAt=this.now();
      const c=cp.simulation.core;const commit:Commit={...this.context,tick:cp.tick,state:{score:c.score,wave:c.wave,elapsed:c.elapsed,phase:c.phase},names:cp.simulation.coop.members.filter(p=>p.present).map(p=>p.name)};
      const yard=cp.simulation.intercept;
      if(yard&&c.phase==='over'){
        commit.yard={};
        for(const {id,present} of cp.simulation.coop.members)if(present)commit.yard[id]={
          deliveries:yard.deliveries[id]??0,steals:yard.steals[id]??0,passes:yard.passes[id]??0,
        };
      }
      const sector=cp.simulation.sector;
      if(sector&&c.phase==='over'){
        commit.sector={};
        for(const {id,present} of cp.simulation.coop.members)if(present)commit.sector[id]={
          tenths:Math.round((sector.control[id]??0)*10),boosts:sector.boosts[id]??0,
        };
      }
      const race=cp.simulation.race;
      if(race&&race.winner!==null&&c.phase==='over'&&race.carts[race.winner].startX===RACE.start){
        const winners=cp.simulation.coop.members.filter(p=>p.present&&race.lanes[p.id]===race.winner).map(p=>p.id);
        const splits=race.carts[race.winner].splits.map(seconds=>Math.round(seconds*1000));
        commit.race={category:raceCategory(race),winners,time:{ms:Math.round(c.elapsed*1000),splits}};
      }
      if(this.info.battleMode==='coop'&&c.expedition?.operation?.settled&&c.breakTime>0){
        const role=rewardRole(c.wave);
        commit.clearedBy=[];
        for(const m of cp.simulation.coop.members){
          const seat=this.seats.get(m.id);
          if(!m.present||!seat?.present||!cp.simulation.coop.roster.includes(m.id))continue;
          if(role&&!seat.unlockedRoles.includes(role))seat.unlockedRoles.push(role);
          commit.clearedBy.push(m.id);
        }
      }
      const night=c.expedition?.eclipse;
      if(this.info.battleMode==='coop'&&c.expedition?.won){
        this.victors??=cp.simulation.coop.members.filter(p=>p.present&&this.seats.get(p.id)?.present).map(p=>p.id);
        commit.victors=[...this.victors];
      }
      if(night)commit.eclipse={ticks:night.ticks,size:night.size};
      this.hooks.broadcast('commit',commit);
      const backup=this.best(this.info.host)?.id??0;if(this.info.backup!==backup){this.info.backup=backup;this.publish();}
      // On handoff prepare() sends the most recent committed state. Copies to
      // peers during play are only needed to warm the Worker and time its steps.
      if(!stopped)for(const candidate of this.active()){
        if(candidate.id===id||this.checkpointAt-(candidate.benchmarkAt??-Infinity)<NET.sampleWindowMs)continue;
        candidate.benchmarkAt=this.checkpointAt;
        this.hooks.send(candidate.id,candidate.id===backup?'backup':'candidate-check',cp);
      }
    }
    if(stopped){this.leaseUntil=0;const target=this.handoffTarget;this.handoffTarget=0;this.prepare(target);}
    return true;
  }
  private handoff(target:number,reason:string){
    if(this.info.stage==='handoff'||this.info.stage==='preparing')return;
    this.lastReason=reason;this.handoffTarget=target;this.recoveringAt??=this.now();
    if(this.info.host&&this.seats.get(this.info.host)?.connected&&this.now()<this.leaseUntil){this.info.stage='handoff';this.publish();this.hooks.send(this.info.host,'stop-host',this.context);}
    else{this.leaseUntil=Math.max(this.leaseUntil,0);this.recover(reason);}
  }
  tick(){
    const now=this.now();if(this.info.stage==='closed')return;
    for(const p of this.seats.values())if(p.present&&!p.connected&&p.disconnectedAt!==null&&now-p.disconnectedAt>=NET.reconnectMs){p.present=false;this.announce(p,'left');this.publish();}
    const active=this.active();
    if(!active.length){this.inactiveAt??=now;if(this.info.stage==='running')this.handoff(0,'no-active-players');if(now-this.inactiveAt>=NET.reconnectMs){this.close('Бой закрыт: все игроки отключились.');return;}}
    else this.inactiveAt=null;
    const mode=this.info.nextMode??this.info.battleMode;
    if(!this.canPlay(mode)&&this.nextRound===null&&(this.info.nextMode||this.countdownAt!==null)){
      this.info.nextMode=null;this.countdownAt=null;this.info.countdown=null;this.publish();
    }
    if(mode==='eclipse'&&this.info.stage==='running'&&this.nextRound===null&&active.length){
      if(this.info.round===0&&this.countdownAt===null)this.beginCountdown(60);
      if(this.countdownAt!==null&&this.countdownAt-now>3000&&active.every(p=>p.plan?.ready))this.beginCountdown(3);
    }
    if(mode!=='eclipse'&&this.info.public&&this.info.round===0&&this.info.battleMode!=='coop'&&this.canPlay(this.info.battleMode)&&
       this.info.stage==='running'&&this.countdownAt===null&&this.nextRound===null)
      this.beginCountdown(['intercept','sector','race'].includes(this.info.battleMode??'')&&!active.every(p=>isYard(p.yardVote))?25:3);
    const core=this.roundCore();
    if(this.info.nextMode&&this.countdownAt===null&&this.nextRound===null&&this.info.stage==='running'&&core&&
       (core.phase==='over'||core.phase==='menu'||this.info.battleMode==='coop'&&core.breakTime>0)){
      this.nextRound=this.info.round+1;this.handoff(this.info.host,'new-round');
    }
    if(this.countdownAt!==null){const remaining=Math.max(0,Math.ceil((this.countdownAt-now)/1000));if(this.info.countdown!==remaining){this.info.countdown=remaining;this.publish();}
      if(!remaining&&this.info.stage==='running'){this.countdownAt=null;this.info.countdown=null;if(this.canPlay(this.info.nextMode??this.info.battleMode)){this.nextRound=this.info.round+1;this.handoff(this.info.host,'new-round');}else this.publish();}}
    if(this.info.stage==='waiting')this.prepare();
    else if(this.info.stage==='preparing'){
      const solo=this.soloRetry&&active.length===1&&active[0].id===this.info.host;
      const deadline=this.info.hostEpoch===1||solo?NET.initialPrepareMs:NET.prepareMs;
      if(now-this.prepareAt>=deadline){
        const p=this.seats.get(this.info.host);if(p)p.failedAt=now;
        this.recover('candidate-timeout');
      }
    }
    else if(['handoff','recovering'].includes(this.info.stage)&&now>=this.leaseUntil)this.prepare(this.handoffTarget);
    else if(this.info.stage==='running'){
      if(now>=this.leaseUntil&&now-this.lastHostChange>=NET.leaseMs){
        const failed=this.seats.get(this.info.host);
        // Without a substitute, allow one fresh assignment after a proven
        // working epoch. A failed prepare or an epoch with no progress still
        // gets the normal cooldown. Never extend the expired grant.
        const retry=active.length===1&&active[0]===failed&&matches(this.checkpoints.at(-1),this.context);
        if(failed&&!retry)failed.failedAt=now;
        this.recover('lease-expired');this.prepare(0,retry);
      }
      // A responsive socket can keep renewing after the simulation has stopped.
      // Only a validated, advancing checkpoint proves progress. Do not let the
      // next epoch start until the outstanding grant has actually expired.
      else if(now-Math.max(this.lastHostChange,this.checkpointAt)>=NET.stalledHostMs){
        const failed=this.seats.get(this.info.host);if(failed)failed.failedAt=now;
        this.recover('host-stalled');
      }
      else if(active.length>1&&now-this.lastHostChange>=NET.hostCooldownMs){
        const current=this.seats.get(this.info.host),best=this.best();const old=current?this.score(current):Infinity,next=best?this.score(best):Infinity;
        if(best&&best.id!==this.info.host&&old-next>=NET.improvementMs&&next<=old*(1-NET.improvementRatio)){
          if(this.bestId!==best.id){this.bestId=best.id;this.bestSince=now;}
          const core=this.checkpoints.at(-1)?.simulation.core;
          if(now-this.bestSince>=NET.sampleWindowMs&&core&&(core.breakTime>0||['menu','over'].includes(core.phase)))this.handoff(best.id,'better-host');
        }else{this.bestId=0;this.bestSince=0;}
      }
    }
    if(this.recoveringAt!==null&&now-this.recoveringAt>=NET.reconnectMs)this.close('Не удалось восстановить бой. Начни новый матч.');
  }
  close(message:string){this.info.stage='closed';this.leaseUntil=0;this.publish();this.hooks.broadcast('game-error',{code:'RECOVERY_TIMEOUT',message});this.hooks.closed();}
  debug(){return{...this.info,checkpointAgeMs:this.checkpointAt?this.now()-this.checkpointAt:null,checkpointTicks:this.checkpoints.map(c=>c.tick),reason:this.lastReason};}
  hostLatency(){return this.seats.get(this.info.host)?.health.serverRtt??null;}
  operatorNow(){return this.now();}
  operatorSeats(){return [...this.seats.values()].filter(p=>p.present).slice(0,4).map(p=>
    ({id:p.id,connected:p.connected,foreground:p.foreground,age:p.healthAt===undefined?null:this.now()-p.healthAt,health:p.health}));}
}
