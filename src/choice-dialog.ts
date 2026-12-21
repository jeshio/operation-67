import { paired,milestone,upgrades,ultimates,ultimate,remoteUpgrade } from './evolutions';
import { ARENAS, arrivalAt } from './arenas';
import type { BattleState, Member } from './coop';
import { result, voting, voterStatus } from './expedition';
import type { NetworkGame } from './network';
import { RoleTriumph } from './role-triumph';
import { defeatedBoss, promotions, ROLES, TALENTS, talentEffect, type Talent } from './roles';
import { CHOICE_SECONDS, offerAfter, tacticSeconds, TACTICS, talentWindow, type Tactic } from './tactics';
import { icon } from './ui-icons';

import { jobs,rarity,mastery } from './skills';

const marks={
  speed:'M3 4l8 8-8 8m10-16 8 8-8 8',
  aim:'M2 12h6m8 0h6M12 2v6m0 8v6M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0Z',
  armor:'M12 2 3 6v5q1 7 9 11 8-4 9-11V6Z M8 12l3 3 5-6',
  repair:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  charge:'M14 2 4 14h7l-1 8 10-12h-7Z',
  clock:'M12 7v5l3 2M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Z',
  shield:'M2 16a10 10 0 0 1 20 0ZM6 20h12M12 3v3',
  reach:'M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M7 12h10M12 7v10',
  reload:'M3 11a9 9 0 1 1 2 7M3 4v7h7M12 8v5l3 2',
  ghost:'M5 21V10a7 7 0 0 1 14 0v11l-4-3-3 3-3-3ZM9 10v2m6-2v2',
  flag:'M5 22V3m0 1q4-3 8-1t7 0v10q-3 2-7 0t-8 1',
  moon:'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11ZM17 3v6m-3-3h6',
  away:'M8 5v14m8-14v14',
  offline:'M3 3l18 18M2 8q2-2 4-2.5M10 5q7-1 12 3M5 12q2-2 5-2m4 0q3 0 5 2M8 16q4-3 8 0M12 20h.01',
  people:'M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2M6 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0Zm11-3a3 3 0 0 1 0 6m1 4q4 1 4 6',
} as const;
type Mark=keyof typeof marks;
const symbols:Record<Talent|Tactic,Mark>={
  eye:'aim',rain:'reload',spark:'charge',demolition:'clock',precision:'aim',momentum:'charge',canopy:'shield',anchor:'clock',plating:'armor',
  field:'repair',patch:'repair',reboot:'reload',ghost:'ghost',drift:'reload',reflex:'charge',
  drive:'speed',haste:'reload',reach:'reach',mobility:'speed',tempo:'reload',guard:'armor',
  energy:'charge',salvage:'repair',sprint:'speed',
};
const mark=(id:Mark)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+marks[id]+'"/></svg>';
const voteLabels=['0 голосов','1 голос','2 голоса','3 голоса','4 голоса'];

const voterMarks={
  voted:[icon('check'),'Голос учтён'],
  waiting:[mark('clock'),'Ещё выбирает'],
  away:[mark('away'),'Игра свёрнута'],
  offline:[mark('offline'),'Нет связи'],
} as const;

function voterItem([name,status]:[string,keyof typeof voterMarks]){
  const item=document.createElement('li'),label=document.createElement('bdi');
  const [symbol,description]=voterMarks[status];
  item.className=status;
  item.innerHTML=symbol;
  label.textContent=name;
  item.append(label);
  item.title=name+' · '+description;
  item.setAttribute('aria-label',item.title);
  return item;
}

type Stage='talent'|'tactic'|'victory';

function card(slot:number,body:string,vote:boolean){
  return '<button class="decision" type="button" aria-pressed="false"><kbd aria-hidden="true">'+(slot+1)+'</kbd>'+body+
    '<span class="decision-bottom">'+(vote?'<span class="ballots">'+mark('people')+'<span></span></span>':'')+
    '<span class="decision-action">'+icon('check')+'<span></span></span></span></button>';
}

function bonusCard(slot:number,symbol:Mark,category:string,name:string,effect:string,final=false){
  return card(slot,'<span class="decision-symbol">'+mark(symbol)+'</span><span class="decision-text">'+
    '<span class="decision-category">'+category+'</span><strong>'+name+'</strong><span class="decision-effect">'+effect+'</span></span>',final);
}

export class ChoiceDialog {
  private panel=document.createElement('dialog');
  private reopen=document.createElement('button');
  private unlock=document.createElement('div');
  private triumph=new RoleTriumph();
  private list:HTMLElement;
  private voters:HTMLElement;
  private timer:HTMLElement;
  private hint:HTMLElement;
  private buttons:HTMLButtonElement[]=[];
  private quick?:0|1;
  private key='';
  private collapsed=false;
  private lastTick=-1;
  private selection='';
  get open(){return this.panel.open;}

  constructor(private game:Pick<NetworkGame,'chooseTactic'|'unlockedRole'>,root:HTMLElement,private clearInput?:()=>void,private celebrate?:()=>void){
    const d=this.panel;
    d.id='tactic-offer';
    d.setAttribute('aria-labelledby','decision-title');
    d.setAttribute('aria-describedby','decision-hint');
    d.innerHTML='<header><div><div class="decision-kicker"></div><h2 id="decision-title" tabindex="-1" autofocus></h2></div>'+
      '<div class="decision-time" role="timer">'+mark('clock')+'<span></span></div></header>'+
      '<div class="decision-track"><div></div></div><div class="decision-list"></div>'+
      '<ul class="decision-voters" aria-label="Голоса отряда" aria-live="polite"></ul>'+
      '<footer><span id="decision-hint" aria-live="polite"></span><button type="button">'+icon('back')+'К полю</button></footer>';
    this.list=d.querySelector('.decision-list')!;
    this.voters=d.querySelector('.decision-voters')!;
    this.timer=d.querySelector('.decision-time span')!;
    this.hint=d.querySelector('#decision-hint')!;
    d.querySelector('footer button')!.addEventListener('click',()=>this.minimize());
    d.oncancel=e=>{e.preventDefault();if(!this.triumph.dismiss())this.minimize();};
    d.onkeydown=e=>{
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key!=='Escape'&&this.triumph.dismiss()){e.preventDefault();return;}
      const slot=['Digit1','Digit2','Digit3'].indexOf(e.code);
      if(slot>=0&&this.buttons[slot]){e.preventDefault();this.buttons[slot].click();}
    };
    this.reopen.id='decision-reopen';
    this.reopen.type='button';
    this.reopen.hidden=true;
    this.reopen.onclick=()=>{
      if(this.quick!==undefined){this.game.chooseTactic(this.quick);return;}
      this.collapsed=false;this.show();
    };
    root.append(d);
    this.unlock.className='role-unlock';
    this.unlock.setAttribute('role','status');
    this.unlock.hidden=true;
    document.getElementById('context-slot')!.append(this.reopen,this.unlock);
  }

  private show(){
    if(!this.key||this.collapsed||this.open)return;
    this.clearInput?.();
    this.reopen.hidden=true;
    this.panel.showModal();
    this.panel.scrollTop=0;
  }
  private minimize(){
    this.collapsed=true;
    this.panel.close();
    this.reopen.hidden=false;
  }
  hide(){this.triumph.dismiss();if(!this.unlock.hidden)this.unlock.hidden=true;this.closeChoices();}
  private closeChoices(){
    if(!this.key)return;
    this.quick=undefined;
    this.reopen.removeAttribute('title');
    if(this.open)this.panel.close();
    this.reopen.hidden=true;
    this.key='';
    this.collapsed=false;
  }
  destroy(){this.hide();this.panel.remove();this.reopen.remove();this.unlock.remove();}

  private build(stage:Stage,s:BattleState,me:Member){
    const victory=stage==='victory',talent=stage==='talent';
    const k=me.tank.kit,spec=talent&&s.wave===10&&!!me.tank.role;
    this.quick=undefined;
    const pair=talent&&paired(s.wave);
    const titles={victory:'Цитадель пала!',talent:spec?'Специализация':pair?(s.wave===50?'Легендарный навык':'Измени способность'):'Выбери навык',tactic:'Выбери усиление'};
    const next=talent?arrivalAt(s.wave+1):undefined;
    const d=this.panel;
    d.className=pair?'tactic':stage;
    d.querySelector('.decision-kicker')!.textContent=next
      ?'Дальше · '+ARENAS[next.arena]
      :'Волна '+s.wave+' пройдена'+(victory?' · Голосование отряда':'');
    const title=d.querySelector<HTMLElement>('h2')!;
    title.textContent=titles[stage];
    if(victory)this.list.innerHTML=bonusCard(0,'flag','Победа','На базу','Завершить операцию',true)+
      bonusCard(1,'moon','Бесконечная волна','Затмение','Держаться до последнего',true);
    if(talent)this.list.innerHTML=me.offer!.slice(0,pair?2:3).map((id,i)=>{
      const {role,name}=TALENTS[id];
      const rank=k?.ranks[i]??0;
      const title=rarity[rank]+' · мощь +'+(1+rank);
      const effect=k?.learned.includes(id)?mastery[i]:talentEffect(id,s.peak===1);
      if(pair&&role){
        const [heading,text]=milestone(s.wave)?upgrades[role][s.wave][i]:[jobs[role][2+i*2],jobs[role][3+i*2]];
        const remote=remoteUpgrade[role];
        const description=remote&&remote[0]===s.wave&&remote[1]===i&&document.body.classList.contains('touch-mode')
          ?'Потяни кнопку «'+jobs[role][0]+'», чтобы выбрать место':text;
        const detail=spec?'<br>67 · '+ultimates[role][i][0]+' · '+ultimates[role][i][1]:'';
        return bonusCard(i,symbols[id],title,heading,description+detail+'<br>+ '+name+' · '+effect);
      }
      return bonusCard(i,symbols[id],title,(k?.learned.includes(id)?'Усиление · ':'')+name,effect);
    }).join('');
    this.buttons=Array.from(this.list.querySelectorAll('button'));
    for(const slot of [0,1,2] as const){
      const b=this.buttons[slot];
      if(b&&talent)b.querySelector<HTMLElement>('.decision-category')!.style.color=['#bbd7e2','#66ceff','#dda0ff','#ffc159'][k?.ranks[slot]??0];
      if(b)b.onclick=()=>{if(this.open)this.game.chooseTactic(slot);};
    }
    this.lastTick=-1;this.selection='';this.collapsed=false;
    if(this.open){title.focus({preventScroll:true});d.scrollTop=0;}
  }

  update(s:BattleState,me:Member|undefined,visible:boolean,bossBlast=false){
    if(!visible||!me?.present||s.breakTime<=0){this.hide();return;}
    const hold=bossBlast&&!this.open&&talentWindow(s.wave,s.breakTime)&&s.breakTime-tacticSeconds(s.wave)>5;
    this.updateChoices(s,me,hold);
    if(hold)return;
    const role=this.game.unlockedRole;
    if(!role||promotions[role].wave!==s.wave){this.triumph.dismiss();this.unlock.hidden=true;return;}
    // The talent dialog covers the HUD. Keep the reward visible without taking focus.
    if(this.open){
      if(this.unlock.parentElement!==this.panel)this.list.before(this.unlock);
    }else if(this.unlock.parentElement!==this.reopen.parentElement)this.reopen.after(this.unlock);
    if(this.unlock.dataset.role!==role){
      this.unlock.dataset.role=role;
      // Leave time to choose a skill even if the checkpoint arrived late.
      if(s.breakTime-tacticSeconds(s.wave)>6){
        this.triumph.show(role,this.panel);
        this.celebrate?.();
      }
      this.unlock.style.setProperty('--new-role',ROLES[role].color);
      this.unlock.innerHTML='<strong>'+defeatedBoss(role)+'! Открыт '+ROLES[role].name+'.</strong> Выбери танк перед следующим забегом.';
    }
    this.unlock.hidden=false;
  }
  private updateChoices(s:BattleState,me:Member,hold:boolean){
    const fork=s.expedition?.fork;
    let stage:Stage,remaining=s.breakTime;
    if(talentWindow(s.wave,s.breakTime)&&me.offer){
      stage='talent';remaining-=tacticSeconds(s.wave);
    }else if(fork&&voting(s.wave,s.breakTime)){
      stage='victory';
    }else if(offerAfter(s.wave)&&s.breakTime<=CHOICE_SECONDS.tactic)stage='tactic';
    else{this.closeChoices();return;}
    if(stage==='tactic'){
      const id='quick/'+s.wave;
      if(this.key!==id){this.closeChoices();this.key=id;}
      const options=offerAfter(s.wave,me.tank.recruit)!,slot=me.nextTactic??0;
      this.quick=slot===0?1:0;
      const active=TACTICS[options[slot]],other=TACTICS[options[this.quick]];
      const text=active.name+' · '+active.effect+'  ⇄  '+other.name+' · '+Math.ceil(remaining)+' с';
      if(this.reopen.textContent!==text){
        this.reopen.textContent=text;
        this.reopen.title='Сменить на «'+other.name+'» · '+other.effect;
      }
      this.reopen.hidden=false;
      return;
    }
    const key=[s.wave,stage,me.offer,s.peak===1].join('/');
    if(this.key!==key){this.key=key;this.build(stage,s,me);}
    const ballot=stage==='victory'?fork:undefined;
    const tally=ballot&&result(ballot,s.players);
    const slot=ballot?me.vote:stage==='talent'?me.nextTalent:me.nextTactic;
    const voters:[string,keyof typeof voterMarks][]=[];
    if(ballot)for(const m of s.players){
      const status=voterStatus(m);
      if(status)voters.push([m.id===me.id?'Ты':m.name,status]);
    }
    // A disconnect or a different voter can leave the totals unchanged.
    const selection=JSON.stringify([slot,tally,voters]);
    const tick=Math.ceil(remaining*10);
    if(this.lastTick!==tick||this.selection!==selection){
      this.lastTick=tick;
      const duration=CHOICE_SECONDS[stage];
      const time=Math.ceil(remaining)+' с';
      this.timer.textContent=time;
      this.panel.style.setProperty('--remaining',String(Math.min(1,remaining/duration)));
      this.panel.classList.toggle('urgent',remaining<=5);
      const short={victory:'Голосование',talent:me.nextTalent===undefined?'Навык':'Изменить выбор',tactic:'Усиление'};
      this.reopen.textContent=short[stage]+' · '+time;
    }
    if(this.selection!==selection){
      this.selection=selection;
      this.voters.replaceChildren(...(voters.length>1?voters.map(voterItem):[]));
      this.buttons.forEach((b,i)=>{
        const chosen=i===(slot??(ballot?-1:0));
        b.setAttribute('aria-pressed',String(chosen));
        if(tally)b.querySelector('.ballots span')!.textContent=voteLabels[tally.counts[i]];
        b.querySelector('.decision-action span')!.textContent=chosen?
          (ballot?'Твой голос':slot===undefined?'По умолчанию':'Выбрано'):(ballot?'Голосовать':'Выбрать');
      });
      if(tally&&ballot){
        const winner=tally.winner?'Затмение':'На базу';
        const ready=tally.allVoted?(tally.eligible===1?'Голос учтён · ':'Все проголосовали · '):
          voters.length>1?'Голоса '+(tally.counts[0]+tally.counts[1])+'/'+tally.eligible+' · ':'';
        this.hint.textContent=ready+(tally.counts[0]===tally.counts[1]?'При ничьей — ':'Лидирует ')+winner;
      }else this.hint.textContent=stage==='talent'?({20:'67 · '+(ultimate(me.tank,21)?.join(' · ')??'Возвращает способность'),50:'Легенда · радиус способностей +20%',60:'Финальная форма · обе специализации'}[s.wave]??'Мощь ускоряет откат и усиливает навык'):'Выбор можно изменить до конца отсчёта';
    }
    // The timer is live and the button works immediately. Only the automatic
    // opening waits for the blast, without overriding a manual minimize.
    if(hold)this.reopen.hidden=false;
    else this.show();
  }
}
