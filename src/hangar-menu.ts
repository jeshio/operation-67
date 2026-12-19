import { SKINS } from './coop';
import { tankDrawing } from './pair-guide';
import { PAIRS, pairIndex } from './pairings';
import { showRoleDetails, type RoleTab } from './role-details';
import { isPilot, isRole, available, bossName, pilots, specialists, PILOTS, promotions, requirement, type Role, type Pilot,type CampaignProgress } from './roles';
import { jobs } from './skills';
import { bossPortrait, icon, roleIcon } from './ui-icons';

const notes:Record<Role,[specialty:string,approach:string,partner:Role,example:string]>={
  artillery:['Урон по площади','Накрывай группы врагов огнём из-за укрытия.','engineer','Дроны Инженера бьют молниями по врагам.'],
  assault:['Ближний бой','Пробей броню босса и открой слабое место для отряда.','scout','Бей по метке Разведчика. Урон +25%, перегрев всего 1 с.'],
  guardian:['Защита отряда','Прикрой отряд стеной. Ответь на обстрел ударной волной.','engineer','Вместе с Инженером твоя стена чинит танки за ней.'],
  engineer:['Ремонт и спасение','Чини танки дронами и возвращай напарников в бой.','guardian','Вместе с Защитником превращай стену в ремонтную станцию.'],
  scout:['Манёвры и метки','Отвлекай врагов копией и отмечай цели для отряда.','artillery','Молнии Артиллериста перескакивают по твоим меткам.'],
};
const chapters=[
  ['chart','Характеристики','Параметры'],['bolt','Способности','Навыки'],['branch','Развитие','Развитие'],
] as const;
const arrow=icon('forward');

export function hangarMenu(emblem:string){
  return `<section id="menu" class="hangar-menu">
    <header class="hangar-header">
      <div class="hangar-logo">${emblem}<strong>ОПЕРАЦИЯ <em>67</em></strong><span>Ангар</span></div>
      <div class="hangar-tools">
        <button id="compare-roles" aria-label="Сравнить роли" aria-haspopup="dialog">${icon('compare')}<span>Сравнить<span> роли</span></span></button>
        <button id="career-open" aria-label="Карьера и оформление танка" aria-haspopup="dialog">${icon('trophy')}<span class="career-label">Карьера</span><span id="career-level"></span></button>
        <button id="account-open" aria-label="Профиль игрока" aria-haspopup="dialog">${icon('profile')}<span><span id="profile-name"></span><small id="account-status">Гость</small></span></button>
        <button id="menu-screen" class="gear-button screen-button" hidden></button>
        <button id="menu-settings" aria-label="Настройки">${icon('settings')}</button>
      </div>
    </header>
    <div class="hangar-body">
      <section id="hangar-role" aria-label="Роль в отряде">
        <h2>Роль в отряде</h2>
        <div class="pilot-list" role="group" aria-label="Выбери роль в отряде">
          ${pilots.map(r=>`<button data-role="${r}" style="--role:${PILOTS[r].color}" aria-label="${PILOTS[r].name}" title="${PILOTS[r].name} · ${PILOTS[r].passive}">
            <span class="pilot-mark">${roleIcon(r)}</span><span class="pilot-label">${PILOTS[r].name}<small>${r==='recruit'?'Базовый танк':notes[r][0]}</small></span><i>${arrow}</i>
          </button>`).join('')}
        </div>
      </section>
      <div class="hangar-display">
        <div class="role-heading" aria-live="polite"><h1><label for="role-details"><strong></strong></label></h1><p></p></div>
        <div id="hangar-preview" aria-label="Предпросмотр танка"></div>
        <div id="skin-picker" role="group" aria-label="Цвет танка">
          ${icon('palette')}${SKINS.map((skin,i)=>`<button data-skin="${i}" style="--paint:#${skin.color.toString(16).padStart(6,'0')}" aria-label="${skin.name}" title="${skin.name}"><i>${icon('check')}</i></button>`).join('')}
        </div>
      </div>
      <section class="hangar-topics" aria-label="О танке">
        <button type="button" class="next-role" hidden aria-haspopup="dialog"></button>
        <h2>О танке</h2>
        <div class="tank-chapters">
          ${chapters.map(([symbol,title,short],i)=>`<button ${i===0?'id="role-details"':''} data-topic="${i}" aria-label="${title}" aria-haspopup="dialog">
            <span class="chapter-mark">${icon(symbol)}</span><span><b>${title}</b><b class="compact">${short}</b><small></small></span><i>${arrow}</i>
          </button>`).join('')}
        </div>
        <button class="tank-combo" data-topic="3" aria-haspopup="dialog">
          <span class="combo-heading">${icon('link')} Комбинации <small></small><i>${arrow}</i></span>
          <span class="combo-art" aria-hidden="true"></span>
          <span class="combo-example"><b></b><small></small></span>
        </button>
      </section>
    </div>
    <footer class="hangar-actions">
      <div class="hangar-mode">${icon('coop')}<div><b>Отряд</b><small>Кампания · 1–4 игрока</small>
        <small class="squad-record">Рекорд отряда · <span id="menu-online-record"></span></small></div>
      </div>
      <button id="resume-entry" hidden title="Вернуться в комнату" aria-label="Вернуться в комнату">${icon('resume')}<span>Вернуться<span> в комнату</span></span></button>
      <div class="hangar-rooms">
        <button id="online-entry">${icon('create')}Создать комнату</button>
        <button id="eclipse-entry" hidden>${icon('eclipse')}Затмение</button>
        <button id="code-entry">${icon('code')}Войти по коду</button>
      </div>
      <button id="quick-entry" aria-label="Быстрый бой" title="Найти общую комнату">${icon('play')}Быстрый бой<i>${arrow}${arrow}</i></button>
    </footer>
  </section>`;
}

export function bindHangar(menu:HTMLElement,progress:()=>CampaignProgress,select:(role:Pilot)=>void){
  const rail=menu.querySelector<HTMLElement>('#hangar-role')!;
  const details=(trigger:HTMLButtonElement,topic:RoleTab,preview?:Role)=>{
    const current=isRole(rail.dataset.job)?rail.dataset.job:undefined;
    showRoleDetails(current,select,{topic,trigger,preview,progress:progress(),partner:current&&notes[current][2]});
  };
  for(const b of rail.querySelectorAll<HTMLButtonElement>('[data-role]')){
    b.onclick=()=>{
      const role=b.dataset.role;
      if(!isPilot(role))return;
      if(role!=='recruit'&&!available(role,progress().unlockedRoles))details(b,1,role);
      else select(role);
    };
  }
  const next=menu.querySelector<HTMLButtonElement>('.next-role')!;
  next.onclick=()=>details(next,1,specialists.find(r=>!available(r,progress().unlockedRoles))??'assault');
  for(const b of menu.querySelectorAll<HTMLButtonElement>('[data-topic]')){
    b.onclick=()=>details(b,Number(b.dataset.topic) as RoleTab);
  }
}

export function paintHangar(menu:HTMLElement,role:Pilot,skin:number,progress:CampaignProgress){
  const {clearedWave:cleared,unlockedRoles}=progress;
  const key=cleared+'/'+unlockedRoles.join(',');
  const rail=menu.querySelector<HTMLElement>('#hangar-role')!;
  for(const b of menu.querySelectorAll<HTMLElement>('[data-skin]'))
    b.setAttribute('aria-pressed',String(Number(b.dataset.skin)===skin));
  if(rail.dataset.job===role&&rail.dataset.cleared===key)return;
  rail.dataset.job=role;rail.dataset.cleared=key;
  for(const b of rail.querySelectorAll<HTMLElement>('[data-role]')){
    const id=b.dataset.role as Pilot;
    b.setAttribute('aria-pressed',String(role===id));
    const locked=id!=='recruit'&&!available(id,unlockedRoles);
    if(locked!==b.hasAttribute('data-lock'))
      b.querySelector('.pilot-mark')!.innerHTML=locked?bossPortrait(id):roleIcon(id);
    if(locked)b.dataset.lock=String(promotions[id].wave);
    else delete b.dataset.lock;
    b.querySelector('small')!.textContent=locked?bossName(id)+' · '+promotions[id].wave+'-я волна':id==='recruit'?'Базовый танк':notes[id][0];
    b.title=PILOTS[id].name+' · '+(locked?requirement(id):PILOTS[id].passive);
    b.setAttribute('aria-label',locked?b.title+' · Просмотр':PILOTS[id].name);
  }
  menu.style.setProperty('--tone',PILOTS[role].color);
  menu.querySelector('.role-heading strong')!.textContent=PILOTS[role].name;
  const heading=menu.querySelector('.role-heading p')!;
  const next=menu.querySelector<HTMLButtonElement>('.next-role')!;
  next.hidden=role!=='recruit';
  if(role==='recruit'){
    heading.textContent='100 брони · Обычная пушка и рывок. Без навыка и 67.';
    const target=specialists.find(r=>!available(r,unlockedRoles));
    next.innerHTML=target?`<span>Следующая роль · ${cleared<promotions[target].wave?cleared+'/'+promotions[target].wave:'Рекорд '+cleared}</span>
      <b>${PILOTS[target].name}</b><small>${requirement(target)}</small>
      ${cleared<promotions[target].wave?`<progress value="${cleared}" max="${promotions[target].wave}"></progress>`:''}
      <span>Посмотреть способности ${arrow}</span>`:
      '<b>Все роли открыты</b><small>Испытай себя на Рядовом или выбери другой танк.</small>';
    return;
  }
  const [,statement,mate,example]=notes[role];
  const pairs=PAIRS.filter(([a,b])=>a===role||b===role);
  const pair=PAIRS[pairIndex(role,mate)];
  menu.style.setProperty('--mate',PILOTS[mate].color);
  heading.textContent=statement;
  const details=['Сильные стороны и уязвимости',jobs[role][0]+' · '+PILOTS[role].power,jobs[role][2]+' или '+jobs[role][4]];
  menu.querySelectorAll('.tank-chapters small').forEach((s,i)=>s.textContent=details[i]);
  menu.querySelector('.combo-heading small')!.textContent=String(pairs.length);
  menu.querySelector('.combo-example b')!.textContent=pair[2];
  menu.querySelector('.combo-example small')!.textContent=example;
  menu.querySelector('.combo-art')!.innerHTML=`<svg viewBox="0 0 156 104">${tankDrawing(role)}</svg><i>+</i><svg viewBox="0 0 156 104">${tankDrawing(mate)}</svg>`;
}
