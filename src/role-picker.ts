import { advicePanel } from './crew-advice';
import { hangarStats } from './role-stats';
import { icon, roleIcon } from './ui-icons';
import { cooldowns,jobs } from './skills';
import { RACE_ROLES } from './race';
import { SECTOR_ROLES } from './sector';
import { YARD_ROLES } from './intercept';
import { isRole, powerEffect, ROLES, type Role } from './roles';

export function rolePicker(id:string){
  const buttons=Object.entries(ROLES).map(([key,r])=>
    `<button type="button" data-role="${key}" aria-label="${r.name}" style="--role:${r.color}" title="${r.name} · ${r.passive}">
      ${roleIcon(key as Role)}
      <span>${r.name}</span></button>`).join('');
  return `<section class="role-picker" id="${id}" aria-label="Роль в отряде">
    ${id==='hangar-role'?`<div class="role-heading">
      <strong aria-live="polite">Выбери роль</strong>
      <button type="button" id="compare-roles" aria-haspopup="dialog">${icon('compare')}Сравнить роли</button></div>`:''}
    <div role="group" aria-label="Выбери роль в отряде">${buttons}</div>
    ${id==='hangar-role'?'<div class="hangar-stats" hidden></div>':`${advicePanel}
    <div class="role-info" aria-live="polite"><div class="role-stats"><strong></strong><span></span></div>
      <div class="role-passive"><b>Пассивно</b><span></span></div>
      <div class="role-skill"><b></b><span></span></div>
      <div class="role-power"><b></b><span></span></div></div>`}
  </section>`;
}
export function bindRoles(picker:HTMLElement,select:(role:Role)=>void){
  for(const button of picker.querySelectorAll<HTMLButtonElement>('[data-role]')){
    button.onclick=()=>{const role=button.dataset.role;if(isRole(role))select(role);};
  }
}
export function paintRole(picker:HTMLElement,role:Role|undefined,mode?:string){
  const stats=picker.querySelector<HTMLElement>('.hangar-stats');
  if(!role){
    if(stats){
      picker.querySelector('.role-heading strong')!.textContent='Выбери роль';
      stats.hidden=true;
      picker.style.removeProperty('--pilot-color');
    }
    delete picker.dataset.value;delete picker.dataset.job;
    for(const b of picker.querySelectorAll('[data-role]'))b.setAttribute('aria-pressed','false');
    return;
  }
  const yard=mode==='intercept'||mode==='sector'||mode==='race';
  const hints=mode==='race'?RACE_ROLES:mode==='sector'?SECTOR_ROLES:YARD_ROLES;
  const key=yard?mode+'-'+role:role;
  if(picker.dataset.value===key)return;
  picker.dataset.value=key;
  picker.style.setProperty('--pilot-color',ROLES[role].color);
  picker.dataset.job=role;
  const where=mode==='race'?'в гонке':mode==='sector'?'в «Царе сектора»':mode==='intercept'?'в «Перехвате»':'в отряде';
  picker.setAttribute('aria-label','Роль '+where);
  picker.querySelector('[role=group]')!.setAttribute('aria-label','Выбери роль '+where);
  for(const button of picker.querySelectorAll<HTMLButtonElement>('[data-role]')){
    const id=button.dataset.role as Role;
    button.title=ROLES[id].name+' · '+(yard?hints[id]:ROLES[id].passive);
  }
  const r=ROLES[role];
  for(const button of picker.querySelectorAll('[data-role]'))
    button.setAttribute('aria-pressed',String(button.getAttribute('data-role')===role));
  if(stats){
    picker.querySelector('.role-heading strong')!.textContent=r.name;
    stats.innerHTML=hangarStats(role);
    stats.hidden=false;
    return;
  }
  const info=picker.querySelector<HTMLElement>('.role-info')!;
  info.style.setProperty('--role',r.color);
  info.querySelector('strong')!.textContent=r.name;
  for(const row of info.querySelectorAll<HTMLElement>(':scope > div:not(.role-stats)'))row.hidden=yard;
  info.querySelector('.role-stats span')!.textContent=yard?hints[role]:r.hp+' брони · скорость '+r.speed+'%';
  if(yard)return;
  info.querySelector('.role-passive span')!.textContent=r.passive;
  info.querySelector('.role-skill b')!.innerHTML=icon(role)+jobs[role][0];
  info.querySelector('.role-skill span')!.textContent=jobs[role][1]+' · раз в '+cooldowns[role]+' с';
  info.querySelector('.role-power b')!.textContent='67';
  info.querySelector('.role-power span')!.textContent=r.power+' · '+powerEffect({role});
}
