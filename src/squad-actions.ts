import { powerEffect, ROLES, TALENTS } from './roles';
import { talentWindow, RESCUE, TACTICS, offerAfter, lastTacticWave } from './tactics';
import type { BattleState, Member } from './coop';
import type { GameRenderer } from './render';
import type { NetworkGame } from './network';
import { clamp, edgePoint, inside } from './view';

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
    const offer=visible&&me&&s.breakTime>0&&(talents??offerAfter(s.wave));
    this.panel.hidden=!offer;
    if(offer){
      const slot=(talents?me.nextTalent:me.nextTactic)??0;
      const seconds=Math.ceil(s.breakTime)-(talents&&offerAfter(s.wave)?6:0);
      const key=s.wave+'-'+slot+'-'+seconds+'-'+offer.join();
      if(this.panel.dataset.key!==key){
        this.panel.dataset.key=key;
        this.panel.classList.toggle('talents',!!talents);
        if(talents)this.panel.append(this.buttons[2]);else this.buttons[2].remove();
        this.panel.querySelector('header b')!.textContent=talents?'Навык на волны '+(s.wave+1)+'–'+(s.wave+10):'Выбери усиление на волны '+(s.wave+1)+'–'+(s.wave+3);
        this.panel.querySelector('header span')!.textContent=' · '+seconds+' с';
        this.buttons.forEach((b,i)=>{
          if(i>=offer.length)return;
          const effect=talents?TALENTS[talents[i]]:TACTICS[offerAfter(s.wave)![i]];
          b.querySelector('b')!.textContent=effect.name;
          b.querySelector('small')!.textContent=effect.effect;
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
      const last=Math.ceil(s.wave/5)*5;
      const lines=build?.map((id,i)=>TALENTS[id].name+' · '+TALENTS[id].effect+' · до волны '+(last+(i===build.length-1?5:0)))??[];
      if(active)lines.unshift(TACTICS[active].name+' · '+TACTICS[active].effect+' · волны '+(lastTacticWave(s.wave)-2)+'–'+lastTacticWave(s.wave));
      if(role&&me)lines.unshift('67 / '+ROLES[role].power+' · '+powerEffect(me.tank));
      const text=lines.join('\n');
      if(note.textContent!==text)note.textContent=text;
    }
    for(const [id,el] of this.markers){
      if(!visible||!me||me.tank.hp<=0||!s.players.some(p=>p.id===id&&this.eligible(p))){el.remove();this.markers.delete(id);}
    }
    if(!visible||!me||me.tank.hp<=0)return;
    for(const m of s.players)if(this.eligible(m))this.marker(m,me,renderer);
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
