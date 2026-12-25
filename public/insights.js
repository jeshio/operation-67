'use strict';
const $ = id => document.getElementById(id);
const number = n => n.toLocaleString('ru-RU', {maximumFractionDigits: 1});
const percent = (n, base) => base ? number(n * 100 / base) + '%' : '—';
const rubles = n => (n / 100).toLocaleString('ru-RU', {maximumFractionDigits: 2}) + ' ₽';
const sourceName = s => s === 'invite' ? 'Приглашения' : s === 'direct' ? 'Без метки' : s;
const day = (iso, offset) => new Date(Date.parse(iso) + offset * 86400000).toISOString().slice(0, 10);
const short = iso => iso.slice(5).split('-').reverse().join('.');
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
function metrics(id, entries) {
  $(id).replaceChildren(...entries.map(([label, value]) => {
    const box = node('div', undefined, 'metric');
    box.append(node('small', label), node('b', value));
    return box;
  }));
}
function progress(label, value, total, ratio = false) {
  const step = node('div', undefined, 'step'), line = node('div', label, 'line');
  line.append(node('b', ratio ? number(value) + ' из ' + number(total) : number(value)),
    node('span', percent(value, total)));
  const bar = node('div', undefined, 'bar'), fill = node('div');
  fill.style.width = (total ? 100 * value / total : 0) + '%';
  bar.append(fill);
  step.append(line, bar);
  return step;
}
let data, today, level = 3, request = 0, livePending = false, tab = 'home';
function pressed(root, target) {
  for (const b of root.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === target));
}
function openTab(id) {
  tab = id;
  for (const b of document.querySelectorAll('[data-tab]')) {
    $(b.dataset.tab).hidden = b.dataset.tab !== id;
    b.setAttribute('aria-pressed', String(b.dataset.tab === id));
  }
  if (id === 'home' && data) chart();
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => openTab(b.dataset.tab);
function chart() {
  if (!data || tab !== 'home') return;
  const {daily, from, to} = data, plot = $('plot'), days = [];
  const lookup = new Map(daily.map(row => [row.day, row]));
  for (let d = from; d <= to; d = day(d, 1)) {
    days.push(lookup.get(d) || {day: d, visitors: 0, players: 0, fresh: 0, starts: 0});
  }
  if (!daily.length) {
    plot.replaceChildren(node('p', 'За эти дни ещё нет посещений.'));
    $('point').textContent = '';
    return;
  }
  const width = Math.max(260, plot.clientWidth), top = 14, height = 172, left = 48, right = width - 24;
  const peak = Math.ceil(Math.max(1, ...days.map(d => d.visitors)) / 4) * 4;
  const x = i => left + (right - left) * (days.length === 1 ? 0.5 : i / (days.length - 1));
  const y = n => top + height * (1 - n / peak);
  function svg(tag, attrs) {
    const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    return item;
  }
  const root = svg('svg', {viewBox: '0 0 ' + width + ' 220', tabindex: 0, role: 'img',
    'aria-label': 'Посещаемость по дням. Выбирай дату стрелками вправо и влево.'});
  function label(text, x, y, anchor) {
    const item = svg('text', {x, y, fill: '#a1b1c4', 'font-size': 12, 'text-anchor': anchor});
    item.textContent = text;
    root.append(item);
  }
  for (let i = 0; i <= 4; i++) {
    const n = peak * i / 4;
    root.append(svg('line', {x1: left, x2: right, y1: y(n), y2: y(n), stroke: '#2a384a'}));
    label(number(n), left - 8, y(n) + 4, 'end');
  }
  const ticks = Math.min(days.length, Math.floor((right - left) / 58) + 1);
  for (let i = 0; i < ticks; i++) {
    const k = Math.round(i * (days.length - 1) / Math.max(1, ticks - 1));
    label(short(days[k].day), x(k), 210, 'middle');
  }
  const cursor = svg('line', {y1: top, y2: y(0), stroke: '#90a3bb', 'stroke-dasharray': '4 4'});
  root.append(cursor);
  const curves = [['visitors', '#84acff'], ['players', '#74edc1']];
  const markers = curves.map(([key, color]) => {
    const points = days.map((d, i) => x(i) + ',' + y(d[key])).join(' ');
    root.append(svg('polygon', {points: x(0) + ',' + y(0) + ' ' + points + ' ' + x(days.length - 1) + ',' + y(0), fill: color, opacity: .07}),
      svg('polyline', {points, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round'}));
    const dot = svg('circle', {r: 4.5, fill: color, stroke: '#141d29', 'stroke-width': 2});
    root.append(dot);
    return dot;
  });
  let index;
  function focus(i) {
    index = Math.max(0, Math.min(days.length - 1, i));
    const d = days[index];
    cursor.setAttribute('x1', x(index));
    cursor.setAttribute('x2', x(index));
    markers.forEach((marker, j) => {
      marker.setAttribute('cx', x(index));
      marker.setAttribute('cy', y(d[curves[j][0]]));
    });
    $('point').textContent = [short(d.day), 'Посетителей ' + d.visitors, 'Новых ' + d.fresh,
      'Игроков ' + d.players, 'Стартов ' + d.starts].join('  ·  ');
  }
  root.onpointerdown = root.onpointermove = e => {
    const rect = root.getBoundingClientRect();
    focus(Math.round(((e.clientX - rect.left) * width / rect.width - left) * (days.length - 1) / (right - left)));
  };
  root.onkeydown = e => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      focus(index + (e.key === 'ArrowRight' ? 1 : -1));
    }
  };
  plot.replaceChildren(root);
  focus(days.length - 1);
}
window.addEventListener('resize', chart);
function overview(r) {
  metrics('stats', [['Посетители', number(r.visitors)], ['Новые посетители', number(r.fresh)],
    ['Играли', number(r.players)], ['Из новых в бой', percent(r.converted, r.fresh)]]);
  const duration = count => {
    if (!count) return '—';
    const seconds = Math.round(r.seconds / count);
    return Math.floor(seconds / 60) + ' мин ' + seconds % 60 + ' с';
  };
  metrics('engagement', [['Начато боёв', number(r.starts)], ['Боёв на игрока', r.players ? number(r.starts / r.players) : '—'],
    ['Среднее время боя', duration(r.starts)], ['Время на игрока', duration(r.players)],
    ['Расходы', r.kopecks ? rubles(r.kopecks) : '—'], ['За нового игрока', r.kopecks && r.converted ? rubles(r.kopecks / r.converted) : '—'],
    ['Новых в бою', number(r.converted)],
    ['Копировали приглашение', number(r.inviters)]]);
  $('funnel').replaceChildren(...[['Открыли игру', r.fresh], ['Загрузили ангар', r.hangar],
    ['Начали бой', r.converted], ['Прошли волну 1', r.wave], ['Встретили Пилу', r.boss],
    ['Победили Пилу', r.victory]].map(([label, n]) => progress(label, n, r.fresh)));
  $('returns').replaceChildren(...[1, 7, 30].map(d => progress('День ' + d, r['d' + d], r['n' + d], true)));
  $('returns').append(progress('Начали второй бой', r.replay, r.fresh));
  chart();
}
function table(id, headers, rows) {
  if (!rows.length) {
    $(id).replaceChildren(node('p', 'За выбранный период данных нет.'));
    return;
  }
  const table = node('table'), tr = table.createTHead().insertRow();
  for (const h of headers) tr.append(node('th', h));
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const item of row) line.insertCell().append(item);
  }
  $(id).replaceChildren(table);
}
function editButton(text, row) {
  const button = node('button', text);
  button.onclick = () => editor(true, row);
  return button;
}
function breakdown() {
  if (!data) return;
  const {rows, costs} = data;
  const labels = ['Источник', ...(level ? [] : ['Кампания', 'Публикация'])];
  table('table', [...labels, 'Зашли', 'Новые', 'Из новых в бой', 'День 1', 'День 7', 'День 30', 'Расход', 'За игрока', ''],
    rows.slice(0, 1001).filter(r => r.level === level).map(r => {
      const started = node('span', number(r.converted), 'mint');
      started.append(node('small', percent(r.converted, r.fresh)));
      const ret = [1, 7, 30].map(d => {
        const count = node('span', number(r['d' + d]));
        count.append(node('small', percent(r['d' + d], r['n' + d])));
        return r['n' + d] ? count : '—';
      });
      return [sourceName(r.source), ...(level ? [] : [r.campaign || '—', r.content || '—']),
        number(r.visitors), number(r.fresh), started, ...ret,
        r.kopecks ? rubles(r.kopecks) : '—', r.kopecks && r.converted ? rubles(r.kopecks / r.converted) : '—',
        level ? '' : editButton('Расход', r)];
    }));
  $('limit').textContent = rows.length > 1001 ? 'Показаны первые 1000 групп. Уточни фильтр.' : '';
  table('costs', ['Источник', 'Дата', 'Кампания', 'Публикация', 'Сумма', ''],
    costs.slice(0, 500).map(r => [sourceName(r.source), r.day, r.campaign || '—', r.content || '—', rubles(r.kopecks), editButton('Изменить', r)]));
  if (costs.length > 500) $('costs').append(node('p', 'Показаны последние 500 расходов.'));
}
for (const b of $('levels').children) b.onclick = () => {
  level = Number(b.dataset.level);
  pressed($('levels'), b);
  breakdown();
};
async function api(path, body) {
  const response = await fetch('/api/analytics/' + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: {'X-67-Analytics': '1', 'Content-Type': 'application/json'},
    body: body && JSON.stringify(body)
  });
  if (response.status === 403) {
    location.reload();
    throw Error('Доступ закрыт.');
  }
  if (!response.ok) throw Error(response.status === 429 ? 'Слишком много запросов. Подожди минуту.' : 'Не удалось получить данные. Проверь параметры и повтори.');
  if (response.status !== 204) return response.json();
}
async function report() {
  const id = ++request, from = $('from').value, to = $('to').value, source = $('source').value;
  $('report').hidden = true;
  $('error').textContent = '';
  if (!from || !to || from > to || to > today || day(from, 89) < to) {
    $('error').textContent = 'Выбери до 90 дней включительно, без будущих дат.';
    return;
  }
  try {
    const result = await api('report?' + new URLSearchParams({from, to, source}));
    if (id !== request) return;
    data = {...result, from, to};
    if (!source) {
      $('source').replaceChildren(new Option('Все источники', ''),
        ...result.rows.filter(r => r.level === 3).map(r => new Option(sourceName(r.source), r.source)));
    }
    $('report').hidden = false;
    overview(data.rows[0]);
    breakdown();
  } catch (err) {
    if (id === request) $('error').textContent = err.message;
  }
}
function range(b) {
  pressed($('ranges'), b);
  $('from').value = day(today, 1 - Number(b.dataset.days));
  $('to').value = today;
  return report();
}
async function refresh(full) {
  if (livePending) return;
  livePending = true;
  try {
    const live = await api('live');
    today = live.today;
    for (const id of ['from', 'to', 'date']) $(id).max = today;
    metrics('live', [['В бою сейчас', live.online], ['Играли сегодня', live.dau],
      ['За 7 дней', live.wau], ['За 30 дней', live.mau]].map(([name, n]) => [name, number(n)]));
    $('clock').textContent = 'Онлайн по всем источникам · ' + new Date().toLocaleTimeString('ru-RU', {timeZone:'Europe/Moscow'}) + ' МСК';
    if (!$('to').value) await range($('ranges').children[1]);
    else if (full) await report();
  } catch {
    $('clock').textContent = 'Онлайн недоступен. Обнови данные.';
    $('live').replaceChildren();
  } finally { livePending = false; }
}
$('refresh').onclick = () => refresh(true);
for (const b of $('ranges').children) b.onclick = () => today && range(b);
for (const id of ['from', 'to']) $(id).onchange = () => { pressed($('ranges')); void report(); };
$('source').onchange = report;
const tags = () => ({
  source: $('channel').value.toLowerCase(), campaign: $('campaign').value.toLowerCase(), content: $('content').value.toLowerCase()
});
function preview() {
  const url = new URL('/', location.origin);
  for (const [key, value] of Object.entries(tags())) if (value) url.searchParams.set('utm_' + key, value);
  $('url').value = url.href;
  $('notice').textContent = '';
}
function editor(cost, row = {}) {
  $('edit').reset();
  $('title').textContent = cost ? 'Расход на рекламу' : 'Ссылка на игру';
  $('result').hidden = cost;
  $('money').hidden = !cost;
  $('date').required = $('amount').required = cost;
  $('date').value = row.day || $('to').value;
  $('amount').value = row.day ? row.kopecks / 100 : '';
  const source = $('source').value;
  $('channel').value = row.source || (!cost && ['direct','invite'].includes(source) ? '' : source);
  $('campaign').value = row.campaign || '';
  $('content').value = row.content || '';
  for (const id of ['channel', 'campaign', 'content', 'date']) $(id).readOnly = !!row.day;
  $('submit').textContent = cost ? 'Сохранить' : 'Скопировать ссылку';
  preview();
  $('editor').showModal();
}
$('link').onclick = () => editor(false);
$('add').onclick = () => editor(true);
$('close').onclick = () => $('editor').close();
$('edit').oninput = preview;
$('edit').onsubmit = async e => {
  e.preventDefault();
  const t = tags();
  if (!t.source || Object.values(t).some(v => !/^[a-z0-9_.-]{0,48}$/.test(v))) {
    $('notice').textContent = 'Проверь метки и длину каждого поля.';
    return;
  }
  if ($('money').hidden) {
    if (['invite','direct'].includes(t.source)) {
      $('notice').textContent = 'Метки invite и direct зарезервированы. Выбери другой источник.';
      return;
    }
    try { await navigator.clipboard.writeText($('url').value); $('notice').textContent = 'Ссылка скопирована'; }
    catch { $('url').select(); $('notice').textContent = 'Скопируй выделенный адрес вручную.'; }
    return;
  }
  $('submit').disabled = true;
  try {
    const date = $('date').value;
    await api('cost', {...t, day: date, kopecks: Math.round($('amount').valueAsNumber * 100)});
    $('editor').close();
    if (date < $('from').value || date > $('to').value) {
      $('from').value = $('to').value = date;
      pressed($('ranges'));
    }
    if ($('source').value !== t.source) $('source').value = '';
    openTab('spend');
    await report();
  } catch (err) { $('notice').textContent = err.message; }
  finally { $('submit').disabled = false; }
};
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
void refresh(true);
setInterval(() => { if (!document.hidden) void refresh(false); }, 30000);
