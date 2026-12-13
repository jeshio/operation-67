import type { GameStorage } from './storage';
import { icon } from './ui-icons';
import './eclipse-gift.css';

export function presentEclipseGift(root:HTMLElement,storage:GameStorage,launcher?:HTMLButtonElement){
  if(!storage.eclipseGiftPending||root.querySelector('#eclipse-gift'))return;
  const dialog=document.createElement('dialog');
  dialog.id='eclipse-gift';
  dialog.setAttribute('aria-labelledby','gift-title');
  dialog.setAttribute('aria-describedby','gift-reason gift-description');
  dialog.innerHTML=`
    <div class="gift-scene" aria-hidden="true"></div>
    <div class="gift-copy">
      <div id="gift-reason">${icon('gift')}Награда за 67 волн</div>
      <h2 id="gift-title" tabindex="-1" autofocus>Затмение</h2>
      <b>Бесконечная волна · 1–4 игрока</b>
      <p id="gift-description">Ты победил Цитадель! Теперь запускай «Затмение» прямо из главного меню. Проходить 67 волн заново не нужно.</p>
      <p>Создай комнату и пригласи друзей, даже если они ещё не открыли режим.</p>
      <form method="dialog">
        ${launcher?'<button value="create">Настроить комнату</button><button value="later">Позже</button>'
          :'<button value="results">К итогам боя</button>'}
      </form>
    </div>`;
  dialog.onclose=()=>{
    dialog.remove();
    if(!launcher)return;
    launcher.focus({preventScroll:true});
    if(dialog.returnValue==='create')launcher.click();
  };
  root.append(dialog);
  dialog.showModal();
  storage.acknowledgeEclipseGift();
  return dialog;
}
