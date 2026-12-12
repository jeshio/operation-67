import { isRole,isTalent,TALENTS } from '../roles';
import { talentWave, RESCUE, TACTICS } from '../tactics';
import { INTERCEPT } from '../intercept';
import { SECTOR } from '../sector';
import { RACE, RACE_TEAMS } from '../race';
import { HOLIDAY, HOLIDAY_EFFECTS, isHolidayEffect } from '../holiday';
import { isRaceBossKind, RACE_BOSSES, TITAN_CHARGE } from '../race-boss';
import type { BattleMode } from '../battle-mode';
import { ENEMY_META } from '../config';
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
const deliveryCount=(n:number)=>integer(n)&&n>=0&&n<=INTERCEPT.deliveriesToWin;
const teamSide=(v:unknown)=>v==='blue'||v==='orange';
function interceptTeams(teams:unknown) {
 return teams===null||obj(teams)&&record(teams.sides,teamSide)&&obj(teams.scores)&&deliveryCount(teams.scores.blue)&&deliveryCount(teams.scores.orange)
  &&(teams.winner===null||teamSide(teams.winner));
}
function intercept(v:unknown,context:BattleContext) {
 if(v===undefined)return context.battleMode!=='intercept';
 if(context.battleMode&&context.battleMode!=='intercept'||!obj(v)||!point(v.cargo))return false;
 const cargo=v.cargo;
 return Math.abs(cargo.x)<=INTERCEPT.arena.halfWidth&&Math.abs(cargo.z)<=INTERCEPT.arena.halfDepth
  &&time(cargo.landsAt)&&(cargo.carrier===null||playerId(cargo.carrier))&&time(v.nextSalvoAt)
  &&integer(v.dropIndex)&&v.dropIndex>=0&&v.dropIndex<INTERCEPT.drops.length
  &&record(v.deliveries,deliveryCount)&&interceptTeams(v.teams)&&record(v.respawnAt,time)
  &&list(v.waiting,playerId,NET.players)&&typeof v.overtime==='boolean'&&(v.winner===null||playerId(v.winner));
}
const site=(id:number)=>integer(id)&&id>=0&&id<SECTOR.sites.length;
function sector(v:unknown,context:BattleContext) {
 if(v===undefined)return context.battleMode!=='sector';
 if(context.battleMode&&context.battleMode!=='sector'||!obj(v))return false;
 return site(v.site)&&site(v.nextSite)&&v.nextSite!==v.site&&time(v.switchAt)
  &&record(v.control,n=>time(n)&&n<=SECTOR.controlToWin)&&record(v.respawnAt,time)
  &&(v.holder===null||playerId(v.holder))&&(v.winner===null||playerId(v.winner))
  &&typeof v.overtime==='boolean'&&time(v.overtimeHold)&&v.overtimeHold<=1;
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
function race(v:unknown,context:BattleContext,enemies:Data[]) {
 if(v===undefined)return context.battleMode!=='race';
 if(context.battleMode&&context.battleMode!=='race'||!obj(v)||typeof v.teams!=='boolean')return false;
 const slot=(n:number)=>integer(n)&&(v.teams?RACE_TEAMS.some(lane=>lane===n):n>=0&&n<RACE.lanes.length);
 const maybeSlot=(n:unknown)=>n===null||typeof n==='number'&&slot(n);
 if(!record(v.lanes,slot)||!record(v.respawnAt,time)||!maybeSlot(v.winner))return false;
 if(!list(v.carts,cart=>obj(cart)&&finite(cart.x)&&cart.x>=RACE.start&&cart.x<=RACE.finish&&time(cart.waveAt)&&integer(cart.wave)&&cart.wave>=0&&typeof cart.active==='boolean'&&typeof cart.moving==='boolean'&&typeof cart.blocked==='boolean',RACE.lanes.length)
   ||v.carts.length!==RACE.lanes.length||!Array.isArray(v.stops)||v.stops.length!==RACE.stops.length)return false;
 return v.stops.every((stop:unknown,index:number)=>obj(stop)
   &&integer(stop.difficulty)&&stop.difficulty>=1&&stop.difficulty<=NET.players
   &&(stop.bossId===null||integer(stop.bossId)&&stop.openAt===null&&enemies.some(enemy=>enemy.id===stop.bossId&&enemy.kind===RACE.stops[index].kind))
   &&(stop.openAt===null||time(stop.openAt))&&maybeSlot(stop.priority)&&maybeSlot(stop.holder)
   &&time(stop.hold)&&stop.hold<=RACE.holdTime&&typeof stop.contested==='boolean'
   &&(stop.clamp===null||index===1&&stop.bossId!==null&&obj(stop.clamp)&&slot(stop.clamp.slot)&&time(stop.clamp.until)));
}
function tank(v:unknown):boolean {
 return point(v)&&nums(v,'id angle bodyAngle hp maxHp cooldown recoil')&&integer(v.id)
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
  &&optional(v.nextTalent,k=>!!v.offer&&(k===0||k===1||k===2))
  &&optional(v.nextTactic,k=>k===0||k===1)&&optional(v.rescueProgress,n=>time(n)&&n<=RESCUE.seconds)
  &&optional(v.rescuedWave,n=>integer(n)&&n>0)&&optional(v.rescues,n=>integer(n)&&n>=0)
  &&typeof v.present==='boolean'&&typeof v.connected==='boolean'&&nums(v,'charge powerTime dashTime dashCooldown rapidTime streak powerKills moved fired shield kills damage bestStreak deadWave')&&point(v.dashDirection);
}
function world(v:unknown,players:unknown,context:BattleContext):boolean {
 if(!obj(v)||!phase(v.phase)||!nums(v,'score wave elapsed breakTime')||v.wave<0||v.elapsed<0||v.score<0||!list(players,member,NET.maxIdentities))return false;
 if(new Set((players as Data[]).map(p=>p.id)).size!==(players as Data[]).length)return false;
 for(const m of players as Data[]){
   const t=m.tank;
   if(context.battleMode&&context.battleMode!=='coop'&&(t.role||t.talents||m.offer))return false;
   if(m.offer&&(!talentWave(v.wave)||v.breakTime<=0||m.offer.includes(t.talents?.at(-1))))return false;
   if(context.battleMode==='coop'&&v.phase==='playing'&&m.present){
     const seat=context.players?.find(player=>player.id===m.id);
     if(seat?.role&&seat.role!==t.role)return false;
   }
 }
 const lane=(slot:unknown)=>integer(slot)&&Number(slot)>=0&&Number(slot)<RACE.lanes.length;
 return list(v.enemies,e=>tank(e)&&kind(e.kind)&&bossCombat(e)&&optional(e.lane,lane)&&typeof e.attackHit==='boolean'&&point(e.target)&&list(e.path,point,1024)&&nums(e,'shotDelay pathTimer stateTime attack burst')&&['move','windup','execute','recover'].includes(e.state))
  &&list(v.bullets,b=>point(b)&&nums(b,'id vx vz damage life')&&['roma','lev','enemy'].includes(b.owner)&&typeof b.power==='boolean')
  &&list(v.portals,p=>point(p)&&nums(p,'id remaining')&&kind(p.kind)&&optional(p.lane,lane))
  &&list(v.obstacles,o=>point(o)&&nums(o,'id w d')&&optional(o.yaw,finite)&&(finite(o.hp)||o.hp===Infinity)&&['cover','crate'].includes(o.kind))
  &&list(v.hazards,h=>point(h)&&nums(h,'id source angle radius length delay life damage')&&['circle','line'].includes(h.kind)&&optional(h.hitPlayers,ids)
   &&optional(h.artillery,a=>obj(a)&&artilleryOrigin(a.from)&&artilleryKind(a.style)&&time(a.duration)&&a.duration>0&&a.duration<=5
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
 if(cp.simulation?.version!==1||!obj(c)||!obj(p)||!world(c,p.members,context)||!holiday(c.holiday,c.elapsed,!!cp.simulation.race)||!integer(c.holidaySeed)||!intercept(cp.simulation.intercept,context)||!sector(cp.simulation.sector,context)||!race(cp.simulation.race,context,c.enemies)||!tank(c.player)||!tank(c.lev)||!events(c.events))return false;
 if(!nums(c,'charge powerTime healTimer spawnTimer remainingToSpawn spawnIndex introTime dashTime dashCooldown rapidTime deathTime streak powerKills regularKills dropIndex moved fired kills nextId seed levPathTimer emergencyReadyAt')||!point(c.dashDirection)||!list(c.levPath,point,1024)||typeof c.bossWarned!=='boolean'||!['intro','playing','dying'].includes(c.previousPhase))return false;
 const w=c.wavePlan;
 return obj(w)&&nums(w,'wave cycle count')&&(w.captureIndex===null||integer(w.captureIndex))&&list(w.bosses,kind,64)&&list(w.roster,kind,64)
  &&nums(p,'peak lastStandWave tick eventSequence')&&ids(p.roster)&&ids(p.deaths);
}
export function validSnapshot(s:unknown,context:BattleContext):s is WorldSnapshot {
 return obj(s)&&s.kind==='snapshot'&&matches(s as WorldSnapshot,context)&&integer(s.tick)&&s.tick>=0&&integer(s.eventCursor)&&record(s.ack,integer)&&world(s.state,s.state?.players,context)&&holiday(s.state.holiday,s.state.elapsed,!!s.state.race)&&intercept(s.state.intercept,context)&&sector(s.state.sector,context)&&race(s.state.race,context,s.state.enemies)&&(!s.state.race||s.state.obstacles.length===0)&&events(s.events);
}
