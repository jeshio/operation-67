export const HOLIDAY = {
  first: { min:14, max:23 },
  interval: { min:41, max:64 },
  armor: 22,
  cartBoost: 1.65,
  driveBoost: 1.30,
  rapidBoost: 2,
  snowSpeed: .75,
  flyover: 4.8,
  fade: 6,
} as const;

export const HOLIDAY_EFFECTS = {
  repair: { title:'Подарки Санты', detail:'+22 брони и щит', duration:16, color:'#87ffbd' },
  rapid: { title:'Праздничный залп', detail:'Скорострельность до ×2', duration:18, color:'#ffb551' },
  express: { title:'Снежный экспресс', detail:'Скорость тележек до +65%', duration:20, color:'#55f0ff' },
  tailwind: { title:'Попутный ветер', detail:'Скорость танков до +30%', duration:20, color:'#55f0ff' },
  blizzard: { title:'Метель', detail:'Скорость танков до −25%', duration:18, color:'#b6c4ff' },
} as const;

export type HolidayEffect = keyof typeof HOLIDAY_EFFECTS;
export type HolidayEvent = { from:number; until:number } & (
  { effect:'repair'; shielded:Record<number,number> } |
  { effect:Exclude<HolidayEffect,'repair'>; shielded?:never }
);
export interface HolidayState { nextAt:number; event:HolidayEvent|null; }

export function isHolidayEffect(effect:unknown):effect is HolidayEffect {
  return typeof effect==='string'&&Object.hasOwn(HOLIDAY_EFFECTS,effect);
}

export function activeHoliday(holiday:HolidayState|undefined,elapsed:number) {
  const event=holiday?.event;
  return event&&elapsed>=event.from&&elapsed<event.until ? event : undefined;
}

export function holidayStrength(event:HolidayEvent|undefined,elapsed:number) {
  if(!event||elapsed<event.from)return 0;
  const remaining=Math.max(0,Math.min(1,(event.until-elapsed)/HOLIDAY.fade));
  return remaining*remaining*(3-2*remaining);
}

export function holidayShield(event:HolidayEvent|undefined,elapsed:number,tank:{id:number; controlEpoch?:number}) {
  return event?.effect==='repair'&&event.shielded[tank.id]===(tank.controlEpoch??0) ? holidayStrength(event,elapsed) : 0;
}

export function chooseHoliday(previous:HolidayEffect|undefined,random:number,race:boolean) {
  const effects=(['repair','rapid',race?'express':'tailwind','blizzard'] as const).filter(effect=>effect!==previous);
  return effects[Math.floor(random*effects.length)];
}
