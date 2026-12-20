import { advicePanel,paintAdvice } from './crew-advice';
import { facts } from './menu-info';
import './challenge.css';
import { ARENAS, arenaIds } from './arenas';
import { art } from './location-art';
import { moduleBudget, standard, talentBudget, type ChallengePlan } from './challenge';
import { milestones, upgrades } from './evolutions';
import { MODULES, moduleEffect, type ModuleId } from './modules';
import { ROLES, TALENTS, type Role, type Talent } from './roles';
import { jobs } from './skills';
import type { RoomInfo } from './protocol';
import type { NetworkGame } from './network';
import type { GameStorage } from './storage';

function toggle<T>(list:T[],id:T){
  if(list.includes(id))list.splice(list.indexOf(id),1);
  else list.push(id);
}

export class ChallengeLobby {
  private plan?:ChallengePlan;
  private tab=0;
  private revision=-1;
  private key='';
  private saved=false;
  constructor(private root:HTMLElement,private game:NetworkGame,private storage:GameStorage){}
  update(room:RoomInfo,visible:boolean){
    if(this.root.hidden===visible)this.root.hidden=!visible;
    if(!visible){this.key='';return;}
    const key=room.matchId+'/'+room.round+'/'+room.hostEpoch;
    if(key===this.key&&room.revision===this.revision)return;
    const me=room.players.find(p=>p.id===this.game.id);
    if(!me)return;
    if(key!==this.key){
      this.key=key;this.tab=0;this.saved=false;
      const role=me.role&&me.role!=='recruit'?me.role:'assault';
      this.plan=structuredClone(me.plan??{...this.storage.favorites[role]??standard(role),arena:null,ready:false});
      this.render(room);
      if(!me.plan)this.game.selectPlan(this.plan);
    }
    this.revision=room.revision;
    this.status(room);
  }
  private status(room:RoomInfo){
    this.root.querySelector('strong')!.textContent=room.countdown+' с';
    const ready=this.root.querySelector('button')!;
    ready.disabled=(room.countdown??0)<=3;
    if(ready.disabled)ready.textContent='Начинаем…';
    if(this.root.querySelector('.crew-advice'))this.advice(room);
    const list=this.root.querySelector('output')!;
    list.replaceChildren();
    for(const p of room.players){
      const row=document.createElement('span');
      const name=document.createElement('b'),vote=document.createElement('small');
      name.textContent=(!p.connected?'○ ':p.plan?.ready?'✓ ':'… ')+p.name;
      vote.textContent=p.plan&&p.plan.arena!==null?ARENAS[p.plan.arena]:'Без голоса';
      row.append(name,ROLES[p.role&&p.role!=='recruit'?p.role:'assault'].name,vote);
      row.classList.toggle('ready',!!p.plan?.ready&&p.connected);
      list.append(row);
    }
  }
  private advice(room:RoomInfo){
    // Preview our local pick while the updated plan travels to the host.
    const crew=room.players.map(p=>p.id===this.game.id?{...p,role:this.plan!.role}:p);
    paintAdvice(this.root,crew,this.game.id,true);
  }
  private render(room:RoomInfo){
    const p=this.plan!,role=p.role,job=jobs[role];
    const changed=()=>{
      this.saved=false;
      this.game.selectPlan(p);
      this.render(this.game.room??room);
    };
    this.root.innerHTML='<header><strong></strong><button type="button" class="ready-up"></button></header><output></output><nav></nav><section></section><footer></footer>';
    const ready=this.root.querySelector('button')!;
    ready.textContent=p.ready?'✓ Готов · изменить':'Я готов';
    this.status(room);
    ready.onclick=()=>{p.ready=!p.ready;changed();};
    const area=this.root.querySelector('section')!;
    const add=(parent:Element,title:string,detail:string,selected:boolean,action:()=>void,disabled=false)=>{
      const b=document.createElement('button');
      b.type='button';b.textContent=title;
      b.setAttribute('aria-pressed',String(selected));b.disabled=disabled;
      if(detail){const small=document.createElement('small');small.textContent=detail;b.append(small);}
      b.onclick=action;parent.append(b);return b;
    };
    const pick=(title:string,detail:string,selected:boolean,action:()=>void,blocked=false)=>
      add(area,title,detail,selected,()=>{action();changed();},blocked||p.ready);
    const note=(title:string)=>{
      const line=document.createElement('p');line.textContent=title;area.append(line);
    };
    const tabs=['Роль','Модули '+p.modules.length+'/'+moduleBudget,'Таланты '+p.talents.length+'/'+talentBudget,'Карта'];
    tabs.forEach((title,i)=>add(this.root.querySelector('nav')!,title,'',this.tab===i,()=>{this.tab=i;this.render(this.game.room??room);}));
    if(this.tab===0){
      const roles=document.createElement('div');area.append(roles);
      for(const id of Object.keys(ROLES) as Role[])add(roles,ROLES[id].name,'',role===id,()=>{
        Object.assign(p,structuredClone(this.storage.favorites[id]??standard(id)));changed();
      },p.ready||role===id).dataset.role=id;
      area.insertAdjacentHTML('beforeend',advicePanel);
      this.advice(room);
      area.append(facts([[job[0],job[1]],['Пассивно',ROLES[role].passive],['Обе ветки',job[2]+' + '+job[4]]]));
      milestones.forEach((wave,i)=>upgrades[role][wave].forEach(([name,effect],j)=>
        pick(name,effect,p.mods[i]===j,()=>{p.mods[i]=j===0?0:1;})));
    }else if(this.tab===1){
      note('Сними модуль, чтобы освободить место для другого.');
      for(const id of Object.keys(MODULES) as ModuleId[]){
        const on=p.modules.includes(id);
        pick(MODULES[id].name,moduleEffect(id,true),on,()=>toggle(p.modules,id),!on&&p.modules.length>=moduleBudget);
      }
    }else if(this.tab===2){
      note('Выбери до трёх талантов. Двойник скопирует твою сборку.');
      for(const id of Object.keys(TALENTS) as Talent[]){
        const t=TALENTS[id],on=p.talents.includes(id);
        if(!t.role||t.role===role)pick(t.name,t.effect,on,()=>toggle(p.talents,id),!on&&p.talents.length>=talentBudget);
      }
    }else{
      area.className='maps';
      note('Голосуй за локацию. При ничьей решит жребий.');
      for(const id of arenaIds){
        const b=pick(ARENAS[id],'',p.arena===id,()=>{p.arena=id;});
        b.style.backgroundImage='linear-gradient(transparent,#070a19ed),url("'+art[id]+'")';
      }
    }
    const footer=this.root.querySelector('footer')!;
    add(footer,this.saved?'✓ Сохранено':'Сохранить сборку','',false,()=>{
      this.storage.savePreset(p);this.saved=true;this.render(this.game.room??room);
    });
    add(footer,'Сбросить','',false,()=>{Object.assign(p,standard(role));changed();},p.ready);
  }
}
