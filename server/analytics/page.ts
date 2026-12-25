export const dashboard=`<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Аналитика · Сектор 67</title>
<link rel="stylesheet" href="/insights.css">
<script defer src="/insights.js"></script>
</head>
<body>
<header><div class="wrap"><a class="brand" href="/"><b>67</b>СЕКТОР</a><span class="private">Панель владельца</span>
<button id="link" class="accent">＋ Создать ссылку</button></div></header>
<main>
<div class="line"><h1>Аналитика</h1><span id="clock"></span><button id="refresh" aria-label="Обновить данные">↻ Обновить</button></div>
<p id="error" role="alert"></p>
<section id="live" aria-label="Активность по всем источникам"></section>
<div class="line filters">
<div class="group" id="ranges"><button data-days="1">Сегодня</button><button data-days="7">7 дней</button><button data-days="30">30 дней</button></div>
<div class="dates"><input aria-label="От" type="date" id="from"> — <input aria-label="До" type="date" id="to"></div>
<select id="source" aria-label="Источник"><option value="">Все источники</option></select>
</div>
<nav><button data-tab="home" aria-pressed="true">Обзор</button><button data-tab="channels">Источники</button><button data-tab="spend">Расходы</button></nav>
<div id="report" hidden>
<section id="home">
<div id="stats" class="grid"></div>
<div class="card chart"><div class="line"><h2>Аудитория по дням</h2><div class="legend"><i></i>Посетители<i></i>Игроки</div></div>
<div id="plot"></div><div id="point" aria-live="polite"></div></div>
<div class="pair">
<div class="card"><h2>Путь новых игроков</h2><div id="funnel"></div>
<p>Доли от новых посетителей. Волны учитываются в «Отряде». Пила появляется на третьей волне.</p></div>
<div class="card"><h2>Возвраты в бой</h2><div id="returns"></div>
<p>Возвраты по дням считаются от первого боя, только за завершившиеся дни. Второй бой в любом режиме — доля всех новых посетителей за период.</p></div>
</div>
<div id="engagement" class="grid"></div>
</section>
<section id="channels" hidden>
<div class="card"><div class="line"><h2>Эффективность</h2><div class="group" id="levels"><button data-level="3" aria-pressed="true">Источники</button><button data-level="0">Публикации</button></div></div>
<p>Первый переход закрепляется за браузером. Стоимость игрока — расходы за период, делённые на число новых посетителей, начавших бой.</p>
<div class="scroll" id="table"></div><p id="limit"></p></div>
</section>
<section id="spend" hidden>
<div class="card"><div class="line"><h2>Расходы по дням</h2><button id="add" class="accent">＋ Внести расход</button></div>
<p>Для каждой даты и комбинации меток сохраняется одна итоговая сумма в рублях. Чтобы убрать расход, укажи ноль.</p>
<div class="scroll" id="costs"></div></div>
</section>
<footer>Время московское · Данные по браузерам, без привязки к профилю. Один человек на разных устройствах может учитываться несколько раз. События с отключённой аналитикой не попадают в отчёт.</footer>
</div>
</main>
<dialog id="editor"><form id="edit">
<div class="line"><h2 id="title"></h2><button type="button" id="close" aria-label="Закрыть">×</button></div>
<p>Используй латинские буквы, цифры, точку, дефис или подчёркивание. До 48 символов в каждой метке. Без личных данных.</p>
<label>Источник · utm_source<input id="channel" placeholder="telegram" required></label>
<label>Кампания · utm_campaign<input id="campaign" placeholder="launch"></label>
<label>Публикация · utm_content<input id="content" placeholder="video_01"></label>
<div id="money"><label>Дата<input id="date" type="date"></label><label>Итого за день, ₽<input id="amount" type="number" min="0" max="100000000" step="0.01"></label><p>Новая сумма заменит предыдущую для этих меток за день.</p></div>
<label id="result">Ссылка на игру<textarea readonly id="url" rows="3"></textarea></label>
<p role="status" id="notice"></p><button id="submit" class="accent"></button>
</form></dialog>
</body></html>`;
