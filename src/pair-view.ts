import { COMBO_RANGE, COMBO_WINDOW } from './combo';
import { PAIRS } from './pairings';
import { ROLES, type Role } from './roles';
import { roleIcon } from './ui-icons';

// Only the display order changes. Pair indices and effect ownership stay fixed.
export function pairView(index:number,first?:Role){
  const [a,b,name,effect,tint]=PAIRS[index];
  const [left,right]=first===b?[b,a]:[a,b];
  return {left,right,name,effect,color:'#'+tint.toString(16).padStart(6,'0')};
}

export const pairRule=`Подойдите друг к другу ближе чем на ${COMBO_RANGE} м и примените оба навыка за ${COMBO_WINDOW} с.`;

// Both views render only local role and pair definitions, never player names.
export function pairLabel(index:number,first?:Role){
  const {left,right,name}=pairView(index,first);
  return `<span class="pair-marks" aria-hidden="true" style="--left:${ROLES[left].color};--right:${ROLES[right].color}">
    ${roleIcon(left)}+${roleIcon(right)}
  </span><span class="pair-copy"><b>${name}</b>${ROLES[left].name} + ${ROLES[right].name}</span>`;
}
