import { ARENAS, DISTRICTS, FIELDS, PAD_RADIUS, arenaObstacles, type ArenaId } from './arenas';
import { result, voting, voteEnd, type Fork } from './expedition';
import { powerEffect, talentEffect, ROLES, TALENTS } from './roles';
import { ROUTE_START, talentWindow, RESCUE, TACTICS, offerAfter, lastTacticWave } from './tactics';
import type { BattleState, Member } from './coop';
import type { GameRenderer } from './render';
import type { NetworkGame } from './network';
import { clamp, edgePoint, inside } from './view';

function preview(id:ArenaId){
  const {color,x,z}=DISTRICTS[id];
  const {outline,water,halfWidth:w,halfDepth:h}=FIELDS[id];
  const walls=arenaObstacles(id).filter(o=>o.kind==='cover').map(o=>
    '<rect x="'+(o.x-o.w/2)+'" y="'+(o.z-o.d/2)+'" width="'+o.w+'" height="'+o.d+'" rx=".4" fill="#ffffffcf"/>');
  return '<svg aria-hidden="true" viewBox="'+[-w-1,-h-1,2*w+2,2*h+2].join(' ')+'" style="background:#0e1b28">'+
    '<polygon points="'+outline.map(p=>p.join(',')).join(' ')+'" fill="'+color+'" stroke="#bce9fa" stroke-width=".5"/>'+
    water.map(b=>'<rect x="'+(b.x-b.w/2)+'" y="'+(b.z-b.d/2)+'" width="'+b.w+'" height="'+b.d+'" fill="#0e1b28"/>').join('')+walls.join('')+
    [1,-1].map(n=>'<circle cx="'+x*n+'" cy="'+z*n+'" r="'+PAD_RADIUS+'" fill="#ffce6d"/>').join('')+'</svg>';
}

export class SquadActions {
  private panel=document.createElement('section');
  private buttons:HTMLButtonElement[]=[];
  private note:HTMLElement;
  private markers=new Map<number,HTMLElement>();
  private key=(event:KeyboardEvent)=>{
    if(this.panel.hidden||this.panel.closest('[inert]')||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
    const slot=['Digit1','Digit2','Digit3'].indexOf(event.code);
    if(slot>=0&&this.buttons[slot].isConnected){event.preventDefault();this.buttons[slot].click();}
  };

  constructor(private game:NetworkGame,private root:HTMLElement){
    this.note=root.querySelector<HTMLElement>('#net-tactic')!;
    this.panel.id='tactic-offer';
    this.panel.hidden=true;
    this.panel.setAttribute('aria-label','Выбор усиления');
    this.panel.innerHTML='<header><b></b><span></span></header>';
    for(const slot of [0,1,2] as const){
      const button=document.createElement('button');
      button.type='button';
      button.innerHTML='<kbd>'+(slot+1)+'</kbd><b></b><small></small>';
      // A held movement stick suppresses the browser's synthetic touch click.
      button.onpointerdown=e=>{
        if(e.pointerType==='touch'){e.preventDefault();this.game.chooseTactic(slot);}
      };
      button.onclick=e=>{
        if(!this.panel.hidden&&!(e instanceof PointerEvent&&e.pointerType==='touch'))this.game.chooseTactic(slot);
        button.blur();
      };
      if(slot!==2)this.panel.append(button);
      this.buttons.push(button);
    }
    document.getElementById('context-slot')!.append(this.panel);
    window.addEventListener('keydown',this.key);
  }

  destroy(){
    this.panel.remove();
    window.removeEventListener('keydown',this.key);
  }

  update(s:BattleState,renderer:GameRenderer,visible:boolean){
    const me=s.players.find(m=>m.id===this.game.id);
    const talents=talentWindow(s.wave,s.breakTime)?me?.offer:undefined;
    const fork=s.expedition?.fork;
    const ballot=visible&&me&&fork&&voting(s.wave,s.breakTime)?fork:undefined;
    const ending=fork?.maps===null&&fork.locked===0;
    const offer=visible&&me&&!ending&&s.breakTime>0&&(talentWindow(s.wave,s.breakTime)?talents:offerAfter(s.wave));
    this.panel.hidden=!offer&&!ballot;
    if(ballot&&me)this.ballot(ballot,s,me);
    else if(offer){
      const slot=(talents?me.nextTalent:me.nextTactic)??0;
      const seconds=Math.ceil(s.breakTime)-(talents?ROUTE_START:0);
      const key=s.wave+'-'+slot+'-'+seconds+'-'+s.peak+'-'+offer.join();
      if(this.panel.dataset.key!==key){
        this.panel.dataset.key=key;
        this.panel.setAttribute('aria-label','Выбор усиления');
        this.panel.classList.remove('route');
        this.panel.classList.toggle('talents',!!talents);
        if(talents)this.panel.append(this.buttons[2]);else this.buttons[2].remove();
        this.panel.querySelector('header b')!.textContent=talents?'Навык на волны '+(s.wave+1)+'–'+(s.wave+10):'Выбери усиление на волны '+(s.wave+1)+'–'+(s.wave+3);
        this.panel.querySelector('header span')!.textContent=' · '+seconds+' с';
        this.buttons.forEach((b,i)=>{
          if(i>=offer.length)return;
          delete b.dataset.title;
          b.querySelector('svg')?.remove();
          b.querySelector('em')?.remove();
          const effect=talents?TALENTS[talents[i]]:TACTICS[offerAfter(s.wave)![i]];
          b.querySelector('b')!.textContent=effect.name;
          b.querySelector('small')!.textContent=talents?talentEffect(talents[i],s.peak===1):effect.effect;
          b.setAttribute('aria-pressed',String(slot===i));
        });
      }
    }
    const note=this.note;
    const active=me?.tank.tactic;
    const build=me?.tank.talents;
    const role=me?.tank.role;
    note.hidden=(!role&&!active&&!build?.length)||s.phase!=='playing'||!!s.intercept||!!s.race||!!s.sector;
    if(!note.hidden&&!visible){
      const endless=!!s.expedition?.eclipse;
      const last=Math.ceil(s.wave/5)*5;
      const lines=build?.map((id,i)=>TALENTS[id].name+' · '+talentEffect(id,s.peak===1)+(endless?'':' · до волны '+(last+(i===build.length-1?5:0))))??[];
      if(active)lines.unshift(TACTICS[active].name+' · '+TACTICS[active].effect+(endless?'':' · волны '+(lastTacticWave(s.wave)-2)+'–'+lastTacticWave(s.wave)));
      if(role&&me)lines.unshift('67 / '+ROLES[role].power+' · '+powerEffect(me.tank,s.peak===1));
      if(s.peak>1&&role)lines.unshift(ROLES[role].name+' · '+ROLES[role].passive);
      if(s.expedition){
        const {arena,pressure}=s.expedition;
        if(s.peak===1&&role==='engineer')lines.unshift('Дрон · '+(me?.droneUsed?(endless?'резерв исчерпан':'возврат на следующей карте'):'одно восстановление в запасе'));
        lines.unshift(ARENAS[arena]+' · в круге '+DISTRICTS[arena].effect+(endless?'':' · напор '+(pressure>0?'+':'')+pressure));
      }
      const text=lines.join('\n');
      if(note.textContent!==text)note.textContent=text;
    }
    for(const [id,el] of this.markers){
      if(!visible||!me||me.tank.hp<=0||!s.players.some(p=>p.id===id&&this.eligible(p))){el.remove();this.markers.delete(id);}
    }
    if(!visible||!me||me.tank.hp<=0)return;
    for(const m of s.players)if(this.eligible(m))this.marker(m,me,renderer);
  }

  private ballot(fork:Fork,s:BattleState,me:Member){
    const {counts,winner}=result(fork,s.players);
    const seconds=Math.ceil(s.breakTime)-voteEnd(s.wave);
    const key=['vote',fork.wave,fork.maps,me.vote,counts,winner,seconds].join('-');
    if(this.panel.dataset.key===key)return;
    this.panel.dataset.key=key;
    this.panel.classList.remove('talents');
    this.panel.classList.add('route');
    this.panel.setAttribute('aria-label','Голосование отряда');
    this.buttons[2].remove();
    const maps=fork.maps;
    this.panel.querySelector('header b')!.textContent=maps?'Куда едем? Площадь и бонус':'Победа! Цитадель пала';
    this.panel.querySelector('header span')!.textContent=' · '+seconds+' с';
    for(const i of [0,1] as const){
      const b=this.buttons[i],id=maps?.[i];
      const title=id!==undefined?ARENAS[id]:i?'Затмение':'На базу';
      const hint=id!==undefined?FIELDS[id].percent+'% · '+DISTRICTS[id].effect:i?'Выжить как можно дольше':'Завершить с победой';
      if(b.dataset.title!==title){
        b.dataset.title=title;
        b.querySelector('svg')?.remove();
        b.querySelector('em')?.remove();
        if(id!==undefined)b.insertAdjacentHTML('afterbegin',preview(id));
        b.querySelector('b')!.textContent=title;
        b.querySelector('small')!.textContent=hint;
        b.append(document.createElement('em'));
      }
      b.querySelector('em')!.textContent=(winner===i?'→ ':'')+['0 голосов','1 голос','2 голоса','3 голоса','4 голоса'][counts[i]];
      b.setAttribute('aria-pressed',String(me.vote===i));
    }
  }

  private eligible(p:Member){
    return p.rescueProgress!==undefined&&p.tank.hp<=0&&p.connected&&!p.away;
  }

  private marker(m:Member,me:Member,renderer:GameRenderer){
    let el=this.markers.get(m.id);
    if(!el){
      el=document.createElement('div');
      el.className='rescue-marker';
      el.innerHTML='<b></b><span></span><i></i>';
      this.markers.set(m.id,el);
      this.root.append(el);
    }
    const target=renderer.screen(m.tank),origin=renderer.screen(me.tank);
    const r=renderer.layout.free;
    // In landscape the sticks only occupy the corners. The middle of the arena stays visible.
    const {width,height,portrait}=renderer.layout;
    const rect=portrait?{left:r.left+32,right:r.right-32,top:r.top+21,bottom:r.bottom-21}
      :{left:58,right:width-58,top:Math.min(height*.32,100),bottom:height-44};
    const outside=!inside(target,rect);
    const point=outside?edgePoint(target,origin,rect):target;
    const fraction=(m.rescueProgress??0)/RESCUE.seconds;
    const name=el.querySelector('b')!,hint=el.querySelector('span')!;
    const text=outside?'К напарнику':fraction>0?'Ремонт '+Math.floor(fraction*100)+'%':'Встань в круг';
    const title='+ '+m.name;
    if(name.textContent!==title)name.textContent=title;
    if(hint.textContent!==text)hint.textContent=text;
    el.style.setProperty('--saved',String(fraction));
    el.style.left=point.x+'px';
    const offset=point.y+44>rect.bottom||origin.y>point.y+20?-46:44;
    el.style.top=clamp(point.y+(outside?0:offset),rect.top,rect.bottom)+'px';
    el.classList.toggle('outside',outside);
    if(outside)el.style.setProperty('--point',Math.atan2(target.y-origin.y,target.x-origin.x)+'rad');
  }
}
