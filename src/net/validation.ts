import { frontLifetime, maxFronts } from '../fortress-front';
import { flightCount } from '../artillery';
import { WALL } from '../wall';
import { SHOP } from '../workshop';
import { TEMPEST } from '../tempest';
import { ASSAULT } from '../assault';
import { SWAP } from '../scout';
import { PAIRS } from '../pairings';
import { paired } from '../evolutions';
import { COMBO_WINDOW,comboCharge } from '../combo';
import { PANEL_TIME, streetPlan } from '../world-layout';
import { FIRST_DARK, INTRO, nightWindow, SHADES, shadeKind, type Shade } from '../eclipse';
import { SUPPORT } from '../squad-support';
import { FIELDS, isArena, launchField, onField, onLand, withinOutline, type ArenaId } from '../arenas';
import { campaignPlan, mission } from '../campaign';
import { BASE, systems } from '../launch-shape';
import { bearing, centerAt, duration, generators, GRID, moveDuration, WALK, type Walker } from '../walker-shape';
import { obstacleClearance } from '../tank-shape';
import { plinthId, tableObstacles, TABLE } from '../launch-table';
import { actions, BAY, bayClose, guardBatch, guardLimit, guardTypes, localAngle, schedule, SERVICE, siegeDurability, SIEGE, type Bay, type SiegeOrder } from '../siege-shape';
import { bossScale } from '../waves';
import { PAIR, pairDuration, type PairMove } from '../omega-shape';
import { ORBIT as ARRIVAL, omegaHealth, citadelScale } from '../orbit';
import { CORE, pattern, spans, warnings, azimuth, type Strike } from '../citadel-shape';
import { POLE, ORBIT, FLARE, flareShots, flareDelay, lockTime, hunterMode, orderAt, poleTiming, warheads, hasPack, minimumFire, packSize, packStep, type PoleOrder } from '../pole-shape';
import { POLAR, lightStage, receiver } from '../polar-shape';
import { battery, HURRICANE as H, hunt, lastLaunch, lockedDriver, missiles, stagger, type Battery, timing as barrageTiming, partHP } from '../hurricane-shape';
import { validShopLayout } from '../quarter-alert';
import { harbourPassages, streetPassages } from '../passages';
import { cargoMask, cleared, eastPillar, MINE, partition as mineWall, seam, seamMask } from '../mine-shape';
import { partition, WORKS } from '../works-shape';
import { DOCK, freight, heavyTimes, type Tool } from '../arsenal-shape';
import { attacks, allyBox, assaultUnit, escortLimit, gateBox, hatchCooldown, hatchStart, hatchTime, hazardLimit, liveLimit,
  ports, replacements, millBudget, supplyTime, manifest, MILL, upgrades, type Danger } from '../foundry-shape';
import { bombLimit, capacity, dockTank, steelTank, reserved, FACTORY, FIREBOX, firingWindow, portBatch, portFrames, SPECIAL } from '../factory-shape';
import { patternAt, runaway, spinSide, timing as rotaryTiming } from '../squall-shape';
import { RACK, rangedKind, pursuitTimes, pursuitStep, pursuitCount } from '../ranged-shape';
import { schedule as viseSchedule, SURGE, VISE, viseSpec, chaseReload, indexOfArm, jamTime, gunWindow, type Stroke } from '../vise-shape';
import { ALIGN, DISC, millLength, millMoves, millOpen, millRepeat, returnAt, sawBase, sawSpec, sweepTicks, swingAt, toolKind, type Sweep } from '../melee-shape';
import { sizes as bossSizes } from '../boss-size';
import { validBorePath } from '../borer';
import { excavatorWave } from '../boss-size';
import { breakerDeath, boreSpec, boreModes, boreAlign, boreEnd, boreOpen, boreVent, boreHold, submerged, tunnel, wingStart, type Charge } from '../melee-shape';
import { validMillPath } from '../sawmill';
import { ticks, transitionTicks } from '../operation';
import { fieldFor,lightCount } from '../arenas';
import { ELITES } from '../expedition';
import { fortressBlast,isRole,isTalent,TALENTS,pilotOf } from '../roles';
import { talentWave, RESCUE, TACTICS } from '../tactics';
import { CARGO, INTERCEPT, isYard, YARDS, yardObstacles, yardGate, type Yard } from '../intercept';
import { SECTOR, SECTORS, secondSite, sectorPoint, stationCover, type SectorState } from '../sector';
import { raceSnapshotCover } from '../race-map';
import { RACE, RACE_TEAMS, SUPPLY, type RaceState } from '../race';
import { HOLIDAY, HOLIDAY_EFFECTS, isHolidayEffect } from '../holiday';
import { isRaceBossKind, RACE_BOSSES, TITAN_CHARGE } from '../race-boss';
import type { BattleMode } from '../battle-mode';
import { BALANCE, CONFIG, FINALE, ENEMY_META, type EnemyKind } from '../config';
import { MODULES } from '../modules';
import { matches, type BattleCheckpoint, type Envelope, type Participant, type WorldSnapshot } from '../protocol';
import { NET } from './config';
type Data=Record<string,any>;
const obj=(v:unknown):v is Data=>!!v&&typeof v==='object'&&!Array.isArray(v);
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12;
const integer=(v:unknown)=>Number.isSafeInteger(v)&&Math.abs(v as number)<=1e12;
const nums=(v:Data,keys:string)=>keys.split(' ').every(k=>finite(v[k]));
const list=(v:unknown,check:(x:any)=>boolean,max=4096):boolean=>Array.isArray(v)&&v.length<=max&&v.every(check);
const point=(v:unknown):v is Data=>obj(v)&&nums(v,'x z');
const kind=(v:unknown)=>typeof v==='string'&&Object.hasOwn(ENEMY_META,v);
const phase=(v:unknown)=>['menu','intro','playing','paused','dying','over'].includes(v as string);
const ids=(v:unknown)=>list(v,integer,NET.maxIdentities);
const optional=(v:unknown,check:(x:any)=>boolean)=>v===undefined||check(v);
const record=(v:unknown,check:(x:any)=>boolean)=>obj(v)&&Object.keys(v).length<=NET.maxIdentities&&Object.entries(v).every(([k,x])=>/^-\d+$/.test(k)&&check(x));
type BattleContext = Envelope & {battleMode?:BattleMode; players?:Participant[]};
const playerId=(id:unknown)=>integer(id)&&Number(id)<0;
const time=(n:unknown)=>finite(n)&&Number(n)>=0;
const artilleryKind=(v:unknown)=>v==='shell'||v==='rocket';
const artilleryOrigin=(v:unknown)=>point(v)&&time(v.y)&&v.y<=32;
function bossCombat(enemy:Data) {
 const {kind,raceBoss:v}=enemy;
 if(!isRaceBossKind(kind))return v===undefined;
 if(!obj(v)||!time(v.moveAt)||!time(v.specialAt)||!time(v.chargeAt)||!finite(v.launcherAngle))return false;
 const count=RACE_BOSSES[kind].guns.length;
 return list(v.guns,g=>obj(g)&&finite(g.angle)&&time(g.readyAt)&&time(g.recoil)&&g.recoil<=1,count)&&v.guns.length===count
  &&(v.move===null||point(v.move)&&time(v.move.until))
  &&(v.charge===null||kind==='railTitan'&&obj(v.charge)&&finite(v.charge.angle)&&time(v.charge.startsAt)&&time(v.charge.endsAt)
   &&v.charge.endsAt>=v.charge.startsAt&&time(v.charge.length)&&v.charge.length<=TITAN_CHARGE.maxDistance
   &&time(v.charge.travelled)&&v.charge.travelled<=v.charge.length+1e-8&&list(v.charge.hit,playerId,NET.players));
}
const deliveryCount=(n:number)=>integer(n)&&n>=0&&n<=INTERCEPT.pointsToWin;
const teamSide=(v:unknown)=>v==='blue'||v==='orange';
function interceptTeams(teams:unknown) {
 return teams===null||obj(teams)&&record(teams.sides,teamSide)&&obj(teams.scores)&&deliveryCount(teams.scores.blue)&&deliveryCount(teams.scores.orange)
  &&(teams.winner===null||teamSide(teams.winner));
}
const yardLayouts=YARDS.map((_,id)=>yardObstacles(id as Yard));
function intercept(v:unknown,context:BattleContext,world:Data,players:Data[]) {
 if(v===undefined)return context.battleMode!=='intercept';
 if(context.battleMode&&context.battleMode!=='intercept'||!obj(v)||!point(v.cargo))return false;
 const cargo=v.cargo,g=v.gate;
 const tally=(n:number)=>integer(n)&&n>=0;
 if(!isYard(v.map)||!record(v.roles,isRole)||typeof v.kind!=='string'||!Object.hasOwn(CARGO,v.kind)
   ||(v.kind==='gold')!==v.overtime||!tally(v.hits)||v.hits>3||!time(v.hitUntil)||!time(v.fuseUntil)
   ||!time(v.passAt)||!time(v.unlockAt)||!(v.locked===null||playerId(v.locked))
   ||!record(v.passes,tally)||!record(v.steals,tally)||!record(v.bonus,n=>n===1)
   ||!obj(g)||(g.side!==1&&g.side!==-1)||!time(g.closesAt)||typeof g.closed!=='boolean'
   ||!optional(v.transfer,t=>point(t)&&Math.abs(t.x)<=INTERCEPT.arena.halfWidth&&Math.abs(t.z)<=INTERCEPT.arena.halfDepth
      &&time(t.at)&&playerId(t.to)&&cargo.carrier===t.to))return false;
 // Rendering uses the local geometry. Never accept a different collision map from the host.
 const layout=yardLayouts[v.map];
 if(!matchesLayout(world.obstacles,g.closed?[...layout,yardGate(g.side)]:layout))return false;
 if(world.phase==='playing')for(const p of players){
   if(!p.present)continue;
   const seat=context.players?.find(q=>q.id===p.id);
   if(!isRole(v.roles[p.id])||seat?.role&&seat.role!==v.roles[p.id])return false;
 }
 return Math.abs(cargo.x)<=INTERCEPT.arena.halfWidth&&Math.abs(cargo.z)<=INTERCEPT.arena.halfDepth
  &&time(cargo.landsAt)&&(cargo.carrier===null||playerId(cargo.carrier))&&time(v.nextSalvoAt)
  &&integer(v.dropIndex)&&v.dropIndex>=0&&v.dropIndex<INTERCEPT.drops.length
  &&record(v.deliveries,deliveryCount)&&interceptTeams(v.teams)&&record(v.respawnAt,time)
  &&list(v.waiting,playerId,NET.players)&&typeof v.overtime==='boolean'&&(v.winner===null||playerId(v.winner));
}
const site=(id:number)=>integer(id)&&id>=0&&id<SECTOR.sites.length;
const sectorLayouts=SECTORS.map((_,id)=>stationCover(id as Yard));
function sector(v:unknown,context:BattleContext,world:Data,players:Data[]) {
 if(v===undefined)return context.battleMode!=='sector';
 if(context.battleMode&&context.battleMode!=='sector'||!obj(v)||!isYard(v.map))return false;
 const score=(n:number)=>time(n)&&n<=SECTOR.controlToWin;
 const owner=(id:unknown)=>id===null||playerId(id);
 if(!site(v.site)||!site(v.nextSite)||v.nextSite===v.site||!time(v.switchAt)||!integer(v.round)||v.round<0
  ||v.round>Math.floor(SECTOR.duration/SECTOR.rotationTime)||v.switchAt!==(v.round+1)*SECTOR.rotationTime
  ||!record(v.roles,isRole)||!record(v.control,score)||!record(v.respawnAt,time)
  ||!owner(v.holder)||!owner(v.secondHolder)||!owner(v.winner)||typeof v.secondContested!=='boolean'
  ||!(v.finalAt===null||time(v.finalAt)&&v.finalAt<=world.elapsed)
  ||typeof v.overtime!=='boolean'||!time(v.overtimeHold)||v.overtimeHold>SECTOR.overtimeTime
  ||(v.overtime?v.finalAt===null:v.overtimeHold!==0)
  ||!owner(v.relayOwner)||!time(v.relayProgress)||v.relayProgress>SECTOR.relay.hold
  ||!time(v.relayReady)||v.relayReady>world.elapsed+SECTOR.relay.cooldown
  ||!record(v.boosts,n=>integer(n)&&n>=0&&n<=Math.ceil(SECTOR.duration/SECTOR.relay.cooldown))
  ||!record(v.boostUntil,n=>time(n)&&n<=world.elapsed+SECTOR.relay.boost))return false;
 const teams=v.teams;
 if(teams!==null){
   if(!obj(teams)||!record(teams.sides,teamSide)||!obj(teams.scores)||!score(teams.scores.blue)||!score(teams.scores.orange)
      ||!(teams.winner===null||teamSide(teams.winner))||teams.winner!==(v.winner===null?null:teams.sides[v.winner]))return false;
   const sizes={blue:0,orange:0};
   for(const p of players)if(p.present){
     const side=teams.sides[p.id];
     if(!teamSide(side)||++sizes[side]>2)return false;
   }
 }
 if(world.phase==='playing')for(const p of players)if(p.present){
   const seat=context.players?.find(q=>q.id===p.id);
   if(!isRole(v.roles[p.id])||seat?.role&&seat.role!==v.roles[p.id])return false;
 }
 if(world.phase!=='menu'){
   const m=v as SectorState, point=sectorPoint(m,world.elapsed),c=world.capture;
   if(!c||!time(c.progress)||c.progress>c.duration||c.hold!==0||Math.abs(c.x-point.x)>1e-5||c.z!==point.z||c.name!==point.name
     ||c.duration!==(m.overtime?SECTOR.overtimeTime:SECTOR.controlToWin)
     ||!secondSite(m)&&(m.secondHolder!==null||m.secondContested))return false;
 }
 // Only destructible barricades can disappear. Keep collision and rendered cover identical.
 return matchesLayout(world.obstacles,sectorLayouts[v.map]);
}
function matchesLayout(obstacles:Data[],layout:ReturnType<typeof stationCover>){
 let i=0;
 for(const ref of layout){
   const o=obstacles[i];
   if(ref.kind==='crate'&&o?.id!==ref.id)continue;
   if(!o||o.id!==ref.id||o.kind!==ref.kind||o.x!==ref.x||o.z!==ref.z||o.w!==ref.w||o.d!==ref.d||o.yaw!==undefined
     ||(o.kind==='crate'?o.hp<=0||o.hp>ref.hp:o.hp!==Infinity))return false;
   i++;
 }
 return i===obstacles.length;
}
function holiday(v:unknown,elapsed:number,rail:boolean) {
 if(!obj(v)||!time(v.nextAt))return false;
 if(v.event===null)return v.nextAt>=HOLIDAY.first.min&&v.nextAt<=HOLIDAY.first.max;
 const event=v.event;
 return obj(event)&&isHolidayEffect(event.effect)&&time(event.from)&&event.from<=elapsed&&time(event.until)
  &&(rail?event.effect!=='tailwind':event.effect!=='express')
  &&Math.abs(event.until-event.from-HOLIDAY_EFFECTS[event.effect].duration)<1e-8
  &&(event.effect==='repair'?record(event.shielded,n=>integer(n)&&n>=0)&&Object.keys(event.shielded).length<=NET.players:event.shielded===undefined)
  &&v.nextAt-event.from>=HOLIDAY.interval.min-1e-8&&v.nextAt-event.from<=HOLIDAY.interval.max+1e-8;
}
function race(v:unknown,context:BattleContext,world:Data,players:Data[],checkpoint=false) {
 if(v===undefined)return context.battleMode!=='race';
 if(context.battleMode&&context.battleMode!=='race'||!obj(v)||typeof v.teams!=='boolean')return false;
 const slot=(n:number)=>integer(n)&&(v.teams?RACE_TEAMS.some(lane=>lane===n):n>=0&&n<RACE.lanes.length);
 const maybeSlot=(n:unknown)=>n===null||typeof n==='number'&&slot(n);
 if(!record(v.lanes,slot)||!record(v.respawnAt,time)||!maybeSlot(v.winner)
   ||!isYard(v.map)||!record(v.roles,isRole)||!crewSize(v.field)||v.teams&&v.field!==4)return false;
 if(!finite(v.front)||v.front<RACE.start||v.front>RACE.finish
   ||!list(v.prizes,maybeSlot,RACE.stops.length)||v.prizes.length!==RACE.stops.length)return false;
 if(!list(v.crossings,hp=>time(hp)&&hp<=75,12)||v.crossings.length!==12)return false;
 const occupied=RACE.lanes.map(()=>0);
 if(world.phase==='playing')for(const p of players)if(p.present){
   const lane=v.lanes[p.id],seat=context.players?.find(q=>q.id===p.id);
   if(!slot(lane)||++occupied[lane]>(v.teams?2:1)||!isRole(v.roles[p.id])||seat?.role&&seat.role!==v.roles[p.id])return false;
 }
 if(occupied.reduce((count,n)=>count+n,0)>v.field)return false;
 if(!list(v.carts,cart=>obj(cart)&&finite(cart.x)&&cart.x>=RACE.start&&cart.x<=RACE.finish&&typeof cart.active==='boolean'&&typeof cart.moving==='boolean'&&typeof cart.blocked==='boolean',RACE.lanes.length)
   ||v.carts.length!==RACE.lanes.length||!Array.isArray(v.stops)||v.stops.length!==RACE.stops.length)return false;
 for(const cart of v.carts){
   if(!finite(cart.startX)||cart.startX<RACE.start||cart.startX>cart.x||cart.startX>RACE.finish-RACE.joinGap
    ||cart.startX!==RACE.start&&(v.teams||cart.startX>v.front-RACE.joinGap+1e-8)
    ||!list(cart.kits,k=>k===null||k==='repair'||k==='turbo',5)||cart.kits.length!==5
    ||!time(cart.boostUntil)||cart.boostUntil>world.elapsed+SUPPLY.boost
    ||!time(cart.guardUntil)||cart.guardUntil>world.elapsed+SUPPLY.shield
    ||!time(cart.streak)||cart.streak>4
    ||!list(cart.splits,t=>time(t)&&t<=world.elapsed,RACE.stops.length)
    ||cart.splits.some((t:number,i:number)=>i>0&&t<=cart.splits[i-1]))return false;
 }
 if(v.winner!==null){
   const winner=v.carts[v.winner];
   if(world.phase!=='over'||!winner.active||winner.x!==RACE.finish
     ||winner.splits.length!==RACE.stops.filter(s=>s.x>winner.startX).length
     ||(winner.splits.length>0&&(winner.splits[0]<=0||winner.splits.at(-1)>=world.elapsed)))return false;
 }
 if(checkpoint){
   const cover=raceSnapshotCover(v as RaceState,world.elapsed);
   if(cover.length!==world.obstacles.length||cover.some((ref,i)=>{
     const o=world.obstacles[i];
     return ref.id!==o.id||ref.x!==o.x||Math.abs(ref.z-o.z)>1e-6||ref.w!==o.w||ref.d!==o.d
       ||o.kind!==ref.kind||o.hp!==ref.hp||Math.abs((ref.yaw??0)-(o.yaw??0))>1e-6;
   }))return false;
 }
 const enemies:Data[]=world.enemies;
 return v.stops.every((stop:unknown,index:number)=>obj(stop)
   &&integer(stop.difficulty)&&stop.difficulty>=1&&stop.difficulty<=NET.players
   &&(stop.bossId===null||integer(stop.bossId)&&stop.openAt===null&&enemies.some(enemy=>enemy.id===stop.bossId&&enemy.kind===RACE.stops[index].kind))
   &&(stop.openAt===null||time(stop.openAt))&&maybeSlot(stop.priority)&&maybeSlot(stop.holder)
   &&list(stop.late,slot,RACE.lanes.length)&&new Set(stop.late).size===stop.late.length
   &&(stop.openAt!==null||!stop.late.length)
   &&time(stop.hold)&&stop.hold<=RACE.holdTime&&typeof stop.contested==='boolean'
   &&(stop.clamp===null||index===1&&stop.bossId!==null&&obj(stop.clamp)&&slot(stop.clamp.slot)&&time(stop.clamp.until)));
}
const zone=(p:unknown)=>point(p)&&time(p.until)&&time(p.r)&&p.r>0&&p.r<=10;
function trip(p:unknown,t:Data,max:number):p is Data{
  return t.role==='engineer'&&playerId(t.id)&&point(p)&&playerId(p.to)&&time(p.start)&&time(p.until)
    &&p.until>p.start&&p.until-p.start<=max+1e-6;
}
function tank(v:unknown):boolean {
 return point(v)&&nums(v,'id angle bodyAngle hp maxHp cooldown recoil')&&integer(v.id)
  &&optional(v.cast,z=>zone(z)&&time(z.damage)&&z.damage<=10000
    &&(z.echo===true?z.from===undefined&&z.duration===undefined:z.echo===undefined&&artilleryOrigin(z.from)
      &&optional(z.duration,d=>finite(d)&&(d===.75||d>=.18&&d<=.46))))
  &&optional(v.trialUntil,time)&&optional(v.chilled,time)&&optional(v.trial,x=>x===1||x===2)
  &&optional(v.kit,k=>isRole(v.role)&&obj(k)&&nums(k,'next pulse power last combo count saved repaired assists bonus')
    &&optional(k.hundredths,n=>integer(n)&&n>=0&&n<100)
    &&optional(k.heat,h=>v.role==='assault'&&playerId(v.id)&&obj(h)&&integer(h.hits)&&h.hits>=1&&h.hits<=ASSAULT.thresholds.at(-1)!
      &&optional(h.spent,x=>x===true&&h.hits>=ASSAULT.thresholds[0]))
    &&optional(k.slug,b=>v.role==='assault'&&playerId(v.id)&&point(b)&&time(b.at)&&finite(b.angle)&&Math.abs(b.angle)<=Math.PI
      &&time(b.charge)&&b.charge<=1&&time(b.distance)&&b.distance<=ASSAULT.range
      &&finite(b.power)&&b.power>=1&&b.power<=3&&optional(b.precision,x=>x===true)
      &&optional(b.stopped,n=>time(n)&&n>=b.at&&n<=b.at+ASSAULT.range/ASSAULT.speed+.05)
      &&list(b.hits,n=>integer(n)&&n>0,32)&&new Set(b.hits).size===b.hits.length)
    &&optional(k.cooledAt,r=>v.role==='assault'&&playerId(v.id)&&time(r))
    &&optional(k.overheatUntil,r=>v.role==='assault'&&playerId(v.id)&&time(r))
    &&optional(k.rallyUntil,r=>playerId(v.id)&&time(r))
    &&optional(k.sprintUntil,r=>v.role==='assault'&&playerId(v.id)&&time(r)&&k.rallyUntil>=r)
    &&optional(k.lastAim,p=>['assault','artillery','scout'].includes(v.role)&&point(p))
    &&optional(k.bonds,a=>list(a,b=>point(b)&&integer(b.index)&&PAIRS[b.index]?.[0]===v.role&&playerId(b.mate)&&time(b.until)&&time(b.next),4)
      &&new Set(a.map((b:Data)=>b.index)).size===a.length)
    &&optional(k.pairCounts,a=>list(a,n=>integer(n)&&n>=0,PAIRS.length)&&a.length===PAIRS.length)
    &&optional(k.recentPair,b=>obj(b)&&integer(b.index)&&!!PAIRS[b.index]&&time(b.at))
    &&optional(k.storm,c=>v.role==='artillery'&&obj(c)&&typeof c.wide==='boolean'&&time(c.defense))
    &&optional(k.circuit,c=>v.role==='artillery'&&playerId(v.id)&&obj(c)&&optional(c.fired,x=>x===true)
      &&list(c.rods,r=>point(r)&&time(r.at)&&optional(r.charge,n=>n===2||n===3),TEMPEST.capacity)&&c.rods.length>0
      &&c.rods.reduce((sum:number,r:Data)=>sum+(r.charge??1),0)<=TEMPEST.capacity
      &&c.rods.every((r:Data,i:number)=>c.rods.slice(0,i).every((q:Data)=>r.at>q.at&&Math.hypot(r.x-q.x,r.z-q.z)>=TEMPEST.spacing)))
    &&optional(k.wing,w=>v.role==='scout'&&playerId(v.id)&&obj(w)&&time(w.start)&&finite(w.heading)&&Math.abs(w.heading)<=Math.PI
      &&list(w.units,g=>point(g)&&nums(g,'angle bodyAngle')&&Math.abs(g.angle)<=Math.PI&&Math.abs(g.bodyAngle)<=Math.PI
        &&typeof g.hidden==='boolean',3)&&w.units.length===3)
    &&optional(k.dodge,d=>v.role==='scout'&&obj(d)&&time(d.last)&&time(d.ready)&&typeof d.double==='boolean'&&typeof d.spare==='boolean'
      &&integer(d.streak)&&d.streak>=0&&d.streak<=4&&integer(d.count)&&d.count>=0)
    &&optional(k.core,c=>v.role==='guardian'&&obj(c)&&time(c.energy)&&c.energy<=150&&typeof c.shot==='boolean'&&typeof c.dash==='boolean'
      &&integer(c.waves)&&c.waves>=0&&integer(c.reflected)&&c.reflected>=0)
    &&optional(k.delivery,p=>trip(p,v,SHOP.flight)&&finite(p.armor)&&p.armor>0&&p.armor<=100
      &&integer(p.epoch)&&p.epoch>=0&&p.until-p.start>=.29999)
    &&optional(k.airlift,p=>trip(p,v,SHOP.rescue)&&optional(p.landed,l=>l===true)&&(
      p.mode==='rescue'&&p.to!==v.id&&Math.abs(p.until-p.start-SHOP.rescue)<1e-6||
      p.mode==='plates'&&p.to===v.id&&Math.abs(p.until-p.start-SHOP.plates)<1e-6))
    &&optional(k.flight,f=>v.role==='engineer'&&obj(f)&&time(f.next)&&integer(f.kills)&&f.kills>=0&&integer(f.blocks)&&f.blocks>=0
      &&list(f.beams,b=>point(b)&&integer(b.unit)&&b.unit>=0&&b.unit<6&&optional(b.target,integer)&&optional(b.y,finite)&&['repair','cool','arc','catch'].includes(b.kind),6))
    &&optional(k.work,w=>obj(w)&&['earned','threshold','marked','multi','record','boss','chain','target'].every(key=>integer(w[key])&&w[key]>=0)
      &&w.chain<4&&w.record<=128&&time(w.ready)&&time(w.lastHit))
    &&obj(k.mods)&&Object.entries(k.mods).every(([wave,side])=>['15','30','50'].includes(wave)&&(side===0||side===1))
    &&optional(k.phantom,z=>v.role==='scout'&&zone(z))&&optional(k.echo,z=>v.role==='assault'&&zone(z))
    &&list(k.mastery,x=>integer(x)&&x>=0&&x<=13,3)&&k.mastery.length===3
    &&optional(k.spec,x=>x===0||x===1)&&optional(k.field,f=>zone(f)
      &&optional(f.targeting,x=>v.role==='assault'&&playerId(v.id)&&(x==='auto'||x==='fixed'))
      &&optional(f.parts,n=>v.role==='engineer'&&playerId(v.id)&&integer(n)&&n>=0&&n<=SHOP.pulses)
      &&optional(f.drift,d=>v.role==='artillery'&&playerId(v.id)&&point(d)&&point(d.to)
        &&time(d.at)&&d.at>=k.last+TEMPEST.arm-1e-8&&d.at+TEMPEST.travel<=f.until
        &&optional(d.arrived,x=>x===true)&&Math.hypot(d.x-d.to.x,d.z-d.to.z)>=TEMPEST.minShift)
      &&optional(f.swap,p=>v.role==='scout'&&playerId(v.id)&&point(p)&&time(p.at)&&p.at>=k.last+SWAP.delay-1e-8&&p.at<f.until
        &&Math.hypot(f.x-p.x,f.z-p.z)<=SWAP.range+.001)
      &&(v.role==='guardian'&&v.id<0
      ?obj(f.wall)&&time(f.wall.hp)&&f.wall.hp>0&&f.wall.hp<=WALL.hp&&finite(f.wall.angle)&&Math.abs(f.wall.angle)<=Math.PI
      :f.wall===undefined))
    &&list(k.ranks,x=>integer(x)&&x>=0&&x<=3,3)&&integer(k.combo)&&k.combo>=0&&k.combo<=4&&k.bonus>=0&&k.bonus<=60
    &&optional(k.link,l=>obj(l)&&k.combo>=2&&playerId(l.caster)&&time(l.at)&&l.at>=k.last&&l.at-k.last<=COMBO_WINDOW
      &&integer(l.charge)&&l.charge>=0&&l.charge<=comboCharge(k.combo))
    &&list(k.learned,id=>isTalent(id)&&(!TALENTS[id].role||TALENTS[id].role===v.role),6)&&new Set(k.learned).size===k.learned.length)
  &&optional(v.recruit,r=>r===true&&v.role===undefined&&v.kit===undefined&&playerId(v.id))
  &&optional(v.role,isRole)&&optional(v.extraDash,b=>v.role==='scout'&&typeof b==='boolean')
  &&optional(v.talents,ids=>list(ids,id=>isTalent(id)&&(!TALENTS[id].role||TALENTS[id].role===v.role),v.recruit?3:2)&&new Set(ids).size===ids.length)
  &&optional(v.tactic,k=>typeof k==='string'&&Object.hasOwn(TACTICS,k))
  &&optional(v.controlEpoch,n=>integer(n)&&n>=0)&&optional(v.modules,m=>list(m,k=>typeof k==='string'&&Object.hasOwn(MODULES,k),12))
  &&optional(v.knockback,k=>point(k)&&nums(k,'remaining source'))&&optional(v.ramHits,ids);
}
function member(v:unknown):boolean {
 return obj(v)&&integer(v.id)&&v.id<0&&typeof v.name==='string'&&v.name.length<=24&&integer(v.skin)&&v.skin>=0&&v.skin<6&&tank(v.tank)&&v.tank.id===v.id
  &&optional(v.away,b=>typeof b==='boolean')&&optional(v.dashRewarded,b=>typeof b==='boolean')
  &&optional(v.offer,a=>list(a,isTalent,3)&&a.length===3&&new Set(a).size===3&&isRole(v.tank.role)
    &&a.every((id:keyof typeof TALENTS,i:number)=>TALENTS[id].role===(i<2?v.tank.role:null)))
  &&optional(v.vote,k=>k===0||k===1)&&optional(v.droneUsed,b=>typeof b==='boolean'&&v.tank.role==='engineer')
  &&optional(v.nextTalent,k=>!!v.offer&&(k===0||k===1||k===2))
  &&optional(v.nextTactic,k=>k===0||k===1)&&optional(v.rescueProgress,n=>time(n)&&n<=RESCUE.seconds)
  &&optional(v.rescuedWave,n=>integer(n)&&n>0)&&optional(v.rescues,n=>integer(n)&&n>=0)
  &&typeof v.present==='boolean'&&typeof v.connected==='boolean'&&nums(v,'charge powerTime dashTime dashCooldown rapidTime streak powerKills moved fired shield kills damage bestStreak deadWave')&&point(v.dashDirection);
}
const crewSize=(n:number)=>integer(n)&&n>=1&&n<=NET.players;
function validEclipse(n:unknown){
 return obj(n)&&integer(n.ticks)&&n.ticks>=-INTRO*NET.tickRate&&crewSize(n.size)
  &&['kills','bosses','saves'].every(k=>integer(n[k])&&n[k]>=0)&&n.bosses<=n.kills
  &&optional(n.blackout,b=>n.ticks>=FIRST_DARK*NET.tickRate&&obj(b)&&integer(b.at)&&integer(b.duration)&&typeof b.whisper==='boolean'
    &&b.duration>=(b.at>=600?7:5)&&b.duration<=(b.at>=600?9:7)&&nightWindow(b.at,b.duration)
    &&b.at<=n.ticks/NET.tickRate+100&&b.at+b.duration+2>=n.ticks/NET.tickRate)
  &&time(n.supplyAt)&&optional(n.marked,m=>obj(m)&&playerId(m.id)&&time(m.until)&&optional(m.echo,x=>x===true));
}
function shadeType(k:unknown,base:EnemyKind):k is Shade{
 return typeof k==='string'&&Object.hasOwn(SHADES,k)
   &&(shadeKind(k as Shade)===base||shadeKind(k as Shade,true)===base);
}
function mutation(e:Data,night:boolean,arena:ArenaId,now:number){
 const m=e.shade;
 if(e.kit&&m?.type!=='echo')return false;
 if(!m)return m===undefined&&(!night||ENEMY_META[e.kind as EnemyKind].tier==='regular');
 if(!night||!obj(m)||!shadeType(m.type,e.kind)||!finite(m.special))return false;
 if(m.type!=='echo'&&(m.charge!==undefined||m.primeUntil!==undefined||m.shieldUntil!==undefined||m.rescued!==undefined))return false;
 if(m.type==='echo'&&(!e.kit||e.kit.next>now+14||e.kit.last>now||e.kit.field?.until>now+8
     ||!time(m.charge)||m.charge>CONFIG.power.max||m.power>5
     ||!optional(m.primeUntil,n=>time(n)&&n<=now+1.61&&m.charge===CONFIG.power.max&&!m.power)
     ||!optional(m.rescued,x=>x===true)
     ||!optional(m.shieldUntil,n=>time(n)&&n<=now+1.01)
     ||!playerId(m.original)||!isRole(e.role)||!integer(e.skin)||e.skin<0||e.skin>=6
     ||typeof e.displayName!=='string'||e.displayName.length>24))return false;
 return optional(m.power,time)&&optional(m.growth,n=>m.type==='maw'&&integer(n)&&n>=0&&n<=5)
  &&optional(m.vanish,n=>m.type==='phantom'&&time(n)&&n<=1.35)
  &&optional(m.destination,p=>point(p)&&onLand(arena,p.x,p.z,CONFIG.enemy.light.radius))
  &&!!m.vanish===!!m.destination;
}
function validMine(v:Data,op:Data,players:Data[]){
 const w=op.mine,n=v.wave,t=op.tick;
 if(n<51||n>60)return w===undefined;
 const electric=n>=53&&n<=55;
 const pair=(a:unknown)=>Array.isArray(a)&&a.length===2&&list(a,integer,2);
 if(!obj(w)||!Array.isArray(v.obstacles)||!pair(w.lines)||!pair(w.operators)||!pair(w.loads)||
   !integer(w.cycle)||w.cycle<0||w.cycle>Math.ceil(t/MINE.interval)||!integer(w.next)||
   !integer(w.rock)||w.rock<0||w.rock>3||(w.rock&seamMask(n))!==w.rock)return false;
 if(v.obstacles.some((o:Data)=>o&&cleared(n,o.id)))return false;
 if(n===60&&v.obstacles.some((o:Data)=>o?.id===706&&(o.x!==eastPillar.x||o.w!==eastPillar.w)))return false;
 if(n===55){
   if(w.cycle?(w.next<=w.cycle*MINE.interval||w.next>t+MINE.interval||!op.issued&&!op.settled&&w.next<=t):w.next!==0)return false;
 }else{
   const started=electric&&t>=MINE.tutorial;
   if(w.cycle!==Number(started)||w.next!==(started?MINE.tutorial+MINE.interval:0))return false;
 }
 for(const i of [0,1]){
   const start=w.lines[i],due=w.loads[i],source=w.operators[i];
   if(start< -1||start>t||start&&(!electric||!w.cycle||i&&n!==55))return false;
   if(start>0){
     const delta=start-(w.next-MINE.interval);
     if(delta<0&&w.cycle<2)return false;
     if(op.issued||op.settled||n!==53&&t>=start+MINE.warning+MINE.active||
        delta!==0&&!(op.phase===2&&(delta===MINE.stagger||delta===MINE.stagger-MINE.interval)))return false;
   }
   if(due< -t||due&&!(cargoMask(n)&(1<<i))||due&&Math.abs(due)<MINE.fall+(n===60?1+ALIGN:0)||
     (due>0?(op.settled||due<=t||due>t+MINE.fall||!playerId(source)||!players.some(p=>p.id===source)):source!==0))return false;
   for(const o of [mineWall(i),seam(i)]){
     const live=o.id<752?start>0&&t>=start+MINE.warning:!!(w.rock&(1<<i));
     const found=v.obstacles.filter((q:Data)=>q?.id===o.id);
     if(found.length!==Number(live)||found.some((q:Data)=>q.kind!==o.kind||q.hp!==o.hp||q.x!==o.x||q.z!==o.z||
       q.w!==o.w||q.d!==o.d||q.yaw!==undefined))return false;
   }
 }
 return op.phase===2||w.lines.filter((x:number)=>x>0).length<=1;
}
function validPolar(v:Data,op:Data,players:Data[]){
 const w=op.polar,t=op.tick,n=v.wave,g=op.ranged;
 if(n<41||n>50)return w===undefined&&g?.orbital===undefined;
 const lights=lightStage(n),canArm=n===48||n===50;
 const count=(x:unknown,max:number)=>integer(x)&&Number(x)>=0&&Number(x)<=max;
 const size=n===45?lightCount:n===50?3:2;
 const panels=(a:unknown,max:number)=>Array.isArray(a)&&a.length===size&&list(a,x=>count(x,max),size);
 const participant=(id:unknown)=>playerId(id)&&players.some(q=>q.id===id);
 if(!obj(w)||!panels(w.hold,lights?POLAR.lightHold:canArm?POLAR.hold:0)
   ||!panels(w.until,lights?t+POLAR.light:0)||typeof w.brake!=='boolean'
   ||!count(w.stoppedUntil,n===45?t+POLAR.brake:0)||w.brake&&n!==45
   ||w.ready!==0&&(!canArm||t<POLAR.hold||!participant(w.ready))
   ||!count(w.used,n===50?(1<<op.phase)-1:0)||!count(w.paid,3)||(w.paid&w.used)!==w.paid||!count(w.stage,n===50?op.phase:0)
   ||!count(w.series,t)||!!w.stage!==!!w.series)return false;
 if(n===45){
   if(!Array.isArray(w.guns)||w.guns.length!==2||!list(w.guns,gun=>obj(gun)&&count(gun.hp,POLAR.gunHP)
     &&count(gun.repairAt,t+POLAR.repair)&&(gun.hp>0?gun.repairAt===0:gun.repairAt>t),2)
     ||w.until.filter((end:number)=>end>t).length>1
     ||!optional(w.track,p=>point(p)&&onLand(4,p.x,p.z,0,45)))return false;
 }else if(w.guns!==undefined||w.track!==undefined)return false;
 if(n===48&&t>=POLAR.practiceLock){
   const r=w.training;
   if(!obj(r)||!point(r.center)||!onLand(4,r.center.x,r.center.z)||typeof r.returned!=='boolean'||w.ready||
      r.returned&&(r.center.x!==receiver.x||r.center.z!==receiver.z))return false;
 }else if(w.training!==undefined)return false;
 if(g?.orbital!==undefined&&n!==50)return false;
 return true;
}
function validPole(v:Data,op:Data,players:Data[]){
 const p=op.pole,g=op.ranged,t=op.tick,w=op.polar;
 if(v.wave!==50)return p===undefined&&!v.hazards.some((h:Data)=>h?.pole!==undefined);
 const range=(x:unknown,n:number,min=0)=>integer(x)&&Number(x)>=min&&Number(x)<=n;
 const driver=(id:number)=>players.some(q=>q.id===id&&q.present);
 const at=(a:unknown,r=32)=>point(a)&&Math.abs(a.x)<=r&&Math.abs(a.z)<=r;
 const bank=(i:number)=>range(i,3);
 if(!obj(p)||!list(p.motion,q=>at(q)&&driver(q.id)&&nums(q,'vx vz turn')&&
    Math.hypot(q.vx,q.vz)<=POLE.trackSpeed+.001&&Math.abs(q.turn)<=POLE.trackTurn&&
    optional(q.corner,c=>obj(c)&&finite(c.angle)&&Math.abs(c.angle)<=1.7&&
      (c.period===0||range(c.period,POLE.cornerMemory,15))&&range(c.age,(c.period||POLE.cornerMemory)-1)),NET.players)||
    new Set(p.motion.map((q:Data)=>q.id)).size!==p.motion.length||!range(p.cycle,t)||!crewSize(p.crew)||!nums(p,'turn speed travel')||Math.abs(p.turn)>.0161||
    p.speed<0||p.speed>3.11||p.travel<0||p.travel>t*.052||
    !Array.isArray(p.hp)||p.hp.length!==7||!p.hp.every((n:number,i:number)=>range(n,POLE.hp[i]))||
    !range(p.fixing,6,-1)||!range(p.repairAt,t+POLE.repair)||
    (p.fixing<0?p.repairAt!==0:p.hp[p.fixing]!==0||p.repairAt<=t||op.issued)||
    !range(p.energy,t+POLE.recharge)||!range(p.suppress,t+POLE.suppress)||!range(p.dome,t+POLE.dome)||
    p.suppress>t&&p.dome>t||!range(p.openUntil,t+POLE.opening)||!range(p.jam,t+80)||
    !range(p.lastPanel,2,-1)||!list(p.disabled,n=>range(n,t+POLE.disabled),3)||p.disabled.length!==3||
    !list(p.craters,c=>at(c,40)&&range(c.start,t),10)||
    !optional(p.spotted,c=>at(c)&&range(c.at,t))||
    !optional(p.ping,c=>at(c)&&range(c.until,t+120)&&['attack','save','cover'].includes(c.kind))||
    !optional(p.wall,c=>at(c)&&finite(c.angle)&&Math.abs(c.angle)<=Math.PI&&range(c.start,t+60,t-POLE.wall+1))||
    !list(p.hits,h=>obj(h)&&driver(h.id)&&range(h.until,t+POLE.grace,t+1),NET.players)||
    new Set(p.hits.map((h:Data)=>h.id)).size!==p.hits.length||!Array.isArray(p.guided))return false;
 const boss=v.enemies.find((e:Data)=>e.kind==='hail');
 const source=op.wreck?.id??boss?.id;
 for(const h of v.hazards)if(h?.pole!==undefined){
   const spec=warheads[h.pole as keyof typeof warheads];
   if(!Object.hasOwn(warheads,h.pole)||h.kind!=='circle'||h.artillery?.style!=='rocket'||h.source!==source||
     h.radius!==spec.radius||h.damage!==spec.damage||!at(h,42))return false;
 }
 const o=p.order,f=p.flare;
 if(f!==undefined){
   if(!boss||!at(f)||!finite(f.angle)||Math.abs(f.angle)>Math.PI||
      !range(f.start,t,Math.max(FLARE.ready,t-FLARE.cooldown+1))||
      Math.hypot(f.x-boss.x,f.z-boss.z)>(t-f.start+1)*.052||
      !list(f.targets,id=>id===null||driver(id),t<f.start+FLARE.burst?0:NET.players))return false;
   const ids=f.targets.filter((id:number|null)=>id!==null);
   if(new Set(ids).size!==ids.length)return false;
 }
 // Close defence has its own clock and can outlive a main order.
 if(!list(p.guided,q=>!!boss&&at(q)&&range(q.slot,FLARE.firstSlot+NET.players-1)&&integer(q.start)&&
    q.start<=t&&q.start>t-POLE.hunterLife&&q.source===source&&driver(q.target)&&
    typeof q.armed==='boolean'&&range(q.dive,POLE.maxDive,H.low)&&(t-q.start<q.dive?!q.armed:onLand(4,q.x,q.z,0,50))&&
    range(q.armor,3,1)&&at(q.aim,40)&&finite(q.angle)&&Math.abs(q.angle)<=Math.PI&&
    Math.hypot(q.x-boss.x,q.z-boss.z)<=4.4+(t-q.start)*.27,FLARE.firstSlot+NET.players)||
    new Set(p.guided.map((q:Data)=>q.slot)).size!==p.guided.length)return false;
 const main=p.guided.filter((q:Data)=>q.slot<FLARE.firstSlot);
 for(const q of p.guided){
   if(q.slot<FLARE.firstSlot)continue;
   const i=q.slot-FLARE.firstSlot,n=f?.targets.length??0;
   if(i>=flareShots(n)||q.armor>n||q.mode!=='chase'||q.start!==f.start+flareDelay(n,i)||q.target!==f.targets[i%n])return false;
 }
 if(!g)return o===undefined&&!main.length&&!p.wall;
 if(!obj(g)||g.kind!=='hail'||!boss||!obj(o)||!w.series||w.stage!==op.phase||
    o.action!==orderAt(op.phase,w.series)||!range(o.delay,60)||typeof o.muted!=='boolean'||
    (o.muted?!range(o.interrupted,Math.min(t,g.start+lockTime(p.crew)+ORBIT.lift+o.delay-1),g.start):o.interrupted!==undefined)||
    !list(o.crew,id=>id===null||driver(id),NET.players)||o.crew.length!==p.crew||
    !at(o.last)||!optional(o.follow,q=>o.action==='curtain'&&t>=g.fire&&at(q))||!range(o.station,2,-1)||!bank(o.bank)||!nums(o,'vx vz gap')||Math.hypot(o.vx,o.vz)>1.01||
    ![0,3.25,-3.25,6.5,-6.5].includes(o.gap)||!at(g.center)||!point(g.origin)||!integer(g.start)||!integer(g.fire)||
    !integer(g.end)||!integer(g.recover)||boss.bodyAngle!==g.angle||
    boss.state!==(t<g.fire?'windup':t<g.end?'execute':'recover'))return false;
 const ids=o.crew.filter((id:number|null)=>id!==null);
 if(new Set(ids).size!==ids.length||!list(o.tracks,r=>obj(r)&&driver(r.id)&&ids.includes(r.id)&&
   list(r.points,q=>at(q),6),o.action==='trace'?NET.players:0)||new Set(o.tracks.map((q:Data)=>q.id)).size!==o.tracks.length)return false;
 const a=g.orbital;
 if(o.action==='orbit'){
   if(!obj(a)||typeof a.armed!=='boolean'||!optional(a.second,q=>at(q)&&g.rows===2&&!a.returned)||
     (op.phase===1?g.rows!==1:g.rows!==2&&(g.rows!==1||t<g.fire-ORBIT.lift))||
     (a.returned===0?a.armed:!driver(a.returned)||t<g.fire-ORBIT.lift||o.muted||
       !(w.used&(1<<(op.phase-1)))||g.center.x!==g.origin.x||g.center.z!==g.origin.z||
       a.armed&&(t>=g.end||!!(w.paid&(1<<(op.phase-1))))))return false;
 }else if(a!==undefined||o.muted||o.delay||g.rows!==1)return false;
 const pack=hasPack(o.action,op.phase),n=p.crew,slots=pack?packSize(n,op.phase):0;
 if(!list(main,q=>range(q.slot,slots-1)&&q.start===g.fire+packStep(n)*q.slot&&t<g.end&&
    q.target===o.crew[q.slot%n]&&q.mode===hunterMode(q.slot,n,p.cycle)&&q.armor<=Math.min(n,3),slots))return false;
 const times=poleTiming(g.start,op.phase,o as PoleOrder,g.rows);
 if(g.fire!==times.fire)return false;
 if(pack&&g.end<times.end)return !main.length&&g.end<=t&&g.end>g.fire+(slots-1)*packStep(n)&&
   g.end>=g.fire+minimumFire(o.action,n)&&g.recover===g.end+times.recover-times.end;
 return g.end===times.end&&g.recover===times.recover;
}
function validWorks(v:Data,op:Data){
 const w=op.works,wave=v.wave,t=op.tick;
 if(wave<31||wave>40)return w===undefined;
 if(!obj(w)||!Array.isArray(v.obstacles)||!list(w.spans,n=>integer(n)&&n>=-1&&n<=t+WORKS.fall,3)
   ||w.lastSaw!==undefined&&(wave!==35||!millMoves.includes(w.lastSaw))
   ||w.spans.length!==3||![w.jamUntil,w.held,w.switched,w.hits,w.hotUntil,w.caught].every(n=>integer(n)&&n>=0)
   ||w.jamUntil>t+WORKS.jam||w.held>WORKS.hold||w.switched>t||w.hits>2||w.hotUntil>t+WORKS.hot
   ||w.caught>3||w.caught&&wave!==39||w.jamUntil&&wave!==35
   ||(w.held===WORKS.hold)!==!!w.switched||w.switched&&w.switched<WORKS.hold
   ||w.held&&![33,38,40].includes(wave)||(w.hits||w.hotUntil)&&wave!==40)return false;
 for(const [i,n] of w.spans.entries()){
   const demo=i===2,first=demo?34:35;
   if(wave<first&&n!==0||demo&&wave>34&&n!==-1||demo&&wave===34&&n!==(t<120?0:t<120+WORKS.fall?120+WORKS.fall:-1)
     ||n>0&&(wave!==first||n<=t||op.settled))return false;
   const gate=partition(i),found=v.obstacles.filter((o:Data)=>o?.id===gate.id);
   if(found.length!==(n===-1?0:1)||found.some((o:Data)=>o.x!==gate.x||o.z!==gate.z||o.kind!=='cover'
     ||o.w!==gate.w||o.d!==gate.d||o.hp!==Infinity||o.yaw!==undefined))return false;
 }
 if(w.jamUntil&&(!w.spans.slice(0,2).includes(-1)||w.jamUntil>t&&op.melee!==undefined))return false;
 if(wave===40&&(w.hits||w.held||w.hotUntil)){
   const g=op.production?.cycle;
   if(!obj(g)||g.kind!=='batch'||g.heavy||!Array.isArray(g.lines)||w.switched&&w.switched<g.start
     ||w.hits&&!g.lines.some((l:Data)=>l?.lane===0&&(w.hits<2||l.result==='stopped'))
     ||w.held&&!g.lines.some((l:Data)=>l?.lane===1&&(w.switched||t)-w.held+1>=l.start-supplyTime(g.fast)
       &&(!w.switched||w.switched+WORKS.divert<=l.start+l.frames))
     ||w.hotUntil&&(!w.switched||w.hotUntil!==w.switched+WORKS.divert+WORKS.hot||
       !g.lines.some((l:Data)=>l?.lane===1&&l.result==='stopped')))return false;
 }
 return true;
}
function validBase(v:Data,op:Data,round:number){
 const b=op.base,n=v.wave,t=op.tick,f=op.fort;
 if(n<61)return b===undefined&&f===undefined&&!op.objects.length;
 if(!obj(b)||!integer(b.round)||b.round!==round||![4,6,8,10].includes(b.hits)||!integer(b.down)||b.down<0||b.down>7||n<65&&b.down
   ||op.objects.length!==3||!integer(b.closed)||b.closed<0||b.closed>Math.min(t,BASE.limit)
   ||!integer(b.demo)||b.demo<0||b.demo>BASE.hold||!integer(b.opened)||n===63&&b.demo!==BASE.hold&&b.opened>1||b.opened<0||b.opened>Math.max(t,1)
   ||n!==63&&(b.opened||b.demo)||n!==65&&b.closed||!Array.isArray(v.obstacles))return false;
 const gates=v.obstacles.filter((o:Data)=>o?.id===850);
 if(gates.length!==Number(n===63&&!b.opened)||gates.some((o:Data)=>o.x!==-6||o.z!==3||o.w!==1||o.d!==3.8))return false;
 if(n===65){
   if(b.closed){
     if(b.down!==7&&b.closed!==BASE.limit||v.portals.length||(v.remainingToSpawn??v.remaining))return false;
   }else if(op.settled||(t>=BASE.limit||b.down===7)&&v.phase!=='dying'&&v.phase!=='over')return false;
 }
 if(!systems.every(({x,z},i)=>{
   const q=op.objects[i],down=!!(b.down&(1<<i));
   return q.id===i+1&&x===q.x&&z===q.z&&integer(q.hp)&&q.hp>=0&&q.hp<=b.hits&&down===(q.hp===0)
     &&(n===65||down||q.hp===b.hits)&&integer(q.held)&&q.held>=0&&q.held<BASE.hold&&q.held<=t
     &&(!q.activeUntil&&!q.held||n===65&&!down&&!b.closed&&(!q.activeUntil||
       !q.held&&q.activeUntil>t&&q.activeUntil<=t+BASE.open&&q.activeUntil>=BASE.hold+BASE.open));
 }))return false;
 if(n!==67)return f===undefined;
 return obj(f)&&integer(f.stage)&&f.stage>=0&&f.stage<=op.phase&&integer(f.since)&&f.since>=0&&f.since<=t&&(!f.guards||op.phase>=2)
   &&integer(f.series)&&f.series>=0&&f.series<=t&&integer(f.guards)&&f.guards>=0&&f.guards<=(b.down&4?1:2)
   &&[1,-1].includes(f.direction)&&finite(f.angle)&&Math.abs(f.angle)<=1.51*Math.PI
   &&op.settled===!!v.expedition.won&&(!op.settled||!v.enemies.length&&!v.portals.length);
}
function validGrid(w:Data,v:Data,t:number,critical:boolean){
 const g=w.grid;
 const stamp=(n:number)=>integer(n)&&n>=0&&n<=t&&(!n||n>=SIEGE.entry+duration.rise);
 const four=(v:unknown,check:(q:any)=>boolean)=>Array.isArray(v)&&v.length===4&&v.every(check);
 if(!obj(g)||!four(g.legs,stamp)||!four(g.cuts,stamp)||
    !four(g.coils,r=>obj(r)&&stamp(r.trip)&&integer(r.bank)&&integer(r.until)&&r.until>=0&&
      (r.trip?r.bank>=0&&r.bank<4&&!r.until:r.bank===-1&&(!r.until||!critical&&r.until>t&&r.until<=t+GRID.charge))))return false;
 const burned=g.coils.filter((r:Data)=>r.trip);
 const unique=(xs:number[])=>new Set(xs).size===xs.length;
 if(!unique(burned.map((r:Data)=>r.bank))||!unique(g.cuts.filter(Boolean))||!unique(g.legs.filter(Boolean)))return false;
 for(const [i,at] of g.cuts.entries())if(at){
   if(at<SIEGE.entry+duration.rise+WALK.stomp||!g.legs.includes(at)||v.units[i].shield||v.units[i].recharge)return false;
   if(at>w.since&&(w.move!=='stride'||w.halt!==at||g.legs[w.leg]!==at))return false;
 }
 if(w.move==='rise'&&(g.cuts.some(Boolean)||g.legs.some(Boolean)||burned.length))return false;
 const lost=v.units.filter((u:Data)=>!u.hp).length;
 if(!integer(w.spacing)||w.spacing>16||w.spacing<16-(w.move==='barrage'?Math.min(3,lost):0))return false;
 const leg=g.legs[w.leg];
 if(w.move==='fault'){
   if(!time(w.repair)||w.repair>GRID.drone||!!w.repair===!!leg||
      leg&&leg<w.since+GRID.deploy||t-w.since<GRID.deploy&&w.repair!==GRID.drone)return false;
 }else if(w.repair!==undefined)return false;
 if(w.move==='stride'&&leg&&(leg!==w.since+WALK.stomp||!g.cuts.includes(leg)))return false;
 return w.move!=='reserve'||!!leg;
}
function validWalk(world:Data,op:Data,boss:Data){
 const v=op.siege,w=v.walk,critical=op.phase===3,t=v.done||op.tick;
 if(v.full!==true||v.bay!==undefined||v.order!==undefined||v.drone!==undefined||v.locks.length||
    !obj(w)||typeof w.move!=='string'||!Object.hasOwn(duration,w.move)||!integer(w.since)||
    !integer(w.leg)||w.leg<0||w.leg>3)return false;
 const move=(w as Walker).move,change=move==='rise'||move==='shed',age=t-w.since;
 if(!validGrid(w,v,t,critical)||w.since<SIEGE.entry||age>=moveDuration(w as Walker)||age<0&&(!change||w.since!==SIEGE.entry)||
    !integer(w.cycle)||w.cycle<0||change!==(w.cycle===0)||
    !critical&&SERVICE.kits-v.kits>Math.floor(w.cycle/2)||
    w.cycle>0&&w.since<SIEGE.entry+(critical?duration.shed:duration.rise)+(w.cycle-1)*duration.barrage||
    (change?w.target!==0:!playerId(w.target))||
    !finite(w.angle)||Math.abs(w.angle)>Math.PI||!time(w.stress)||w.stress>1||
    !list(w.hit,playerId,world.peak)||w.hit.length!==new Set(w.hit).size||
    !list(w.gaps,a=>finite(a)&&Math.abs(a)<=Math.PI,world.peak+w.grid.cuts.filter(Boolean).length)||
    !!w.gaps.length!==(move==='out'||move==='back'))return false;
 if(move==='barrage'?!list(w.lastGaps,a=>finite(a)&&Math.abs(a)<=Math.PI,world.peak)||
    !w.lastGaps.length:w.lastGaps!==undefined)return false;
 const sequence=critical?['out','barrage','back','barrage']:['stride','low','stride','high'];
 if(change?move!==(critical?'shed':'rise'):sequence[(w.cycle-1)%4]!==(move==='fault'||move==='reserve'?'stride':move))return false;
 if(!point(w.origin)||!point(w.goal)||!point(w.stamp)||
    !onField(launchField,w.origin.x,w.origin.z,16)||!onField(launchField,w.goal.x,w.goal.z,16)||
    !onField(launchField,w.stamp.x,w.stamp.z,2)||move==='rise'&&(w.origin.x||w.origin.z))return false;
 if(w.gaps.length){
   if(!list(w.entryRadii,d=>finite(d)&&d>=TABLE.radius&&d<=WALK.range,world.peak)||
      !w.entryRadii.length||w.entryRadii.length>w.gaps.length)return false;
   const extra=w.gaps.slice(w.entryRadii.length);
   if(extra.length>w.grid.cuts.filter(Boolean).length||new Set(extra).size!==extra.length||extra.some((a:number)=>!generators.some((g,i)=>
     w.grid.cuts[i]&&Math.abs(a-bearing(w.origin,g))<1e-6)))return false;
 }else if(w.entryRadii!==undefined)return false;
 if(move==='stride'&&w.grid.legs[w.leg]){
   const pad=generators[w.grid.cuts.indexOf(w.grid.legs[w.leg])];
   if(Math.hypot(pad.x-w.stamp.x,pad.z-w.stamp.z)>GRID.plate)return false;
 }
 const d=Math.hypot(w.goal.x-w.origin.x,w.goal.z-w.origin.z);
 const r=Math.hypot(w.stamp.x-w.origin.x,w.stamp.z-w.origin.z);
 if(move==='stride'||move==='fault'){
   if(d>WALK.travel+1e-6||r<12.99||r>21.51||
      Math.abs(localAngle(Math.atan2(w.stamp.x-w.origin.x,w.stamp.z-w.origin.z)-w.angle))>1e-6)return false;
 }else if(d||r||w.stress)return false;
 if(move==='fault'?w.stress!==1||!integer(w.broken)||w.broken<0||w.broken>=WALK.stomp:
    w.broken!==undefined||w.stress===1)return false;
 if(w.halt!==undefined&&(move!=='stride'||!integer(w.halt)||w.halt>t||w.halt<w.since+WALK.stomp||
    w.halt>=w.since+WALK.stomp+66))return false;
 if(!optional(w.landing,b=>move==='shed'&&obj(b)&&time(b.height)&&b.height<=WALK.lift&&
    list(b.feet,p=>point(p)&&time(p.y)&&p.y<=4.16&&onField(launchField,p.x,p.z,1)&&
      Math.hypot(p.x-boss.x,p.z-boss.z)<=24.01,4)&&b.feet.length===4))return false;
 if(w.hit.length&&(move==='stride'?age<WALK.stomp:move==='low'?age<64:move==='high'?age<61:
     move==='out'||move==='back'?age<WALK.pulse:move==='barrage'?age<113:true))return false;
 const p=centerAt(w as Walker,t);
 if(boss.x!==p.x||boss.z!==p.z||world.obstacles.some((o:Data)=>o.id<plinthId&&o.kind==='cover'&&
     obstacleClearance(p.x,p.z,o as Parameters<typeof obstacleClearance>[2])<TABLE.radius))return false;
 if(critical){
   if(boss.hp>boss.maxHp*WALK.critical+1e-6||v.units.some((u:Data)=>u.shield||u.recharge))return false;
 }else if(boss.hp>boss.maxHp*SIEGE.stop+1e-6||boss.hp<boss.maxHp*WALK.critical-1e-6)return false;
 return v.done?critical&&boss.hp===0&&!world.hazards.length&&world.enemies.length===(v.omega?.pair?2:1):boss.hp>0;
}
function validPair(world:Data,op:Data){
 const v=op.siege,omega=v.omega,q=omega.pair,first=v.done+ARRIVAL.ready+1,t=op.tick;
 const hull=CONFIG.enemy.citadel.hp*bossScale(67).hp*SIEGE.health*citadelScale(omega.crew,world.expedition.pressure);
 const [a,b]=world.enemies;
 const spot=(p:Data)=>point(p)&&onField(launchField,p.x,p.z,PAIR.radius-.001);
 if(!obj(q)||!v.full||omega.crew>2||t<first||world.enemies.length!==2||a.id!==v.source||!obj(b)||
    !integer(b.id)||b.id<=a.id||omega.maxHp!==Math.round(hull*ARRIVAL.health)||
    ![a,b].every(e=>e.kind==='citadel'&&spot(e)&&time(e.hp)&&e.hp<=e.maxHp&&nums(e,'angle bodyAngle'))||
    a.maxHp!==Math.ceil(omega.maxHp/2)||b.maxHp!==Math.floor(omega.maxHp/2)||omega.hp!==a.hp+b.hp||
    !integer(q.finished)||q.finished<0||q.finished>t||!!q.finished!==(omega.hp===0)||
    typeof q.move!=='string'||!Object.hasOwn(pairDuration,q.move)||!integer(q.since)||q.since<first||q.since>t||
    !q.finished&&t-q.since>=pairDuration[q.move as PairMove]||
    !integer(q.cycle)||q.cycle<0||q.cycle>t-first||!playerId(q.target)||!spot(q.center)||
    !finite(q.axis)||Math.abs(q.axis)>Math.PI||!list(q.from,spot,2)||q.from.length!==2||
    !list(q.hit,playerId,world.peak)||new Set(q.hit).size!==q.hit.length||
    !list(q.lost,n=>integer(n)&&(!n||n>=first&&n<=t),2)||q.lost.length!==2||
    !!q.lost[0]!==!a.hp||!!q.lost[1]!==!b.hp||
    !list(q.panels,n=>time(n)&&n<=(q.move==='chase'?PAIR.guard:q.move==='vise'?PAIR.wall:0),2)||
    q.panels.length!==2||q.move!=='vise'&&q.panels[1]!==0)return false;
 if(q.finished)return q.move==='stun'&&q.since===q.finished&&!world.bullets.length;
 if(q.move==='deploy')return !q.cycle&&q.since===first&&omega.hp===omega.maxHp;
 if(!q.cycle)return false;
 if(!a.hp||!b.hp)return q.move==='stun'||q.move==='chase'||q.move===(a.hp?'slam':'transfer');
 return true;
}
function validSiege(world:Data,op:Data){
 const v=op.siege,t=op.tick;
 if(v===undefined)return world.wave!==67||!world.obstacles.some((o:Data)=>o?.id===plinthId);
 // The separate rehearsal is never a valid battle in a release client.
 if(import.meta.env?.PROD||world.wave!==67||!obj(v)||op.issued||op.settled||op.pending||
    op.attack!==undefined||!crewSize(world.peak)||v.full!==undefined&&v.full!==true)return false;
 const boss=world.enemies.find((e:Data)=>e.kind==='citadel'),down=op.base.down;
 const {hp,armor}=siegeDurability(world.peak);
 const tick=(x:number,max=t)=>integer(x)&&x>=0&&x<=max;
 const gun=(x:number)=>tick(x,3);
 const radians=(x:number)=>finite(x)&&Math.abs(x)<=Math.PI*2+.1;
 if(!boss||!integer(v.source)||v.source<=0||boss.id!==v.source||!point(boss)||
    !nums(boss,'hp maxHp')||boss.maxHp<=0||boss.hp>boss.maxHp||boss.hp<0||
    v.hp!==hp||v.armor!==armor||!integer(v.kits)||v.kits<0||v.kits>SERVICE.kits||
    op.phase===3&&v.kits!==0||op.phase===1&&(down&4)&&v.kits!==SERVICE.kits||
    !radians(v.yaw)||Math.abs(v.yaw)>Math.PI||
    !tick(v.sequence)||!tick(v.next,t+SIEGE.entry)||!tick(v.driveHit)||!tick(v.done)||
    !list(v.units,u=>obj(u)&&time(u.hp)&&u.hp<=hp&&time(u.shield)&&u.shield<=armor&&
      tick(u.recharge,t+SIEGE.recharge)&&(!u.recharge||!u.shield&&!(down&2))&&radians(u.aim)&&
      tick(u.fired)&&tick(u.hit)&&tick(u.barrel,1),4)||v.units.length!==4)return false;
 if(!list(v.tracks,q=>point(q)&&playerId(q.id)&&onField(launchField,q.x,q.z)&&
      nums(q,'vx vz')&&Math.abs(q.vx)<=10.001&&Math.abs(q.vz)<=10.001,world.peak)||
    new Set(v.tracks.map((q:Data)=>q.id)).size!==v.tracks.length||
    !list(v.locks,q=>obj(q)&&integer(q.id)&&playerId(q.target)&&[.12,SIEGE.guideUntil,1.31].includes(q.lead)&&
      world.hazards.some((h:Data)=>obj(h)&&h.id===q.id&&h.source===v.source&&h.artillery?.style==='rocket'),down&1?0:5)||
    new Set(v.locks.map((q:Data)=>q.id)).size!==v.locks.length)return false;
 const pair=v.omega?.pair;
 if(!tick(v.nextBay,t+BAY.period)||v.nextBay<BAY.first||world.portals.length||
    world.enemies.length>1+guardLimit(world.peak)||!pair&&world.enemies.some((e:Data)=>e!==boss&&!guardTypes.includes(e.kind))||
    down&4&&(world.enemies.length!==(pair?2:1)||v.bay!==undefined||v.nextBay!==BAY.first))return false;
 const layout=tableObstacles().filter(o=>!pair||o.id<plinthId);
 if(op.phase!==1)for(const o of layout)if(o.id>=plinthId){o.x=boss.x;o.z=boss.z;}
 if(!matchesLayout(world.obstacles,layout))return false;
 const age=t-v.done,omega=v.omega;
 if(v.done&&op.phase===3&&age>=ARRIVAL.split){
   if(!obj(omega)||!crewSize(omega.crew)||omega.crew>world.peak||
      (age>ARRIVAL.ready&&omega.crew<=2?!validPair(world,op):
       pair!==undefined||omega.maxHp!==omegaHealth(boss.maxHp,world.peak,omega.crew,world.expedition.pressure)||
       omega.hp!==(age<ARRIVAL.ignite?0:omega.maxHp)))return false;
 }else if(omega!==undefined)return false;
 if(op.phase!==1)return validWalk(world,op,pair?{...v.walk?.origin,hp:0,maxHp:boss.maxHp}:boss);
 if(v.walk!==undefined||v.full&&v.done||boss.x!==0||boss.z!==0||boss.hp<boss.maxHp*SIEGE.stop-1e-6)return false;
 const launches=Math.max(0,1+Math.floor((t-BAY.first-BAY.open)/BAY.period));
 if(SERVICE.kits-v.kits>launches)return false;
 const b=v.bay;
 if(b!==undefined){
   if(!obj(b)||v.done||!tick(b.start)||b.start<BAY.first||v.nextBay!==b.start+BAY.period||
      !tick(b.size,guardBatch(world.peak))||!b.size||!list(b.ids,id=>integer(id)&&id>v.source,b.size)||
      new Set(b.ids).size!==b.ids.length||t>=bayClose(b as Bay)+BAY.close)return false;
   const released=Math.max(0,Math.floor((t-b.start-BAY.open)/BAY.spacing)+1);
   if(b.ids.length!==Math.min(released,b.size)||b.ids.some((id:number,i:number)=>
      world.enemies.some((e:Data)=>e.id===id&&e.kind!==guardTypes[i])))return false;
 }
 if(!optional(v.drone,d=>!(down&4)&&v.kits<SERVICE.kits&&obj(d)&&gun(d.gun)&&v.units[d.gun].hp>0&&
    time(d.hp)&&d.hp>0&&d.hp<=SIEGE.drone&&tick(d.start)&&d.start===v.nextBay-BAY.period+BAY.open&&
    t-d.start<=SERVICE.period*SERVICE.pulses&&
    optional(d.flight,f=>obj(f)&&gun(f.from)&&f.from!==d.gun&&tick(f.start)&&
      f.start>d.start&&t-f.start<SIEGE.flight)))return false;
 const a=v.order;
 if(v.done)return v.done>=SIEGE.entry&&Math.abs(boss.hp-boss.maxHp*SIEGE.stop)<1e-6&&
   !v.locks.length&&!v.drone&&a===undefined&&!world.portals.length&&!world.hazards.length&&world.enemies.length===1;
 if(a===undefined)return !v.locks.length;
 if(!obj(a)||typeof a.kind!=='string'||!Object.hasOwn(actions,a.kind)||!gun(a.gun)||!playerId(a.target)||
    !tick(a.start)||a.start<SIEGE.entry||!tick(a.jam)||!radians(a.angle)||a.from!==v.yaw||!finite(a.turn)||
    Math.abs(a.turn)>Math.PI*4||v.locks.length&&a.kind!=='rockets')return false;
 const order=a as SiegeOrder;
 if(a.support!==undefined){
   if((a.kind!=='salvo'&&a.kind!=='burst')||!gun(a.support)||Math.abs(a.support-a.gun)%2!==1||
      !v.units[a.gun].hp||!v.units[a.support].hp||
      Math.abs(localAngle(v.units[a.support].aim-a.support*SIEGE.side))>SIEGE.traverse+1e-6)return false;
 }
 if(a.kind==='sweep'){
   if(Math.abs(localAngle(a.from+a.turn-a.angle))>1e-6||
      a.jam&&(a.jam<a.start+14||a.jam>=a.start+actions.sweep.aim||v.driveHit<a.jam))return false;
 }else if(a.jam||a.turn)return false;
 return t<schedule(order,t).end+actions[order.kind].rest;
}
function validVise(op:Data,battle:Data){
 const v=op.vise,wave=battle.wave;
 if(mission(wave).boss!=='barrier')return v===undefined;
 const spec=viseSpec(op.variant);
 const repair=(until:number)=>op.issued||until>op.tick&&
   (wave!==9||until===op.ranged?.recover);
 const bounded=(n:number,max:number)=>integer(n)&&n>=0&&n<=max;
 if(!obj(v)||!bounded(v.charge,wave===9?0:VISE.capacity)||!Array.isArray(v.arms)||v.arms.length!==2||
   !list(v.arms,a=>obj(a)&&bounded(a.hp,spec.drive)&&bounded(a.gun,spec.gun)&&
     (a.hp?a.repair===0:bounded(a.repair,op.tick+VISE.repair)&&a.repair>0&&repair(a.repair)),2))return false;
 const shot=v.chase;
 if(shot===undefined)return true;
 const field=fieldFor(7,wave);
 return wave===55&&!op.ranged&&!op.changingUntil&&!op.issued&&!op.settled&&point(shot)&&
   Math.abs(shot.x)<=field.halfWidth&&Math.abs(shot.z)<=field.halfDepth&&
   integer(shot.source)&&battle.enemies.some((e:Data)=>obj(e)&&e.kind==='barrier'&&e.id===shot.source&&e.state==='move')&&
   (shot.side===-1||shot.side===1)&&v.arms[indexOfArm(shot.side)].gun>0&&
   integer(shot.fire)&&shot.fire>VISE.gunLock&&shot.fire<=op.tick+VISE.gunLock&&op.tick-shot.fire<chaseReload(op.phase);
}
function validStroke(op:Data,g:Data,e:Data){
 const p=g.press,spec=viseSpec(op.variant);
 if(!obj(p)||p.variant!==op.variant||(p.variant===1?p.action!=='repel':!['press','clamp','discharge'].includes(p.action))||!integer(e.attack)||e.attack<1||
    g.first!==(e.attack%2?1:-1)||g.split!==(op.phase===2)||g.delayed!==undefined||e.bodyAngle!==g.angle||
    !finite(p.reach)||p.reach<spec.minReach||p.reach>10.5||!integer(p.clutch)||p.clutch<0||p.clutch>spec.clutch||
    (p.action!=='clamp'&&!(p.action==='repel'&&g.split&&op.tick>=g.start+SURGE.expose)&&p.clutch!==0)||!Array.isArray(p.aim)||p.aim.length!==2||
    !list(p.aim,a=>finite(a)&&Math.abs(a)<=VISE.traverse,2)||!list(p.hit,playerId,4)||
    !list(p.sights,q=>q===null||point(q)&&finite(q.range)&&q.range>=0&&q.range<=VISE.sight&&
      Math.hypot(q.x-g.origin.x,q.z-g.origin.z)<=14,2)||p.sights.length!==2||
    new Set(p.hit).size!==p.hit.length||op.tick<g.fire&&p.hit.length||
    e.state!==(op.tick>=g.end?'recover':op.tick>=g.fire?'execute':'windup'))return false;
 const expected=viseSchedule(p.action,g.split,g.start);
 if(g.fire!==expected.fire)return false;
 for(const i of [0,1]){
   const left=gunWindow(g as Stroke,i?1:-1,op.tick).next-op.tick;
   if(!!p.sights[i]!==(!p.jam&&op.vise.arms[i].gun>0&&left>0&&left<=VISE.gunLock))return false;
 }
 if(p.jam===undefined)return g.end===expected.end&&g.recover===expected.recover;
 return (p.jam==='wall'&&p.action==='press'&&g.end>=g.fire||p.jam==='drive'&&(p.action!=='discharge'||p.variant===3))&&
   integer(g.end)&&g.end>=g.start&&g.end<=op.tick&&g.end<expected.end&&g.recover===g.end+jamTime;
}
function validThunder(v:Data,op:Data,players:Data[]){
 const h=op.thunder,t=op.tick,g=op.ranged;
 if(v.wave!==10)return h===undefined;
 if(!validShopLayout(v.obstacles,v.life?.damaged))return false;
 const driver=(id:number)=>playerId(id)&&players.some(p=>p.present&&p.id===id);
 if(!obj(h)||!nums(h,'vx vz')||Math.hypot(h.vx,h.vz)>12.001||
    !list(h.hits,q=>obj(q)&&driver(q.id)&&integer(q.until)&&q.until>t&&q.until<=t+H.grace,NET.players)||
    new Set(h.hits.map((q:Data)=>q.id)).size!==h.hits.length||!Array.isArray(h.guided))return false;
 if(!g)return h.locks===undefined&&!h.guided.length;
 const e=v.enemies.find((b:Data)=>b.id===g.source);
 if(!obj(g)||g.kind!=='hail'||g.battery!==undefined||g.orbital!==undefined||!point(g.center)||
    !withinOutline(FIELDS[1],g.center.x,g.center.z)||!e||!integer(e.attack)||e.attack<1||e.bodyAngle!==g.angle||
    e.state!==(t<g.fire?'windup':t<g.end?'execute':'recover'))return false;
 if(e.attack%2===1)return h.locks===undefined&&!h.guided.length;
 if(g.rows!==1||!list(h.locks,id=>id===null||driver(id),NET.players)||!h.locks.length||
    h.locks[0]!==null&&h.locks[0]!==g.target)return false;
 const ids=h.locks.filter((id:number|null)=>id!==null),n=h.locks.length;
 const {fire,last,end}=pursuitTimes(g.start,op.phase,n),count=pursuitCount(op.phase,n);
 if(new Set(ids).size!==ids.length||g.fire!==fire||!integer(g.end)||g.end>end||
    !list(h.guided,q=>point(q)&&integer(q.slot)&&q.slot>=0&&q.slot<count&&q.source===e.id&&
      q.start===fire+q.slot*pursuitStep(n)&&q.start<=t&&q.start>t-RACK.life&&t<g.end&&
      driver(q.target)&&q.target===h.locks[q.slot%n]&&typeof q.armed==='boolean'&&(!q.armed||t-q.start>=H.low)&&
      q.dive===undefined&&q.mode===undefined&&finite(q.angle)&&Math.abs(q.angle)<=Math.PI&&
      withinOutline(FIELDS[1],q.x,q.z)&&Math.hypot(q.x-e.x,q.z-e.z)<=1.6+H.seekerSpeed*(t-q.start)/60,count)||
    new Set(h.guided.map((q:Data)=>q.slot)).size!==h.guided.length)return false;
 if(g.end===end&&g.recover===end+RACK.cool)return true;
 return g.end<=t&&!h.guided.length&&(
   g.end>last&&g.recover===g.end+RACK.cool||g.end>=fire+H.low&&g.recover===g.end+RACK.stun);
}
function validHurricane(v:Data,op:Data,players:Data[]){
 const h=op.hurricane,t=op.tick;
 if(v.wave!==25)return h===undefined&&op.ranged?.battery===undefined;
 const source=op.wreck?.id??v.enemies.find((e:Data)=>e.kind==='hail')?.id;
 const g=op.ranged,b=g?.battery as Battery|undefined;
 const hunting=b&&hunt(b);
 if(hunting){
   const ids=b.locks;
   if(!point(g.origin)||!ids||!ids.length||!list(ids,id=>id===null||players.some(p=>p.present&&p.id===id),NET.players))return false;
   const assigned=ids.filter(id=>id!==null);
   if(new Set(assigned).size!==assigned.length)return false;
 }else if(b?.locks!==undefined)return false;
 if(!obj(h)||v.obstacles.some((o:Data)=>harbourPassages.has(o?.id))||
   !nums(h,'turn speed travel radar')||Math.abs(h.radar)>Math.PI||Math.abs(h.turn)>H.turn||Math.abs(h.speed)>H.pace||Math.abs(h.travel)>H.pace*t/60+.01||
   !integer(h.stunUntil)||h.stunUntil!==0&&(!hunting||h.stunUntil!==g.recover||g.end>t||g.end<=g.fire||
     h.parts?.[1]?.until!==g.end+H.radarRepair||![0,2].some(i=>h.parts?.[i]?.until===g.end+H.rackRepair))||
   !integer(h.hunts)||h.hunts<(hunting?1:0)||h.hunts>t||
   !integer(h.sequence)||h.sequence<0||h.sequence>t||!integer(h.guard)||h.guard<0||h.guard>t||
   !finite(h.bearing)||Math.abs(h.bearing)>Math.PI||!Array.isArray(h.parts)||h.parts.length!==3||
   !h.parts.every((q:Data,i:number)=>obj(q)&&integer(q.hp)&&q.hp>=0&&q.hp<=partHP(i)&&integer(q.until)&&
     (q.hp?q.until===0:q.until>0&&q.until<=t+(i===1?H.radarRepair:H.rackRepair)))||
   !list(h.hits,q=>obj(q)&&players.some(p=>p.id===q.id)&&integer(q.until)&&q.until>t&&q.until<=t+H.grace,NET.players)||
   new Set(h.hits.map((q:Data)=>q.id)).size!==h.hits.length||
   !list(h.burns,q=>point(q)&&onLand(5,q.x,q.z,H.fireRadius)&&integer(q.until)&&q.until>t&&q.until<=t+H.fireLife&&
     finite(q.angle)&&Math.abs(q.angle)<=Math.PI&&[H.fireHalf,2.5,1.4].includes(q.half)&&!op.issued&&integer(q.source)&&q.source===source,H.fireLimit)||
   !list(h.guided,q=>!!hunting&&point(q)&&integer(q.slot)&&q.slot>=0&&q.slot<missiles(b)&&
     integer(q.start)&&q.start===g.fire+q.slot*stagger(b)&&q.start<=t&&q.start>t-H.seekerLife&&t<g.end&&
     typeof q.armed==='boolean'&&(t-q.start<H.low?!q.armed:withinOutline(FIELDS[5],q.x,q.z))&&
     Math.hypot(q.x-g.origin.x,q.z-g.origin.z)<=4.4+(H.seekerSpeed+H.pace)*(t-q.start)/60&&
     finite(q.angle)&&Math.abs(q.angle)<=Math.PI&&integer(q.source)&&q.source===source&&
     players.some(p=>p.id===q.target)&&q.target===lockedDriver(b,q.slot),NET.players+2)||
   new Set(h.guided.map((q:Data)=>q.slot)).size!==h.guided.length)return false;
 let slots=v.hazards.length;
 for(const z of v.hazards)if(z?.artillery?.payload!==undefined){
   if(z.source!==source||z.kind!=='circle'||z.artillery.style!=='rocket'||Math.abs(z.angle)>Math.PI)return false;
   switch(z.artillery.payload){
     case 'cluster':
       if(z.radius!==H.clusterRadius||z.damage!==0||z.delay<=0||z.artillery.duration!==H.split/60||z.length!==0)return false;
       slots+=H.petals-1;
       break;
     case 'bomblet':
       if(z.radius!==H.petalRadius||z.damage!==26||z.artillery.from?.y!==H.splitHeight||z.artillery.duration!==H.fall/60||z.length!==0)return false;
       break;
     case 'fuel':
       if(z.radius!==H.radius||![H.fireHalf,2.5,1.4].includes(z.length/2)||![28,34,40].includes(z.damage)||
         z.artillery.duration<.8||z.artillery.duration>1||!onLand(5,z.x,z.z,H.fireRadius))return false;
       break;
     default:return false;
   }
 }
 if(slots>BALANCE.hazards)return false;
 if(!op.ranged)return h.motion===undefined;
 const m=h.motion;
 return point(m)&&onLand(5,m.x,m.z)&&nums(m,'vx vz')&&Math.hypot(m.vx,m.vz)<=14.15;
}
function validFoundry(v:Data,op:Data,players:Data[]){
 const a=op.foundry,t=op.tick;
 if(v.wave!==40)return a===undefined;
 const num=(n:number,max=t)=>integer(n)&&n>=0&&n<=max;
 const angle=(n:number)=>finite(n)&&Math.abs(n)<=Math.PI;
 const place=(p:Data)=>point(p)&&Math.abs(p.x)<=35&&Math.abs(p.z)<=30;
 const driver=(id:number)=>playerId(id)&&players.some(p=>p.id===id&&p.present);
 const gun=(q:Data)=>obj(q)&&time(q.hp)&&q.hp<=280&&angle(q.angle)&&num(q.shot);
 if(!obj(a)||!crewSize(v.peak)||op.pending!==undefined||op.changingUntil!==undefined||
    !num(a.born)||!num(a.seed,5)||!num(a.next,t+420)||!num(a.order)||!num(a.free)||!num(a.panic)||
    !!a.free!==(op.phase===3)||a.panic&&(!a.free||a.panic<a.free+MILL.breakout)||
    ![1,-1].includes(a.rail)||!time(a.travel)||a.travel>t*.24+4||!finite(a.speed)||Math.abs(a.speed)>14||
    !num(a.heat,2)||!num(a.hot,t+145)||!num(a.boost,t+450)||!num(a.pull,t+180)||!num(a.broken,t+480)||
    !num(a.steel,10)||!obj(op.production)||!Array.isArray(op.production.built)||a.captured>op.production.stopped||typeof a.heavy!=='boolean'||!num(a.captured,MILL.limit)||
    !num(a.nextHatch,t+hatchCooldown(1,true))||!num(a.rebuilt,Math.floor(t/(hatchTime+hatchCooldown(v.peak,false))))||
    v.enemies.filter((e:Data)=>e.rebuilt).length>Math.min(a.rebuilt,escortLimit(v.peak))||
    !optional(a.hatch,h=>obj(h)&&!op.issued&&a.born>0&&a.nextHatch<=t&&
      num(h.at,t+hatchTime)&&h.at>t&&h.at-hatchTime>=(a.panic||(a.free?a.free+MILL.breakout:a.born+hatchStart))&&
      num(h.port,ports.length-1)&&(a.panic?h.kind==='dockBomb':
        h.kind===assaultUnit(a.rebuilt,a.seed)||h.kind==='bastion'&&a.rebuilt%2===0))||
    !list(a.guns,gun,2)||a.guns.length!==2||!list(a.mounts,q=>gun(q)&&upgrades.includes(q.kind)&&num(q.at),4)||
    new Set(a.mounts.map((q:Data)=>q.kind)).size!==a.mounts.length||
    !optional(a.target,p=>place(p)&&driver(p.id))||
    !list(a.grace,q=>obj(q)&&driver(q.id)&&num(q.until,t+42)&&q.until>t,NET.players)||
    !list(a.allies,q=>place(q)&&['tank','clinic','cover','turret'].includes(q.kind)&&num(q.id,379+a.captured)&&q.id>=380&&
      angle(q.angle)&&num(q.shot)&&num(q.until,t+720)&&q.until>t,a.captured)||
    new Set(a.allies.map((q:Data)=>q.id)).size!==a.allies.length||
    !list(a.scrap,q=>place(q)&&integer(q.id)&&q.id>1&&op.production.built.includes(q.id)&&
      !v.enemies.some((e:Data)=>e.id===q.id)&&q.hp===1&&num(q.until,t+1200)&&q.until>t&&
      optional(q.carrier,id=>integer(id)&&id>1&&v.enemies.some((e:Data)=>e.id===id&&e.kind==='recycler')),10)||new Set(a.scrap.map((q:Data)=>q.id)).size!==a.scrap.length||
    !list(a.zones,z=>{
      if(!place(z)||!place(z.origin)||!angle(z.angle)||!num(z.start)||typeof z.kind!=='string'||!Object.hasOwn(attacks,z.kind))return false;
      const [delay,active]=attacks[z.kind as Danger];
      return z.fire===z.start+delay&&z.end>t&&(z.end===z.fire+active||z.kind==='gate'&&z.end===z.fire+1)&&
        list(z.hit,id=>driver(id)||integer(id)&&id>1,32)&&new Set(z.hit).size===z.hit.length&&(!z.hit.length||t>=z.fire);
    },hazardLimit(v.peak))||new Set(a.zones.map((z:Data)=>z.kind)).size!==a.zones.length||
    op.issued&&(a.allies.length||a.scrap.length||a.zones.length||a.pull||a.target))return false;
 const expected=a.allies.filter((b:Data)=>b.kind==='cover').map(allyBox);
 for(const z of a.zones)if(z.kind==='gate'&&t>=z.fire&&z.end!==z.fire+1)expected.push(gateBox(z));
 const actual=v.obstacles.filter((o:Data)=>o?.id>=380&&o.id<=390);
 return actual.length===expected.length&&expected.every((o:Data)=>actual.some((q:Data)=>q.id===o.id&&q.kind==='cover'&&
   q.hp===Infinity&&q.x===o.x&&q.z===o.z&&q.w===o.w&&q.d===o.d&&q.yaw===undefined));
}
function validOrder(v:Data,op:Data,c:Data){
 const f=op.production,a=op.foundry,t=op.tick;
 if(c.kind!=='batch'||c.mill!==true||c.mobile!==undefined||!crewSize(c.crew)||c.crew>v.peak||
    !f.batches||op.phase===3||![1,2].includes(c.stage)||c.stage>op.phase||c.angle!==Math.PI||
    typeof c.fast!=='boolean'||typeof c.heavy!=='boolean'||c.heavy&&(!a.heavy||c.fast||c.stage!==2)||
    !Array.isArray(c.lines)||!c.lines.length||c.lines.length>(c.heavy?1:MILL.lines))return false;
 const schedule=manifest(c.start,f.batches-1,c.crew,a.seed,c.fast,c.heavy,c.lines.length);
 for(const [i,q] of schedule.entries()){
   const l=c.lines[i],due=q.start+q.frames!;
   if(!obj(l)||l.side!==q.side||l.lane!==q.lane||l.frames!==q.frames||l.start!==q.start||l.product!==q.product||
      l.upgrade!==q.upgrade||!integer(l.held)||l.held<0||l.held>MILL.hold||
      l.held&&(c.heavy||t<q.start+Math.ceil(q.frames!*.48)+l.held-1)||
      !['pending','built','returned','installed','stopped'].includes(l.result)||![0,1,2].includes(l.hits)||
      (l.result==='stopped')!==(l.hits===2)||l.hits===1&&t<q.start||
      l.hits===2&&t<q.start&&!(q.lane===0&&op.works.hits===2||q.lane===1&&op.works.hotUntil)||
      l.result==='pending'&&t>=due+FACTORY.wait||l.result==='returned'&&t<due+FACTORY.wait||
      (l.result==='built'||l.result==='installed')&&(t<due||!!l.upgrade!==(l.result==='installed')))return false;
 }
 const end=Math.max(...schedule.map(q=>q.start+q.frames!));
 return c.end>=end&&c.end<=Math.min(end+FACTORY.wait,Math.max(end,t+1))&&reserved(f)<=(v.remainingToSpawn??v.remaining)&&
    c.lines.filter((l:Data)=>l.result==='built').length<=f.built.length&&c.lines.filter((l:Data)=>l.result==='stopped').length<=f.stopped;
}
function validBoiler(v:Data,op:Data){
 const a=op.boiler,t=op.tick;
 if(v.wave!==15)return a===undefined;
 const num=(n:number,max=t)=>integer(n)&&n>=0&&n<=max;
 if(!obj(a)||!num(a.born)||!num(a.shot)||!num(a.next,t+FIREBOX.open+4)||!num(a.hot,t+FIREBOX.open)
   ||!finite(a.gun)||Math.abs(a.gun)>Math.PI||!(a.shot?[1,-1]:[0]).includes(a.barrel)
   ||!optional(a.last,p=>point(p)&&Math.abs(p.x)<=25&&Math.abs(p.z)<=19)
   ||op.issued&&(a.volley||a.hot||a.last))return false;
 const end=firingWindow(a.hot,op.production?.cycle,op.next);
 return optional(a.volley,q=>obj(q)&&a.born>0&&!op.changingUntil&&a.hot<=t&&
   q.angle===a.gun&&num(q.at,t+FIREBOX.lock)&&q.at>=a.next+FIREBOX.lock&&
   q.at+op.phase*FIREBOX.interval>t&&q.at+op.phase*FIREBOX.interval<end);
}
function validArsenal(v:Data,op:Data,players:Data[]){
 const a=op.arsenal,t=op.tick;
 if(v.wave!==30)return a===undefined;
 const timeAt=(n:number,max=t)=>integer(n)&&n>=0&&n<=max;
 const angle=(x:number)=>finite(x)&&Math.abs(x)<=Math.PI;
 const driver=(id:number)=>playerId(id)&&players.some(p=>p.present&&p.id===id);
 const within=(p:Data)=>point(p)&&withinOutline(FIELDS[5],p.x,p.z);
 const recent=(n:number)=>timeAt(n)&&t-n<DOCK.memory;
 const tracked=(d:Data)=>within(d)&&driver(d.id)&&timeAt(d.stillSince)&&optional(d.weak,recent)&&
   list(d.damage,h=>obj(h)&&recent(h.at)&&finite(h.amount)&&h.amount>0,DOCK.memory/DOCK.groupHits)&&
   d.damage.every((h:Data,i:number)=>!i||h.at-d.damage[i-1].at>=DOCK.groupHits);
 if(!obj(a)||!timeAt(a.born)||!timeAt(a.next,t+60)||!timeAt(a.order)||!timeAt(a.heat,2)||
    !timeAt(a.hot,t+DOCK.hot)||!timeAt(a.boost,t+DOCK.boost)||!nums(a,'speed travel')||
    a.travel<0||a.travel>t*.23||Math.abs(a.speed)>13.01||
    !list(a.parts,p=>obj(p)&&time(p.hp)&&timeAt(p.until,t+DOCK.forge+180),5)||a.parts.length!==5||
    a.parts.some((p:Data,i:number)=>p.hp>DOCK.armour[i]||p.hp&&p.until||!p.hp&&a.born&&!op.issued&&p.until<=t)||
    !list(a.guns,q=>obj(q)&&angle(q.angle)&&timeAt(q.fired),3)||a.guns.length!==3||
    !list(a.drivers,tracked,v.peak)||new Set(a.drivers.map((q:Data)=>q.id)).size!==a.drivers.length||
    !optional(a.last,q=>within(q)&&driver(q.id)&&nums(q,'vx vz')&&Math.hypot(q.vx,q.vz)<=13.21)||
    !list(a.hits,q=>obj(q)&&driver(q.id)&&timeAt(q.until,t+DOCK.grace)&&q.until>t,NET.players)||
    new Set(a.hits.map((q:Data)=>q.id)).size!==a.hits.length||op.pending!==undefined||op.changingUntil!==undefined)return false;
 const cargo=(q:Data)=>within(q)&&integer(q.id)&&freight(q.id)&&nums(q,'w d hp')&&q.hp>0&&q.hp<=180&&
   q.w>=2&&q.d>=2&&Math.max(q.w,q.d)<=7&&Math.min(q.w,q.d)===2;
 const stacks=v.obstacles.filter((q:Data)=>freight(q?.id));
 if(stacks.some((q:Data)=>q.kind!=='crate'||!cargo(q))||new Set(stacks.map((q:Data)=>q.id)).size!==stacks.length)return false;
 const m=a.load,e=v.enemies.find((q:Data)=>q.kind==='factory');
 if(!m)return m===undefined;
 if(!obj(m)||!e||!a.born||typeof m.mode!=='string'||!Object.hasOwn(heavyTimes,m.mode)||
   !timeAt(m.start)||m.start<a.born||!angle(m.angle)||!within(m.origin)||!within(m.target)||
   !list(m.victims,driver,NET.players)||new Set(m.victims).size!==m.victims.length||
   m.victims.length&&t<m.fire||t>=m.end||m.start<a.next)return false;
 const [wind,active]=heavyTimes[m.mode as Tool];
 if(m.fire!==m.start+wind)return false;
 if(m.mode==='throw'||m.mode==='swing'){
   if(!cargo(m.cargo)||stacks.some((q:Data)=>q.id===m.cargo.id))return false;
 }else if(m.cargo!==undefined||m.cut!==undefined)return false;
 if(m.cut===undefined)return m.end===m.fire+active;
 const c=m.cut;
 return point(c)&&Math.abs(c.x)<=42&&Math.abs(c.z)<=26&&time(c.y)&&c.y<=6.01&&
   timeAt(c.at)&&c.at>=m.start+16&&c.at<(m.mode==='swing'?m.fire+active:m.fire)&&
   (c.by===0||driver(c.by))&&m.end===c.at+DOCK.drop;
}
function validOperation(v:Data,players:Data[],round:number){
 const r=v.expedition,op=r.operation;
 if(!obj(op)||r.eclipse||r.standalone||!integer(v.wave)||v.wave<1||v.wave>FINALE)return false;
 const row=mission(v.wave),field=fieldFor(row.arena,v.wave);
 if(row.arena!==r.arena||op.variant!==row.variant||!Array.isArray(v.obstacles)
   ||v.wave===9&&v.obstacles.some((o:Data)=>streetPassages.has(o?.id))
   ||v.enemies.length+v.portals.length>CONFIG.waves.maxActive
   ||!Array.isArray(v.bullets)||v.bullets.length>CONFIG.limits.bullets
   ||!Array.isArray(v.hazards)||v.hazards.length>BALANCE.hazards
   ||!Array.isArray(v.pickups)||v.pickups.length>BALANCE.pickupLimit)return false;
 const max=row.boss==='citadel'||v.wave===30||v.wave===40||v.wave===50?3:row.boss?2:1;
 const tick=(n:number)=>integer(n)&&n>=0&&n<=ticks(86400);
 const within=(p:Data)=>point(p)&&Math.abs(p.x)<=field.halfWidth+1.25&&Math.abs(p.z)<=field.halfDepth+1.25;
 if(!tick(op.tick)||op.tick>ticks(v.elapsed-r.started)+1||!tick(op.next)||!tick(op.escortsAt)
   ||op.next>op.tick+ticks(3)||op.escortsAt>op.tick+ticks(10)
   ||!integer(op.phase)||op.phase<1||op.phase>max||typeof op.issued!=='boolean'||typeof op.settled!=='boolean'
   ||typeof op.firstDone!=='boolean'||op.settled!==(v.breakTime>0||r.won)
   ||!optional(op.pending,n=>integer(n)&&n>op.phase&&n<=max)
   ||!optional(op.changingUntil,n=>!!row.boss&&!!op.pending&&tick(n)&&n>op.tick&&n<=op.tick+(row.boss==='saw'?sawSpec(row.variant).transition:transitionTicks(row.boss)))
   ||!list(op.objects,o=>within(o)&&integer(o.id)&&o.id>0&&o.id<=64&&time(o.hp)&&o.hp<=10000&&tick(o.activeUntil),16)
   ||new Set(op.objects.map((o:Data)=>o.id)).size!==op.objects.length||!validBase(v,op,round)||!validWorks(v,op)||!validMine(v,op,players)||!validPolar(v,op,players)||!validPole(v,op,players)||!validVise(op,v)||!validHurricane(v,op,players)||!validThunder(v,op,players)||!validBoiler(v,op)||!validArsenal(v,op,players)||!validFoundry(v,op,players))return false;
 if(!validSiege(v,op))return false;
 const principals=[...v.enemies,...v.portals].filter(e=>ENEMY_META[e.kind as EnemyKind].tier!=='regular');
 if(principals.length>(v.wave===67&&op.siege?.omega?.pair?2:1)||principals.some(e=>e.kind!==row.boss)||op.issued&&(!row.boss||principals.length)
   ||op.pending&&!principals.length||op.settled&&principals.length)return false;
 if((v.wave===15||v.wave===30||v.wave===40||v.wave===60||v.wave===10||v.wave===25||v.wave===50)&&op.issued){
   const w=op.wreck;
   if(!obj(w)||!integer(w.id)||w.id<=1||!within(w)||!onLand(row.arena,w.x,w.z,0,v.wave)||!finite(w.angle)||
      !tick(w.start)||w.start>op.tick||op.settled&&op.tick-w.start<ticks(v.wave===15?FIREBOX.choice:v.wave===40?MILL.choice:v.wave===30?DOCK.choice:v.wave===50?POLE.choice:v.wave===25?H.choice:v.wave===10?RACK.choice:breakerDeath.choice)||
      v.enemies.some((e:Data)=>e.id===w.id)||v.portals.some((p:Data)=>p.id===w.id))return false;
 }else if(op.wreck!==undefined)return false;
 if(v.wavePlan){
   const plan=campaignPlan(v.wave),w=v.wavePlan;
   if(w.wave!==v.wave||w.cycle!==plan.cycle||w.captureIndex!==plan.captureIndex||!integer(w.count)||w.count<1||w.count>(op.foundry?millBudget(v.peak)+3:35)
     ||!Array.isArray(w.bosses)||w.bosses.length!==plan.bosses.length||w.bosses[0]!==plan.bosses[0]
     ||!Array.isArray(w.roster)||w.roster.length!==plan.roster.length||plan.roster.some((kind,i)=>w.roster[i]!==kind))return false;
 }
 const a=op.attack,m=op.melee,g=op.ranged,f=op.production;
 const bridges=op.bridges;
 if(bridges!==undefined&&(v.wave!==5||!obj(bridges)||!integer(bridges.damaged)||bridges.damaged<1||bridges.damaged>7||
   !optional(bridges.broken,i=>op.phase===2&&integer(i)&&i>=0&&i<3&&!!(bridges.damaged&(1<<i)))))return false;
 if(excavatorWave(v.wave)){
   const drill=v.enemies.find((q:Data)=>q.kind==='drill');
   if(drill){
     const motor=drill.excavator;
     if(!obj(motor)||!integer(motor.heat)||motor.heat<0||motor.heat>3||
        m===undefined&&(motor.heat===3||motor.buried!==false||motor.vent!=='closed'))return false;
   }
 }else if(m?.bore!==undefined)return false;
 if(row.boss!=='factory'&&f!==undefined)return false;
 if(row.boss==='factory'){
   if(!crewSize(v.peak))return false;
   const cap=capacity(row.variant,v.peak);
   if(!obj(f)||a!==undefined||m!==undefined||g!==undefined
     ||!list(f.built,id=>integer(id)&&id>1,cap)||new Set(f.built).size!==f.built.length
     ||v.nextId!==undefined&&f.built.some((id:number)=>id>=v.nextId)
     ||v.portals.some((p:Data)=>f.built.includes(p.id))
     ||v.enemies.filter((e:Data)=>e.rebuilt||f.built.includes(e.id)).length>(op.foundry?liveLimit(v.peak):op.arsenal?5+v.peak:1+v.peak)
     ||v.enemies.some((e:Data)=>f.built.includes(e.id)&&(op.foundry?!dockTank(e.kind)&&!steelTank(e.kind):op.arsenal?!dockTank(e.kind):!['medic','light'].includes(e.kind)))
     ||op.arsenal&&v.enemies.filter((e:Data)=>e.kind==='dockBomb').length>bombLimit(v.peak)
     ||![f.stopped,f.closed,f.returned,f.batches].every(n=>integer(n)&&n>=0)
     ||f.batches>cap||f.closed>(op.foundry?4:2)||f.closed&&!op.issued&&!op.foundry?.free
     ||f.built.length+f.stopped+f.closed+f.returned>(op.foundry?4*f.batches+(op.foundry.panic?cap:0):2*f.batches))return false;
   const c=f.cycle;
   if(c===undefined)return !op.pending||op.changingUntil!==undefined;
   if(!obj(c)||op.changingUntil||op.settled||!tick(c.start)||c.start>op.tick||!tick(c.end)
     ||op.tick>=c.recover||c.recover!==Math.max(c.end+(op.foundry?MILL.cool:op.arsenal?36:FACTORY.cool),op.works?.hotUntil??0)||!within(c.origin)
     ||!finite(c.angle)||Math.abs(c.angle)>Math.PI||!integer(c.source)
     ||!v.enemies.some((e:Data)=>e.kind==='factory'&&e.id===c.source&&e.x===c.origin.x&&e.z===c.origin.z
       &&e.angle===c.angle&&e.bodyAngle===c.angle))return false;
   if(op.foundry)return validOrder(v,op,c);
   if(c.mill!==undefined||c.heavy!==undefined||c.fast!==undefined||c.stage!==undefined)return false;
   if(op.arsenal?c.mobile!==true||c.kind!=='batch'||!crewSize(c.crew)||c.crew>v.peak:
     c.mobile!==undefined||c.crew!==undefined)return false;
   if(c.kind==='steam')return optional(c.lance,q=>q===true)&&c.end===c.start+FACTORY.warning+FACTORY.jet&&[1,-1].includes(c.side)
     &&finite(c.direction)&&Math.abs(c.direction)<=Math.PI
     &&list(c.ranges,d=>time(d)&&d<=(c.lance?FIREBOX.range:FACTORY.range),FACTORY.slices+1)&&c.ranges.length===FACTORY.slices+1
     &&list(c.hit,id=>playerId(id)&&players.some(p=>p.id===id),NET.players)
     &&new Set(c.hit).size===c.hit.length&&(!c.hit.length||op.tick>=c.start+FACTORY.warning);
   if(c.kind!=='batch'||c.lance!==undefined||!f.batches||!Array.isArray(c.lines)||!c.lines.length
     ||c.lines.length>(op.phase===1&&row.variant===1?1:2))return false;
   const port=row.variant===2,frames=port?c.lines[0]?.frames:FACTORY.build;
   const fast=port&&frames===portFrames(c.crew,true);
   if(fast&&op.phase===1)return false;
   const schedule=port?portBatch(c.start,f.batches-1,fast,c.lines.length,c.crew):undefined;
   for(const [i,l] of c.lines.entries()){
     const side=(f.batches+i)%2?-1:1;
     const start=schedule?schedule[i].start:c.start+(row.variant===3?WORKS.supply:0)+i*FACTORY.stagger;
     if(!obj(l)||l.lane!==undefined||l.upgrade!==undefined||l.held!==undefined||l.side!==side||l.start!==start||l.frames!==schedule?.[i].frames
       ||l.product!==(schedule?schedule[i].product:i?'light':'medic')
       ||![0,1,2].includes(l.hits)||!['pending','stopped','returned','built'].includes(l.result)
       ||(l.hits===2)!==(l.result==='stopped')||l.hits&&op.tick<l.start&&!(row.variant===3&&l.result==='stopped'&&(side===1?op.works.hits===2:op.works.hotUntil))
       ||l.result==='pending'&&op.tick>=l.start+frames+FACTORY.wait
       ||(l.result==='built'||l.result==='returned'&&f.built.length<cap)&&op.tick<l.start+frames)return false;
   }
   const due=c.lines.at(-1).start+frames;
   const held=reserved(op.production);
   return c.end>=due&&c.end<=due+FACTORY.wait&&c.end<=Math.max(due,op.tick+1)
     &&held<=(v.remainingToSpawn??v.remaining)&&held+f.built.length+f.stopped+f.returned<=2*f.batches
     &&c.lines.filter((l:Data)=>l.result==='built').length<=f.built.length
     &&c.lines.filter((l:Data)=>l.result==='stopped').length<=f.stopped
     &&c.lines.filter((l:Data)=>l.result==='returned').length<=f.returned;
 }
 if(g!==undefined){
   if(!obj(g)||a!==undefined||m!==undefined||op.settled||op.changingUntil||g.kind!==row.boss||!rangedKind(g.kind)
     ||!integer(g.source)||g.source<=0||!playerId(g.target)||!players.some(p=>p.id===g.target)
     ||!within(g.origin)||!onLand(row.arena,g.origin.x,g.origin.z,0,v.wave)||!finite(g.angle)||Math.abs(g.angle)>Math.PI
     ||!tick(g.start)||g.start>op.tick||op.tick>=g.recover
     ||!v.enemies.some((e:Data)=>e.id===g.source&&e.kind===g.kind&&e.x===g.origin.x&&e.z===g.origin.z&&e.angle===g.angle))return false;
   if(g.kind!=='barrier'&&g.press!==undefined)return false;
   if(g.kind==='squall'){
     const e=v.enemies.find((b:Data)=>b.id===g.source);
     const spin=g.mode==='spin';
     if(g.variant!==row.variant||!integer(g.side)||Math.abs(g.side)!==1||
        !finite(g.range)||g.range<3.2||g.range>20||!integer(e.attack)||e.attack<1||g.hot!==(spin||e.attack%2===0)||
        e.bodyAngle!==g.angle||e.state!==(op.tick<g.fire?'windup':op.tick<g.end?'execute':'recover'))return false;
     if(spin){
       if(op.phase!==2||!runaway(e.hp,e.maxHp)||g.side!==spinSide(e.attack))return false;
     }else if(g.mode!=='escape'&&g.mode!==patternAt(row.variant,op.phase,e.attack-1))return false;
     const schedule=rotaryTiming(g.mode,op.phase,g.start,g.hot,row.variant);
     return g.fire===schedule.fire&&g.end===schedule.end&&g.recover===schedule.recover;
   }
   if('mode' in g)return false;
   if(op.vise)return validStroke(op,g,v.enemies.find((e:Data)=>e.id===g.source));
   if(g.press!==undefined)return false;
   if(g.kind!=='hail')return false;
   if(op.pole)return g.battery===undefined;
   if(op.hurricane){
     const e=v.enemies.find((q:Data)=>q.id===g.source),b=g.battery,n=op.hurricane.sequence;
     if(!obj(b)||g.rows!==1||!n||!within(g.center)||g.orbital!==undefined||e.bodyAngle!==g.angle||
       e.state!==(op.tick<g.fire?'windup':op.tick<g.end?'execute':'recover')||
       !finite(b.aim)||Math.abs(b.aim)>.74||![-1,1].includes(b.first)||!(b.pattern==='cross'?[-1,0,1]:[0]).includes(b.sweep)||
       (b.pattern==='panic'||b.pattern==='lastHunt')&&(op.phase!==2||e.hp>e.maxHp*.2)||
       b.pattern==='lastHunt'&&(n<2||g.start<barrageTiming(battery(2,0,true),0).end))return false;
     const plan=battery(op.phase,n-1,b.pattern==='panic',b.pattern==='lastHunt');
     plan.locks=b.locks;
     const times=barrageTiming(plan,g.start);
     if(b.pattern!==plan.pattern||b.phase!==plan.phase||b.count!==plan.count||b.first!==plan.first||g.fire!==times.fire)return false;
     if(hunt(plan)&&(g.end!==times.end||op.hurricane.stunUntil)){
       const stunned=!!op.hurricane.stunUntil;
       return !op.hurricane.guided.length&&integer(g.end)&&g.end<=op.tick&&g.end<=times.end&&
         g.end>=(stunned?g.fire+H.low:g.fire+lastLaunch(plan)+1)&&
         g.recover===g.end+(stunned||plan.pattern==='hunt'?H.reload:H.overheat);
     }
     return g.end===times.end&&g.recover===times.recover;
   }
   if(op.thunder?.locks)return true;
   const rows=op.phase===1?1:3;
   return (g.rows===rows||g.rows===1&&op.tick>=g.fire)&&within(g.center)
     &&g.fire===g.start+RACK.lift&&g.end===g.fire+RACK.flight+(g.rows-1)*RACK.step&&g.recover===g.end+RACK.cool;
 }
 if(a!==undefined&&row.boss&&rangedKind(row.boss))return false;
 if(m!==undefined){
   if(!obj(m)||a!==undefined||op.settled||op.changingUntil||m.kind!==row.boss||!toolKind(m.kind)
     ||!integer(m.source)||m.source<=0||!playerId(m.target)||!players.some(p=>p.id===m.target)
     ||!within(m.origin)||!onLand(row.arena,m.origin.x,m.origin.z)||!finite(m.angle)||Math.abs(m.angle)>Math.PI
     ||!tick(m.start)||m.start>op.tick||m.lock!==m.start+(m.kind==='saw'?sawSpec(row.variant).align:excavatorWave(v.wave)?boreAlign(m.bore?.mode):ALIGN)||op.tick>=m.recover||typeof m.repeat!=='boolean'
     ||!list(m.hit,id=>integer(id)&&id!==0&&id!==m.source,64)||new Set(m.hit).size!==m.hit.length
     ||op.tick<m.fire&&m.hit.length||m.kind==='drill'&&(m.mill!==undefined||m.repeat&&(row.variant<2||op.phase!==2)))return false;
   const e=v.enemies.find((e:Data)=>e.id===m.source&&e.kind===row.boss);
   if(!e)return false;
   if(m.kind==='saw'){
     const mill=m.mill,spec=sawSpec(row.variant);
     if(!obj(mill)||mill.variant!==row.variant||!millMoves.includes(mill.mode)
       ||row.variant===3&&op.works.lastSaw!==mill.mode
       ||typeof mill.redline!=='boolean'||!time(mill.travel)||![-1,1].includes(mill.side)
       ||!list(v.obstacles,o=>obj(o)&&point(o)&&nums(o,'w d'),64))return false;
     if(row.variant===1&&(mill.redline||mill.mode==='circle'||mill.mode==='intercept'&&op.phase===1))return false;
     const {home}=mill;
     if(row.variant===3?(!within(home)||!onLand(row.arena,home.x,home.z,bossSizes.saw.radius)
       ||!integer(home.gates)||home.gates<0||home.gates>3):home!==undefined)return false;
     const sweep=m as Sweep,mode=sweep.mill.mode,repeat=millRepeat(row.variant,mode,op.phase);
     const path=(p:number[])=>list(p,d=>time(d)&&d<=spec.chain,DISC.sweep+1)&&p.length===DISC.sweep+1;
     if(m.repeat!==repeat||m.length!==millLength(row.variant,mode,op.phase)
       ||m.fire!==m.lock+spec.warning[mode]||m.end!==m.fire+sweepTicks(sweep)*(repeat?2:1)+(repeat?spec.hold:0)
       ||m.recover!==m.end+millOpen(sweep.mill)||!m.hit.every((id:number)=>players.some(p=>p.id===id))
       ||!path(m.path)||(repeat&&mode==='cut'?!path(mill.back):mill.back!==undefined))return false;
     const base=sawBase(sweep,swingAt(sweep,op.tick),repeat&&op.tick>=returnAt(sweep));
     return Math.hypot(base.x-e.x,base.z-e.z)<1e-5&&validMillPath(v.obstacles,sweep,op.tick,op.phase);
   }
   if(excavatorWave(v.wave)){
     const b=m.bore,c=m as Charge,motor=e.excavator,B=boreSpec(row.variant);
     if(!obj(b)||b.variant!==row.variant||v.wave===5&&!['ram','hunt','ford','bridge'].includes(b.mode)||
       (b.mode==='ford'||b.mode==='bridge')&&v.wave!==5||
       b.mode==='bridge'&&op.tick>=m.fire&&(!integer(b.deck)||!(bridges?.damaged&(1<<b.deck)))||
       b.mode==='fault'&&v.wave!==60||!boreModes.includes(b.mode)||!within(b.from)||typeof b.careful!=='boolean'
       ||!list(b.crossings,q=>obj(q)&&tunnel(b.mode)&&playerId(q.id)&&players.some(p=>p.id===q.id)
         &&tick(q.tick)&&q.tick>m.start+B.dig&&q.tick<=op.tick&&q.tick<=m.fire,NET.players)
       ||new Set(b.crossings.map((q:Data)=>q.id)).size!==b.crossings.length
       ||m.repeat&&b.mode!=='ram'||b.mode==='breach'&&op.phase!==2
       ||!motor.heat||motor.buried!==submerged(c,op.tick)||motor.vent!==boreVent(c,op.tick,motor.heat,e.attackHit)
       ||!time(m.length)||m.length>B.run||((b.mode==='ram'||b.mode==='breach')&&m.length<1)
       ||!list(m.wings,d=>time(d)&&d<=B.wing,2)
       ||!list(m.pushed,id=>playerId(id)&&players.some(p=>p.id===id),NET.players)
       ||new Set(m.pushed).size!==m.pushed.length||m.pushed.length&&(!m.wings.length||op.tick<=wingStart(c))
       ||!list(v.obstacles,o=>obj(o)&&point(o)&&nums(o,'w d')&&optional(o.yaw,finite),64))return false;
     return m.fire===m.lock+boreHold(c)&&m.end===boreEnd(c)
       &&m.recover===m.end+boreOpen(c,op.phase,motor.heat,op.tick>=m.end&&e.attackHit)&&validBorePath(c,op.phase,v.obstacles,e,op.tick,bridges?.broken);
   }
   return false;
 }
 if(a===undefined)return !op.pending||op.changingUntil!==undefined||v.wave===35&&op.works.jamUntil>op.tick||v.wave===67&&op.next>op.tick;
 if(!obj(a)||row.boss!=='citadel'||op.settled||op.changingUntil||op.fort.stage!==op.phase||!op.fort.series)return false;
 const kind=pattern(op.phase,op.fort.series);
 return a.kind===kind&&integer(a.source)&&a.source>0&&within(a.origin)&&a.origin.x===0&&a.origin.z===0
   &&v.enemies.some((e:Data)=>e.id===a.source&&e.kind===row.boss&&e.x===0&&e.z===0)
   &&playerId(a.target)&&players.some(p=>p.id===a.target)
   &&tick(a.start)&&a.start>=op.fort.since&&a.start<=op.tick&&op.tick<a.recover
   &&a.lock===a.start+CORE.align&&a.fire===a.lock+warnings[kind]&&a.end===a.fire+spans[kind]&&a.recover===a.end+CORE.open
   &&finite(a.angle)&&Math.abs(a.angle)<=Math.PI&&finite(a.sweep)
   &&(kind==='turn'?a.sweep*op.fort.direction>=0&&Math.abs(a.sweep)<=Math.PI/2:a.sweep===0)
   &&Math.abs(azimuth(a as Strike,op.tick)-op.fort.angle)<1e-6
   &&list(a.hit,id=>playerId(id)&&players.some(p=>p.id===id),NET.players)
   &&new Set(a.hit).size===a.hit.length&&(op.tick>=a.fire&&kind!=='salvo'||!a.hit.length);
}
function validRun(v:Data,context:BattleContext){
 const r=v.expedition;
 if(!r)return r===undefined&&v.wave===0&&(context.battleMode!=='eclipse'||context.round===0&&v.phase==='menu');
 if(!integer(v.wave)||v.wave<1||context.battleMode&&context.battleMode!=='coop'&&context.battleMode!=='eclipse'||!obj(r)||!isArena(r.arena)
    ||!list(r.recent,isArena,6)||r.recent.at(-1)!==r.arena||new Set(r.recent).size!==r.recent.length
    ||!integer(r.pressure)||r.pressure< -2||r.pressure>3||!time(r.started)||r.started>v.elapsed
    ||!integer(r.downs)||r.downs<0||typeof r.won!=='boolean')return false;
 if(r.standalone!==undefined&&r.standalone!==true)return false;
 if(context.battleMode&&!!r.standalone!==(context.battleMode==='eclipse'))return false;
 if(r.standalone&&(!r.eclipse||r.won))return false;
 // At the final results screen both a defeat and a completed run are possible.
 if(v.wave!==FINALE||v.phase!=='over'){
   const cleared=v.wave>FINALE||v.wave===FINALE&&v.breakTime>0;
   if(!r.standalone&&r.won!==cleared)return false;
 }
 if(r.eclipse!==undefined)return v.wave===FINALE+1&&v.breakTime===0&&v.capture===null&&r.fork===undefined
    &&validEclipse(r.eclipse)&&Array.isArray(v.enemies)&&Array.isArray(v.portals)&&v.enemies.length+v.portals.length<=12;
 if(v.wave>FINALE)return false;
 const f=r.fork;
 if(v.wave!==FINALE||v.breakTime<=0)return f===undefined;
 return obj(f)&&f.wave===FINALE&&f.maps===null&&f.tie===0&&optional(f.locked,i=>i===0||i===1);
}
function validSupport(m:Data,elapsed:number,coop:boolean){
 const scout=coop&&m.tank.role==='scout';
 const enemyId=(id:unknown)=>integer(id)&&Number(id)>0;
 const duration=(n:unknown,max:number)=>time(n)&&Number(n)<=elapsed+max+1e-6;
 return optional(m.guardReadyAt,n=>coop&&m.tank.role==='guardian'&&duration(n,SUPPORT.chargeDelay))
  &&optional(m.repairingUntil,n=>coop&&duration(n,.6))
  &&optional(m.reserve,r=>coop&&obj(r)&&finite(r.hp)&&r.hp>0&&r.hp<=SUPPORT.reserve&&duration(r.until,SUPPORT.reserveSeconds))
  &&optional(m.focusMark,f=>scout&&obj(f)&&enemyId(f.id)&&duration(f.until,SUPPORT.markSeconds))
  &&optional(m.lure,s=>scout&&obj(s)&&duration(s.until,SUPPORT.markSeconds)&&list(s.ids,enemyId,SUPPORT.lureLimit)
     &&s.ids.length>0&&new Set(s.ids).size===s.ids.length)
  &&optional(m.scan,s=>scout&&obj(s)&&duration(s.until,SUPPORT.markSeconds)&&list(s.ids,enemyId,SUPPORT.scanLimit)
     &&s.ids.length>0&&new Set(s.ids).size===s.ids.length);
}
function districtState(v:Data) {
 const l=v.life;
 if(!l)return l===undefined&&v.phase==='menu';
 if(!obj(l)||!integer(l.key)||l.key<0||l.key>=24||!integer(l.seed)||l.seed<0||l.seed>4294967295
   ||!time(l.age)||l.age>v.elapsed+.01||!finite(l.alarm)||l.alarm>l.age)return false;
 if(v.race?!isYard(v.race.map)||l.key!==19+v.race.map
    :v.sector?!isYard(v.sector.map)||l.key!==14+v.sector.map
    :v.intercept?!isYard(v.intercept.map)||l.key!==9+v.intercept.map
    :l.key!==v.expedition?.arena)return false;
 const plan=streetPlan(l.key);
 const unique=(items:number[],n:number,check:(x:number)=>boolean)=>
   list(items,x=>integer(x)&&check(x),n)&&new Set(items).size===items.length;
 const terminal=(id:number)=>plan.panels.some(t=>t.gate===id);
 const closed=(id:number)=>v.race?v.race.crossings[id-3000]>0:v.obstacles.some((o:Data)=>o.id===id);
 return unique(l.fallen,plan.props.length,i=>i>=0&&i<plan.props.length)
   &&optional(l.fronts,fronts=>!!v.expedition&&list(fronts,f=>point(f)&&(v.expedition?.operation?.siege?
      onField(launchField,f.x,f.z):onLand(l.key,f.x,f.z,0,v.expedition?.operation&&v.wave))
     &&typeof f.final==='boolean'&&(f.final?f.reach===11||f.reach===13:f.reach===7||f.reach===9)
     &&optional(f.peak,n=>f.final?finite(n)&&Number(n)>=fortressBlast.empty.center&&Number(n)<=fortressBlast.full.center:n===fortressBlast.opening.center)
     &&time(f.at)&&f.at<=v.elapsed&&v.elapsed-f.at<=frontLifetime(f.final)+.01,maxFronts))
   &&unique(l.damaged,48,i=>plan.blocks.some(o=>o.id===i))
   &&unique(l.opened,12,id=>terminal(id)&&!closed(id))
   &&list(l.holds,h=>obj(h)&&terminal(h.gate)&&closed(h.gate)&&time(h.time)&&h.time<=PANEL_TIME,4)
   &&new Set(l.holds.map((h:Data)=>h.gate)).size===l.holds.length
   &&list(l.traces,t=>point(t)&&Math.abs(t.x)<260&&Math.abs(t.z)<110&&time(t.at)&&t.at<=l.age&&typeof t.wreck==='boolean',14);
}

function world(v:unknown,players:unknown,context:BattleContext):boolean {
 if(!obj(v)||!phase(v.phase)||!nums(v,'score wave elapsed breakTime')||v.wave<0||v.elapsed<0||v.score<0||!list(players,member,NET.maxIdentities))return false;
 if(!validRun(v,context))return false;
 if(v.expedition?.operation!==undefined){
   if(context.battleMode!==undefined&&context.battleMode!=='coop'||!list(v.enemies,e=>obj(e)&&kind(e.kind),64)
      ||!list(v.portals,p=>obj(p)&&kind(p.kind),64)||!validOperation(v,players as Data[],context.round))return false;
 }else if(v.expedition&&v.wave>0&&v.wave<=FINALE&&!(v.wave===FINALE&&v.phase==='over'&&v.expedition?.won))return false;
 if(new Set((players as Data[]).map(p=>p.id)).size!==(players as Data[]).length)return false;
 for(const m of players as Data[]){
   const t=m.tank;
   if(t.recruit&&(m.charge!==0||m.powerTime!==0||m.offer||context.battleMode&&context.battleMode!=='coop'))return false;
   if(t.chilled!==undefined&&(!v.expedition?.eclipse||t.chilled>v.elapsed+1.31))return false;
   if(t.cast&&(t.role??(v.intercept??v.sector??v.race)?.roles?.[m.id])!=='artillery')return false;
   const airlift=t.kit?.airlift;
   const slug=t.kit?.slug,hot=t.kit?.overheatUntil,cooled=t.kit?.cooledAt;
   if(slug&&(!v.expedition||slug.at>v.elapsed||slug.stopped>v.elapsed||v.elapsed-slug.at>.65
     ||slug.distance>(v.elapsed-slug.at)*ASSAULT.speed+.001
     ||slug.stopped===undefined&&Math.abs(slug.distance-(v.elapsed-slug.at)*ASSAULT.speed)>.001))return false;
   if(t.role==='assault'&&t.kit?.field&&(!v.expedition||t.kit.field.until!==t.kit.last+ASSAULT.charge
     ||t.kit.field.until<v.elapsed-.001))return false;
   if(hot!==undefined&&(!v.expedition||hot>v.elapsed+ASSAULT.overheat+.001))return false;
   if(cooled!==undefined&&(!v.expedition||hot!==undefined||cooled>v.elapsed||v.elapsed-cooled>ASSAULT.coolingPlume+.001))return false;
   if(t.kit?.rallyUntil>v.elapsed+ASSAULT.thresholds.length+.001)return false;
   if(t.kit?.heat&&m.powerTime<=0||!v.expedition&&(t.kit?.heat||t.kit?.rallyUntil!==undefined))return false;
   const circuit=t.kit?.circuit,drift=t.kit?.field?.drift;
   if(circuit&&(!v.expedition||m.powerTime<=0||circuit.rods.some((r:Data)=>r.at>v.elapsed)))return false;
   if(drift&&(!v.expedition||drift.at>v.elapsed||drift.arrived&&drift.at+TEMPEST.travel>v.elapsed+1e-8))return false;
   if(t.kit?.delivery?.start>v.elapsed||airlift?.start>v.elapsed||airlift?.landed&&airlift.until>v.elapsed)return false;
   if(t.kit?.wing?.start>v.elapsed||t.kit?.field?.swap?.at>v.elapsed)return false;
   if(t.kit?.field?.wall&&t.kit.field.until>v.elapsed+WALL.duration+.001)return false;
   if(t.kit?.bonds?.some((b:Data)=>b.mate===m.id||b.until>v.elapsed+COMBO_WINDOW+.001||b.next>v.elapsed+1.001)
     ||t.kit?.recentPair?.at>v.elapsed)return false;
   if(t.kit&&((t.kit.storm?.defense??0)>v.elapsed+12.001||(t.kit.dodge?.ready??0)>v.elapsed+3.001||(t.kit.dodge?.last??0)>v.elapsed||(t.kit.flight?.next??0)>v.elapsed+1.201||(t.kit.work?.ready??0)>v.elapsed+1.001||(t.kit.work?.lastHit??0)>v.elapsed||t.kit.last>v.elapsed||t.kit.link?.at>v.elapsed||t.kit.next>v.elapsed+14||t.kit.field?.until>v.elapsed+8))return false;
   if(!validSupport(m,v.elapsed,!!v.expedition&&(!context.battleMode||(context.battleMode==='coop'||context.battleMode==='eclipse'))))return false;
   if(m.vote!==undefined&&!v.expedition?.fork||m.droneUsed!==undefined&&!v.expedition)return false;
   if(context.battleMode&&context.battleMode!=='coop'&&context.battleMode!=='eclipse'&&(t.role||t.talents||m.offer))return false;
   if(m.nextTalent===2&&paired(v.wave))return false;
   if(m.offer&&(!talentWave(v.wave)||v.breakTime<=0||m.offer.includes(t.talents?.at(-1))))return false;
   if((context.battleMode==='coop'||context.battleMode==='eclipse')&&v.phase==='playing'&&m.present){
     const seat=context.players?.find(player=>player.id===m.id);
     if(seat?.role&&seat.role!==pilotOf(t))return false;
   }
 }
 const lane=(slot:unknown)=>integer(slot)&&Number(slot)>=0&&Number(slot)<RACE.lanes.length;
 const night=!!v.expedition?.eclipse;
 const allowedKind=(k:unknown)=>kind(k)&&(k!=='citadel'||night||v.wave===FINALE&&!!v.expedition);
 const made=(e:Data)=>{
   if(!dockTank(e.kind)&&!steelTank(e.kind))return e.dockPart===undefined&&e.rebuilt===undefined;
   const op=v.expedition?.operation;
   if(!(v.wave===30&&op?.arsenal||v.wave===40&&op?.foundry)||e.elite!==undefined)return false;
   const built=op.production?.built.includes(e.id);
   if(e.rebuilt!==undefined){
     if(e.rebuilt!==true||!op.foundry||built||!integer(e.id)||e.id<=1||!replacements.some(kind=>kind===e.kind))return false;
     if(e.kind==='dockBomb'&&!op.foundry.panic)return false;
   }else if(!built)return false;
   if(steelTank(e.kind))return v.wave===40&&e.dockPart===undefined;
   if(op.foundry&&e.dockPart!==undefined)return false;
   const spec=SPECIAL[e.kind];
   const patch=e.dockPart!==undefined;
   if(!optional(e.targetId,id=>!patch&&playerId(id)&&(players as Data[]).some(p=>p.present&&p.id===id)))return false;
   if(patch&&(e.kind!=='dockWelder'||!integer(e.dockPart)||e.dockPart<0||e.dockPart>=5||e.state!=='windup'))return false;
   return e.stateTime>=0&&e.stateTime<=(patch?1.2:e.state==='windup'?spec.wind:e.state==='execute'?spec.active:e.state==='recover'?1:0)
      &&integer(e.burst)&&e.burst>=0&&e.burst<=(e.kind==='dockRiveter'&&e.state==='execute'?3:0);
 };
 return list(v.enemies,e=>tank(e)&&allowedKind(e.kind)&&made(e)&&mutation(e,night,v.expedition?.arena,v.elapsed)
  &&optional(e.plate,p=>!!v.expedition&&ENEMY_META[e.kind as EnemyKind].tier!=='regular'&&obj(p)
    &&integer(p.side)&&p.side>=0&&p.side<4&&time(p.at)&&p.at<=v.elapsed&&time(p.until)
    &&p.until>=p.at+2&&p.until<=p.at+ASSAULT.exposure+.001)
  &&optional(e.elite,k=>!!v.expedition&&v.wave>=6&&ENEMY_META[e.kind as EnemyKind].tier==='regular'&&typeof k==='string'&&Object.hasOwn(ELITES,k))
  &&(e.excavator===undefined||excavatorWave(v.wave)&&v.expedition?.operation&&e.kind==='drill')
  &&bossCombat(e)&&optional(e.decoyPoint,point)&&optional(e.lane,lane)&&typeof e.attackHit==='boolean'&&point(e.target)&&list(e.path,point,1024)&&nums(e,'shotDelay pathTimer stateTime attack burst')&&['move','windup','execute','recover'].includes(e.state))
  &&list(v.bullets,b=>point(b)&&nums(b,'id vx vz damage life')&&['roma','lev','enemy'].includes(b.owner)&&typeof b.power==='boolean'
    &&optional(b.assaultOrigin,o=>!!v.expedition&&b.owner==='roma'&&b.weapon==='roma'&&playerId(b.source)
      &&point(o)&&Math.abs(o.x)<=NET.aimLimit&&Math.abs(o.z)<=NET.aimLimit
      &&(players as Data[]).some(m=>m.id===b.source&&m.tank.role==='assault')))
  &&list(v.portals,p=>point(p)&&nums(p,'id remaining')&&allowedKind(p.kind)&&!dockTank(p.kind)&&!steelTank(p.kind)&&optional(p.lane,lane)
    &&optional(p.shade,k=>night&&k!=='echo'&&shadeType(k,p.kind)))
  &&list(v.obstacles,o=>point(o)&&nums(o,'id w d')&&optional(o.yaw,finite)&&(finite(o.hp)||o.hp===Infinity)&&['cover','crate'].includes(o.kind))
  &&list(v.hazards,h=>point(h)&&nums(h,'id source angle radius length delay life damage')&&['circle','line'].includes(h.kind)&&optional(h.hitPlayers,ids)
   &&optional(h.echo,k=>night&&h.kind==='circle'&&['ice','storm','salvo','drain'].includes(k))
   &&optional(h.sniper,k=>k===true&&h.kind==='line'&&h.blockedByCover===true&&!h.artillery)
   &&optional(h.ring,k=>night&&k===true&&h.kind==='circle'&&h.radius>0&&h.radius<=52&&h.life<=6)
   &&optional(h.artillery,a=>obj(a)&&artilleryOrigin(a.from)&&artilleryKind(a.style)&&time(a.duration)&&a.duration>0&&a.duration<=5
    &&(a.payload===undefined||v.wave===25&&!!v.expedition?.operation?.hurricane)
    &&optional(a.intercepted,n=>!!v.expedition&&h.kind==='line'&&h.length>0&&integer(n)&&n>0&&n<(1<<flightCount({kind:h.kind,length:h.length}))-1)
    &&h.radius>0&&h.radius<=16&&h.length>=0&&h.length<=64&&h.delay<=a.duration))
  &&list(v.pickups,p=>point(p)&&nums(p,'id life')&&['heal','charge','rapid','module'].includes(p.kind)&&(p.kind!=='module'||Object.hasOwn(MODULES,p.module))&&optional(p.flight,f=>obj(f)&&point(f.from)&&nums(f,'remaining delay')))
  &&optional(v.deliveries,d=>list(d,p=>point(p)&&nums(p,'id count startAt')&&['boss','emergency','intercept'].includes(p.source)&&typeof p.landed==='boolean',128))
  &&(v.capture===null||point(v.capture)&&nums(v.capture,'progress hold duration')&&['capture','hold','contested','away','complete'].includes(v.capture.status))
  &&optional(v.lootBatch,b=>b===null||obj(b)&&integer(b.id)&&ids(b.eligible)&&ids(b.claimed))
  &&optional(v.repairZone,z=>z===null||point(z)&&finite(z.until)&&record(z.healed,finite)&&record(z.pending,finite)&&record(z.noticeAt,finite));
}
const events=(v:unknown)=>list(v,e=>point(e)&&typeof e.type==='string'&&optional(e.eventId,integer)&&optional(e.muzzles,m=>list(m,x=>point(x)&&nums(x,'y bulletId vx vz'),2))
 &&optional(e.armorSide,side=>e.type==='hit'&&(side==='front'||side==='rear'||side==='left'||side==='right'))
 &&optional(e.incomingYaw,yaw=>e.type==='hit'&&finite(yaw)&&Math.abs(yaw)<=Math.PI)
 &&optional(e.siegeHit,hit=>e.type==='hit'&&(hit==='plate'||hit==='breach'))
 &&optional(e.artillery,artilleryKind)&&optional(e.y,finite)&&optional(e.blastRadius,n=>time(n)&&n<=16)&&optional(e.impacts,p=>list(p,point,4))
 &&(e.type==='holiday'?isHolidayEffect(e.holiday):e.holiday===undefined)
 &&(e.type!=='launch'||artilleryKind(e.artillery)&&artilleryOrigin(e)),NET.maxEvents);
export function validCheckpoint(cp:unknown,context:BattleContext):cp is BattleCheckpoint {
 if(!obj(cp)||cp.version!==1||!matches(cp as BattleCheckpoint,context)||!integer(cp.tick)||cp.tick<0||!integer(cp.eventCursor)||!record(cp.ack,integer)||!record(cp.actions,a=>list(a,integer,128)))return false;
 const c=cp.simulation?.core,p=cp.simulation?.coop;
 const state={...c,peak:p?.peak,race:cp.simulation?.race,intercept:cp.simulation?.intercept,sector:cp.simulation?.sector};
 if(cp.simulation?.version!==1||!obj(c)||!obj(p)||!world(state,p.members,context)||!holiday(c.holiday,c.elapsed,!!cp.simulation.race)||!integer(c.holidaySeed)||!intercept(cp.simulation.intercept,context,c,p.members)||!sector(cp.simulation.sector,context,c,p.members)||!race(cp.simulation.race,context,c,p.members,true)||!districtState(state)||!tank(c.player)||!tank(c.lev)||!events(c.events))return false;
 if(!nums(c,'charge powerTime healTimer spawnTimer remainingToSpawn spawnIndex introTime dashTime dashCooldown rapidTime deathTime streak powerKills regularKills dropIndex moved fired kills nextId seed levPathTimer emergencyReadyAt')||!point(c.dashDirection)||!list(c.levPath,point,1024)||typeof c.bossWarned!=='boolean'||!['intro','playing','dying'].includes(c.previousPhase))return false;
 const w=c.wavePlan;
 return obj(w)&&nums(w,'wave cycle count')&&(w.captureIndex===null||integer(w.captureIndex))&&list(w.bosses,kind,64)&&list(w.roster,kind,64)
  &&crewSize(p.peak)&&(!c.expedition?.eclipse||c.expedition.eclipse.size===p.peak)&&nums(p,'lastStandWave tick eventSequence')&&ids(p.roster)&&ids(p.deaths);
}
export function validSnapshot(s:unknown,context:BattleContext):s is WorldSnapshot {
 return obj(s)&&s.kind==='snapshot'&&matches(s as WorldSnapshot,context)&&integer(s.tick)&&s.tick>=0&&integer(s.eventCursor)&&record(s.ack,integer)&&world(s.state,s.state?.players,context)&&crewSize(s.state.peak)&&holiday(s.state.holiday,s.state.elapsed,!!s.state.race)&&intercept(s.state.intercept,context,s.state,s.state.players)&&sector(s.state.sector,context,s.state,s.state.players)&&race(s.state.race,context,s.state,s.state.players)&&districtState(s.state)&&(!s.state.race||s.state.obstacles.length===0)&&events(s.events);
}
