import { SKINS } from './coop';
import { tankDrawing } from './pair-guide';
import { PAIRS, pairIndex } from './pairings';
import { showRoleDetails, type RoleTab } from './role-details';
import { isRole, ROLES, type Role } from './roles';
import { jobs } from './skills';
import { icon, roleIcon } from './ui-icons';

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
          ${(Object.keys(ROLES) as Role[]).map(r=>`<button data-role="${r}" style="--role:${ROLES[r].color}" aria-label="${ROLES[r].name}" title="${ROLES[r].name} · ${ROLES[r].passive}">
            <span class="pilot-mark">${roleIcon(r)}</span><span class="pilot-label">${ROLES[r].name}<small>${notes[r][0]}</small></span><i>${arrow}</i>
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

export function bindHangar(menu:HTMLElement,select:(role:Role)=>void){
  const rail=menu.querySelector<HTMLElement>('#hangar-role')!;
  for(const b of rail.querySelectorAll<HTMLButtonElement>('[data-role]')){
    b.onclick=()=>{if(isRole(b.dataset.role))select(b.dataset.role)};
  }
  for(const b of menu.querySelectorAll<HTMLButtonElement>('[data-topic]')){
    b.onclick=()=>{
      const current=isRole(rail.dataset.job)?rail.dataset.job:undefined;
      const topic=Number(b.dataset.topic) as RoleTab;
      showRoleDetails(current,select,{topic,trigger:b,partner:notes[current??'guardian'][2]});
    };
  }
}

export function paintHangar(menu:HTMLElement,role:Role|undefined,skin:number){
  const rail=menu.querySelector<HTMLElement>('#hangar-role')!;
  for(const b of menu.querySelectorAll<HTMLElement>('[data-skin]'))
    b.setAttribute('aria-pressed',String(Number(b.dataset.skin)===skin));
  if(rail.dataset.job===role&&rail.querySelector('[aria-pressed]'))return;
  if(role)rail.dataset.job=role;
  else delete rail.dataset.job;
  for(const b of rail.querySelectorAll<HTMLElement>('[data-role]'))b.setAttribute('aria-pressed',String(role===b.dataset.role));
  const shown=role??'guardian';
  const [,statement,mate,example]=notes[shown];
  const pairs=PAIRS.filter(([a,b])=>a===shown||b===shown);
  const pair=PAIRS[pairIndex(shown,mate)];
  menu.style.setProperty('--tone',ROLES[shown].color);
  menu.style.setProperty('--mate',ROLES[mate].color);
  menu.querySelector('.role-heading strong')!.textContent=role?ROLES[role].name:'Выбери роль';
  menu.querySelector('.role-heading p')!.textContent=role?statement:'Сравни танки и выбери свой стиль игры.';
  const details=role?['Сильные стороны и уязвимости',jobs[role][0]+' · '+ROLES[role].power,jobs[role][2]+' или '+jobs[role][4]]:
    ['Сравни танки по шести показателям','Навыки и управление','Улучшения после волн'];
  menu.querySelectorAll('.tank-chapters small').forEach((s,i)=>s.textContent=details[i]);
  const count=menu.querySelector<HTMLElement>('.combo-heading small')!;
  count.textContent=String(pairs.length);
  count.hidden=!role;
  menu.querySelector('.combo-example b')!.textContent=pair[2];
  menu.querySelector('.combo-example small')!.textContent=role?example:'Защитник и Инженер вместе чинят танки за стеной.';
  menu.querySelector('.combo-art')!.innerHTML=`<svg viewBox="0 0 156 104">${tankDrawing(shown)}</svg><i>+</i><svg viewBox="0 0 156 104">${tankDrawing(mate)}</svg>`;
}
