import { advicePanel } from './crew-advice';
import { icon, roleIcon } from './ui-icons';
import { cooldowns,jobs } from './skills';
import { RACE_ROLES } from './race';
import { SECTOR_ROLES } from './sector';
import { YARD_ROLES } from './intercept';
import { isPilot, available, pilots, requirement, promotions, powerEffect, PILOTS, type Pilot, type Role } from './roles';

export function rolePicker(id:string){
  const buttons=pilots.map(key=>{
    const r=PILOTS[key];
    return `<button type="button" data-role="${key}" aria-label="${r.name}" style="--role:${r.color}" title="${r.name} · ${r.passive}">
      ${roleIcon(key)}
      <span>${r.name}</span></button>`;
  }).join('');
  return `<section class="role-picker" id="${id}" aria-label="Роль в отряде">
    <div role="group" aria-label="Выбери роль в отряде">${buttons}</div>
    ${advicePanel}
    <div class="role-info" aria-live="polite"><div class="role-stats"><strong></strong><span></span></div>
      <div class="role-passive"><b>Пассивно</b><span></span></div>
      <div class="role-skill"><b></b><span></span></div>
      <div class="role-power"><b></b><span></span></div></div>
  </section>`;
}
export function bindRoles(picker:HTMLElement,select:(role:Pilot)=>void){
  for(const button of picker.querySelectorAll<HTMLButtonElement>('[data-role]')){
    button.onclick=()=>{const role=button.dataset.role;if(!button.disabled&&isPilot(role))select(role);};
  }
}
export function paintRole(picker:HTMLElement,role:Pilot|undefined,mode?:string,unlocked:Role[]=[]){
  if(!role){
    picker.style.removeProperty('--pilot-color');
    delete picker.dataset.value;delete picker.dataset.job;
    for(const b of picker.querySelectorAll('[data-role]'))b.setAttribute('aria-pressed','false');
    return;
  }
  const yard=mode==='intercept'||mode==='sector'||mode==='race';
  const hints=mode==='race'?RACE_ROLES:mode==='sector'?SECTOR_ROLES:YARD_ROLES;
  const key=yard?mode+'-'+role:role;
  if(picker.dataset.value===key&&picker.dataset.cleared===unlocked.join(','))return;
  picker.dataset.value=key;
  picker.dataset.cleared=unlocked.join(',');
  picker.style.setProperty('--pilot-color',PILOTS[role].color);
  picker.dataset.job=role;
  const where=mode==='race'?'в гонке':mode==='sector'?'в «Царе сектора»':mode==='intercept'?'в «Перехвате»':'в отряде';
  picker.setAttribute('aria-label','Роль '+where);
  picker.querySelector('[role=group]')!.setAttribute('aria-label','Выбери роль '+where);
  for(const button of picker.querySelectorAll<HTMLButtonElement>('[data-role]')){
    const id=button.dataset.role as Pilot;
    button.hidden=(yard||mode==='eclipse')&&id==='recruit';
    const locked=!yard&&mode!=='eclipse'&&id!=='recruit'&&!available(id,unlocked);
    button.disabled=locked;
    button.title=PILOTS[id].name+' · '+(locked?requirement(id):yard&&id!=='recruit'?hints[id]:PILOTS[id].passive);
    if(locked)button.dataset.wave=String(promotions[id].wave);
    else delete button.dataset.wave;
  }
  const r=PILOTS[role];
  for(const button of picker.querySelectorAll('[data-role]'))
    button.setAttribute('aria-pressed',String(button.getAttribute('data-role')===role));
  const info=picker.querySelector<HTMLElement>('.role-info')!;
  info.style.setProperty('--role',r.color);
  info.querySelector('strong')!.textContent=r.name;
  for(const row of info.querySelectorAll<HTMLElement>(':scope > div:not(.role-stats)'))row.hidden=yard||role==='recruit';
  info.querySelector('.role-stats span')!.textContent=yard&&role!=='recruit'?hints[role]:r.hp+' брони · скорость '+r.speed+'%';
  if(role==='recruit'){
    info.querySelector('.role-stats span')!.textContent+=' · Без навыка и 67';
    return;
  }
  if(yard)return;
  info.querySelector('.role-passive span')!.textContent=r.passive;
  info.querySelector('.role-skill b')!.innerHTML=icon(role)+jobs[role][0];
  info.querySelector('.role-skill span')!.textContent=jobs[role][1]+' · раз в '+cooldowns[role]+' с';
  info.querySelector('.role-power b')!.textContent='67';
  info.querySelector('.role-power span')!.textContent=r.power+' · '+powerEffect({role});
}
