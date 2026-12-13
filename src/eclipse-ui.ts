import { clockText, COUNTDOWN, darkness, INTRO, MIRRORS, PULSE, seconds, stage, type Eclipse } from './eclipse';
import { ROLES } from './roles';
import { NET } from './net/config';
import type { BattleState } from './coop';
import type { BattleRecords } from './records';

export const radioLines=['Рома… Мы же победили… Почему они всё ещё идут?..','Рома… А кто тогда едет нам навстречу?..'];
const threats={
  assault:'Держись подальше',guardian:'Вымани из купола',engineer:'Прерви ремонт',
  scout:'Отойди от фантома',artillery:'Уходи из кругов',
};
const lightHints={
  guardian:'Купол освещает всё внутри',
  engineer:'Твой зелёный свет видят союзники',
  artillery:'Гроза над полем',
  scout:'Метки подсвечивают врагов',
  assault:'Выстрелы освещают путь',
};
const clamp=(x:number)=>Math.max(0,Math.min(1,x));

export class EclipseUI {
  private curtain=document.createElement('div');
  private message=document.createElement('div');
  private last='';
  constructor(root:HTMLElement){
    this.curtain.id='eclipse-curtain';this.curtain.hidden=true;
    this.curtain.innerHTML='<div class="night-title"><i></i><small>ВОЛНА ∞</small><strong>ЗАТМЕНИЕ</strong><span>Вас больше не ждут на базе</span></div>';
    this.message.id='eclipse-message';this.message.hidden=true;
    this.message.innerHTML='<b></b><small></small>';
    root.append(this.curtain);document.getElementById('context-slot')!.append(this.message);
  }
  destroy(){
    this.curtain.remove();this.message.remove();
    document.body.classList.remove('eclipse-intro','eclipse-live','eclipse-echo','eclipse-over');
    document.getElementById('arena')?.style.removeProperty('filter');
  }
  update(s:BattleState|undefined,id:number,visible:boolean){
    const run=s?.expedition?.eclipse;
    const opening=!!run&&run.ticks<0&&visible;
    const body=document.body.classList;
    if(!run&&!body.contains('eclipse-live')&&!body.contains('eclipse-over'))return;
    body.toggle('eclipse-intro',opening);body.toggle('eclipse-live',!!run);
    body.toggle('eclipse-over',!!run&&s?.phase==='over');
    body.toggle('eclipse-echo',!!run&&visible&&seconds(run)>=MIRRORS&&seconds(run)<MIRRORS+COUNTDOWN);
    this.curtain.hidden=!run||!visible;
    this.message.hidden=true;
    const arena=document.getElementById('arena')!;
    if(!opening&&arena.style.filter)arena.style.removeProperty('filter');
    if(!run||!visible)return;
    const time=seconds(run),t=time+INTRO;
    const dark=clamp((t-1.6)/2.4),blood=clamp((t-4)/3);
    if(opening)arena.style.filter='saturate('+(1-.98*dark+1.23*blood)+') contrast('+(1+.25*blood)+')';
    const style=this.curtain.style;
    style.setProperty('--veil',String(opening?clamp((t-9.15)*2.1):s.phase==='dying'?1:.2*Math.exp(-(time%PULSE)*1.6)));
    style.setProperty('--red',String(.76*blood));style.setProperty('--inscription',String(opening?clamp((t-9.86)*2.7):0));
    if(opening)return;
    const dim=s.phase==='playing'?darkness(run):undefined;
    let title='',line='';
    const mark=run.marked&&s.players.find(m=>m.id===run.marked?.id&&m.tank.hp>0);
    const echoes=s.enemies.filter(e=>e.shade?.type==='echo'&&e.hp>0);
    const danger=echoes.find(e=>e.shade?.primeUntil||e.shade?.power);
    const combo=echoes.find(e=>e.kit&&e.kit.combo>1&&s.elapsed-e.kit.last<1.6);
    if(time>=MIRRORS&&time<MIRRORS+COUNTDOWN){
      title='ОТРЯД 67  /  '+Math.ceil(MIRRORS+COUNTDOWN-time);
      line=time<MIRRORS+3.7?'Лев  ·  '+radioLines[1]:'Предыдущая экспедиция  ·  Пропали без вести';
    }else if(time>=MIRRORS-5&&time<MIRRORS){
      title='ПОМЕХИ  /  ЛЕВ';line=radioLines[0];
    }else if(danger?.role){
      const secondsLeft=(danger.shade!.primeUntil??0)-s.elapsed;
      title=secondsLeft>0?'ДВОЙНИК · 67 ЧЕРЕЗ '+(Math.ceil(secondsLeft*10)/10).toFixed(1).replace('.',',')+' с':'ДВОЙНИК · '+ROLES[danger.role].power.toUpperCase();
      line=ROLES[danger.role].name+' · '+threats[danger.role];
    }else if(mark){
      title=mark.id===id?'ТЕБЯ ВИДЯТ':'ЦЕЛЬ  /  '+mark.name;
      line=(run.marked!.echo?'Метка двойника · ':'Метка Наблюдателя · ')+Math.ceil(run.marked!.until-time)+' с';
    }else if(dim&&dim.remaining>0){
      title=dim.age<1?'СЛЕПОТА':'СЛЕПОТА  /  '+Math.ceil(dim.remaining)+' с';
      const role=s.players.find(m=>m.id===id)?.tank.role;
      line=dim.age<3||!role?'Поворачивай башню, чтобы светить':lightHints[role];
    }else if(combo){
      title='КОМБО ДВОЙНИКОВ ×'+combo.kit!.combo;
      line='Раздели их, чтобы сорвать связку';
    }else if(time%PULSE<3.3){
      title=stage(run)?'ВИТОК '+(stage(run)+1):'ВОЛНА ∞';
      line=stage(run)?'Поглощённые стали сильнее':'Держитесь вместе. Передышек больше нет.';
    }
    if(!title)return;
    this.message.hidden=false;
    if(this.last!==title+line){
      this.last=title+line;
      this.message.querySelector('b')!.textContent=title;
      this.message.querySelector('small')!.textContent=line;
    }
  }
}

export function survivalPanel(run:Eclipse,records:BattleRecords,battle:string,challenge=false){
  const card=document.createElement('section');
  card.className='survival-panel';
  const best=challenge?records.storage.challengeBest:records.storage.eclipseBest;
  card.innerHTML='<small>ЗАТМЕНИЕ ПОГЛОТИЛО ОТРЯД</small><strong>'+clockText(seconds(run))+'</strong>'+
    '<em>'+(records.eclipseWinner===battle?'Новый рекорд':'Время выживания')+' · '+['Соло','Двое','Трое','Четверо'][run.size-1]+'</em>'+
    '<div><span>Враги <b>'+(run.kills-run.bosses)+'</b></span><span>Боссы <b>'+run.bosses+'</b></span><span>Спасения <b>'+run.saves+'</b></span></div>'+
    '<small>РЕКОРДЫ · '+(challenge?'ИСПЫТАНИЕ':'ПОСЛЕ КАМПАНИИ')+'</small><div>'+best.map((ticks,i)=>'<span class="'+(i===run.size-1?'record-size':'')+'">'+
      ['Соло','Двое','Трое','Четверо'][i]+'<b>'+(ticks?clockText(ticks/NET.tickRate):'—')+'</b></span>').join('')+'</div>';
  return card;
}
