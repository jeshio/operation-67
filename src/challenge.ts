import { arenaIds, isArena, type ArenaId } from './arenas';
import { isRole, isTalent, TALENTS, type Role, type Talent } from './roles';
import { MODULES, tankStats, type ModuleId } from './modules';
import type { Member } from './coop';
import type { Participant } from './protocol';
import type { Side } from './evolutions';

export const moduleBudget=8, talentBudget=3;
export interface Preset {
  role:Role;
  mods:[Side,Side,Side];
  modules:ModuleId[];
  talents:Talent[];
}
export interface ChallengePlan extends Preset { arena:ArenaId|null; ready:boolean }

export function standard(role:Role):Preset {
  return {role,mods:[0,0,0],modules:['armor','cannon','turbo','loader','pierce','tracks','repair','capacitor'],
    talents:(Object.keys(TALENTS) as Talent[]).filter(id=>TALENTS[id].role===role)};
}
function choices<T>(a:T[],limit:number,valid:(id:T)=>boolean){
  return Array.isArray(a)&&a.length<=limit&&new Set(a).size===a.length&&Array.from(a).every(valid);
}
export function readPreset(value:unknown):Preset|undefined {
  const p=value as Preset;
  if(!p||!isRole(p.role)||!Array.isArray(p.mods)||p.mods.length!==3||!Array.from(p.mods).every(n=>n===0||n===1)
    ||!choices(p.modules,moduleBudget,id=>typeof id==='string'&&Object.hasOwn(MODULES,id))
    ||!choices(p.talents,talentBudget,id=>isTalent(id)&&(!TALENTS[id].role||TALENTS[id].role===p.role)))return;
  return {role:p.role,mods:[...p.mods],modules:[...p.modules],talents:[...p.talents]};
}
export function readPlan(value:unknown):ChallengePlan|undefined {
  const p=value as ChallengePlan,build=readPreset(p);
  if(build&&(p.arena===null||isArena(p.arena))&&typeof p.ready==='boolean')return {...build,arena:p.arena,ready:p.ready};
}
// Schema patches and full room messages must carry the same ballot.
export function unpackSeat({planJson,...seat}:Participant & {planJson?:string}):Participant{
  if(planJson){
    try{seat.plan=readPlan(JSON.parse(planJson));}catch{delete seat.plan;}
  }
  return seat;
}
export function ballot(players:Participant[],seed:number):ArenaId{
  const counts=arenaIds.map(()=>0);
  for(const p of players)if(p.present&&p.connected&&p.plan&&p.plan.arena!==null)counts[p.plan.arena]++;
  const high=Math.max(...counts),tied=arenaIds.filter(id=>counts[id]===high);
  return tied[(seed>>>0)%tied.length];
}
export function equip(m:Member,p:Participant){
  const t=m.tank;
  if(!t.role||!t.kit)return;
  const build=p.plan?.role===t.role?p.plan:standard(t.role);
  const [a,b,c]=build.mods;
  Object.assign(t.kit,{spec:0,mods:{15:a,30:b,50:c},learned:[...build.talents],bonus:20});
  delete t.tactic;
  t.modules=[...build.modules];
  t.maxHp=tankStats(t).maxHp;
  if(t.hp>0)t.hp=t.maxHp;
  if(m.pendingSpawnHP)m.pendingSpawnHP=t.maxHp;
  m.charge=67;
}
