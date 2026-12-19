import type { BattleState, Member } from './coop';
import { CONFIG, ENEMY_META } from './config';
import { echoWaiting, isHidden } from './eclipse';
import type { GameRenderer } from './render';
import { roleIcon } from './ui-icons';
import { fortressBlast, powerDuration, PILOTS,pilotOf } from './roles';
import { markedUntil, protector, SUPPORT, supporting } from './squad-support';
import type { Enemy } from './simulation';
import { clamp, inside, type ViewRect } from './view';

const targetIcon='<svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4"><path d="M3 13V3H13 M27 3H37V13 M37 27V37H27 M13 37H3V27"/></svg>';

const domeLabel=`Купол · защита 100% · темп огня −${SUPPORT.domeSlowPercent}%`;

export function signalGuide(){
  const roles=[
    ['artillery','Гроза','Повторное нажатие переносит грозу','Урон растёт до конца грозы. Во время «67» бей по разным точкам для цепи молний или трижды в одно место для разряда на 200 урона в центре. Разряд сработает в конце или по повторному нажатию.'],
    ['assault','Разрушитель брони','Заряжай 2 с или нажми ещё раз','Снаряд пробивает врагов, ящики и ворота. Урон 55–180. Бей в открытую часть корпуса босса для +35% урона. Перегрев на 2 с. По метке Разведчика урон +25%, перегрев 1 с. В «Ярости» 4, 12 и 24 попадания дают 1, 2 и 3 с форсажа. Восстановление рывка у тебя ×2, у напарников ×1,5.'],
    ['guardian','Стена','200 прочности на 5 с',`Направь прицел на врагов. Стена движется вместе с тобой. Козырёк ловит снаряды, падающие на него сверху. Под куполом «Крепости» союзники не получают урона, но стреляют на ${SUPPORT.domeSlowPercent}% реже. Сам ты движешься медленнее и не стреляешь. Пока твоя «Крепость» активна, чужой купол тебя не защищает. Первая волна ломает укрытия. Вторая волна сработает сама. Поглощённый урон усиливает её до ${fortressBlast.full.center} в центре и ${fortressBlast.full.edge} на краю. Повторное нажатие «67» раскрывает Крепость раньше.`],
    ['engineer','Ремонт','Подъедь к ремонтному дрону','Повторное нажатие сворачивает станцию. Дрон доставляет остаток ремонта самому раненому танку в 12 м. Если после включения «Реанимации» подбили союзника, нажми «67» ещё раз для спасения. В одиночку два дрона превращаются в 20 временной брони на 8 с.'],
    ['scout','Метка','Бей по цели в скобках','Союзники наносят на 20% больше урона 3 с. Голограмма даёт ещё +10% против боссов тебе и союзникам. Отъедь от копии и нажми навык ещё раз, чтобы поменяться с ней местами. Дальность до 17 м. Во время «Призрака» боковые копии выбирают цели по меткам, задняя стреляет по твоему прицелу.'],
  ] as const;
  return `<details id="signal-guide" name="battle-info" hidden><summary>Значки отряда</summary>
    <ul class="dial-guide"><li>Кольцо — заряд способности</li><li>67 — можно применить</li><li>После активации — остаток времени в секундах</li></ul>
    <ul class="crew-guide"><li>Стрелка — твой танк</li><li>Значок над союзником — его роль</li><li>Полоска под значком вверху — броня</li><li>Для спасения встань в круг с крестом</li></ul>
    ${roles.map(([role,name,effect,hint])=>`<details style="--role:${PILOTS[role].color}">
      <summary>${role==='scout'?targetIcon:roleIcon(role)}<b>${name}</b><small>${effect}</small></summary>
      <p>${hint}</p></details>`).join('')}
  </details>`;
}

export function roleDial(m:Member){
  const dial=document.createElement('i'),role=pilotOf(m.tank)??'assault';
  dial.className='role-dial';
  dial.style.setProperty('--role',PILOTS[role].color);
  dial.setAttribute('role','img');
  dial.innerHTML=roleIcon(role)+'<small></small>';
  return dial;
}

// Keep the four rows mounted as health changes and timers count down.
export function updateDial(line:HTMLElement,m:Member){
  const dial=line.firstElementChild as HTMLElement;
  const live=supporting(m),active=live&&m.powerTime>0,ready=live&&!active&&m.charge>=CONFIG.power.max;
  const fraction=active?m.powerTime/powerDuration(m.tank):m.charge/CONFIG.power.max;
  const percent=live?Math.floor(clamp(fraction,0,1)*100):0;
  const extra=Math.ceil(m.reserve?.hp??0);
  const state=active?'active':ready?'ready':live?'charging':'inactive';
  const key=[state,percent,Math.ceil(m.powerTime),Math.ceil(m.tank.hp),m.tank.maxHp,extra,m.connected,m.away].join('/');
  if(dial.dataset.value===key)return;
  const armor=live?m.tank.hp/m.tank.maxHp:0;
  line.style.setProperty('--armor',100*armor+'%');
  line.classList.toggle('low',armor<.45);
  line.classList.toggle('inactive',!live);
  dial.dataset.value=key;
  dial.dataset.state=state;
  dial.style.setProperty('--filled',percent+'%');
  const role=PILOTS[pilotOf(m.tank)??'assault'];
  const caption=active?Math.ceil(m.powerTime)+' с':ready?'67':!live?'':percent+'%';
  dial.querySelector('small')!.textContent=active||ready?caption:'';
  dial.setAttribute('aria-label',m.tank.recruit?role.name:role.name+' · '+role.power+(active?' · осталось '+caption:ready?' · готово':live?' · '+caption:''));
  const hp=line.lastElementChild as HTMLElement;
  hp.textContent=!m.connected?'Нет связи':m.tank.hp<=0?'Подбит':m.away?'Отошёл':Math.ceil(m.tank.hp)+' ♥';
  line.setAttribute('aria-label',m.name+' · '+role.name+' · '+hp.textContent);
  if(live&&extra){
    const value=document.createElement('em');value.textContent='+'+extra;hp.append(value);
  }
}

function conditions(s:BattleState,m:Member){
  const guard=protector(s.players,m);
  const dome=!!guard&&guard.powerTime>0;
  return {guard:!!guard,dome,repair:(m.repairingUntil??0)>s.elapsed,extra:Math.ceil(m.reserve?.hp??0),
    fury:m.tank.role==='assault'&&m.powerTime>0};
}

export function paintName(label:HTMLElement,text:string,m:Member,s:BattleState,compact=false,own=false){
  if(compact){
    const role=pilotOf(m.tank)??'assault',key='marker/'+role+'/'+text+'/'+own;
    if(label.dataset.status===key)return;
    label.dataset.status=key;
    label.setAttribute('aria-label',text);
    label.style.setProperty('--role',PILOTS[role].color);
    label.innerHTML=own?'<svg aria-hidden="true" viewBox="0 0 20 14"><path d="M2 2H18L10 12Z" stroke="#103d4a" stroke-width="2" stroke-linejoin="round" fill="#8affdb"/></svg>':roleIcon(role);
    return;
  }
  const fx=s.expedition&&m.tank.hp>0?conditions(s,m):undefined;
  const key=[text,fx?.guard,fx?.dome,fx?.repair,fx?.fury,fx?.extra].join('/');
  if(label.dataset.status===key)return;
  label.dataset.status=key;
  label.removeAttribute('aria-label');
  const title=document.createElement('b');
  title.textContent=text;label.replaceChildren(title);
  if(!fx)return;
  const add=(effect:string,icon:string,description:string)=>{
    const chip=document.createElement('i');chip.className='status-'+effect;
    chip.innerHTML=icon;chip.setAttribute('role','img');chip.setAttribute('aria-label',description);
    label.append(chip);
  };
  if(fx.fury)add('fury',roleIcon('assault'),'Ярость');
  if(fx.guard)add(fx.dome?'dome':'guard',roleIcon('guardian'),fx.dome?domeLabel:'Защита союзника');
  if(fx.repair)add('repair',roleIcon('engineer'),'Идёт ремонт');
  if(fx.extra)add('extra','+'+fx.extra,'Временная броня +'+fx.extra);
}

const tips={
  mark:'Бей по метке · +20% урона',
  scout:'Цель отмечена · союзникам +20% урона',
  dome:domeLabel,
  extra:'Временная броня принимает урон первой',
  repair:'Инженер восстанавливает броню',
  guard:'Рядом защитник · урон по тебе −15%',
};
type Tip=keyof typeof tips;
const colors={mark:'scout',scout:'scout',dome:'guardian',guard:'guardian',repair:'engineer',extra:'engineer'} as const;

export class SquadSignals {
  private marks:HTMLElement[]=[];
  private learned=new Set<Tip>();
  private cue?:{type:Tip;since:number};
  private next=0;
  private round=-1;

  constructor(private layer:HTMLElement){}

  private bracket(i:number,e:Enemy,renderer:GameRenderer,remaining:number){
    let el=this.marks[i];
    if(!el){
      el=document.createElement('i');
      el.className='target-mark';el.setAttribute('aria-hidden','true');
      el.innerHTML=targetIcon;
      this.layer.prepend(el);this.marks.push(el);
    }
    const p=renderer.screen(e);
    const edge=renderer.screen({x:e.x+CONFIG.enemy[e.kind].radius,z:e.z});
    const size=clamp(3*Math.hypot(edge.x-p.x,edge.y-p.y),39,88);
    el.hidden=false;
    el.style.width=size+'px';
    el.style.transform='translate('+Math.round(p.x-size/2)+'px,'+Math.round(p.y-size*.68)+'px)';
    el.style.setProperty('--life',String(clamp(remaining/SUPPORT.markSeconds,0,1)));
    el.classList.toggle('danger',e.state==='windup');
  }

  update(s:BattleState|undefined,enemies:Enemy[],id:number,round:number,renderer:GameRenderer,visible:boolean,feed:HTMLElement,free:boolean,field:ViewRect){
    if(round!==this.round){this.round=round;this.learned.clear();this.cue=undefined;this.next=0;}
    const me=s?.players.find(m=>m.id===id);
    const enabled=visible&&s?.expedition&&s.phase==='playing'&&s.breakTime<=0&&me;
    let n=0,own=false,ally=false;
    if(enabled&&s){
      for(const e of enemies){
        if(e.hp<=0||isHidden(e)||echoWaiting(e))continue;
        if(s.players.length===1&&(ENEMY_META[e.kind].tier==='regular'||!me.lure?.ids.includes(e.id)||me.lure.until<=s.elapsed))continue;
        let until=0,fromAlly=false,fromMe=false;
        for(const m of s.players){
          const end=markedUntil(m,e.id);
          if(end<=s.elapsed)continue;
          if(m===me)fromMe=true;else fromAlly=true;
          until=Math.max(until,end);
        }
        if(until&&inside(renderer.screen(e),field)){
          own||=fromMe;ally||=fromAlly;
          this.bracket(n++,e,renderer,until-s.elapsed);
        }
      }
    }
    for(;n<this.marks.length;n++)this.marks[n].hidden=true;
    const busy=!free||!enabled||!s||s.players.length===1||!me||me.tank.hp<=0||feed.parentElement?.hidden||
      s.players.some(p=>p.rescueProgress!==undefined)||s.enemies.some(e=>e.state==='windup')||
      s.hazards.some(h=>h.delay>0)||s.expedition?.eclipse?.marked||
      !document.querySelector<HTMLElement>('#eclipse-message')?.hidden||
      !document.querySelector<HTMLElement>('#power-banner')?.hidden;
    if(busy||!s||!me){
      if(this.cue&&s)this.next=s.elapsed+1;
      this.cue=undefined;return;
    }
    const fx=conditions(s,me);
    const available={mark:ally,scout:own,dome:fx.dome,extra:!!fx.extra,repair:fx.repair,guard:fx.guard&&!fx.dome};
    const now=s.elapsed;
    if(this.cue){
      const {since,type}=this.cue;
      if(now-since>=.85||type==='repair')this.learned.add(type);
      if((!available[type]&&type!=='repair')||now-since>=2.4){this.cue=undefined;this.next=now+1.5;}
    }
    if(!this.cue&&now>=this.next){
      const type=(Object.keys(tips) as Tip[]).find(k=>available[k]&&!this.learned.has(k));
      if(type)this.cue={type,since:now};
    }
    if(this.cue){
      const type=this.cue.type;
      feed.style.setProperty('--cue',PILOTS[colors[type]].color);
      return tips[type];
    }
  }
}
