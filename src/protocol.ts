import type { YardSetup } from './intercept';
import { type Pilot, type Role } from './roles';
import { validChoice } from './tactics';
import type { BattleMode } from './battle-mode';
import type { Input, GameEvent } from './simulation';
import type { BattleState, CoopCheckpoint } from './coop';
import { NET } from './net/config';
export const PROTOCOL = NET.version;
export type JoinRequest = {type:'join'; unlockedRoles?:Role[]; eclipsePass?:true; mode:'quick'|'private'|'public'|'code'|'resume'|'rejoin'; code?:string; matchId?:string; battleMode?:BattleMode; role?:Pilot; name:string; skin:number};
export interface Participant {plan?:import('./challenge').ChallengePlan; yardVote?:number; role?:Pilot; sessionId?:string; id:number; name:string; skin:number; connected:boolean; foreground:boolean; present:boolean;}
export type RecoveryStage = 'waiting'|'preparing'|'running'|'handoff'|'recovering'|'closed';
export interface RoomInfo {
  revision:number; reason:string; code:string; matchId:string; public:boolean; owner:number; round:number; countdown:number|null;
  yardFormat?:'pairs'|'solo'; yardPartner?:number;
  battleMode?:BattleMode; nextMode?:BattleMode|null;
  host:number; backup:number; hostEpoch:number; stage:RecoveryStage; players:Participant[];
}
export interface PresenceEvent {id:number; playerId:number; name:string; kind:'joined'|'left'|'lost'|'returned';}
export interface Envelope {matchId:string; round:number; hostEpoch:number;}
export interface InputFrame extends Envelope {playerId:number; seq:number; controlEpoch:number; input:Input;}
export interface InputBatch extends Envelope {kind:'input'; frames:InputFrame[];}
export interface WorldSnapshot extends Envelope {
  kind:'snapshot'; tick:number; state:BattleState; ack:Record<string,number>; events:GameEvent[]; eventCursor:number;
}
export interface BattleCheckpoint extends Envelope {
  version:1; tick:number; simulation:CoopCheckpoint; ack:Record<string,number>; eventCursor:number; actions:Record<string,number[]>;
}
export interface HostAssignment extends Envelope {yard?:YardSetup;battleMode?:BattleMode;host:number; checkpoint:BattleCheckpoint|null; players:Participant[]; nonce:string;}
export interface LinkStats {peerId:number; directRtt:number|null; relayRtt:number|null; loss:number; route:'relay'|'direct';}
export interface HealthReport {
  timing?:(number|null)[];
  foreground:boolean; stepP95:number|null; serverRtt:number|null; frameP95Ms?:number|null; fps?:number|null; links:LinkStats[];
  capacityBps?:number|null; queuePeakBytes?:number; frameBps?:number; checkpointBps?:number;
}
export interface Commit extends Envelope {clearedBy?:number[]; victors?:number[]; tick:number; race?:{category:number;winners:number[];time:import('./race').RaceRecord}; sector?:Record<number,import('./storage').SectorRecord>; yard?:Record<number,import('./storage').YardRecord>; eclipse?:{ticks:number;size:number}; state:Pick<BattleState,'score'|'wave'|'elapsed'|'phase'>; names:string[];}
export interface GameError {code:'VERSION'|'FULL'|'NOT_FOUND'|'INVALID'|'BUSY'|'CLOSED'|'SESSION_REPLACED'|'RECOVERY_TIMEOUT'; message:string;}
export interface SnapshotDelta extends Envelope {
  kind:'delta'; tick:number; baseTick:number; size:number; patch:Uint8Array;
}
export interface StateBlock extends Envelope {
  kind:'keyframe'|'checkpoint'; tick:number; size:number; patch:Uint8Array;
}
export type GamePacket = InputBatch | WorldSnapshot | SnapshotDelta | (StateBlock & {kind:'keyframe'}) | {kind:'ping'|'pong'; id:number; at:number} | {kind:'route-request'|'route-ready';id:number};
function validAim(p:Input['aim']){
  return [p?.x,p?.z].every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=NET.aimLimit);
}
export function validInput(value:unknown):value is Input {
  if (!value || typeof value!=='object') return false;
  const i=value as Input;
  return [i.x,i.z].every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=100)
    &&(i.tankDrive===undefined||i.tankDrive===true&&Math.abs(i.x)<=1&&Math.abs(i.z)<=1)
    &&validAim(i.aim)
    &&(i.skillAim===undefined||i.skill===true&&(i.skillAim==='auto'||validAim(i.skillAim)))
    &&(i.skill===undefined||typeof i.skill==='boolean')&&typeof i.fire==='boolean'&&typeof i.power==='boolean'
    &&(i.tactic===undefined||validChoice(i.tactic))
    &&(i.dash===undefined||typeof i.dash==='boolean')&&(i.firePressed===undefined||typeof i.firePressed==='boolean')
    &&(i.shotId===undefined||(typeof i.shotId==='string'&&i.shotId.length<=100));
}
export function matches(a:Envelope|null|undefined,b:Envelope|null|undefined) {return !!a&&!!b&&a.matchId===b.matchId&&a.round===b.round&&a.hostEpoch===b.hostEpoch;}
export function validBatch(value:unknown, identity:number, context:Envelope):value is InputBatch {
  const b=value as InputBatch;
  return !!b&&b.kind==='input'&&matches(b,context)&&Array.isArray(b.frames)&&b.frames.length>0&&b.frames.length<=NET.queueFrames
    &&b.frames.every(f=>matches(f,context)&&f.playerId===identity&&Number.isSafeInteger(f.seq)&&f.seq>=0&&Number.isSafeInteger(f.controlEpoch)&&f.controlEpoch>=0&&validInput(f.input));
}
