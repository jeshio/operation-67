export const ROLES = {
  artillery:{name:'Артиллерист',hp:85,speed:90,passive:'Удар по области · удерживай прицел',power:'Небесный гром',effect:'Серия грозовых ударов по врагам',color:'#ff827b'},
  assault: { name:'Штурмовик', hp:100, speed:100, passive:'Урон +20%', power:'Ярость', effect:'Двойной темп и взрывные попадания', color:'#ffae68' },
  guardian: { name:'Защитник', hp:160, speed:85, passive:'Союзники рядом получают на 15% меньше урона', power:'Бастион', color:'#78cdff' },
  engineer: { name:'Инженер', hp:90, speed:100, passive:'Чинит союзников и спасает за 1,6 с', power:'Реанимация', color:'#74e6bd' },
  scout: { name:'Разведчик', hp:80, speed:130, passive:'Два рывка. Метка при попадании · союзникам +20% урона', power:'Призрак', effect:'Ускорение, маскировка и метки на видимых врагах', color:'#ccb0ff' },
} as const;
export type Role=keyof typeof ROLES;
export const isRole=(value:unknown):value is Role=>typeof value==='string'&&Object.hasOwn(ROLES,value);
export const TALENTS = {
  eye:{name:'Око бури',effect:'Радиус удара +25%',role:'artillery'},
  rain:{name:'Ливень',effect:'Повторный импульс после удара',role:'artillery'},
  spark:{name:'Искра',effect:'Основной удар даёт ещё 1 заряда 67 при попадании',role:'artillery'},
  demolition:{name:'Подрыв',effect:'Ярость +1 с',role:'assault'},
  precision:{name:'Прицел',effect:'Снаряды +30% скорости',role:'assault'},
  momentum:{name:'Разгон',effect:'+2 заряда за врага',role:'assault'},
  canopy:{name:'Свод',effect:'Радиус купола +2 м',role:'guardian'},
  anchor:{name:'Опора',effect:'Бастион +1 с',role:'guardian'},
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
export interface Loadout {role?:Role; talents?:Talent[]; kit?:import('./skills').Kit}
export const hasTalent=(t:Loadout,id:Talent)=>!!t.talents?.includes(id)||!!t.kit?.learned.includes(id);
export const shieldRadius=(t:Loadout)=>hasTalent(t,'canopy')?7:5;
export const burstArmor=(t:Loadout)=>hasTalent(t,'reboot')?45:25;
export const repairRadius=(t:Loadout)=>hasTalent(t,'field')?6.5:4.5;
export function talentEffect(id:Talent,solo:boolean){
  if(solo&&id==='field')return 'Дрон чинит уже через 1 с';
  if(solo&&id==='canopy')return 'Бастион сразу возвращает рывок';
  return TALENTS[id].effect;
}
export function powerEffect(t:Loadout,solo=false){
  if(solo&&t.role==='guardian')return hasTalent(t,'canopy')?'Личный щит и возврат рывка':'Личный щит';
  if(solo&&t.role==='scout')return 'Маскировка, ускорение и +20 брони';
  if(solo&&t.role==='engineer')return 'Восстановление до '+burstArmor(t)+' брони';
  if(t.role==='guardian')return 'Купол '+shieldRadius(t)+' м · защита и +15% к темпу огня союзников';
  if(t.role==='engineer')return '+'+burstArmor(t)+' брони, спасение и до 20 временной брони';
  return ROLES[t.role??'assault'].effect;
}
export const fury=(t:Loadout)=>!t.role||t.role==='assault';
export const powerBonus=(t:Loadout)=>hasTalent(t,'ghost')?2:hasTalent(t,'demolition')||hasTalent(t,'anchor')?1:0;
export const isTalent=(id:unknown):id is Talent=>typeof id==='string'&&Object.hasOwn(TALENTS,id);
export function talentOffer(role:Role,active:Talent|undefined,random:()=>number):Offer {
  const keys=(Object.keys(TALENTS) as Talent[]).filter(key=>key!==active);
  const own=keys.filter(key=>TALENTS[key].role===role);
  const shared=keys.filter(key=>!TALENTS[key].role);
  const pick=(pool:Talent[])=>pool.splice(Math.floor(random()*pool.length),1)[0];
  return [pick(own),pick(own),pick(shared)];
}
