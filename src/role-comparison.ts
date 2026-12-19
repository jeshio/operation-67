import { PAIRS } from './pairings';
import { buildPairGuide } from './pair-guide';
import { roleAbilities, roleAttributes } from './role-stats';
import { icon } from './ui-icons';
import { available, pilots, requirement, PILOTS, type Pilot,type Role } from './roles';
import './role-comparison.css';

const styles:Record<Pilot,string>={
  recruit:'Обычная пушка и рывок',
  guardian:'Прикрой отряд стеной',
  engineer:'Управляй роем дронов',
  scout:'Отвлекай и отмечай цели',
  artillery:'Накрой группу грозой',
  assault:'Сокруши босса двойным огнём',
};
const hull='<g fill="currentColor"><rect x="-12" y="-9" width="24" height="18" rx="4"/><path d="M-13-12H13M-13 12H13M2 0H19" stroke="currentColor" stroke-width="4"/><circle r="6" fill="#173851"/></g>';
const pulse='<circle class="pulse" r="22" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="2"/>';
function demo(role:Pilot){
  const effect={
    recruit:'',
    guardian:'<path d="M24-26h5v52h-5z" fill="currentColor" fill-opacity=".5" stroke="currentColor" stroke-width="2"/><path class="incoming" d="M30 0h14" stroke="#ffb384" stroke-width="4"/>',
    engineer:pulse+'<path class="rise" d="M26-4h7v-7h6v7h7v6h-7v7h-6V2h-7z" fill="currentColor"/>',
    scout:'<g class="copy" transform="translate(38 0)" opacity=".55">'+hull+'</g>',
    artillery:'<g transform="translate(40 7)">'+pulse+'<path class="flash" fill="currentColor" d="M0-35l-11 20h8l-4 16 18-24H2l8-12z"/></g>',
    assault:'<path class="burst" d="M19-5h13m-13 10h13" stroke="currentColor" stroke-width="4"/>',
  }[role];
  return `<svg viewBox="-30 -32 100 64" aria-hidden="true">${hull}${effect}</svg>`;
}
function gauge({name,value,max,unit}:ReturnType<typeof roleAttributes>[number]){
  const label=value+unit;
  return `<span>${name}<b>${label}</b>
    <meter min="0" max="${max}" value="${value}" aria-label="${name}" aria-valuetext="${label}"></meter></span>`;
}

export function compareRoles(current:Pilot,unlocked:Role[],choose:(role:Pilot)=>void){
  if(document.querySelector('.role-guide'))return;
  const dialog=document.createElement('dialog');
  dialog.className='role-guide';dialog.setAttribute('aria-label','Роли и комбинации');
  dialog.innerHTML=`<header>
    <div role="tablist" aria-label="Справочник ролей">
      <button id="roles-tab" role="tab" aria-controls="roles-panel" aria-selected="true"><span>Сравнить </span>роли</button>
      <button id="pairs-tab" role="tab" aria-controls="pairs-panel" aria-selected="false" tabindex="-1">Комбинации <small>${PAIRS.length}</small></button>
    </div>
    <button class="guide-close" aria-label="Закрыть">${icon('close')}</button>
    </header>
    <div id="roles-panel" role="tabpanel" aria-labelledby="roles-tab">
    ${current!=='recruit'?`<div class="selected-abilities" style="--pilot-color:${PILOTS[current].color}"><strong>${PILOTS[current].name}</strong>${roleAbilities(current)}</div>`:''}
    ${pilots.map(role=>{
      const r=PILOTS[role],tag=role!=='recruit'&&!available(role,unlocked)?requirement(role):styles[role];
      return `<button class="role-card" ${available(role,unlocked)?'':'disabled'} style="--tone:${r.color}" data-choice="${role}" aria-pressed="${current===role}">
        ${demo(role)}<span class="role-caption"><strong>${r.name}${current===role?icon('check'):''}</strong>${tag}</span>
        <span class="role-gauges">${roleAttributes(role).map(gauge).join('')}</span></button>`;
    }).join('')}
    </div>
    <div id="pairs-panel" role="tabpanel" aria-labelledby="pairs-tab" hidden></div>`;
  const tabs=dialog.querySelectorAll<HTMLButtonElement>('[role=tab]');
  const roles=dialog.querySelector<HTMLElement>('#roles-panel')!;
  const pairs=dialog.querySelector<HTMLElement>('#pairs-panel')!;
  function switchTab(index:number){
    if(index===1&&!pairs.hasChildNodes())buildPairGuide(pairs,current==='recruit'?undefined:current);
    roles.hidden=index===1;pairs.hidden=index===0;
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index));
      tab.tabIndex=i===index?0:-1;
    });
    tabs[index].focus({preventScroll:true});
    dialog.scrollTop=0;
  }
  tabs.forEach((tab,i)=>{
    tab.onclick=()=>switchTab(i);
    tab.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();
      switchTab(e.key==='Home'?0:e.key==='End'?1:1-i);
    };
  });
  dialog.querySelector('.guide-close')!.addEventListener('click',()=>dialog.close());
  dialog.onclose=()=>dialog.remove();
  for(const b of dialog.querySelectorAll<HTMLButtonElement>('[data-choice]')){
    b.onclick=()=>{dialog.close();choose(b.dataset.choice as Pilot);};
  }
  document.body.append(dialog);dialog.showModal();
}
