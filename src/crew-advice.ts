import { cohesionText } from './cohesion';
import { PAIRS,pairIndex } from './pairings';
import { pairLabel, pairRule } from './pair-view';
import { comboCharge,comboPercent } from './combo';
import { available,isRole,specialists,PILOTS,type Role,type Pilot } from './roles';
import type { Participant } from './protocol';

export const advicePanel='<aside class="crew-advice" hidden aria-live="polite"><strong></strong><p></p><details hidden><summary></summary><div class="crew-pairs"></div></details></aside>';

const suggestions:Record<Role,string>={
  guardian:'прикроет стеной',engineer:'починит отряд',scout:'отметит цели',
  artillery:'накроет группу грозой',assault:'ускорит бой с боссом',
};
export function crewAdvice(players:readonly Participant[],self:number,unlocked=specialists){
  const active=players.filter(p=>p.present&&p.connected&&p.foreground);
  const mine=active.find(p=>p.id===self)?.role??'assault';
  const roles=active.map(p=>p.role??'assault');
  const unique=new Set(roles.filter(isRole));
  const missing=(Object.keys(suggestions) as Role[]).filter(role=>!unique.has(role));
  const others=active.filter(p=>p.id!==self).map(p=>p.role??'assault');
  const size=unique.size;
  const duplicate=others.includes(mine);
  const recommended=duplicate?missing.filter(r=>available(r,unlocked)).slice(0,2):[];
  const tip=mine==='recruit'?(unlocked.length<specialists.length?'Цифры на танках показывают волну босса.':'На Рядовом можно пройти все 67 волн.'):recommended.length?recommended.map(r=>PILOTS[r].name+' '+suggestions[r]).join(' · '):
    size===4?'Четыре разные роли. Доступно полное комбо':
    roles.length===4?'Твоя роль дополняет отряд':size<=1?'Пригласи напарника другой роли для комбо':
    'Для комбо применяйте навыки по очереди';
  const combos=size<2?'':`Комбо ×${size} · +${comboPercent(size)}% к урону навыков и ремонту станции · до +${comboCharge(size)} заряда`;
  return {roles,unique,missing,recommended,tip,combos};
}

export function paintAdvice(picker:HTMLElement,players:readonly Participant[],self:number,enabled:boolean,unlocked=specialists){
  const panel=picker.querySelector<HTMLElement>('.crew-advice')!;
  const key=enabled?self+'|'+unlocked.join(',')+'|'+players.filter(p=>p.present&&p.connected&&p.foreground).map(p=>p.id+':'+p.role).join(','):'off';
  if(panel.dataset.key===key)return;
  panel.dataset.key=key;panel.hidden=!enabled;
  const info=crewAdvice(players,self,unlocked);
  for(const b of picker.querySelectorAll<HTMLElement>('[data-role]')){
    const role=b.dataset.role as Pilot;
    const count=enabled?info.roles.filter(r=>r===role).length:0;
    b.classList.toggle('suggested',enabled&&isRole(role)&&info.recommended.includes(role));
    b.classList.toggle('vacant',enabled&&isRole(role)&&info.missing.includes(role));
    if(count)b.dataset.taken=String(count);else delete b.dataset.taken;
    b.setAttribute('aria-label',b.hasAttribute('disabled')?b.title:PILOTS[role].name+(enabled?(count?' · выбрали '+count:' · свободно'):''));
  }
  if(!enabled)return;
  const title=panel.querySelector('strong')!;
  title.textContent=info.unique.size?'Слаженность · '+info.unique.size+' из 4 ролей':
    unlocked.length<specialists.length?'Побеждай боссов, чтобы открыть роли':'Все роли открыты';
  panel.querySelector('p')!.textContent=(info.unique.size>1?cohesionText(info.unique.size)+' · ':'')+info.tip;
  const details=panel.querySelector('details')!;
  details.hidden=!info.combos;
  details.querySelector('summary')!.textContent=info.combos;
  const pairs:string[]=[];
  const list=[...info.unique];
  for(const [i,a] of list.entries())for(const b of list.slice(i+1)){
    const index=pairIndex(a,b);
    if(index>=0)pairs.push(`<div>${pairLabel(index,a)}<span class="crew-effect">${PAIRS[index][3]}</span></div>`);
  }
  details.querySelector('.crew-pairs')!.innerHTML=pairs.join('')+pairRule+(info.unique.has('scout')&&info.unique.has('assault')?' Для «Точного уничтожения» нужен выстрел «Разрушителя брони» по активной метке.':'');
}
