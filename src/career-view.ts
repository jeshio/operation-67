import {Career,KITS} from './career';
import {icon} from './ui-icons';

export function openCareer(career:Career){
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
      <p>Каждые 15 секунд в бою дают 5 опыта. В отряде получаешь ещё 15 за пройденную волну и 5 за каждые 250 очков. Прогресс хранится в этом браузере.</p>
    </div>`;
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
