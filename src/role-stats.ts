import { PILOTS,type Pilot, burstArmor, fortressRadius, powerDuration, type Role } from './roles';
import { WALL } from './wall';
import { cooldowns, jobs } from './skills';
import { icon } from './ui-icons';

const tanks=Object.values(PILOTS);
const maxArmor=Math.max(...tanks.map(t=>t.hp));
const maxSpeed=Math.max(...tanks.map(t=>t.speed));

// Relative ratings used by both the selected tank and the comparison dialog.
const ratings:Record<Pilot,{damage:number;support:number}>={
  recruit:{damage:5,support:0},
  guardian:{damage:5,support:10},
  engineer:{damage:5,support:10},
  scout:{damage:6,support:8},
  artillery:{damage:9,support:5},
  assault:{damage:10,support:3},
};
export function roleAttributes(role:Pilot){
  const {hp,speed}=PILOTS[role];
  const {damage,support}=ratings[role];
  return [
    {symbol:'shield',name:'Броня',value:hp,max:maxArmor,unit:''},
    {symbol:'speed',name:'Скорость',value:speed,max:maxSpeed,unit:'%'},
    {symbol:'flame',name:'Урон',value:damage,max:10,unit:'/10'},
    {symbol:'support',name:'Помощь',value:support,max:10,unit:'/10'},
  ] as const;
}

// Short descriptions leave the space beside each skill for its cooldown.
// The detailed descriptions in the battle menu also cover upgrades and solo play.
const summary:Record<Role,[passive:string,skill:string,power:string]>={
  assault:[PILOTS.assault.passive,'Заряд до 2 с. Ещё раз — огонь',PILOTS.assault.effect],
  guardian:[PILOTS.guardian.passive,`Спереди и сверху · ${WALL.hp} прочности · ${WALL.duration} с`,
    `Купол ${fortressRadius({role:'guardian'})} м на ${powerDuration({role:'guardian'})} с без стрельбы · две волны`],
  engineer:[PILOTS.engineer.passive,jobs.engineer[1],
    `Спасение, +${burstArmor({role:'engineer'})} брони и два дрона`],
  scout:['Два рывка. Метка даёт союзникам +20% урона','Отвлекает на 4 с. Ещё раз — обмен','Маскировка, ускорение и три боевые копии'],
  artillery:[PILOTS.artillery.passive,jobs.artillery[1],PILOTS.artillery.effect],
};

// Only static game definitions are used in this markup.
export function roleAbilities(role:Role){
  const [passive,description,power]=summary[role];
  return `<div class="role-abilities">
    <div class="role-passive">${icon('bolt')}<b>Пассивно</b><span>${passive}</span></div>
    <div class="role-skill">${icon(role)}<b>${jobs[role][0]}</b><span>${description}</span>
      <small title="Восстановление навыка">${icon('cooldown')}${cooldowns[role]} с</small></div>
    <div class="role-power"><i>67</i><b>${PILOTS[role].power}</b><span>${power}</span></div>
  </div>`;
}
