import { stats } from './menu-info';
import {AccountClient} from './account-client';
import {guestImprovement,localSave,providers,validCallsign,type Save} from './account';
import {icon} from './ui-icons';
import type {GameProfile} from './profile';
import './account.css';

const summary=(title:string,save:Save)=>stats(title,[
  ['Уровень',1+Math.floor(save.career.xp/100)],
  ['Очки',save.online.record.score.toLocaleString('ru-RU')],
  ['Затмение',save.online.eclipseUnlocked?'Открыто':'Закрыто'],
]);
const messages:Record<string,string>={
  SESSION:'Сессия завершена. Войди снова, чтобы сохранить игру.',
  RENAME_LIMIT:'Следующая смена позывного доступна через 30 дней после предыдущей.',
  INVALID:'Проверь позывной и данные сохранения.',
  LOGIN:'Вход не завершён. Попробуй ещё раз или продолжай играть гостем.',
  CONFLICT:'На другом устройстве есть более новое сохранение. Выбери, какое оставить.',
  RATE_LIMIT:'Слишком много попыток. Попробуй чуть позже.',
};
const explain=(code:string)=>messages[code]??'Нет связи с облаком. Попробуй ещё раз позже.';

export function mountAccount(client:AccountClient,profile:GameProfile,guest:Storage|null,capture:()=>Save){
  const button=document.querySelector<HTMLButtonElement>('#account-open')!;
  const label=document.querySelector<HTMLElement>('#account-status')!;
  const form=document.querySelector<HTMLFormElement>('#settings-profile')!;
  form.hidden=client.active;
  const refresh=()=>{
    label.textContent=client.active?(client.error?'Проверь профиль':client.dirty?'Сохраняем…':'#'+client.user!.suffix):'Гость';
    button.classList.toggle('account-warning',client.active&&!!client.error);
  };
  client.onChange=refresh;
  refresh();
  client.listen(capture);
  button.onclick=()=>void open();
  if(client.returned&&!new URLSearchParams(location.search).has('room'))void open();

  async function open(){
    const dialog=document.createElement('dialog');
    dialog.className='career account-panel';
    dialog.setAttribute('aria-labelledby','account-title');
    dialog.innerHTML=`<header><h2 id="account-title">Профиль</h2><button aria-label="Закрыть" autofocus>${icon('close')}</button></header>
      <div class="career-content"><section class="career-rank"><div class="career-medal">${icon('profile')}</div>
      <div><h3></h3><span></span></div></section><div class="account-body"></div><output role="status"></output></div>`;
    const body=dialog.querySelector<HTMLElement>('.account-body')!;
    const status=dialog.querySelector('output')!;
    const close=dialog.querySelector('button')!;
    close.onclick=()=>dialog.close();
    dialog.onclose=()=>{
      if(client.active)client.returned=false;
      dialog.remove();
    };
    document.body.append(dialog);dialog.showModal();
    function line(text:string){
      const p=document.createElement('p');p.textContent=text;body.append(p);
    }
    function action(text:string,fn:()=>unknown,style=''){
      const b=document.createElement('button');b.type='button';b.textContent=text;b.className=style;
      b.onclick=async()=>{
        const buttons=Array.from(dialog.querySelectorAll('button'));
        buttons.forEach(el=>el.disabled=true);
        status.textContent='';
        try{await fn();}catch(e){status.textContent=explain(e instanceof Error?e.message:'');}
        finally{buttons.forEach(el=>el.disabled=false);}
      };
      body.append(b);
      return b;
    }
    function nameField(value:string){
      const field=document.createElement('label');
      field.textContent='Позывной';
      const input=document.createElement('input');
      input.value=value;input.setAttribute('autocomplete','nickname');input.maxLength=16;
      field.append(input);body.append(field);
      line('3–16 символов · буквы, цифры, дефис или подчёркивание. Номер добавим сами.');
      return ()=>{
        const name=input.value.trim().normalize('NFC');
        if(!validCallsign(name)){input.focus();throw Error('INVALID');}
        return name;
      };
    }
    function login(){
      for(const provider of client.info?.providers??[])action('Войти через '+providers[provider],()=>client.start(provider),provider);
    }
    function replace(save:Save,revision:number){
      body.replaceChildren();
      line('Заменить прогресс в облаке? Прежнюю облачную копию восстановить не получится.');
      body.append(summary('Новое сохранение',save));
      action('Заменить сохранение',async()=>{
        await client.upload(client.user!.name!,save,revision);
        client.useCloud();
      },'warning');
      action('Назад',render);
    }
    async function render():Promise<void>{
      const user=client.user;
      body.replaceChildren();
      status.textContent=client.error?explain(client.error):'';
      dialog.querySelector('h3')!.textContent=client.tag||(profile.nameConfirmed?profile.name:'Гость');
      dialog.querySelector('.career-rank span')!.textContent=(user?providers[user.provider]:'На этом устройстве')+' · Уровень '+profile.career.level;
      if(!user){
        if(!client.info){
          action('Повторить подключение',async()=>{await client.discover();client.error='';await render();});
        }else if(client.info.providers.length){
          line('Войди, чтобы перенести карьеру, рекорды и оформление на другое устройство.');
          if(client.info.providers.length>1)line('Яндекс ID и VK ID создают разные игровые профили.');
          login();
        }else line('Прогресс сохраняется в этом браузере. Вход в аккаунт на этом сервере пока не подключён.');
        action('Продолжить гостем',()=>dialog.close());
        return;
      }
      if(client.info?.canViewAnalytics===true&&client.error!=='SESSION'){
        const analytics=action('Аналитика',()=>window.open('/analytics','_blank','noopener,noreferrer'),'accent');
        analytics.title='Открыть панель в новой вкладке';
      }
      if(!user.save){
        const name=nameField(profile.nameConfirmed?profile.name:'');
        line('Гостевое сохранение останется на этом устройстве.');
        const create=async(save:Save)=>{await client.upload(name(),save);client.useCloud();};
        action('Перенести прогресс · ур. '+profile.career.level,()=>create(capture()),'accent');
        action('Создать пустой профиль',()=>create(localSave(null)));
      }else if(client.error==='CONFLICT'){
        const latest=(await client.latest()).account;
        if(!latest?.save||latest.id!==user.id){client.error='SESSION';return render();}
        body.append(summary('В облаке',latest.save));
        body.append(summary('В этой вкладке',capture()));
        action('Загрузить из облака',()=>client.useCloud(),'accent');
        action('Сохранить эту вкладку',()=>replace(capture(),latest.revision));
      }else if(client.error==='SESSION'){
        login();
      }else if(!client.active||(client.returned&&!client.dirty)){
        const local=localSave(guest);
        const improvement=guestImprovement(user.save,local);
        body.append(summary('В облаке',user.save));
        if(improvement){
          body.append(summary('У гостя '+improvement,local));
          line('Гостевая копия останется в браузере при любом выборе.');
        }
        action('Продолжить из облака',()=>client.useCloud(),'accent');
        if(improvement)action('Заменить облачную копию гостевой',()=>replace(local,user.revision),'warning');
      }else{
        line(client.dirty?'Изменения ждут отправки в облако.':'Прогресс сохранён в облаке.');
        if(client.dirty)action('Синхронизировать',async()=>{await client.flush();await render();},'accent');
        action('Скопировать позывной',async()=>{
          try{await navigator.clipboard.writeText(client.tag);status.textContent='Позывной скопирован';}
          catch{status.textContent=client.tag;}
        });
        if(user.renameAfter&&Date.parse(user.renameAfter)>Date.now()){
          line('Смена позывного доступна с '+new Date(user.renameAfter).toLocaleDateString('ru-RU'));
        }else action('Сменить позывной',()=>{
          body.replaceChildren();
          const name=nameField(user.name!);
          line('Номер тоже изменится. Повторная смена доступна через 30 дней.');
          action('Сохранить позывной',async()=>{
            const next=name();
            await client.flush();
            if(client.dirty)throw Error(client.error);
            await client.upload(next,capture());
            client.useCloud();
          },'accent');
          action('Отмена',render);
        });
      }
      action('Выйти из аккаунта',async()=>{
        await client.flush();
        if(client.dirty){
          body.replaceChildren();line('Есть несохранённые изменения. После выхода ты можешь их потерять.');
          action('Выйти без сохранения',()=>client.logout(),'warning');
          action('Отмена',render);
        }else await client.logout();
      },'quiet');
    }
    if(!client.info){
      status.textContent='Проверяем подключение…';
      try{await client.discover();client.error='';}catch{client.error='UNAVAILABLE';}
    }
    try{await render();}catch(e){status.textContent=explain(e instanceof Error?e.message:'');}
  }
}
