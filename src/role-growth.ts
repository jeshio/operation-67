import { droneCount } from './drones';
import { milestones, paired, ultimates, upgrades } from './evolutions';
import { animateDemo } from './role-demo';
import { growthScene } from './role-growth-scenes';
import { TALENTS, type Role } from './roles';
import { jobs, mastery } from './skills';
import { icon, roleIcon } from './ui-icons';
import './role-growth.css';

const [early,middle,late]=milestones;
const waves=[10,early,20,middle,late,60] as const;
export type GrowthWave=typeof waves[number];
const heading:Record<GrowthWave,string>={
  10:'Специализация',15:'Улучшение навыка',20:'Усиление «67»',
  30:'Улучшение навыка',50:'Легендарный навык',60:'Обе специализации',
};

function talents(role:Role){
  const list=(filter:Role|null)=>Object.values(TALENTS).filter(t=>t.role===filter)
    .map(t=>`<div><dt>${t.name}</dt><dd>${t.effect}</dd></div>`).join('');
  return `<details class="fine-print growth-talents">
    <summary>${icon('gift')}Таланты и мастерство <small>Каждые 5 волн</small></summary>
    <p>После каждой пятой волны выбери одну карточку. Обычно выпадут два таланта роли и один общий. На развилках получишь талант вместе с выбранным улучшением.</p>
    <div class="talent-sets">
      <section><h4>${roleIcon(role)}Таланты роли</h4><dl>${list(role)}</dl></section>
      <section><h4>${icon('coop')}Общие таланты</h4><dl>${list(null)}</dl></section>
    </div>
    <h4>${icon('trophy')}Мастерство</h4>
    <p>Если талант уже изучен, бонус зависит от позиции карточки.</p>
    <ol>${mastery.map(text=>`<li>${text}</li>`).join('')}</ol>
  </details>`;
}

function bonuses(role:Role,wave:GrowthWave){
  const notes:string[]=[];
  if(wave===15||wave===30)notes.push('Оба варианта доступны при любой специализации.');
  if(wave===20)notes.push('Активация «67» сразу восстанавливает навык.');
  if(wave===50)notes.push('Радиус навыка +20%, максимум 10 м.');
  if(role==='engineer'){
    const count=droneCount(wave+1,false);
    if(count>droneCount(wave,false))notes.push(`Теперь в рое ${count} дрона.`);
    if(wave===30)notes.push('Дроны перехватывают снаряды.');
  }
  return notes.length?`<p class="growth-bonus">${icon('bolt')}<span>${notes.join(' ')}</span></p>`:'';
}

function preview(role:Role,wave:GrowthWave){
  const [skill,,left,a,right,b]=jobs[role];
  const specs=[[left,a],[right,b]] as const;
  const options=wave===10||wave===60?specs:wave===20?ultimates[role]:upgrades[role][wave];
  const rule=paired(wave)?'На выбор':wave===20?'По ветке':'Вместе';
  return `<div class="growth-heading">
    <h3>${heading[wave]}</h3>
    <span>После ${wave}-й волны <b>${rule}</b></span>
  </div>
  <div class="growth-pair">
    ${options.map(([name,text],i)=>{
      const [power,effect]=ultimates[role][i];
      const link=wave===10?`<div class="growth-power"><i>67</i><span>${power}</span><small>после 20-й</small></div>`:
        wave===60?`<div class="growth-power"><i>67</i><span>${power}</span></div><p>${effect}</p>`:'';
      const source=wave===20?'Ветка «'+specs[i][0]+'»':wave===10||wave===60?'':skill;
      return `<article>
        <canvas aria-hidden="true" width="800" height="248"></canvas>
        <div class="growth-copy"><h4><span>${name}</span>${source?`<small>${source}</small>`:''}</h4><p>${text}</p>${link}</div>
      </article>`;
    }).join('')}
  </div>${bonuses(role,wave)}`;
}

export function showGrowth(panel:HTMLElement,role:Role,initial:GrowthWave,changed:(wave:GrowthWave)=>void){
  panel.innerHTML=`<div class="role-growth">
    <div class="growth-track" role="group" aria-label="Развитие после волны">
      ${waves.map(w=>`<button data-wave="${w}" aria-label="После ${w}-й волны. ${heading[w]}"><span>${w}</span></button>`).join('')}
    </div>
    <div class="growth-stage" aria-live="polite" aria-atomic="true"></div>
    ${talents(role)}
  </div>`;
  const stage=panel.querySelector<HTMLElement>('.growth-stage')!;
  const track=panel.querySelectorAll<HTMLButtonElement>('[data-wave]');
  let stop:undefined|(()=>void);
  function open(wave:GrowthWave){
    stop?.();
    changed(wave);
    track.forEach((b,i)=>b.setAttribute('aria-pressed',String(waves[i]===wave)));
    stage.innerHTML=preview(role,wave);
    const canvases=stage.querySelectorAll('canvas');
    const left=growthScene(canvases[0],role,wave,0);
    const right=growthScene(canvases[1],role,wave,1);
    stop=animateDemo(stage,t=>{left(t);right(t)});
  }
  track.forEach((button,i)=>{
    button.onclick=()=>{
      button.focus({preventScroll:true});
      open(waves[i]);
    };
    button.onkeydown=e=>{
      const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
      if(!d)return;
      e.preventDefault();
      const next=track[(i+d+waves.length)%waves.length];
      next.click();
    };
  });
  open(initial);
  return ()=>stop?.();
}
