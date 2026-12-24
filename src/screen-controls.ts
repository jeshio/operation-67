import type { AccountClient } from './account-client';
import { CONFIG } from './config';
import { icon } from './ui-icons';
import './screen-controls.css';

// Use capabilities for fullscreen. The installation UI and status bar depend on the platform.
function phonePlatform() {
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'apple';
  if (/Android/.test(navigator.userAgent)) return 'android';
}

function progressHint(client: AccountClient) {
  if (client.active) {
    return client.dirty || client.error
      ? 'Перед установкой открой «Профиль» и проверь, что прогресс сохранён в облаке.'
      : 'Чтобы продолжить игру, открой «Профиль» в приложении и выбери своё облачное сохранение.';
  }
  const guest = 'Гостевой прогресс останется в браузере.';
  if (client.user?.save) return guest + ' В приложении можно загрузить сохранение из облака через «Профиль».';
  if (client.info?.providers.length || client.user) {
    return guest + ' Чтобы перенести его, сначала сохрани карьеру через «Профиль», затем войди в тот же аккаунт в приложении.';
  }
  return guest + ' При первом запуске с иконки может понадобиться начать заново.';
}

function showHelp(client: AccountClient, failure = '') {
  const platform = phonePlatform();
  const dialog = document.createElement('dialog');
  dialog.className = 'career screen-help';
  dialog.setAttribute('aria-labelledby','screen-title');
  dialog.innerHTML = `
    <header><h2 id="screen-title">${platform ? 'Без адресной строки' : 'На весь экран'}</h2>
      <button aria-label="Закрыть" autofocus>${icon('close')}</button></header>
    <div class="career-content">
      ${failure ? `<p>${failure}</p>` : ''}
      ${platform === 'apple' ? `
        <p>В меню страницы Safari выбери <b>«Скрыть панель инструментов»</b>. Проверь и раздел «Ещё».</p>
        <section><h3>Запуск без панели</h3>
          <ol><li>В Safari нажми <b>«Поделиться»</b> → <b>На экран «Домой»</b>.</li>
          <li>Включи «Открыть как веб-приложение», если этот пункт есть, и нажми «Добавить».</li>
          <li>Открывай игру с иконки <b>«${CONFIG.title}»</b>.</li></ol>
        </section><p class="screen-progress"></p>` : ''}
      ${platform === 'android' ? `
        <ol><li>Открой игру в <b>Chrome</b>.</li>
        <li>В меню <b>⋮</b> выбери «Добавить на главный экран» или «Установить и создать ярлык». Нажми <b>«Установить»</b>.</li>
        <li>Запускай игру с иконки «${CONFIG.title}».</li></ol>
        <p>Если доступен только ярлык, игра может открываться в обычной вкладке.</p>` : ''}
    </div>`;
  const progress = dialog.querySelector('.screen-progress');
  if (progress) progress.textContent = progressHint(client);
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

export function mountScreenControls(root: HTMLElement, client: AccountClient, resize: () => void) {
  const appMode = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const standalone = (navigator as Navigator & {standalone?: boolean}).standalone === true;
  const platform = phonePlatform();
  const install = root.querySelector<HTMLButtonElement>('#install-help')!;
  install.onclick = () => showHelp(client);
  let pending = false;

  async function toggle() {
    if (pending) return;
    const exiting = !!document.fullscreenElement;
    pending = true;
    try {
      // Keep the request in the tap handler and include overlays outside #app.
      if (exiting) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({navigationUI:'hide'});
    } catch {
      showHelp(client, exiting ? 'Для выхода используй «Назад» или Esc.' :
        'Браузер не разрешил полноэкранный режим. Открой игру в отдельной вкладке и попробуй ещё раз.');
    } finally {
      pending = false;
      refresh();
    }
  }

  function refresh() {
    const active = !!document.fullscreenElement;
    const installed = !active && (appMode.matches || standalone);
    const supported = document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
    const help = !active && !supported;
    document.documentElement.classList.toggle('ios-standalone', installed && platform === 'apple');
    install.hidden = installed || active || !platform;
    const label = active ? 'Выйти из полноэкранного режима' : help ? 'Как убрать адресную строку' : 'На весь экран';
    for (const button of root.querySelectorAll<HTMLButtonElement>('.screen-button')) {
      button.hidden = installed || (help && !platform);
      if (button.hidden || button.title === label) continue;
      button.title = label;
      button.setAttribute('aria-label',label);
      if (help) button.setAttribute('aria-haspopup','dialog');
      else button.removeAttribute('aria-haspopup');
      button.innerHTML = icon(active ? 'shrink' : 'expand') +
        `<span>${active ? 'Вернуть панели' : help ? 'Без панелей' : 'На весь экран'}</span>`;
      button.onclick = help ? () => showHelp(client) : toggle;
    }
  }

  const changed = () => { refresh(); resize(); };
  document.addEventListener('fullscreenchange',changed);
  appMode.addEventListener('change',changed);
  window.addEventListener('pageshow',changed);
  refresh();
  return refresh;
}
