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
import { isArena, onLand, type ArenaId } from '../arenas';
import { ELITES } from '../expedition';
import { fortressBlast,isRole,isTalent,TALENTS } from '../roles';
import { talentWave, RESCUE, TACTICS } from '../tactics';
import { CARGO, INTERCEPT, isYard, YARDS, yardObstacles, yardGate, type Yard } from '../intercept';
import { SECTOR, SECTORS, secondSite, sectorPoint, stationCover, type SectorState } from '../sector';
import { raceSnapshotCover } from '../race-map';
import { RACE, RACE_TEAMS, SUPPLY, type RaceState } from '../race';
import { HOLIDAY, HOLIDAY_EFFECTS, isHolidayEffect } from '../holiday';
import { isRaceBossKind, RACE_BOSSES, TITAN_CHARGE } from '../race-boss';
import type { BattleMode } from '../battle-mode';
import { CONFIG, FINALE, ENEMY_META, type EnemyKind } from '../config';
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
    &&(z.echo===true?z.from===undefined:z.echo===undefined&&artilleryOrigin(z.from)))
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
      &&list(c.rods,r=>point(r)&&time(r.at),TEMPEST.capacity)&&c.rods.length>0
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
      &&list(f.beams,b=>point(b)&&integer(b.unit)&&b.unit>=0&&b.unit<6&&['repair','cool','arc','catch'].includes(b.kind),6))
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
  &&optional(v.role,isRole)&&optional(v.extraDash,b=>v.role==='scout'&&typeof b==='boolean')
  &&optional(v.talents,ids=>list(ids,id=>isTalent(id)&&(!TALENTS[id].role||TALENTS[id].role===v.role),2)&&new Set(ids).size===ids.length)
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
   &&optional(l.fronts,fronts=>!!v.expedition&&list(fronts,f=>point(f)&&onLand(l.key,f.x,f.z)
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
 if(new Set((players as Data[]).map(p=>p.id)).size!==(players as Data[]).length)return false;
 for(const m of players as Data[]){
   const t=m.tank;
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
     if(seat?.role&&seat.role!==t.role)return false;
   }
 }
 const lane=(slot:unknown)=>integer(slot)&&Number(slot)>=0&&Number(slot)<RACE.lanes.length;
 const night=!!v.expedition?.eclipse;
 const allowedKind=(k:unknown)=>kind(k)&&(k!=='citadel'||night||v.wave===FINALE&&!!v.expedition);
 return list(v.enemies,e=>tank(e)&&allowedKind(e.kind)&&mutation(e,night,v.expedition?.arena,v.elapsed)
  &&optional(e.plate,p=>!!v.expedition&&ENEMY_META[e.kind as EnemyKind].tier!=='regular'&&obj(p)
    &&integer(p.side)&&p.side>=0&&p.side<4&&time(p.at)&&p.at<=v.elapsed&&time(p.until)
    &&p.until>=p.at+2&&p.until<=p.at+ASSAULT.exposure+.001)
  &&optional(e.elite,k=>!!v.expedition&&v.wave>=6&&ENEMY_META[e.kind as EnemyKind].tier==='regular'&&typeof k==='string'&&Object.hasOwn(ELITES,k))
  &&bossCombat(e)&&optional(e.lane,lane)&&typeof e.attackHit==='boolean'&&point(e.target)&&list(e.path,point,1024)&&nums(e,'shotDelay pathTimer stateTime attack burst')&&['move','windup','execute','recover'].includes(e.state))
  &&list(v.bullets,b=>point(b)&&nums(b,'id vx vz damage life')&&['roma','lev','enemy'].includes(b.owner)&&typeof b.power==='boolean'
    &&optional(b.assaultOrigin,o=>!!v.expedition&&b.owner==='roma'&&b.weapon==='roma'&&playerId(b.source)
      &&point(o)&&Math.abs(o.x)<=NET.aimLimit&&Math.abs(o.z)<=NET.aimLimit
      &&(players as Data[]).some(m=>m.id===b.source&&m.tank.role==='assault')))
  &&list(v.portals,p=>point(p)&&nums(p,'id remaining')&&allowedKind(p.kind)&&optional(p.lane,lane)
    &&optional(p.shade,k=>night&&k!=='echo'&&shadeType(k,p.kind)))
  &&list(v.obstacles,o=>point(o)&&nums(o,'id w d')&&optional(o.yaw,finite)&&(finite(o.hp)||o.hp===Infinity)&&['cover','crate'].includes(o.kind))
  &&list(v.hazards,h=>point(h)&&nums(h,'id source angle radius length delay life damage')&&['circle','line'].includes(h.kind)&&optional(h.hitPlayers,ids)
   &&optional(h.echo,k=>night&&h.kind==='circle'&&['ice','storm','salvo','drain'].includes(k))
   &&optional(h.sniper,k=>k===true&&h.kind==='line'&&h.blockedByCover===true&&!h.artillery)
   &&optional(h.ring,k=>night&&k===true&&h.kind==='circle'&&h.radius>0&&h.radius<=52&&h.life<=6)
   &&optional(h.artillery,a=>obj(a)&&artilleryOrigin(a.from)&&artilleryKind(a.style)&&time(a.duration)&&a.duration>0&&a.duration<=5
    &&optional(a.intercepted,n=>!!v.expedition&&h.kind==='line'&&h.length>0&&integer(n)&&n>0&&n<(1<<flightCount({kind:h.kind,length:h.length}))-1)
    &&h.radius>0&&h.radius<=16&&h.length>=0&&h.length<=64&&h.delay<=a.duration))
  &&list(v.pickups,p=>point(p)&&nums(p,'id life')&&['heal','charge','rapid','module'].includes(p.kind)&&(p.kind!=='module'||Object.hasOwn(MODULES,p.module))&&optional(p.flight,f=>obj(f)&&point(f.from)&&nums(f,'remaining delay')))
  &&optional(v.deliveries,d=>list(d,p=>point(p)&&nums(p,'id count startAt')&&['boss','emergency','intercept'].includes(p.source)&&typeof p.landed==='boolean',128))
  &&(v.capture===null||point(v.capture)&&nums(v.capture,'progress hold duration')&&['capture','hold','contested','away','complete'].includes(v.capture.status))
  &&optional(v.lootBatch,b=>b===null||obj(b)&&integer(b.id)&&ids(b.eligible)&&ids(b.claimed))
  &&optional(v.repairZone,z=>z===null||point(z)&&finite(z.until)&&record(z.healed,finite)&&record(z.pending,finite)&&record(z.noticeAt,finite));
}
const events=(v:unknown)=>list(v,e=>point(e)&&typeof e.type==='string'&&optional(e.eventId,integer)&&optional(e.muzzles,m=>list(m,x=>point(x)&&nums(x,'y bulletId vx vz'),2))
 &&optional(e.artillery,artilleryKind)&&optional(e.y,finite)&&optional(e.blastRadius,n=>time(n)&&n<=16)&&optional(e.impacts,p=>list(p,point,4))
 &&(e.type==='holiday'?isHolidayEffect(e.holiday):e.holiday===undefined)
 &&(e.type!=='launch'||artilleryKind(e.artillery)&&artilleryOrigin(e)),NET.maxEvents);
export function validCheckpoint(cp:unknown,context:BattleContext):cp is BattleCheckpoint {
 if(!obj(cp)||cp.version!==1||!matches(cp as BattleCheckpoint,context)||!integer(cp.tick)||cp.tick<0||!integer(cp.eventCursor)||!record(cp.ack,integer)||!record(cp.actions,a=>list(a,integer,128)))return false;
 const c=cp.simulation?.core,p=cp.simulation?.coop;
 const state={...c,race:cp.simulation?.race,intercept:cp.simulation?.intercept,sector:cp.simulation?.sector};
 if(cp.simulation?.version!==1||!obj(c)||!obj(p)||!world(state,p.members,context)||!holiday(c.holiday,c.elapsed,!!cp.simulation.race)||!integer(c.holidaySeed)||!intercept(cp.simulation.intercept,context,c,p.members)||!sector(cp.simulation.sector,context,c,p.members)||!race(cp.simulation.race,context,c,p.members,true)||!districtState(state)||!tank(c.player)||!tank(c.lev)||!events(c.events))return false;
 if(!nums(c,'charge powerTime healTimer spawnTimer remainingToSpawn spawnIndex introTime dashTime dashCooldown rapidTime deathTime streak powerKills regularKills dropIndex moved fired kills nextId seed levPathTimer emergencyReadyAt')||!point(c.dashDirection)||!list(c.levPath,point,1024)||typeof c.bossWarned!=='boolean'||!['intro','playing','dying'].includes(c.previousPhase))return false;
 const w=c.wavePlan;
 return obj(w)&&nums(w,'wave cycle count')&&(w.captureIndex===null||integer(w.captureIndex))&&list(w.bosses,kind,64)&&list(w.roster,kind,64)
  &&crewSize(p.peak)&&(!c.expedition?.eclipse||c.expedition.eclipse.size===p.peak)&&nums(p,'lastStandWave tick eventSequence')&&ids(p.roster)&&ids(p.deaths);
}
export function validSnapshot(s:unknown,context:BattleContext):s is WorldSnapshot {
 return obj(s)&&s.kind==='snapshot'&&matches(s as WorldSnapshot,context)&&integer(s.tick)&&s.tick>=0&&integer(s.eventCursor)&&record(s.ack,integer)&&world(s.state,s.state?.players,context)&&crewSize(s.state.peak)&&holiday(s.state.holiday,s.state.elapsed,!!s.state.race)&&intercept(s.state.intercept,context,s.state,s.state.players)&&sector(s.state.sector,context,s.state,s.state.players)&&race(s.state.race,context,s.state,s.state.players)&&districtState(s.state)&&(!s.state.race||s.state.obstacles.length===0)&&events(s.events);
}
