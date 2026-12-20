import { CONFIG } from './config';
import { duties } from './contribution';
import { runDemo,type Lesson } from './role-demo';
import { guide } from './role-manual';
import { ROLES,powerDuration,type Role } from './roles';
import { cooldowns,jobs } from './skills';
import { icon } from './ui-icons';
import { WALL } from './wall';
import { SUPPORT } from './squad-support';

type Summary={
  passive:string;skill:string;power:string;
  again?:[string,string];powerAgain?:[string,string];
};
const lessons:Record<Role,Summary>={
  assault:{
    passive:'Вблизи пушка мощнее. Разворачивай корпус бирюзовой плитой к врагу. Красные прорези отмечают уязвимую корму.',
    skill:'Наведи орудие. Через 2 с снаряд пробьёт цепочку врагов и сорвёт бронеплиту с босса.',
    again:['Выстрел','Выстрели раньше с меньшим уроном.'],
    power:'Стреляй из двух пушек, чтобы зарядить форсаж. Пластины снижают урон спереди и по бокам. Береги корму!',
    powerAgain:['Форсаж','Включи форсаж после 4 попаданий или дождись конца «Ярости».'],
  },
  guardian:{
    passive:'Держись рядом с союзниками. Они получают меньше урона, а поглощённый урон заряжает твоё ядро.',
    skill:`Направь башню на врага. Стена на ${WALL.duration} с прикроет тебя и союзников спереди и сверху.`,
    power:`Союзники в куполе не получают урона, но стреляют на ${SUPPORT.domeSlowPercent}% реже. Ты не стреляешь. Первая волна бьёт сразу, вторая усиливается от поглощённого урона.`,
    powerAgain:['Раньше','Выпусти вторую волну и выйди из крепости досрочно.'],
  },
  engineer:{
    passive:'Дрон сам чинит раненых, охлаждает Штурмовика и атакует врагов. Подбитых союзников ты спасаешь быстрее.',
    skill:'Поставь станцию под танком. Она чинит союзников в течение 6 с. Оставайтесь рядом.',
    again:['Вылет','Сверни станцию и отправь остаток ремонта самому раненому.'],
    power:'Верни подбитых напарников в бой, восстанови броню отряда и вызови двух дополнительных дронов.',
    powerAgain:['Спасти','Отправь дронов за новым подбитым союзником.'],
  },
  scout:{
    passive:'Попадания отмечают цель для союзников. Уклонись от выстрела рывком, чтобы усилить ответный удар.',
    skill:'Оставь копию на 4 с. Она отвлекает врагов и ставит метки. Отъедь от неё для обмена.',
    again:['Обмен','Поменяйся местами с копией на расстоянии от 1,5 до 17 м.'],
    power:'Скройся и ускорься. Стреляй, чтобы три копии открыли огонь. Две из них ищут врагов с метками.',
  },
  artillery:{
    passive:'Удерживай огонь. В центре удара одна цель получает на 50% больше урона. Точный выстрел разбивает лёгкие укрытия.',
    skill:'Наведи грозу на группу врагов. Урон молний растёт в течение 4 с.',
    again:['Сдвиг','Перемести тучу вслед за врагами. Доступно один раз.'],
    power:'Попадай в разные места, чтобы соединить их молнией. Три попадания в одну точку дадут 200 урона в центре разряда.',
    powerAgain:['Разряд','Ударь сразу или дождись конца «67».'],
  },
};
const parts:Lesson[]=['passive','skill','power'];
function controls(role:Role,part:Lesson){
  const power=part==='power',passive=part==='passive';
  const follow=power?lessons[role].powerAgain:lessons[role].again;
  const touch=power?'67':role==='assault'?'Пробой':jobs[role][0];
  const keys=power?'<kbd>Пробел</kbd>':'<kbd>E</kbd> или <kbd title="Правая кнопка мыши">ПКМ</kbd>';
  const screen=`<kbd>${touch}</kbd>${follow?' → <kbd>'+follow[0]+'</kbd>':''}`;
  if(passive){
    const tip=role==='scout'?'Рывок — <kbd>Shift</kbd> или кнопка рывка.':
      role==='artillery'?'Огонь — <kbd>ЛКМ</kbd>, правый стик или касание поля в виде «За танком».':'Отдельная кнопка не нужна.';
    return `<div class="auto-keys">${icon('bolt')}<span>Срабатывает само. ${tip}</span></div>`;
  }
  return `<div class="action-keys">
    <div><span>На ПК</span><b>${keys}</b></div>
    <div><span>На телефоне</span><b>${screen}</b></div>
  </div>${follow?`<div class="repeat-key"><strong>Нажми ещё раз</strong> · ${follow[1]}</div>`:''}`;
}

export function showAbilities(panel:HTMLElement,role:Role,initial:Lesson,onChange:(part:Lesson)=>void){
  const names={passive:'Пассивно',skill:jobs[role][0],power:ROLES[role].power};
  const marks={passive:icon('bolt'),skill:icon(role),power:'<i>67</i>'};
  const {power}=CONFIG;
  const hit=role==='artillery'?'До +3 за основной удар':'+'+power.hit+' за прямое попадание';
  panel.innerHTML=`<div class="lesson-picker" role="group" aria-label="Как работает способность">
    ${parts.map(part=>`<button data-lesson="${part}">${marks[part]}<span>${names[part]}</span></button>`).join('')}
    </div><div class="lesson-page"></div>`;
  const area=panel.querySelector<HTMLElement>('.lesson-page')!;
  const buttons=panel.querySelectorAll<HTMLButtonElement>('[data-lesson]');
  let stop:undefined|(()=>void);
  function open(part:Lesson){
    stop?.();
    onChange(part);
    const active=part==='power';
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lesson===part)));
    const tag=active?`Действует ${powerDuration({role})} с`:part==='skill'?`Откат ${cooldowns[role]} с`:'Автоматически';
    const title=part==='passive'?{guardian:'Защита союзников',engineer:'Дрон поддержки',assault:'Ближний бой',artillery:'Цепные удары',scout:'Метка и уклонение'}[role]:names[part];
    area.innerHTML=`<div class="lesson-layout">
      <div class="demo-box">
        <canvas width="800" height="448" role="img" aria-label="Пример действия — ${title}"></canvas>
      </div>
      <div class="lesson-tip" aria-live="polite">
        <div class="lesson-head"><h3>${title}</h3><small>${tag}</small></div>
        <p>${lessons[role][part]}</p>
        ${controls(role,part)}
      </div>
    </div>
    ${active?`<div class="gain"><b>Накопи ${power.max} очков</b> · ${hit}, +${power.kill} за уничтожение. ${duties[role][1]} (раз в секунду).</div>`:''}
    <details class="fine-print">
      <summary>${icon('info')}Подробности и ограничения</summary>
      <p>${guide[role][part]}${active&&role!=='guardian'&&role!=='assault'?' Пока действует «67», ты неуязвим.':''}</p>
    </details>`;
    stop=runDemo(area,role,part);
  }
  buttons.forEach((b,i)=>b.onclick=()=>open(parts[i]));
  open(initial);
  return ()=>stop?.();
}
