import type {AccountClient} from './account-client';
import {Career,KITS} from './career';
import {icon} from './ui-icons';

export function openCareer(career:Career,client?:AccountClient,openAccount?:()=>void){
  const dialog=document.createElement('dialog');
  dialog.className='career';
  dialog.setAttribute('aria-labelledby','career-title');
  const daily=career.daily(),badges=career.badges;
  dialog.innerHTML=`
    <header><h2 id="career-title">Карьера</h2><form method="dialog"><button aria-label="Закрыть" autofocus>${icon('close')}</button></form></header>
    <div class="career-content">
      <section class="career-rank">
        <div class="career-medal">${icon('coop')}</div>
        <div><h3>Уровень ${career.level}<span>${career.xp%100} / 100 опыта</span></h3>
        <progress value="${career.xp%100}" max="100" aria-label="Опыт уровня"></progress></div>
      </section>
      ${client?.offer&&career.level>=5?`<section class="cloud-offer">
        <h3>Сохрани свой прогресс</h3>
        <p>Войди, чтобы продолжить игру на другом устройстве и сохранить свои достижения.</p>
        <div><button type="button" class="accent">Войти</button><button type="button">Не сейчас</button></div>
      </section>`:''}
      <section><h3>Задание дня<span>${daily.value===daily.goal?'Выполнено':'+'+daily.bonus+' опыта'}</span></h3>
        <div class="career-task">${daily.label}<b>${daily.value} / ${daily.goal}${daily.unit}</b></div>
        <progress value="${daily.value}" max="${daily.goal}" aria-label="Задание дня"></progress></section>
      <section><h3>Оформление танка</h3>
        <div class="kits">${KITS.map(({name,level,color},i)=>`
          <button data-kit="${i}" style="--kit:#${color.toString(16).padStart(6,'0')}" aria-pressed="${career.equipped===i}" ${career.level<level?'disabled':''}>
          <i>${icon(i?'sector':'coop')}</i>${name}<small>${career.level<level?'Ур. '+level:career.equipped===i?'Выбрано':'Выбрать'}</small></button>`).join('')}</div>
        <p>Флаг, полосы и следы видны только тебе.</p>
      </section>
      <section><h3>Награды<span>${badges.filter(b=>b.earned).length} / ${badges.length}</span></h3>
        <div class="career-badges">${badges.map(b=>`<div class="${b.earned?'earned':''}">${icon(b.earned?'trophy':'coop')}<div><b>${b.name}</b><small>${b.detail}</small></div></div>`).join('')}</div>
      </section>
      <section><h3>Как получать опыт</h3>
        <dl class="xp-rules">
          <dt>15 секунд в бою</dt><dd>+5</dd>
          <dt>Волна пройдена в отряде</dt><dd>+15</dd>
          <dt>250 очков в отряде</dt><dd>+5</dd>
        </dl>
      </section>
      <p>${client?.active?'Сохранение в профиле · '+(client.dirty?'ожидает синхронизации':'в облаке'):'Прогресс хранится в этом браузере.'}</p>
    </div>`;
  const offer=dialog.querySelector('.cloud-offer');
  if(offer){
    const [login,dismiss]=offer.querySelectorAll('button');
    login.onclick=()=>{dialog.close();openAccount?.();};
    dismiss.onclick=()=>{client?.dismiss();offer.remove();dialog.querySelector('button')?.focus();};
  }
  const kits=dialog.querySelectorAll<HTMLButtonElement>('[data-kit]');
  kits.forEach((button,index)=>button.onclick=()=>{
    if(!career.equip(index))return;
    kits.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(index===i));
      if(!b.disabled)b.querySelector('small')!.textContent=i===index?'Выбрано':'Выбрать';
    });
  });
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
}
