import { readPreset, type Preset } from './challenge';
import { isRole, rewardRole, rolesThrough, validUnlocks, type Role } from './roles';
import type { RaceRecord } from './race';

function readRace(value:unknown):RaceRecord|undefined{
  const result=value as RaceRecord;
  if(!result||!Number.isSafeInteger(result.ms)||result.ms<=0||!Array.isArray(result.splits)||result.splits.length!==4)return;
  if(result.splits.some((t,i)=>!Number.isSafeInteger(t)||t<=(result.splits[i-1]??0)||t>=result.ms))return;
  return {ms:result.ms,splits:[...result.splits]};
}

export interface RecordData { score: number; wave: number; time: number; battleId?: string; team?: string[]; }
export const SOLO_STORAGE_NAMESPACE = 'roma-operation-67-v1';
export const compareRecords = (a: RecordData, b: RecordData) => a.score - b.score || a.wave - b.wave;
export const hasRecord = (record: RecordData) => record.score > 0 || record.wave > 0;
export function readRecord(value: unknown): RecordData | undefined {
  if (!value || typeof value !== 'object') return;
  const r = value as RecordData;
  if (![r.score, r.wave, r.time].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)) return;
  return { score: r.score, wave: r.wave, time: r.time,
    ...(typeof r.battleId === 'string' ? { battleId: r.battleId.slice(0, 120) } : {}),
    ...(Array.isArray(r.team) ? { team: r.team.filter(n => typeof n === 'string').slice(0, 4).map(n => n.slice(0, 32)) } : {}) };
}
export interface SectorRecord {tenths:number; boosts:number}
const sectorKeys=['tenths','boosts'] as const;
export interface YardRecord { deliveries:number; steals:number; passes:number }
const yardKeys=['deliveries','steals','passes'] as const;
export const swipeSensitivity={min:50,max:150,step:5} as const;
export class GameStorage {
  readonly touchAim={assist:true,sensitivity:100};
  readonly raceBest:Record<number,RaceRecord>={};
  readonly sectorBest:SectorRecord={tenths:0,boosts:0};
  readonly yardBest:YardRecord={deliveries:0,steals:0,passes:0};
  clearedWave=0;
  unlockedRoles:Role[]=[];
  clearWave(wave:number){
    if(!Number.isSafeInteger(wave)||wave<1||wave>67)return;
    const role=rewardRole(wave);
    // A late join can set a record without participating in the earlier boss fights.
    const unlocked=role&&!this.unlockedRoles.includes(role)?role:undefined;
    if(unlocked)this.unlockedRoles.push(unlocked);
    else if(wave<=this.clearedWave)return;
    this.clearedWave=Math.max(wave,this.clearedWave);
    this.save();
    return unlocked;
  }
  eclipseUnlocked=false;
  private eclipseGift:'waiting'|'ready'|'seen'='waiting';
  get eclipseGiftPending(){return this.eclipseGift==='ready';}
  acknowledgeEclipseGift(){
    if(!this.eclipseGiftPending)return;
    this.eclipseGift='seen';
    this.save();
  }
  readonly challengeBest=[0,0,0,0];
  readonly favorites:Partial<Record<Role,Preset>>={};
  unlockEclipse(finished=false){
    // Access survives a disconnect during the vote. The gift waits for the final results.
    const ready=finished&&this.eclipseGift==='waiting';
    if(this.eclipseUnlocked&&!ready)return;
    this.eclipseUnlocked=true;
    if(ready)this.eclipseGift='ready';
    this.save();
  }
  savePreset(build:Preset){
    const p=readPreset(build);
    if(p){this.favorites[p.role]=p;this.save();}
  }
  readonly eclipseBest=[0,0,0,0];
  record: RecordData = { score: 0, wave: 0, time: 0 }; muted = false; musicMuted = false; narratorMuted = false; seenIntro = false;
  constructor(private backend: Pick<Storage, 'getItem' | 'setItem'> | null, private key = SOLO_STORAGE_NAMESPACE) {
    try {
      const saved = JSON.parse(backend?.getItem(this.key) ?? 'null');
      if (saved && typeof saved === 'object') {
        const sensitivity=saved.touchAim?.sensitivity;
        if(Number.isInteger(sensitivity)&&sensitivity>=swipeSensitivity.min&&sensitivity<=swipeSensitivity.max&&sensitivity%swipeSensitivity.step===0)
          this.touchAim.sensitivity=sensitivity;
        if(typeof saved.touchAim?.assist==='boolean')this.touchAim.assist=saved.touchAim.assist;
        if(Array.isArray(saved.eclipseBest))this.eclipseBest.forEach((_,i)=>{
          const n=saved.eclipseBest[i];
          if(Number.isSafeInteger(n)&&n>0)this.eclipseBest[i]=n;
        });
        for(let i=0;i<25;i++){
          const time=readRace(saved.raceBest?.[i]);
          if(time)this.raceBest[i]=time;
        }
        for(const key of sectorKeys){
          const n=saved.sectorBest?.[key];
          if(Number.isSafeInteger(n)&&n>0)this.sectorBest[key]=n;
        }
        for(const key of yardKeys){
          const n=saved.yardBest?.[key];
          if(Number.isSafeInteger(n)&&n>0)this.yardBest[key]=n;
        }
        this.record = readRecord(saved.record) ?? this.record;
        this.eclipseUnlocked=saved.eclipseUnlocked===true||(saved.eclipseUnlocked===undefined&&this.eclipseBest.some(n=>n>0));
        // Old score records name the current wave. Only the preceding one is known to be complete.
        this.clearedWave=saved.clearedWave===undefined
          ?this.eclipseUnlocked?67:Math.max(0,Math.min(66,Math.floor(this.record.wave)-1))
          :Number.isSafeInteger(saved.clearedWave)&&saved.clearedWave>=0&&saved.clearedWave<=67?saved.clearedWave:0;
        this.unlockedRoles=saved.unlockedRoles===undefined?rolesThrough(this.clearedWave)
          :validUnlocks(saved.unlockedRoles)?saved.unlockedRoles:[];
        if(this.eclipseUnlocked){
          if(saved.eclipseGift==='seen'||saved.eclipseGiftSeen===true)this.eclipseGift='seen';
          else if(saved.eclipseGift!=='waiting')this.eclipseGift='ready'; // Includes legacy unlocks.
        }
        if(Array.isArray(saved.challengeBest))this.challengeBest.forEach((_,i)=>{
          const n=saved.challengeBest[i];
          if(Number.isSafeInteger(n)&&n>0)this.challengeBest[i]=n;
        });
        for(const [role,value] of Object.entries(saved.favorites??{})){
          const build=readPreset(value);
          if(isRole(role)&&build?.role===role)this.favorites[role]=build;
        }
        this.muted = saved.muted === true; this.musicMuted = typeof saved.musicMuted === 'boolean' ? saved.musicMuted : this.muted; this.narratorMuted = typeof saved.narratorMuted === 'boolean' ? saved.narratorMuted : this.muted; this.seenIntro = saved.seenIntro === true;
      }
    } catch { /* Browser storage is optional. */ }
  }
  progress() {
    const {score,wave,time,battleId}=this.record;
    return {clearedWave:this.clearedWave,unlockedRoles:[...this.unlockedRoles],record:{score,wave,time,battleId},yardBest:this.yardBest,sectorBest:this.sectorBest,
      raceBest:this.raceBest,eclipseBest:this.eclipseBest,eclipseUnlocked:this.eclipseUnlocked,
      eclipseGift:this.eclipseGift,favorites:this.favorites,challengeBest:this.challengeBest};
  }
  save() {
    try {
      this.backend?.setItem(this.key, JSON.stringify({...this.progress(),record:this.record,
        muted:this.muted,musicMuted:this.musicMuted,narratorMuted:this.narratorMuted,seenIntro:this.seenIntro,touchAim:this.touchAim}));
    } catch { /* Keep the in-memory result. */ }
  }
  saveRace(category:number,value:RaceRecord){
    if(!Number.isInteger(category)||category<0||category>=25)return false;
    const time=readRace(value);
    if(!time||time.ms>=(this.raceBest[category]?.ms??Infinity))return false;
    this.raceBest[category]=time;this.save();return true;
  }
  saveSector(result:SectorRecord){
    let improved=false;
    for(const key of sectorKeys){
      const n=result[key];
      if(Number.isSafeInteger(n)&&n>this.sectorBest[key]){this.sectorBest[key]=n;improved=true;}
    }
    if(improved)this.save();
    return improved;
  }
  saveYard(result:YardRecord){
    let improved=false;
    for(const key of yardKeys){
      const n=result[key];
      if(Number.isSafeInteger(n)&&n>this.yardBest[key]){
        this.yardBest[key]=n;
        improved=true;
      }
    }
    if(improved)this.save();
    return improved;
  }
  saveEclipse(size:number,ticks:number,challenge=false){
    const best=challenge?this.challengeBest:this.eclipseBest;
    if(!Number.isInteger(size)||size<1||size>4||!Number.isSafeInteger(ticks)||ticks<=best[size-1])return false;
    best[size-1]=ticks;
    this.save();return true;
  }
  submit(value: RecordData) {
    const result = readRecord(value); if (!result) return false;
    const order = compareRecords(result, this.record), best = order > 0;
    // An improving run owns its record. Later checkpoints may refresh its metadata,
    // but another tied run must not steal the record or the celebration.
    const sameBattle = !!result.battleId && result.battleId === this.record.battleId;
    if (best || (sameBattle && order === 0 && result.time >= this.record.time)) {
      const next = { ...result, ...(sameBattle ? { time: Math.max(result.time, this.record.time) } : {}) };
      if (JSON.stringify(next) !== JSON.stringify(this.record)) { this.record = next; this.save(); }
    }
    return best;
  }
}
