import { promotions, type Pilot, type Role } from './roles';

export const bossPortrait=(role:Role)=>
  `<img class="boss-portrait" alt="" src="/icons/boss-${promotions[role].boss}.webp" width="192" height="192">`;

export const rolePaths:Record<Pilot,string>={
  recruit:'M4 9h16v10H4zM9 9V6h6v3M12 6V2M5 13h14M8 16h.1M16 16h.1',
  assault:'M3 12 12 4l9 8M3 20l9-8 9 8',
  guardian:'M12 2 3 6v5c0 5 5 9 9 11 4-2 9-6 9-11V6Z M12 7v9',
  engineer:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  artillery:'M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 1 16 0 8 8 0 1 1-16 0',
  scout:'m3 20 9-17 9 17-9-5Z',
};
export function roleIcon(role:Pilot){
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="${rolePaths[role]}"/></svg>`;
}

const paths = {
  forward:'<path d="M9 5l7 7-7 7"/>',
  chart:'<path d="M4 20V12h3v8zM11 20V4h3v16zM18 20V9h3v11z"/>',
  branch:'<path d="M12 21v-7l-7-5V3m7 11 7-5V3M2 6l3-3 3 3m8 0 3-3 3 3"/>',
  link:'<path d="M4 13a4 4 0 0 0 6 6l4-4a4 4 0 0 0 0-6m6 2a4 4 0 0 0-6-6l-4 4a4 4 0 0 0 0 6"/>',
  palette:'<path d="M8 20a10 10 0 1 1 13-10c0 4-2 5-6 5-2 0-2 1-1 3 1 3-3 4-6 2M7 10v.5M11 6.5V7M16 8v.5M7 15v.5"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><path d="M11 11h1v6m-1 0h2M12 7v.35"/>',
  frost:'<path d="M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-1-1-4M21 13l-4 1 1 4M3 13l4 1-1 4M21 11l-4-1 1-4"/>',
  support:'<path d="M12 21 3.8 13a5.9 5.9 0 0 1 8.2-8.5A5.9 5.9 0 0 1 20.2 13Z M9 11h6m-3-3v6"/>',
  compare:'<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
  speed:'<path d="M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6"/><circle cx="12" cy="14" r="1.5"/>',
  cooldown:'<circle cx="12" cy="13.5" r="8"/><path d="M10 2h4m-2 0v3m0 8.5 3-4M18 7l2-2"/>',
  shield:'<path d="M12 2 21 5v6q0 7-9 11Q3 18 3 11V5Z"/>',
  flame:'<path d="M12 22c-5 0-8-3-8-7 0-3 2-6 4-8l1 5q6-5 4-10c5 3 7 8 7 12q0 8-8 8Z"/>',
  bolt:'<path d="M13 2 4 14h7l-1 8 10-13h-8Z"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  camera:'<path d="M3 6.5h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-11a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
  expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  shrink:'<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  assault:'<path d="M7 14 12 6Q15 2 22 2Q22 9 18 12L10 17ZM8 12H3l4-5h5m0 9v5l5-4v-5M3 21l4-4M2 17l2-2m3 7 2-2"/><circle cx="16" cy="8" r="1.6"/>',
  guardian:'<path d="m12 2 9 4v5q0 7-9 11Q3 18 3 11V6Z"/><path d="M12 6v11q5-3 5-7V8Z" fill="currentColor" stroke="none"/>',
  engineer:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/><path d="M12 9v6M9 12h6"/>',
  swap:'<path d="M3 8h17l-4-4m5 12H4l4 4"/>',
  shift:'<path d="M3 8h9m-6 4h15l-5-5m5 5-5 5M3 16h7"/>',
  breaker:'<path d="M4 13 15 2h5v5L9 18zM4 17l-2 2m5 1-2 2M1 14l2-2"/>',
  scout:'<path stroke-dasharray="3 3" d="M8 3H4Q2 3 2 5v10q0 2 2 2h2M9 3h6v3"/><path d="m14 7 8 4v7l-8 4-7-4v-7Zm-7 4 7 4 8-4m-8 4v7"/>',
  artillery:'<path d="M6 15a4.5 4.5 0 0 1-.2-9A7 7 0 0 1 19 8a3.6 3.6 0 0 1 0 7"/><path d="m13 8-5 7h4l-2 7 7-9h-5Z" fill="currentColor" stroke-width="1.4"/>',
  drone:'<path d="M7 9h10v7H7ZM3 6h5m8 0h5M5 6v6h2m12-6v6h-2M9 19h6M12 16v3"/>',
  gift:'<path d="M2 9h20v4H2zM4 13v8h16v-8M12 9v12M12 9C-2 9 8-5 12 9Zm0 0C26 9 16-5 12 9Z"/>',
  eclipse:'<circle cx="12" cy="12" r="7"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M8 8a6 6 0 0 0 8 8"/>',
  settings: '<path d="M9.6 3.8 10.1 2h3.8l.5 1.8 2.2 1.3 1.9-.5 2 3.3-1.4 1.5v5.2l1.4 1.5-2 3.3-1.9-.5-2.2 1.3-.5 1.8h-3.8l-.5-1.8-2.2-1.3-1.9.5-2-3.3 1.4-1.5V9.4L3.5 7.9l2-3.3 1.9.5z"/><circle cx="12" cy="12" r="3.5"/>',
  profile: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z"/>',
  trophy: '<path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v2a5 5 0 0 0 4 5m10-7h4v2a5 5 0 0 1-4 5m-5 3v5m-5 1h10"/>',
  play: '<path d="M6 4v16l14-8Z" fill="currentColor"/>',
  create: '<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="10"/>',
  code: '<path d="M9 3 6 21M18 3l-3 18M3 9h18M2 15h18"/>',
  resume: '<path d="m8 4-5 5 5 5M3 9h11a6 6 0 1 1 0 12h-2"/>',
  coop: '<path d="M12 2 3 6v5q1 7 9 11 8-4 9-11V6Z"/><path d="m8 10 4-2 4 2m-8 4 4-2 4 2"/>',
  intercept: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm9 5-9 5-9-5m9 5v10M7.5 4.5l9 5"/>',
  sector: '<path d="M5 22V3m0 1q4-3 8-1t7 0v10q-3 2-7 0t-8 1"/>',
  race: '<path d="M5 4h14l2 5v8H3V9Zm-2 6h18M9 4l-1 6m7-6 1 6M6 14h2m8 0h2M7 17l-3 5m13-5 3 5M6 20h12"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
};
export const icon = (id: keyof typeof paths) =>
  `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[id]}</svg>`;
