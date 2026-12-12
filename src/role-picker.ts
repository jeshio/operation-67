import { SECTOR_ROLES } from './sector';
import { YARD_ROLES } from './intercept';
import { isRole, powerEffect, ROLES, type Role } from './roles';

const marks:Record<Role,string>={
  assault:'M3 12 12 4l9 8M3 20l9-8 9 8',
  guardian:'M12 2 3 6v5c0 5 5 9 9 11 4-2 9-6 9-11V6Z M12 7v9',
  engineer:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  scout:'m3 20 9-17 9 17-9-5Z',
};
export function roleIcon(role:Role){
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="${marks[role]}"/></svg>`;
}
export function rolePicker(id:string){
  const buttons=Object.entries(ROLES).map(([key,r])=>
    `<button type="button" data-role="${key}" aria-label="${r.name}" style="--role:${r.color}" title="${r.name} · ${r.passive}">
      ${roleIcon(key as Role)}
      <span>${r.name}</span></button>`).join('');
  return `<section class="role-picker" id="${id}" aria-label="Роль в отряде">
    <div role="group" aria-label="Выбери роль в отряде">${buttons}</div>
    <div class="role-info" aria-live="polite"><div><strong></strong><span></span></div><div><b></b> <span></span></div></div>
  </section>`;
}
export function bindRoles(picker:HTMLElement,select:(role:Role)=>void){
  for(const button of picker.querySelectorAll<HTMLButtonElement>('[data-role]')){
    button.onclick=()=>{const role=button.dataset.role;if(isRole(role))select(role);};
  }
}
export function paintRole(picker:HTMLElement,role:Role,mode?:string){
  const yard=mode==='intercept'||mode==='sector';
  const hints=mode==='sector'?SECTOR_ROLES:YARD_ROLES;
  const key=yard?mode+'-'+role:role;
  if(picker.dataset.value===key)return;
  picker.dataset.value=key;
  picker.setAttribute('aria-label',mode==='sector'?'Роль в Царе сектора':yard?'Роль в Перехвате':'Роль в отряде');
  picker.querySelector('[role=group]')!.setAttribute('aria-label',mode==='sector'?'Выбери роль в Царе сектора':yard?'Выбери роль в Перехвате':'Выбери роль в отряде');
  for(const button of picker.querySelectorAll<HTMLButtonElement>('[data-role]')){
    const id=button.dataset.role as Role;
    button.title=ROLES[id].name+' · '+(yard?hints[id]:ROLES[id].passive);
  }
  const r=ROLES[role];
  for(const button of picker.querySelectorAll('[data-role]'))
    button.setAttribute('aria-pressed',String(button.getAttribute('data-role')===role));
  const info=picker.querySelector<HTMLElement>('.role-info')!;
  info.style.setProperty('--role',r.color);
  info.querySelector('strong')!.textContent=r.name;
  info.querySelector('b')!.parentElement!.hidden=yard;
  info.querySelector('span')!.textContent=yard?hints[role]:r.hp+' брони · '+r.speed+'% скорости · '+r.passive;
  info.querySelector('b')!.textContent='67 / '+r.power;
  info.querySelector('b + span')!.textContent=powerEffect({role});
}
