import { PRECISION, playerFlightTime, shellCooldown, shellDamage } from './artillery';
import { assaultShotFactor, ASSAULT } from './assault';
import { BALANCE } from './config';
import { tankStats } from './modules';
import { roleAttributes } from './role-stats';
import { burstArmor, fortressBlast, fortressRadius, fortressReach, FORTRESS_SLOW_PERCENT,
  repairRadius, ROLES, shieldRadius, type Role } from './roles';
import { SWAP } from './scout';
import { AIM_RANGE, primaryRadius } from './skills';
import { SUPPORT } from './squad-support';
import { currentDamage, focusDamage, TEMPEST } from './tempest';
import { icon } from './ui-icons';
import { WALL } from './wall';
import { BULLET_LIFETIME } from './weapons';
import { SHOP } from './workshop';

const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const fmt=(value:number)=>number.format(value);
const {opening,empty,full,capacity}=fortressBlast;
const guardian={role:'guardian'} as const;

// This guide describes a fresh tank in a squad campaign, before talents or modules.
export const guide:Record<Role,{strength:string;weakness:string;passive:string;skill:string;power:string}>={
  artillery:{
    strength:'Бьёт по группе врагов через укрытия. Радиус взрыва — '+fmt(primaryRadius({role:'artillery'}))+' м.',
    weakness:'Снаряд летит с задержкой. По движущейся цели стреляй с упреждением.',
    passive:`Ближайшая к центру цель в радиусе ${fmt(PRECISION.radius)} м получает +50% урона. В этой зоне ломаются лёгкие укрытия. За две цели одним ударом оставшаяся перезарядка сокращается на 30%. За три цели следующий взрыв шире на 30%, за четыре бьёт молния, за пять удар повторяется. Если двое обычных врагов подойдут на 3,8 м, танк оттолкнёт их. Этот приём доступен раз в 12 с.`,
    skill:'В течение 4 с урон в грозовой туче растёт. Нажми ещё раз, чтобы один раз переместить её вслед за врагами.',
    power:`Основная атака даёт до ${TEMPEST.capacity} зарядов за ульту. Ставь громоотводы в ${TEMPEST.spacing} м друг от друга или попадай в пределах ${fmt(PRECISION.radius)} м от уже установленного. Разряд по цепи наносит ${[1,2,3].map(currentDamage).join(' / ')} урона. В центре усиленной точки два заряда дают ${focusDamage(2)} урона, три — ${focusDamage(3)}. Нажми «67» ещё раз для разряда или дождись конца.`,
  },
  assault:{
    strength:'До +30% урона вблизи. Пробитая броня босса открывает цель всему отряду.',
    weakness:'Попадания в корму наносят на 30% больше урона. После пробоя танк перегревается.',
    passive:'В обычном режиме лоб снижает урон на 10%, борта принимают полный урон, корма — на 30% больше. Важен поворот корпуса. Пушка наносит на 30% больше урона до 5 м, на 15% с 6 до 10 м и на 5% с 11 до 14 м. С 15 м бонуса нет.',
    skill:`Копи заряд ${ASSAULT.charge} с или нажми ещё раз, чтобы выстрелить раньше. Снаряд пробивает врагов, ящики и ворота на ${ASSAULT.range} м. Урон ${ASSAULT.minDamage}–${ASSAULT.maxDamage}, после каждой цели −15% до минимума в 40%. По открытому боку босса или мини-босса отряд бьёт на ${fmt(ASSAULT.bonus*100)}% сильнее 2–${ASSAULT.exposure} с. При перегреве на ${ASSAULT.overheat} с скорость падает на ${fmt((1-ASSAULT.hotSpeed)*100)}%, темп огня — на ${fmt((1-ASSAULT.hotRate)*100)}%.`,
    power:`Бирюзовая плита снижает урон спереди на 60%, янтарные полосы на бортах — на 30%. Сзади по-прежнему получаешь на 30% больше урона. От атак по площади пластины не защищают. Две пушки, двойной темп огня и взрывы при попадании. За ${ASSAULT.thresholds[0]} попадания получишь 1 с форсажа, за ${ASSAULT.thresholds[1]} — 2 с, за ${ASSAULT.thresholds[2]} — 3 с. Нажми «67» ещё раз или дождись конца. Скорость +20%, рывок восстанавливается вдвое быстрее у тебя и в 1,5 раза быстрее у союзников.`,
  },
  guardian:{
    strength:'Больше всего брони. Прикрывает союзников и отражает снаряды куполом.',
    weakness:'Самый медленный танк. В «Крепости» нельзя стрелять, скорость падает ещё на '+FORTRESS_SLOW_PERCENT+'%.',
    passive:`Союзники в радиусе ${shieldRadius(guardian)} м получают на ${fmt(SUPPORT.guard*100)}% меньше урона. Поглощённый урон заряжает ядро. При заряде 50 следующий выстрел наносит двойной урон, при 100 рывок отталкивает врагов. Вне «Крепости» при ${capacity} срабатывает волна.`,
    skill:`Поворачивается с башней и ловит снаряды спереди и сверху. Держится ${WALL.duration} с или до потери ${WALL.hp} очков прочности.`,
    power:`Купол отражает снаряды. Союзники внутри не получают урона, но стреляют на ${SUPPORT.domeSlowPercent}% реже. Штраф от нескольких куполов не складывается. Ты получаешь на 90% меньше урона и не можешь стрелять. Первая волна на ${fortressRadius(guardian)} м наносит ${opening.center} урона в центре и ${opening.edge} на краю. Для раннего выхода нажми «67» ещё раз. Чем больше урона поглотишь, тем сильнее вторая волна на ${fortressReach(guardian)} м — ${empty.center}–${full.center} в центре и ${empty.edge}–${full.edge} на краю.`,
  },
  engineer:{
    strength:'Чинит отряд в бою и поднимает подбитого союзника за 1,6 с.',
    weakness:'Мало брони. Чтобы дрон помог союзнику, нужно держаться рядом с ним.',
    passive:`В радиусе ${fmt(repairRadius({role:'engineer'}))} м союзники получают по 1 ед. брони в секунду, после 3 с без урона — по 2. Раз в 1,2 с дрон чинит союзника или снимает перегрев Штурмовика в пределах 7 м. Если помощь не нужна, бьёт на 7 урона в пределах 11 м.`,
    skill:`Станция радиусом 4 м за 6 с возвращает до 30 брони. Нажми ещё раз, чтобы свернуть её и отправить остаток ремонта танку с наименьшей долей брони в пределах ${SHOP.reach} м от станции.`,
    power:`Поднимает подбитых союзников, восстанавливает до ${burstArmor({role:'engineer'})} брони и вызывает двух дронов. Если подбили ещё одного напарника, нажми «67» ещё раз. Дроны спасут его за ${fmt(SHOP.rescue)} с.`,
  },
  scout:{
    strength:'Быстрее всех меняет позицию. Метки усиливают огонь всего отряда.',
    weakness:'Самый маленький запас брони. Оставляй один рывок для отхода.',
    passive:`Попадание ставит метку на ${SUPPORT.markSeconds} с. Союзники наносят цели на ${fmt(SUPPORT.mark*100)}% больше урона. Раз в 3 с точное уклонение возвращает рывок и удваивает урон следующего выстрела.`,
    skill:`Голограмма отвлекает и отмечает врагов на 4 с. Нажми ещё раз на расстоянии ${fmt(SWAP.min)}–${SWAP.range} м от копии, чтобы поменяться с ней местами.`,
    power:'Маскировка и +45% скорости. Три копии стреляют с 20% твоего урона. Две ищут отмеченных врагов, третья стреляет по прицелу.',
  },
};


const roster=Object.keys(ROLES) as Role[];
function figures(role:Role){
  const stats=tankStats({role},true),shell=role==='artillery';
  const damage=shell?shellDamage(stats.damage,false):stats.damage;
  const peak=role==='assault'?damage*assaultShotFactor(0):shell?damage*PRECISION.multiplier:damage;
  const cooldown=shell?shellCooldown(stats.cooldown,false):stats.cooldown;
  const {dash}=BALANCE;
  const ratings=roleAttributes(role);
  const exact=new Map<string,string>([
    ['Урон за выстрел',damage===peak?fmt(damage):fmt(damage)+'–'+fmt(peak)],
    ['Темп огня',fmt(60/cooldown)+' выстр./мин'],
    ['Перезарядка',fmt(cooldown)+' с'],
    shell?['Дальность прицела',AIM_RANGE+' м']:['Предел полёта',fmt(stats.bulletSpeed*BULLET_LIFETIME)+' м · '+BULLET_LIFETIME+' с'],
    shell?['Время до удара',fmt(playerFlightTime(false,0))+'–'+fmt(playerFlightTime(false,AIM_RANGE))+' с']:['Скорость снаряда',fmt(stats.bulletSpeed)+' м/с'],
    ['Броня',fmt(stats.maxHp)],
    ['Скорость',fmt(stats.speed)+' м/с · '+ROLES[role].speed+'%'],
    ['Запас рывков',role==='scout'?'2':'1'],
    ['Длина рывка',fmt(dash.speed*dash.duration)+' м'],
    ['Возврат рывка',fmt(stats.dashCooldown)+' с'],
    ['Оценка урона',ratings[2].value+'/10'],
    ['Оценка помощи',ratings[3].value+'/10'],
  ]);
  return {exact,values:[stats.maxHp,stats.speed,peak,60/cooldown,ratings[2].value,ratings[3].value]};
}
const measures=[
  ['shield','Броня'],['speed','Скорость'],['flame','Сила выстрела'],
  ['cooldown','Темп огня'],['assault','Урон в бою*'],['support','Помощь*'],
] as const;

export function showCharacteristics(panel:HTMLElement,role:Role,initial:Role|undefined,compare:(r?:Role)=>void){
  const rows=roster.map(figures);
  const current=rows[roster.indexOf(role)];
  const other=roster.filter(r=>r!==role);
  panel.innerHTML=`<div class="role-profile">
    <div class="bench">
      <div class="bench-key">
        <b>${ROLES[role].name}</b>
        <label><select aria-label="Сравнить показатели с другой ролью">
          <option value="">Среднее по ролям</option>
          ${other.map(r=>`<option value="${r}">${ROLES[r].name}</option>`).join('')}
        </select></label>
      </div>
      <div class="bench-bars" aria-live="polite"></div>
    </div>
    <div class="traits">
      <div><b>${icon('check')}Сильная сторона</b>${guide[role].strength}</div>
      <div><b>${icon('info')}Уязвимость</b>${guide[role].weakness}</div>
    </div>
    <small class="bench-note">Максимум шкалы — лучший результат среди ролей. Сила выстрела — урон вблизи. * Урон в бою и помощь оцениваются по 10-балльной шкале.</small>
    <details class="fine-print"><summary>${icon('compare')}Точные значения</summary><div class="exact-stats"></div></details>
  </div>`;
  const pick=panel.querySelector('select')!;
  pick.value=initial??'';
  function update(){
    const peer=other.find(r=>r===pick.value);
    compare(peer);
    const compared=peer?rows[roster.indexOf(peer)]:null;
    const second=peer?ROLES[peer].name:'Среднее по ролям';
    panel.style.setProperty('--peer',peer?ROLES[peer].color:'#a3b9d0');
    panel.querySelector('.bench-bars')!.innerHTML=measures.map(([symbol,label],i)=>{
      const column=rows.map(r=>r.values[i]);
      const best=i>=4?10:Math.max(...column);
      const value=current.values[i],base=compared?compared.values[i]:column.reduce((a,b)=>a+b)/column.length;
      const bar=(n:number)=>`<i style="width:${100*n/best}%"></i>`;
      return `<div class="measure" role="img" aria-label="${label}, ${ROLES[role].name} ${fmt(value)}, ${second} ${fmt(base)}">
        <span>${icon(symbol)}${label}</span><div>${bar(value)}${bar(base)}</div>
      </div>`;
    }).join('');
    const names=new Set([...current.exact.keys(),...(compared?.exact.keys()??[])]);
    panel.querySelector('.exact-stats')!.innerHTML=`<dl class="${peer?'side-by-side':''}">
      ${peer?`<div class="exact-head"><dt>Параметр</dt><dd>${ROLES[role].name}</dd><dd>${second}</dd></div>`:''}
      ${[...names].map(name=>`<div><dt>${name}</dt><dd>${current.exact.get(name)??'—'}</dd>
        ${compared?`<dd>${compared.exact.get(name)??'—'}</dd>`:''}</div>`).join('')}
    </dl>`;
  }
  pick.onchange=update;
  update();
}
