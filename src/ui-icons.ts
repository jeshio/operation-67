const paths = {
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
