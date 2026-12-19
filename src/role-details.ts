import { pairInstructions, pairPreview } from './pair-guide';
import { PAIRS } from './pairings';
import { pairView } from './pair-view';
import { illustration } from './role-illustration';
import { showCharacteristics } from './role-manual';
import { showGrowth,type GrowthWave } from './role-growth';
import { showAbilities } from './role-lessons';
import type { Lesson } from './role-demo';
import { available, promotions, requirement, specialists as roles, ROLES, type CampaignProgress,type Role } from './roles';
import { bossPortrait, icon, roleIcon } from './ui-icons';
import './role-details.css';

const tabs=[
  ['Характеристики','Параметры','Отряд · без улучшений'],
  ['Способности','Навыки','Отряд · базовые способности'],
  ['Развитие','Развитие','Отряд · награды после волн'],
  ['Комбинации','Комбо','Отряд · выбери напарника'],
] as const;

export type RoleTab=0|1|2|3;
function showPartners(panel:HTMLElement,role:Role,partner?:Role){
  const indices=PAIRS.flatMap(([a,b],i)=>a===role||b===role?[i]:[]);
  panel.innerHTML=`<div class="role-partners">
    <div role="group" aria-label="Напарник">${indices.map(index=>{
      const {right}=pairView(index,role);
      return `<button style="--mate:${ROLES[right].color}">${roleIcon(right)}${ROLES[right].name}</button>`;
    }).join('')}</div>
    <div aria-live="polite" aria-atomic="true"></div>
  </div>`;
  const buttons=panel.querySelectorAll('button');
  function preview(i:number){
    const index=indices[i];
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    panel.querySelector('[aria-live]')!.innerHTML=pairPreview(index,role)+
      `<div class="pair-rule">${pairInstructions(index)}</div>`;
  }
  buttons.forEach((b,i)=>b.onclick=()=>preview(i));
  const index=indices.findIndex(i=>pairView(i,role).right===partner);
  preview(Math.max(0,index));
}

type DetailOptions={preview?:Role;progress:CampaignProgress;topic:RoleTab;trigger:HTMLButtonElement;partner?:Role};
export function showRoleDetails(current:Role|undefined,select:(role:Role)=>void,options:DetailOptions){
  if(document.querySelector('.role-details'))return;
  const dialog=document.createElement('dialog');
  dialog.className='role-details';
  dialog.setAttribute('aria-labelledby','detail-name');
  dialog.innerHTML=`<header>
    <div class="detail-visual"></div>
    <button class="detail-close" aria-label="Закрыть">${icon('close')}</button>
    <div class="detail-roles" role="group" aria-label="Посмотреть роль">
      ${roles.map(role=>`<button aria-label="${ROLES[role].name}" title="${ROLES[role].name}" style="--ink:${ROLES[role].color}">${roleIcon(role)}</button>`).join('')}
    </div>
    <div class="detail-title">
      <h2 id="detail-name" aria-live="polite"></h2>
      <span aria-label="Выбранная роль">${icon('check')}</span>
      <button>Выбрать</button>
    </div>
    <div class="detail-context"></div>
  </header>
  <div role="tablist" aria-label="О танке">
    ${tabs.map(([title,short],i)=>`<button id="detail-tab-${i}" role="tab" aria-label="${title}" aria-controls="detail-panel-${i}"><span>${title}</span><span>${short}</span></button>`).join('')}
  </div>
  ${tabs.map((_,i)=>`<div id="detail-panel-${i}" role="tabpanel" aria-labelledby="detail-tab-${i}" tabindex="0" hidden></div>`).join('')}`;
  const accept=dialog.querySelector<HTMLButtonElement>('.detail-title button')!;
  const controls=dialog.querySelectorAll<HTMLButtonElement>('.detail-roles button');
  const sections=dialog.querySelectorAll<HTMLButtonElement>('[role=tab]');
  const panels=dialog.querySelectorAll<HTMLElement>('[role=tabpanel]');
  let role:Role=options.preview??current??'assault',active:number=options.topic,peer:Role|undefined;
  let stopDemo:(()=>void)|undefined,lesson:Lesson='skill';
  let wave:GrowthWave=10;
  function render(){
    stopDemo?.();stopDemo=undefined;
    const panel=panels[active];
    dialog.dataset.section=String(active);
    if(active===0)showCharacteristics(panel,role,peer,r=>peer=r);
    if(active===1)stopDemo=showAbilities(panel,role,lesson,part=>lesson=part);
    if(active===2)stopDemo=showGrowth(panel,role,wave,w=>wave=w);
    if(active===3)showPartners(panel,role,role===(current??'guardian')?options.partner:undefined);
    panel.scrollTop=0;
    const details=panel.querySelector('details');
    if(details)details.ontoggle=()=>{
      if(!details.open)panel.scrollTop=0;
      else if(details.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)
        panel.scrollTop+=details.getBoundingClientRect().top-panel.getBoundingClientRect().top;
    };
    if(!accept.disabled)dialog.querySelector('.detail-context')!.textContent=tabs[active][2];
  }
  function showRole(next:Role){
    if(peer===next)peer=role;
    role=next;
    dialog.style.setProperty('--accent',ROLES[role].color);
    dialog.querySelector('h2')!.textContent=ROLES[role].name;
    dialog.querySelector('.detail-visual')!.innerHTML=illustration(role);
    dialog.querySelector<HTMLElement>('.detail-title span')!.hidden=current!==role;
    accept.hidden=current===role;
    accept.disabled=!available(role,options.progress.unlockedRoles);
    accept.textContent=accept.disabled?'Волна '+promotions[role].wave:'Выбрать';
    if(accept.disabled){
      const record=options.progress.clearedWave;
      dialog.querySelector('.detail-context')!.innerHTML=bossPortrait(role)+
        `<span>${requirement(role)}${record?`<small>Рекорд · ${record}</small>`:''}</span>`;
    }
    controls.forEach((b,i)=>b.setAttribute('aria-pressed',String(roles[i]===role)));
    showTab(active);
  }
  function showTab(index:number){
    active=index;
    sections.forEach((button,i)=>{
      button.setAttribute('aria-selected',String(active===i));
      button.tabIndex=active===i?0:-1;
      panels[i].hidden=active!==i;
    });
    render();
  }
  controls.forEach((b,i)=>b.onclick=()=>showRole(roles[i]));
  sections.forEach((button,i)=>{
    button.onclick=()=>showTab(i);
    button.onkeydown=event=>{
      const key=event.key;
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(key))return;
      event.preventDefault();
      const count=tabs.length;
      showTab(key==='Home'?0:key==='End'?count-1:(i+(key==='ArrowRight'?1:-1)+count)%count);
      sections[active].focus({preventScroll:true});
    };
  });
  dialog.querySelector('.detail-close')!.addEventListener('click',()=>dialog.close());
  accept.onclick=()=>{dialog.close();select(role);};
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close();
  };
  dialog.onclose=()=>{
    stopDemo?.();dialog.remove();
    options.trigger.focus({preventScroll:true});
  };
  showRole(role);
  document.body.append(dialog);
  dialog.showModal();
  sections[active].focus({preventScroll:true});
}
