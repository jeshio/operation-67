import { tankDrawing } from './pair-guide';
import type { Role } from './roles';

// The same isometric chassis as the pair guide, with a short demonstration of each role.
const effects:Record<Role,string>={
  assault:`<g transform="translate(211 89) rotate(16)">
    <g class="shot-trace" stroke-linecap="round">
      <path stroke="#ff8d36" stroke-width="10" opacity=".45" d="M0 0H94"/>
      <path stroke="#ffdf80" stroke-width="5" d="M0 0H94"/>
      <path stroke="white" stroke-width="2" d="M0 0H95"/>
      <path stroke="#ffb361" stroke-width="2" d="M20 -10H51M62 9H80M31 5l16 9M70 -5l12 -5"/>
    </g>
    <path class="shot-flash" fill="#ffeb9d" d="M-8 -3 6 -7 0 -19 14 -5 31 -11 19 0 27 9 12 6 9 19 4 5 -9 4Z"/>
  </g>`,
  guardian:`<path fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2"
    d="M156 72Q218 98 248 69V30Q265 32 265 53V112Q237 151 156 129Z"/>
    <path fill="none" stroke="#a2edff" stroke-width="2" d="M156 72Q244 97 265 53M156 101Q243 128 265 83"/>
    <path class="shield-hit" stroke="#ffd49a" stroke-width="5" stroke-linecap="round" d="M258 83l30 -9"/>
    <path stroke="#efffff" stroke-width="2" d="M242 83l23 5M249 75l-2 18M241 92l17 -16"/>`,
  scout:`<path fill="none" stroke="#dfd2ff" stroke-width="2" opacity=".65"
    stroke-dasharray="46 8 8 4" d="M19 92H82M48 101H124M4 109H66"/>`,
  engineer:`<g class="repair-drone">
    <path fill="currentColor" opacity=".21" d="M228 54 131 79 200 99Z"/>
    <path stroke="#91ffdb" stroke-width="2" stroke-dasharray="5 4" d="M228 54 163 90"/>
    <path stroke="#a7ffe5" stroke-width="4" stroke-linecap="round" d="M197 35h24m20 0h24"/>
    <path fill="#203c53" stroke="#86dddb" stroke-width="2" d="M210 39V46L223 53 231 60 241 52 253 46V39L231 46Z"/>
    <path fill="#ddfff3" d="M228 46h7v8h-7Z"/>
    <path stroke="currentColor" stroke-width="4" d="M227 78h18M236 69v18M263 58h12M269 52v12"/>
  </g>`,
  artillery:`<path fill="#516c87" d="M190 54a14 14 0 0 1 16 -24 23 23 0 0 1 43 0 14 14 0 0 1 14 7 10 10 0 1 1 1 18Z"/>
    <path fill="#324e6a" d="M204 58a14 14 0 0 1 24 -15 18 18 0 0 1 35 1 10 10 0 1 1 3 17Z"/>
    <path class="storm-bolt" fill="none" stroke="#cdf4ff" stroke-width="3" d="M237 45l-14 29 20 -4 -7 21 13 30m-17 -50 24 9 5 12m-25 -2 -10 9"/>
    <path fill="none" stroke="currentColor" stroke-width="2" d="M214 129L233 122 215 112M279 126 261 121 274 110"/>`,
};

export function illustration(role:Role){
  const copies=role==='scout'?`<g class="scout-copy"><use href="#detail-hull" transform="translate(104 22) scale(.76)" opacity=".48"/>
      <use href="#detail-hull" transform="translate(192 44) scale(.66)" opacity=".33"/></g>`:'';
  return `<svg class="role-art" viewBox="0 0 320 160" aria-hidden="true">
    <defs><g id="detail-hull">${tankDrawing(role)}</g></defs>
    ${copies}
    <use href="#detail-hull" transform="translate(35 32) scale(1.2)"/>
    ${effects[role]}
  </svg>`;
}
