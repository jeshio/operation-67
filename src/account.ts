import { Career, careerDay } from './career';
import { GameProfile } from './profile';
import { GameStorage } from './storage';
import { isPilot, validUnlocks } from './roles';

export type Provider='yandex'|'vk';
export const providers:Record<Provider,string>={yandex:'Яндекс ID',vk:'VK ID'};
export const validCallsign=(name:string)=>/^[а-яА-ЯёЁa-zA-Z0-9_-]{3,16}$/u.test(name);
export function snapshot(profile:GameProfile,solo:GameStorage,online:GameStorage){
  return {version:1 as const,skin:profile.skin,role:profile.role,...(!profile.roleChosen&&{rolePending:true as const}),career:profile.career.progress(),
    solo:solo.progress(),online:online.progress()};
}
export type Save=ReturnType<typeof snapshot>;
export interface Account {
  id:string;
  provider:Provider;
  name:string|null;
  suffix:string|null;
  revision:number;
  save:Save|null;
  renameAfter:string|null;
}
export interface AccountInfo {providers:Provider[];account:Account|null;canViewAnalytics?:true}
export function localSave(storage:Pick<Storage,'getItem'|'setItem'>|null){
  return snapshot(new GameProfile(storage),new GameStorage(storage),new GameStorage(storage,'roma-online-v1'));
}

// Name the improvement even when the level and squad score shown in the profile are identical.
function betterResult(a:Save,b:Save){
  if(a.career.xp>b.career.xp)return 'больше опыта';
  if(a.online.unlockedRoles.some(r=>!b.online.unlockedRoles.includes(r)))return 'открыты новые роли';
  if(a.online.clearedWave>b.online.clearedWave)return 'дальше пройдена кампания';
  if(a.career.completed>b.career.completed)return 'больше выполненных заданий';
  if(a.career.waves>b.career.waves)return 'больше пройденных волн';
  if(a.career.points>b.career.points)return 'больше очков за карьеру';
  if(a.career.time>b.career.time)return 'больше времени в бою';
  for(const mode of ['solo','online'] as const){
    const left=a[mode],right=b[mode];
    if(left.record.score>right.record.score||left.record.wave>right.record.wave)
      return mode==='solo'?'выше личный рекорд':'выше рекорд отряда';
    if(left.eclipseUnlocked&&!right.eclipseUnlocked)return 'открыто «Затмение»';
    if(left.eclipseBest.some((ticks,i)=>ticks>right.eclipseBest[i])||
       left.challengeBest.some((ticks,i)=>ticks>right.challengeBest[i]))return 'выше рекорд в «Затмении»';
    if(left.sectorBest.tenths>right.sectorBest.tenths||left.sectorBest.boosts>right.sectorBest.boosts)
      return 'выше рекорд в «Царе сектора»';
    if(left.yardBest.deliveries>right.yardBest.deliveries||left.yardBest.steals>right.yardBest.steals||
       left.yardBest.passes>right.yardBest.passes)return 'выше рекорд в «Перехвате»';
    for(const [category,race] of Object.entries(left.raceBest)){
      if(race.ms<(right.raceBest[Number(category)]?.ms??Infinity))return 'лучше время в гонке';
    }
  }
}

// A transfer replaces the entire save. A gain in one mode must not cost another record or build.
export function guestImprovement(cloud:Save,guest:Save,now=new Date()){
  if(betterResult(cloud,guest))return;
  const today=careerDay(now);
  if(cloud.career.date===today&&cloud.career.today>(guest.career.date===today?guest.career.today:0))return;
  for(const mode of ['solo','online'] as const){
    for(const preset of Object.values(cloud[mode].favorites)){
      if(JSON.stringify(guest[mode].favorites[preset.role])!==JSON.stringify(preset))return;
    }
  }
  return betterResult(guest,cloud);
}

// Reuse the same bounded readers as local storage. No device settings, other players' names,
// room credentials or entitlements are part of the cloud format.
const reader=(value:unknown)=>({getItem:()=>JSON.stringify(value),setItem:()=>{}});
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const count=(n:unknown,max=1e8)=>Number.isSafeInteger(n)&&Number(n)>=0&&Number(n)<=max;
function readStats(value:unknown){
  if(!object(value)||!object(value.record)||!object(value.raceBest)||!object(value.favorites)||
    !object(value.sectorBest)||!object(value.yardBest)||typeof value.eclipseUnlocked!=='boolean')return;
  const {score,wave,time}=value.record;
  if(value.unlockedRoles!==undefined&&!validUnlocks(value.unlockedRoles))return;
  if(value.clearedWave!==undefined&&!count(value.clearedWave,67))return;
  if(![score,wave,time].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e9))return;
  for(const list of [value.eclipseBest,value.challengeBest]){
    if(!Array.isArray(list)||list.length!==4||!list.every(n=>count(n,1e9)))return;
  }
  const clean=new GameStorage(reader(value)).progress();
  if(Object.keys(clean.raceBest).length!==Object.keys(value.raceBest).length||
     Object.keys(clean.favorites).length!==Object.keys(value.favorites).length)return;
  return clean;
}
export function readSave(value:unknown):Save|undefined{
  if(!object(value)||value.version!==1||!isPilot(value.role)||typeof value.skin!=='number'||!count(value.skin,5)||
     !object(value.career)||!Array.isArray(value.career.recent)||value.career.recent.length>12)return;
  for(const field of ['xp','waves','points','time','date','today','completed','kit']){
    if(!count(value.career[field]))return;
  }
  const career=new Career(reader(value.career),'career').progress();
  const solo=readStats(value.solo),online=readStats(value.online);
  if(solo&&online)return {version:1,skin:value.skin,role:value.role,...(value.rolePending===true&&{rolePending:true as const}),career,solo,online};
}
