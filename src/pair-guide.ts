import { PAIRS, PRECISION } from './pairings';
import { pairLabel, pairRule, pairView } from './pair-view';
import { ROLES, type Role } from './roles';
import { jobs } from './skills';
import { icon, rolePaths } from './ui-icons';

const emblems:Record<typeof PAIRS[number][2],Parameters<typeof icon>[0]>={
  'Ремонтный рубеж':'support','Электрополе':'bolt','Щит копии':'shield','Грозовые дроны':'drone',
  'Ремонтная копия':'engineer','Цепная молния':'artillery','Пробитие':'assault',
  'Ускорение':'speed','Точное уничтожение':'flame','Раскол льда':'frost',
};

// A small vector version of the hangar turntable, with the role insignia on top.
function tank(role:Role){
  const r=ROLES[role];
  return `<div class="pair-tank" style="--tone:${r.color}">
    <svg class="pair-model" viewBox="0 0 156 104" aria-hidden="true">${tankDrawing(role)}</svg>
    <b>${r.name}</b><span>${jobs[role][0]}</span>
  </div>`;
}

export function tankDrawing(role:Role){
  return `
      <ellipse cx="76" cy="78" rx="73" ry="22" fill="currentColor" opacity=".12"/>
      <ellipse cx="76" cy="78" rx="72" ry="21" fill="none" stroke="currentColor" opacity=".7"/>
      <ellipse cx="76" cy="78" rx="65" ry="18" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 8" opacity=".6"/>
      <ellipse cx="77" cy="76" rx="57" ry="15" fill="#041627" opacity=".85"/>
      <path fill="#061221" d="M19 51 82 35 133 52V71L85 91 19 70Z"/>
      <path fill="#2a4c62" d="M20 49 85 68V89L20 69Z"/>
      <g fill="#092033" stroke="#64869c" stroke-width="2" transform="matrix(1 .31 0 1 30 62)">
        <circle r="6"/><circle cx="15" r="6"/><circle cx="30" r="6"/><circle cx="45" r="6"/>
      </g>
      <path fill="currentColor" d="M12 43 65 27 139 44V57L84 78 12 56Z"/>
      <path fill="#06172b" opacity=".43" d="M12 43 84 65V78L12 56Z"/>
      <path fill="#041425" opacity=".22" d="M84 65 139 44V57L84 78Z"/>
      <path fill="#fff" opacity=".26" d="M12 43 65 27 139 44 84 65Z"/>
      <path stroke="#dafaff" stroke-width="2" fill="none" d="M14 44 84 65 137 45"/>
      <path fill="#ffe49e" d="M90 66 101 62V68L90 72ZM123 53 133 49V55L123 59Z"/>
      <path stroke="#102c41" stroke-width="4" d="M27 50 44 55M27 55 44 60"/>
      <path stroke="#42647b" stroke-width="3" d="M39 32V6"/>
      <path stroke="#ffcf70" stroke-width="5" d="M39 11V5"/>
      <path fill="#123247" d="M34 35 84 47 110 35V45L84 56 34 43Z"/>
      <path fill="currentColor" d="M34 27 63 16 111 26V41L83 53 34 39Z"/>
      <path fill="#0a1b30" opacity=".35" d="M34 27 83 39V53L34 39Z"/>
      <path fill="#fff" opacity=".42" d="M34 27 63 16 111 26 83 39Z"/>
      <path fill="#102a40" d="M93 34 106 29 144 39V48L132 53 93 43Z"/>
      <path fill="#61869b" d="M93 34 106 29 144 39 132 44Z"/>
      <path fill="#ffca66" d="M128 34 147 39V50L135 55 116 50V39Z"/>
      <path fill="#ffe7a5" d="M128 34 147 39 135 44 116 39Z"/>
      <path fill="#192e43" d="M138 45 145 42V48L138 51Z"/>
      <path fill="#0a2337" stroke="currentColor" stroke-width="2" d="m71 5 17 9v16L71 39 54 30V14Z"/>
      <path transform="translate(60 11) scale(.92)" fill="none" stroke="currentColor" stroke-width="2.6"
        stroke-linecap="round" stroke-linejoin="round" d="${rolePaths[role]}"/>
    `;
}

export const pairInstructions=(index:number)=>index===PRECISION?
  'Разведчик отмечает цель. Штурмовик попадает по ней из «Разрушителя брони».':pairRule;

export function pairPreview(index:number,current?:Role){
  const {left,right,color,name,effect}=pairView(index,current);
  return `<div class="pair-scene" style="--left:${ROLES[left].color};--right:${ROLES[right].color};--spark:${color}">
    <div class="pair-stage">${tank(left)}
      <div class="pair-link" aria-hidden="true">${icon(emblems[name])}</div>${tank(right)}
    </div>
    <h3>${name}</h3><div class="pair-effect">${effect}</div>
  </div>`;
}

export function buildPairGuide(panel:HTMLElement,current?:Role){
  const all=PAIRS.map((_,i)=>i);
  const mine=current?all.filter(i=>PAIRS[i][0]===current||PAIRS[i][1]===current):[];
  let selected=mine[0]??all[0];
  panel.innerHTML=`<div class="pair-info">
    <div class="pair-preview" aria-live="polite" aria-atomic="true"></div>
    <div class="pair-rule">${pairRule}</div></div>
    ${current?`<div class="pair-filters" role="group" aria-label="Показать комбинации">
      <button data-filter="mine" aria-pressed="true">Мои пары <small>${mine.length}</small></button>
      <button data-filter="all" aria-pressed="false">Все пары <small>${all.length}</small></button>
    </div>`:''}
    <div class="pair-list" role="group" aria-label="Пары ролей"></div>`;
  const art=panel.querySelector<HTMLElement>('.pair-preview')!;
  const list=panel.querySelector<HTMLElement>('.pair-list')!;
  const filters=panel.querySelectorAll<HTMLButtonElement>('[data-filter]');
  function select(index:number){
    selected=index;
    art.innerHTML=pairPreview(index,current);
    panel.querySelector('.pair-rule')!.textContent=pairInstructions(index);
    for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.pair===String(index)));
  }
  function show(onlyMine:boolean){
    const indices=onlyMine?mine:all;
    filters.forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.filter==='mine')===onlyMine)));
    list.scrollTop=0;
    list.innerHTML=indices.map(i=>`<button data-pair="${i}">${pairLabel(i,current)}</button>`).join('');
    for(const button of list.querySelectorAll('button')){
      button.onclick=()=>{
        select(Number(button.dataset.pair));
        panel.closest('dialog')!.scrollTop=0;
      };
    }
    select(indices.includes(selected)?selected:indices[0]);
  }
  filters.forEach(b=>b.onclick=()=>show(b.dataset.filter==='mine'));
  show(!!current);
}
