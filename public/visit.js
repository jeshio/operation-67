// Loaded before the game bundle only on the configured analytics origin.
// No game or account identifiers leave this page.
(() => {
  if (document.querySelector('script[src="/@vite/client"]')) return;
  if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl || !crypto.randomUUID) return;
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Per-page only. */ } };
  let off = read('67-metrics-off') === '1';
  let excluded = false;
  function excludeOwner() {
    excluded = true;
    const choice = document.getElementById('statistics-choice');
    if (!choice) return;
    choice.checked = false;
    choice.disabled = true;
    choice.parentElement.lastChild.textContent = ' Визиты и бои владельца не учитываются';
    choice.parentElement.nextElementSibling.hidden = true;
  }
  function settings() {
    const card = document.querySelector('.settings-card');
    if (!card || card.querySelector('#statistics-choice')) return;
    const label = document.createElement('label');
    const choice = document.createElement('input');
    choice.id = 'statistics-choice';
    choice.type = 'checkbox';
    choice.checked = !off;
    choice.onchange = () => {
      off = true;
      write('67-metrics-off', choice.checked ? '0' : '1');
      if (!choice.checked) {
        try {
          localStorage.removeItem('67-audience-v1');
          localStorage.removeItem('67-last-round');
        } catch { /* Storage may be blocked. */ }
      }
      label.lastChild.textContent = !choice.checked ? ' Статистика отключена' : ' Статистика включится при следующем открытии';
    };
    label.append(choice, ' Статистика игры');
    const details = document.createElement('small');
    details.textContent = 'Для оценки рекламы и прохождения игра учитывает источник, визиты и события боя по случайному номеру браузера до 180 дней. Без имени и привязки к профилю.';
    label.style.display = details.style.display = 'block';
    label.style.marginTop = '14px';
    card.append(label, details);
    if (excluded) excludeOwner();
  }
  document.addEventListener('sector-settings-ready', settings);
  if (off) return;
  const query = new URLSearchParams(location.search);
  const tag = key => {
    const value = query.get('utm_' + key)?.toLowerCase() || '';
    return /^[a-z0-9_.-]{1,48}$/.test(value) ? value : '';
  };
  const invited = /^\d{4}$/.test(query.get('room') || '') && query.has('match');
  const visitorSlot = '67-audience-v1';
  const validId = value => /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(value);
  const stored = read(visitorSlot);
  const visitor = validId(stored) ? stored : crypto.randomUUID();
  write(visitorSlot, visitor);
  const tags = {
    visitor, source: invited ? 'invite' : tag('source') || 'direct',
    campaign: invited ? '' : tag('campaign'), content: invited ? '' : tag('content')
  };
  function send(action, battle) {
    if (off || excluded) return;
    void fetch('/api/analytics/event', {
      method: 'POST', credentials: 'same-origin', redirect: 'error', keepalive: true, referrerPolicy: 'no-referrer',
      headers: {'Content-Type':'application/json', 'X-67-Analytics':'1'},
      body: JSON.stringify({...tags, action, battle})
    }).then(response => {
      if (response.headers.get('X-67-Analytics-Excluded') === '1') excludeOwner();
    }).catch(() => {});
  }
  send('visit');
  let current = '', battle = '', last = 0;
  const seen = new Set();
  function stop() {
    if (!current) return;
    send('stop', battle);
    current = '';
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
  window.sectorMetrics = {
    stop,
    hangar() { send('hangar'); },
    invite() { send('invite'); },
    play(round, wave) {
      if (off || excluded || document.hidden) return;
      const now = performance.now();
      if (current !== round) {
        stop();
        current = round;
        seen.clear();
        // Keep the mapping local so a resumed match does not inflate new starts.
        const previous = read('67-last-round') || '';
        const id = previous.slice(round.length + 1);
        battle = previous.startsWith(round + '/') && validId(id) ? id : crypto.randomUUID();
        write('67-last-round', round + '/' + battle);
        last = now;
        send('play', battle);
      } else if (now - last >= 15000) {
        last = now;
        send('play', battle);
      }
      if (wave === 3 && !seen.has('boss')) {
        seen.add('boss');
        send('boss', battle);
      }
    },
    clear(round, wave) {
      if (round !== current || (wave !== 1 && wave !== 3) || seen.has(wave)) return;
      seen.add(wave);
      send(wave === 1 ? 'wave' : 'victory', battle);
    }
  };
})();
