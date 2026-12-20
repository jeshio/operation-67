import { RACE_ROUTES } from './race';
import { SECTORS } from './sector';
import { art } from './location-art';
import { isYard, YARDS, yardSetup } from './intercept';
import type { NetworkGame } from './network';
import type { RoomInfo } from './protocol';
import './yard.css';

export class YardLobby {
  private key='';
  constructor(private panel:HTMLElement,private game:NetworkGame){}
  update(room:RoomInfo,visible:boolean){
    if(this.panel.hidden===visible)this.panel.hidden=!visible;
    if(!visible){this.key='';return;}
    const me=this.game.id, owner=room.owner===me;
    const key=[room.battleMode,room.revision,room.matchId,me].join('.');
    if(this.key===key)return;
    this.key=key;
    const sector=room.battleMode==='sector';
    const race=room.battleMode==='race';
    const maps=race?RACE_ROUTES:sector?SECTORS:YARDS;
    if(this.panel.dataset.mode!==room.battleMode){
      this.panel.dataset.mode=room.battleMode;
      this.build(maps);
    }
    const active=room.players.filter(p=>p.present&&p.foreground&&p.connected);
    const voted=active.filter(p=>isYard(p.yardVote));
    const own=voted.find(p=>p.id===me)?.yardVote;
    const pending=active.filter(p=>!isYard(p.yardVote)).map(p=>p.id===me?'ты':p.name);
    this.panel.querySelector('output')!.textContent=voted.length+' / '+active.length;
    this.panel.querySelector('.yard-voters')!.textContent=pending.length
      ? 'Ещё выбирают · '+pending.join(', '):'Все проголосовали';
    this.panel.querySelectorAll('button[data-yard]').forEach((b,i)=>{
      const votes=voted.filter(p=>p.yardVote===i);
      b.setAttribute('aria-pressed',String(own===i));
      b.querySelector('em')!.textContent=(own===i?'✓ ':'')+(votes.length||'');
      b.querySelector('em')!.toggleAttribute('hidden',!votes.length);
      b.querySelector('small')!.textContent=votes.length?votes.map(p=>p.id===me?'Вы':p.name).join(' · '):maps[i].route;
    });
    const paired=yardSetup(room).blue;
    const group=this.panel.querySelector<HTMLElement>('.yard-format')!;
    group.hidden=active.length!==4;
    group.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{
      b.disabled=!owner;
      b.setAttribute('aria-pressed',String((b.dataset.format==='pairs')===!!paired));
    });
    const select=group.querySelector('select')!;
    select.hidden=!paired||!owner;
    if(paired&&owner){
      const others=active.filter(p=>p.id!==me);
      const roster=JSON.stringify(others.map(p=>[p.id,p.name]));
      if(select.dataset.roster!==roster){
        select.dataset.roster=roster;
        select.replaceChildren(...others.map(p=>new Option('Напарник · '+p.name,String(p.id))));
      }
      select.value=String(paired[1]);
    }
    const pairs=group.querySelector('p')!;
    pairs.hidden=!paired;
    if(paired)for(const [i,el] of [...pairs.children].entries()){
      el.textContent=active.filter(p=>paired.includes(p.id)===(i===0)).map(p=>p.name).join(' + ');
    }
    const rules=this.panel.querySelector('.yard-rules')!;
    rules.querySelector('summary')!.textContent=race?'Веди тележку сбоку до финиша':sector?'Удерживай точки 40 с':'Набери 3 очка за 4 минуты';
    const tips=race?[
      'Молния даёт форсаж, плюс — ремонт.',
      ...(active.length>1?['Звезда между путями — форсаж для первого.']:[]),
      paired?'Один везёт тележку, второй захватывает стрелку.':active.length===1?'Захват стрелки даёт щит на 6 с.':'Захват стрелки даёт 8 с форы.',
    ]:sector?[
      'Удерживай центр 2 с для разгона на 10 с.',
      'Когда лидер наберёт 34 с, финал пройдёт в центре.',
      ...(paired?['На двух точках выгодно разделиться.']:[]),
    ]:[
      'Вези ящик к любому выходу.',
      'Два попадания за 2 с выбивают обычный груз.',
      paired?'В пределах 15 м передай ящик напарнику пробелом или кнопкой «Пас».':'При ничьей решает золотой ящик.',
    ];
    rules.querySelector('ul')!.replaceChildren(...tips.map(text=>{
      const li=document.createElement('li');li.textContent=text;return li;
    }));
  }
  private build(maps:typeof SECTORS|typeof YARDS|typeof RACE_ROUTES){
    this.panel.innerHTML=`<header>Выберите ${maps===RACE_ROUTES?'трассу':'арену'} <output></output></header>
      <div class="yard-cards" role="group" aria-label="${maps===RACE_ROUTES?'Голосование за трассу':'Голосование за арену'}">${maps.map((y,i)=>
        `<button data-yard="${i}" type="button"><img alt="" src="${art[y.art]}"><em hidden></em><strong>${y.name}</strong><small></small></button>`).join('')}</div>
      <div class="yard-voters" aria-live="polite"></div>
      <div class="yard-format" hidden>
        <button data-format="pairs">2 на 2</button><button data-format="solo">Каждый за себя</button>
        <select aria-label="Выбрать напарника"></select>
        <p><b></b> <b></b></p>
      </div>
      <details class="yard-rules"><summary></summary><ul></ul></details>`;
    this.panel.onclick=e=>{
      const button=(e.target as Element).closest('button');
      if(!button)return;
      const vote=Number(button.dataset.yard),format=button.dataset.format;
      if(isYard(vote))this.game.chooseYard({vote});
      if(format==='pairs'||format==='solo')this.game.chooseYard({format});
    };
    this.panel.querySelector('select')!.onchange=e=>this.game.chooseYard({partner:Number((e.target as HTMLSelectElement).value)});
  }
}
