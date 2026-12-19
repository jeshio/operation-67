import { mission, type Principal } from './campaign';
import { CONFIG, ENEMY_META } from './config';

export const ROLES = {
  artillery:{name:'Артиллерист',hp:85,speed:90,passive:'Удар по области · в центре +50%',power:'Гнев небес',effect:'Цепь молний или мощный разряд в одну точку',color:'#ff827b'},
  assault: { name:'Штурмовик', hp:100, speed:100, passive:'До +30% вблизи. Крепкий лоб, уязвимая корма', power:'Ярость', effect:'Двойной огонь, усиленная броня и форсаж', color:'#ffae68' },
  guardian: { name:'Защитник', hp:160, speed:85, passive:'Союзники рядом получают на 15% меньше урона', power:'Крепость', color:'#78cdff' },
  engineer: { name:'Инженер', hp:90, speed:100, passive:'Дрон атакует и чинит · спасение за 1,6 с', power:'Реанимация', color:'#74e6bd' },
  scout: { name:'Разведчик', hp:80, speed:130, passive:'Два рывка. Метка при попадании · союзникам +20% урона', power:'Призрак', effect:'Маскировка, ускорение и три копии. Две выбирают цели по меткам', color:'#ccb0ff' },
} as const;
export type Role=keyof typeof ROLES;
export const isRole=(value:unknown):value is Role=>typeof value==='string'&&Object.hasOwn(ROLES,value);
// A recruit has a hull and a regular gun, but no specialist kit.
export const PILOTS={
  recruit:{name:'Рядовой',hp:100,speed:100,passive:'Обычная пушка и рывок',power:'Без 67',color:'#c1d7bc'},
  ...ROLES,
} as const;
export type Pilot=keyof typeof PILOTS;
export const isPilot=(value:unknown):value is Pilot=>value==='recruit'||isRole(value);
export const promotions={
  assault:{wave:5,boss:'drill'},
  engineer:{wave:15,boss:'factory'},
  scout:{wave:35,boss:'saw'},
  artillery:{wave:50,boss:'hail'},
  guardian:{wave:55,boss:'barrier'},
} as const satisfies Record<Role,{wave:number;boss:Principal}>;
export const specialists=Object.keys(promotions) as Role[];
export const pilots:Pilot[]=['recruit',...specialists];
export const rewardRole=(wave:number)=>specialists.find(role=>
  promotions[role].wave===wave&&mission(wave).boss===promotions[role].boss);
export const rolesThrough=(wave:number)=>specialists.filter(role=>promotions[role].wave<=wave);
export const available=(role:Pilot,unlocked:readonly Role[])=>role==='recruit'||unlocked.includes(role);
export const validUnlocks=(value:unknown):value is Role[]=>Array.isArray(value)&&value.length<=specialists.length
  &&value.every(isRole)&&new Set(value).size===value.length;
export interface CampaignProgress {clearedWave:number;unlockedRoles:Role[]}
export function bossName(role:Role){
  const name=ENEMY_META[promotions[role].boss].name;
  return name[0]+name.slice(1).toLowerCase();
}
export function requirement(role:Role){
  const {boss,wave}=promotions[role];
  const target=boss==='drill'?'Бура':boss==='saw'?'Пилу':bossName(role);
  return 'Победи '+target+' на '+wave+'-й волне';
}
export const defeatedBoss=(role:Role)=>bossName(role)+(promotions[role].boss==='saw'?' повержена':' повержен');
export const pilotOf=(t:Loadout)=>t.recruit?'recruit':t.role;
export const TALENTS = {
  eye:{name:'Око бури',effect:'Радиус удара +25%',role:'artillery'},
  rain:{name:'Ливень',effect:'Повторный импульс после удара',role:'artillery'},
  spark:{name:'Искра',effect:'Основной удар даёт ещё 1 заряда 67 при попадании',role:'artillery'},
  demolition:{name:'Подрыв',effect:'Ярость +1 с',role:'assault'},
  precision:{name:'Прицел',effect:'Снаряды +30% скорости',role:'assault'},
  momentum:{name:'Разгон',effect:'+2 заряда за врага',role:'assault'},
  canopy:{name:'Свод',effect:'Радиус купола +2 м',role:'guardian'},
  anchor:{name:'Опора',effect:'Крепость +1 с',role:'guardian'},
  plating:{name:'Обшивка',effect:'Урон по тебе −12%',role:'guardian'},
  field:{name:'Мастерская',effect:'Радиус ремонта +2 м',role:'engineer'},
  patch:{name:'Заплатка',effect:'Ремонт +1 брони/с',role:'engineer'},
  reboot:{name:'Перезапуск',effect:'Реанимация +20 брони',role:'engineer'},
  ghost:{name:'Мираж',effect:'Призрак +2 с',role:'scout'},
  drift:{name:'Дрифт',effect:'Откат рывка −20%',role:'scout'},
  reflex:{name:'Рефлекс',effect:'+5 заряда за уклонение',role:'scout'},
  drive:{name:'Привод',effect:'Скорость +10%',role:null},
  haste:{name:'Подача',effect:'Темп огня +10%',role:null},
  reach:{name:'Захват',effect:'Подбор +1 м',role:null},
} as const;
export type Talent=keyof typeof TALENTS;
export type Offer=[Talent,Talent,Talent];
export interface Loadout {recruit?:true; role?:Role; talents?:Talent[]; kit?:import('./skills').Kit}
export const training=['drive','haste','reach'] as const;
export const hasTalent=(t:Loadout,id:Talent)=>!!t.talents?.includes(id)||!!t.kit?.learned.includes(id);
export const shieldRadius=(t:Loadout)=>hasTalent(t,'canopy')?7:5;
export const FORTRESS_SLOW_PERCENT=40;
export const fortressRadius=(t:Loadout)=>shieldRadius(t)+2;
export const fortressBlast={
  opening:{center:80,edge:50},empty:{center:50,edge:20},full:{center:350,edge:70},
  capacity:150,extraRange:4,lead:.7,
} as const;
export function fortressDamage(energy:number){
  const {empty,full,capacity}=fortressBlast;
  const fraction=Math.min(1,Math.max(0,energy/capacity));
  return {
    center:empty.center+(full.center-empty.center)*fraction,
    edge:empty.edge+(full.edge-empty.edge)*fraction,
  };
}
// The roof opens while the plates are still upright. The host timer survives migration.
export const fortressDischarge=(before:number,after:number)=>before>fortressBlast.lead&&after<=fortressBlast.lead;
export const fortressReach=(t:Loadout)=>fortressRadius(t)+fortressBlast.extraRange;
export const burstArmor=(t:Loadout)=>hasTalent(t,'reboot')?45:25;
export const repairRadius=(t:Loadout)=>hasTalent(t,'field')?6.5:4.5;
export function talentEffect(id:Talent,solo:boolean){
  if(solo&&id==='field')return 'Дрон чинит уже через 1 с';
  if(solo&&id==='canopy')return 'Крепость сразу возвращает рывок';
  return TALENTS[id].effect;
}
export function powerEffect(t:Loadout,solo=false){
  if(solo&&t.role==='scout')return 'Три копии, маскировка, ускорение и +20 брони';
  if(solo&&t.role==='engineer')return 'До '+burstArmor(t)+' брони. Ещё раз — запас брони';
  if(t.role==='guardian')return 'Купол '+fortressRadius(t)+' м на '+powerDuration(t)+' с · без стрельбы · скорость −'+FORTRESS_SLOW_PERCENT+'% · урон по тебе −90% · две волны';
  if(t.role==='engineer')return '+'+burstArmor(t)+' брони и спасение. Ещё раз — вылет за напарником';
  return ROLES[t.role??'assault'].effect;
}
export const fury=(t:Loadout)=>!t.recruit&&(!t.role||t.role==='assault');
export const powerBonus=(t:Loadout)=>hasTalent(t,'ghost')?2:hasTalent(t,'demolition')||hasTalent(t,'anchor')?1:0;
export function powerDuration(t:Loadout){
  const base=t.role==='guardian'?6:t.role==='assault'?5:CONFIG.power.duration;
  return base+powerBonus(t);
}
export const isTalent=(id:unknown):id is Talent=>typeof id==='string'&&Object.hasOwn(TALENTS,id);
export function talentOffer(role:Role,active:Talent|undefined,random:()=>number):Offer {
  const keys=(Object.keys(TALENTS) as Talent[]).filter(key=>key!==active);
  const own=keys.filter(key=>TALENTS[key].role===role);
  const shared=keys.filter(key=>!TALENTS[key].role);
  const pick=(pool:Talent[])=>pool.splice(Math.floor(random()*pool.length),1)[0];
  return [pick(own),pick(own),pick(shared)];
}
