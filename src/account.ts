import { Career } from './career';
import { GameProfile } from './profile';
import { GameStorage } from './storage';
import { isRole } from './roles';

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
export interface AccountInfo {providers:Provider[];account:Account|null}
export function localSave(storage:Pick<Storage,'getItem'|'setItem'>|null){
  return snapshot(new GameProfile(storage),new GameStorage(storage),new GameStorage(storage,'roma-online-v1'));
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
  if(!object(value)||value.version!==1||!isRole(value.role)||typeof value.skin!=='number'||!count(value.skin,5)||
     !object(value.career)||!Array.isArray(value.career.recent)||value.career.recent.length>12)return;
  for(const field of ['xp','waves','points','time','date','today','completed','kit']){
    if(!count(value.career[field]))return;
  }
  const career=new Career(reader(value.career),'career').progress();
  const solo=readStats(value.solo),online=readStats(value.online);
  if(solo&&online)return {version:1,skin:value.skin,role:value.role,...(value.rolePending===true&&{rolePending:true as const}),career,solo,online};
}
