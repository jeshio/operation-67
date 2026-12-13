import { aimsAtGround,milestones,upgrades,ultimate } from './evolutions';
import { branch,jobs,skillDescription } from './skills';
import { ARENAS, DISTRICTS } from './arenas';
import { ChoiceDialog } from './choice-dialog';
import { powerEffect, talentEffect, ROLES, TALENTS } from './roles';
import { RESCUE, TACTICS, lastTacticWave } from './tactics';
import type { BattleState, Member } from './coop';
import type { GameRenderer } from './render';
import type { NetworkGame } from './network';
import { clamp, edgePoint, inside } from './view';

export class SquadActions {
  readonly choice:ChoiceDialog;
  private note:HTMLElement;
  private markers=new Map<number,HTMLElement>();

  constructor(private game:NetworkGame,private root:HTMLElement,clearInput?:()=>void){
    this.note=root.querySelector<HTMLElement>('#net-tactic')!;
    this.choice=new ChoiceDialog(game,root,clearInput);
  }

  destroy(){this.choice.destroy();}

  update(s:BattleState,renderer:GameRenderer,visible:boolean){
    const me=s.players.find(m=>m.id===this.game.id);
    this.choice.update(s,me,visible);
    const note=this.note;
    const active=me?.tank.tactic;
    const build=me?.tank.kit?.learned??me?.tank.talents;
    const role=me?.tank.role;
    note.hidden=(!role&&!active&&!build?.length)||s.phase!=='playing'||!!s.intercept||!!s.race||!!s.sector;
    if(!note.hidden&&!visible){
      const endless=!!s.expedition?.eclipse;
      const levels=me?.tank.kit?.mastery;
      const lines=build?.map(id=>TALENTS[id].name+' · '+talentEffect(id,s.peak===1))??[];
      if(role&&me){
        for(const wave of milestones){
          const pick=me.tank.kit?.mods[wave];
          if(pick!==undefined)lines.unshift(upgrades[role][wave][pick].join(' · '));
        }
        const skill=ultimate(me.tank,s.wave);
        if(skill)lines.unshift(skill.join(' · '));
      }
      if(levels?.some(Boolean))lines.unshift('Радиус +'+levels[0]*5+'% · восстановление +'+levels[1]*5+'% · заряд +'+levels[2]);
      if(role&&me&&s.peak>1)lines.unshift('Комбо · активируй навык рядом с другой ролью в течение 4 с');
      if(role&&me)lines.unshift([s.wave>60?'Обе специализации':branch(me.tank),'Мощь +'+(me.tank.kit?.bonus??0),jobs[role][0],skillDescription(me.tank,s.wave),
        document.body.classList.contains('touch-mode')?(aimsAtGround(me.tank)?'Тап — автоматически. Потяни для прицела, верни в центр для отмены':'Нажми для применения рядом с собой'):'ПКМ / E'].filter(Boolean).join(' · '));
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
