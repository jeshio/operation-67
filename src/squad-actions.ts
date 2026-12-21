import { MenuSection,type Fact } from './menu-info';
import { COMBO_RANGE,COMBO_WINDOW,comboCharge,comboPercent } from './combo';
import { aimsAtGround,milestones,upgrades,ultimate } from './evolutions';
import { branch,jobs,skillDescription } from './skills';
import { ARENAS, DISTRICTS } from './arenas';
import { ChoiceDialog } from './choice-dialog';
import { cohesionText,composition } from './cohesion';
import { rescueProgress } from './workshop';
import { droneCount } from './drones';
import { duties } from './contribution';
import { SUPPORT } from './squad-support';
import { fortressBlast, fortressRadius, fortressReach, powerEffect, talentEffect, ROLES, TALENTS } from './roles';
import { RESCUE, TACTICS, lastTacticWave } from './tactics';
import type { BattleState, Member } from './coop';
import type { GameRenderer } from './render';
import type { NetworkGame } from './network';
import { clamp, edgePoint, inside } from './view';

export class SquadActions {
  readonly choice:ChoiceDialog;
  private note:HTMLElement;
  private skills:MenuSection;
  private boosts:MenuSection;
  private district:MenuSection;
  private markers=new Map<number,HTMLElement>();

  constructor(private game:NetworkGame,private root:HTMLElement,clearInput?:()=>void,celebrate?:()=>void){
    this.note=root.querySelector<HTMLElement>('#net-tactic')!;
    this.skills=new MenuSection(this.note,'Навыки');
    this.boosts=new MenuSection(this.note,'Усиления');
    this.district=new MenuSection(this.note,'Карта');
    this.choice=new ChoiceDialog(game,root,clearInput,celebrate);
  }

  destroy(){this.choice.destroy();}

  update(s:BattleState,renderer:GameRenderer,visible:boolean){
    const me=s.players.find(m=>m.id===this.game.id);
    this.choice.update(s,me,visible,renderer.showingBossBlast);
    const note=this.note;
    const active=me?.tank.tactic;
    const build=me?.tank.kit?.learned??me?.tank.talents;
    const role=me?.tank.role;
    note.hidden=(!role&&!active&&!build?.length)||s.phase!=='playing'||!!s.intercept||!!s.race||!!s.sector;
    if(!note.hidden&&!visible){
      const endless=!!s.expedition?.eclipse;
      const levels=me?.tank.kit?.mastery;
      const skills:Fact[]=[],boosts:Fact[]=[],district:Fact[]=[];
      const power='Мощь +'+(me?.tank.kit?.bonus??0);
      if(role&&me){
        skills.push([role==='guardian'?'Энергетическая стена':jobs[role][0],skillDescription(me.tank,s.wave)]);
        if(role==='assault')skills.push(['Пробой','Снаряд проходит до 24 м, пробивает врагов, ящики и ворота. Урон от 55 до 180. Стены и фронтальные щиты его останавливают. Перегрев на 2 с снижает скорость на 25%, темп огня на 30%. Дрон Инженера может охладить танк.'],
          ['Уязвимая сторона','У мини-босса и босса отлетает бронеплита. Бей со стороны раскалённых механизмов, чтобы нанести на 35% больше урона в течение 2–5 с.'],
          ['Точное уничтожение','Выстрел по метке Разведчика наносит на 25% больше урона, перегрев 1 с.'],
          ['Ближний бой','Урон пушки до 5 м +30%, затем +15% и +5%, с 15 м без бонуса. Попадания в лоб наносят на 10% меньше урона, в корму на 30% больше.'],
          ['Форсаж','В «Ярости» темп огня удваивается, попадания взрываются. За 4, 12 и 24 прямых попадания получишь 1, 2 или 3 с форсажа. Нажми «67» ещё раз или дождись конца. Твой танк едет на 20% быстрее. Рывок восстанавливается у тебя вдвое быстрее, у напарников в 1,5 раза быстрее.']);
        if(role==='engineer')skills.push(['Охлаждение','Ремонтный дрон сразу снимает перегрев Штурмовика в пределах 7 м по прямой видимости. Сначала дрон помогает раненым.']);
        if(role==='scout')skills.push(['Точное уничтожение','Отметь цель для Штурмовика. Попадание «Разрушителем брони» по метке даёт ещё 25% урона и вдвое сокращает перегрев.']);
        if(document.body.classList.contains('touch-mode')){
          if(aimsAtGround(me.tank))skills.push(['Касание',role==='guardian'?'Поставить стену перед танком':'Автоцель'],['Прицел','Потяни и отпусти. Для отмены верни палец в центр.']);
          else skills.push(['Касание',role==='guardian'?'Стена следует за прицелом':'Применить рядом с собой']);
        }else skills.push(['Управление','Правая кнопка мыши или E']);
        if(role==='artillery')skills.push(['Сдвиг','Повторное нажатие переносит грозу к прицелу один раз. Сила и время действия сохраняются.'],
          ['Цепная реакция','2 цели — ускорение, 3 — радиус +30%, 4 — молния, 5 — повтор. Ближний импульс раз в 12 с.'],
          ['Громоотводы','Во время «67» ставь точки с шагом от 3 м или бей в одну точку с точностью до 0,9 м. Урон по цепи 30 / 45 / 60. Два заряда в точке дают 100 урона в центре, три — 200. Нажми «67» для разряда или дождись конца. Финальная молния ударит в любом случае.']);
        if(role==='scout')skills.push(['Уклонение','Двойной урон следующего выстрела и возврат рывка раз в 3 с. «Призрак» даёт три копии по 20% урона. Две ищут отмеченных врагов, третья бьёт по прицелу.'+(s.peak===1&&!endless?' В одиночку +15% по отмеченным целям.':'')]);
        if(role==='guardian')skills.push(['Ядро · '+Math.floor(me.tank.kit?.core?.energy??0)+'/150','50 — двойной выстрел, 100 — рывок отталкивает врагов, 150 — ударная волна. «Крепость» отвлекает врагов и отражает снаряды. Поглощённый урон заряжает ядро. Первая волна бьёт на '+fortressRadius(me.tank)+' м и наносит '+fortressBlast.opening.center+' урона в центре и '+fortressBlast.opening.edge+' на краю. Вторая бьёт на '+fortressReach(me.tank)+' м. Чем больше заряд, тем сильнее удар — от '+fortressBlast.empty.center+' до '+fortressBlast.full.center+' в центре и от '+fortressBlast.empty.edge+' до '+fortressBlast.full.edge+' на краю. Обе ломают ящики и ворота.']);
        if(role==='engineer')skills.push(['Вылет','Сверни станцию повторным нажатием. Остаток ремонта получит танк с наименьшей долей брони в 12 м от станции.'],
          ['Повторное «67»',s.peak===1?'Обменяй двух дронов на 20 временной брони. Запас действует 8 с.':'Если после активации подбили напарника, отправь двух дронов за ним. Вылет займёт 0,9 с. Спасти каждого можно раз за волну.'],
          ['Дроны ×'+droneCount(s.wave,me.powerTime>0&&!me.tank.kit?.airlift),'Чинят напарника в 7 м или атакуют в 11 м. После 20, 50 и 60 волн добавляется дрон, после 30 доступен перехват. «67» даёт двух дронов до повторного нажатия.']);
        skills.push(['Заряд за роль',duties[role][1]+' · раз в секунду']);
        skills.push(['67 · '+ROLES[role].power,powerEffect(me.tank,s.peak===1)+
          (role==='guardian'?'. Вторая волна сработает сама. Нажми «67» ещё раз, чтобы раскрыться раньше с текущим зарядом.'+
            (s.peak>1?` Союзники под куполом не получают урона, но стреляют на ${SUPPORT.domeSlowPercent}% реже. Пока твоя «Крепость» активна, чужой купол тебя не защищает.`:''):'')]);
        if(s.peak>1){
          skills.push(['Слаженность',cohesionText(composition(s.players))]);
          skills.push([ROLES[role].name,ROLES[role].passive],
            ['Комбо','После навыка другой роли подойди ближе '+COMBO_RANGE+' м и примени свой за '+COMBO_WINDOW+' с.'],
            ['Бонус','Растут урон навыков и ремонт станции. Заряд идёт на «67».']);
          for(const n of [2,3,4])skills.push(['Комбо ×'+n,'+'+comboPercent(n)+'% · до +'+comboCharge(n)+' к заряду']);
        }
        const spec=s.wave>60?'Обе специализации':branch(me.tank);
        if(spec)boosts.push(['Ветка',spec]);
        const skill=ultimate(me.tank,s.wave);
        if(skill)boosts.push(skill);
        for(const wave of milestones){
          const pick=me.tank.kit?.mods[wave];
          if(pick!==undefined)boosts.push(upgrades[role][wave][pick]);
        }
      }
      if(levels){
        if(levels[0])boosts.push(['Радиус','+'+levels[0]*5+'%']);
        if(levels[1])boosts.push(['Восстановление','+'+levels[1]*5+'%']);
        if(levels[2])boosts.push(['Заряд','+'+levels[2]]);
      }
      for(const id of build??[])boosts.push([TALENTS[id].name,talentEffect(id,s.peak===1)]);
      if(s.expedition){
        const {arena,pressure}=s.expedition;
        district.push(['В круге',DISTRICTS[arena].effect]);
        if(!endless)district.push(['Напор',(pressure>0?'+':'')+pressure]);
        if(s.peak===1&&role==='engineer')district.push(['Дрон',me?.droneUsed?(endless?'Резерв исчерпан':'Вернётся на следующей карте'):'Одно восстановление в запасе']);
      }
      if(active){
        const end=lastTacticWave(s.wave);
        district.push([TACTICS[active].name,TACTICS[active].effect+(endless?'':' · волны '+(end-2)+'–'+end)]);
      }
      this.skills.update(role?jobs[role][0]:'',skills);
      if(me?.tank.kit?.bonus)boosts.unshift([power,'Усиливает навык и ускоряет восстановление']);
      this.boosts.update(power,boosts);
      this.district.update(s.expedition?ARENAS[s.expedition.arena]:active?TACTICS[active].name:'',district);
    }
    for(const [id,el] of this.markers){
      if(!visible||!me||me.tank.hp<=0||!s.players.some(p=>p.id===id&&this.eligible(p))){el.remove();this.markers.delete(id);}
    }
    if(!visible||!me||me.tank.hp<=0)return;
    for(const m of s.players)if(this.eligible(m))this.marker(m,me,renderer,rescueProgress(s.players.map(p=>p.tank),m.id,s.elapsed));
  }

  private eligible(p:Member){
    return p.rescueProgress!==undefined&&p.tank.hp<=0&&p.connected&&!p.away;
  }

  private marker(m:Member,me:Member,renderer:GameRenderer,flight?:number){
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
    const fraction=Math.max(flight??0,(m.rescueProgress??0)/RESCUE.seconds);
    const name=el.querySelector('b')!,hint=el.querySelector('span')!;
    const text=flight!==undefined?'Дроны '+Math.floor(flight*100)+'%':outside?'К напарнику':fraction>0?'Ремонт '+Math.floor(fraction*100)+'%':'Встань в круг';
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
