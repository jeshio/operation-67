import { paintAdvice } from './crew-advice';
import { stats,type Fact } from './menu-info';
import { presentEclipseGift } from './eclipse-gift';
import { ARENAS } from './arenas';
import { EclipseUI, survivalPanel } from './eclipse-ui';
import { clockText, seconds } from './eclipse';
import { signalGuide, paintName, roleDial, SquadSignals, updateDial } from './squad-hud';
import { SquadActions } from './squad-actions';
import { rolePicker,bindRoles,paintRole } from './role-picker';
import { available, PILOTS } from './roles';
import { rescueProgress,SHOP } from './workshop';
import { RESCUE } from './tactics';
import { CONFIG } from './config';
import { icon } from './ui-icons';
import { BATTLE_MODES, isBattleMode, minPlayers } from './battle-mode';
import { RACE, RACE_ROUTES, RACE_COLORS, raceClock, raceCategory, raceLaneName, raceProgress } from './race';
import { SECTORS } from './sector';
import { edgePoint, inside, placeNames } from './view';
import { hudNumber, setHidden } from './hud-dom';
import { YardLobby } from './yard-lobby';
import { CARGO, YARDS, yardGate, passTarget, requiredHits, INTERCEPT, INTERCEPT_SIDES, personalPoints, type InterceptTeams } from './intercept';
import { JoinFlow, type JoinIntent } from './join-flow';
import { MODULES } from './modules';
import { moduleList } from './module-ui';
import { BattleRecords, recordSummary } from './records';
import type { GameProfile } from './profile';
import { ChallengeLobby } from './challenge-lobby';
import { NetworkGame, networkEndpoint } from './network';
import { normalizeRoomCode, ROOM_CODE_LENGTH, validMatchId } from './room-code';
import { SKINS, type BattleState, type Member } from './coop';
import type { GameEvent } from './simulation';
import type { GameRenderer } from './render';

const roomModes=Object.keys(BATTLE_MODES).filter(isBattleMode).filter(mode=>mode!=='eclipse');
const entryTitles={create:'Создать комнату',code:'Войти по коду',eclipse:'Затмение'};

import { personalStats } from './contribution';
import { honors } from './skills';
export class OnlineUI {
  private challenge:ChallengeLobby;
  private yard:YardLobby;
  private squad:SquadActions;
  private signals:SquadSignals;
  private iconSizes=new Map<boolean,{width:number;height:number}>();
  private iconLayout?:GameRenderer['layout'];
  private eclipse:EclipseUI;
  private gift?:HTMLDialogElement;
  private refs:Record<string,HTMLElement>={};
  element:HTMLElement;private card:HTMLElement;private flow:JoinFlow;private entryStage='';private menu=false;private feed:{text:string;until:number}[]=[];private copied='';private copiedUntil=0;private savedRound=-1;private names=new Map<number,HTMLElement>();
  constructor(private game:NetworkGame,root:HTMLElement,private profile:GameProfile,private records:BattleRecords,private actions:{gesture:()=>void;settings:()=>void;clearInput?:()=>void;celebrate?:()=>void},private entryPage:keyof typeof entryTitles='create'){
    if(this.entryPage==='eclipse'&&!records.storage.eclipseUnlocked)this.entryPage='create';
    const direct=this.entryPage==='eclipse';
    this.element=document.createElement('section');this.element.id='online';this.element.innerHTML=`
      <div id="net-mode-banner" role="status" hidden><b id="net-format" hidden></b><div id="net-race-positions" role="group" aria-label="Прогресс гонки" hidden></div><span id="net-objective"></span></div>
      <div id="net-cargo-guide" hidden><div id="net-cargo-marker" class="net-yard-marker cargo"><i>↑</i><b>Ящик</b></div><div id="net-exit-depot" class="net-yard-marker"><i>↑</i><b>Депо</b></div><div id="net-exit-gate" class="net-yard-marker"><i>↑</i><b>Ворота</b></div></div>
      <div id="net-names"></div><div id="net-team"></div><div id="net-feed" aria-live="polite"></div><div id="net-connection" role="status" hidden></div>
      <div id="net-observe" hidden><b>Танк подбит</b><span id="net-observe-note">Вернёшься после завершения волны — с 50 брони</span><small id="net-progress"></small><button id="net-watch">Другой напарник →</button></div>
      <div id="net-overlay"><div class="net-card" role="dialog" aria-modal="true" aria-labelledby="net-heading">
        <div class="net-card-header">
          <button id="net-entry-back" class="gear-button" aria-label="Назад" hidden>${icon('back')}</button>
          <h2 id="net-heading"></h2>
          <button id="net-screen" class="gear-button screen-button" hidden></button>
          <button id="net-settings" class="gear-button" aria-label="Настройки">${icon('settings')}</button>
        </div>
      <div id="net-create-options" hidden>
      ${direct?'<div class="eclipse-brief"><b>Бесконечная волна · 1–4 игрока</b><p>60 с на сборку танка и выбор карты. Продержитесь как можно дольше.</p></div>':''}
      <fieldset class="room-options" ${direct?'hidden':''}><legend>Режим боя</legend>
      ${roomModes.map(mode=>`<label class="room-option">${icon(mode)}<input type="radio" name="room-mode" value="${mode}" ${mode==='coop'&&!direct?'checked':''}><b>${BATTLE_MODES[mode].name}</b><small>${BATTLE_MODES[mode].description}</small></label>`).join('')}
      <label class="room-option eclipse-card">${icon('eclipse')}<input type="radio" name="room-mode" value="eclipse" ${direct?'checked':''} ${records.storage.eclipseUnlocked?'':'disabled'}>
      <b>${records.storage.eclipseUnlocked?'Затмение':'??? · Секретное испытание'}</b>
      <small>${records.storage.eclipseUnlocked?BATTLE_MODES.eclipse.description:'Победи Цитадель на 67-й волне. По приглашению можно войти уже сейчас.'}</small></label>
      </fieldset>
      <fieldset class="room-options"><legend>Доступ</legend>
      <label class="room-option"><input type="radio" name="room-kind" value="private" checked><b>Личная</b><small>По коду или ссылке</small></label>
      <label class="room-option"><input type="radio" name="room-kind" value="public"><b>Общая</b><small>Для всех игроков</small></label>
      </fieldset>
      <button id="net-confirm-create" type="button" class="primary-button">Создать комнату</button></div>
      <form id="net-code-box" class="profile-field" novalidate hidden>
      <label for="net-code">Код комнаты</label><input id="net-code" inputmode="numeric" maxlength="${ROOM_CODE_LENGTH}" placeholder="Например, 0427" autocomplete="off" enterkeyhint="go" aria-describedby="net-code-error">
      <small id="net-code-error" class="field-error" role="status" hidden></small><button type="submit" id="net-join" class="primary-button">Войти</button></form>
      <section id="open-nights" hidden><button type="button" class="secondary-button">Обновить список Затмений</button><div></div></section>
      <form id="net-name-form" class="profile-field" novalidate hidden><label for="net-name">Имя над танком</label><input id="net-name" maxlength="16" autocomplete="nickname" placeholder="Например, Лев" enterkeyhint="go" aria-describedby="net-name-error"><small id="net-name-error" class="field-error" role="status"></small><button class="primary-button" type="submit">В бой</button></form>
      <div id="net-joining" role="status" hidden><div class="joining-symbol" aria-hidden="true">67</div><p>Скоро ты будешь на арене</p></div><div id="net-entry-error" hidden><p id="net-entry-message" role="alert"></p><button id="net-retry" class="primary-button">Попробовать ещё раз</button></div>
      <div id="net-room" hidden><div class="room-composition"><div id="net-room-info"><div><b id="room-mode"></b><span id="room-size"></span></div><strong id="room-digits" aria-label="Код комнаты"></strong></div><div id="net-roster"></div><div class="net-two"><button id="net-copy-code">Копировать код</button><button id="net-copy-link">Ссылка другу</button></div>
        <label id="net-manual-copy" hidden>Скопируй вручную<input id="net-invitation" readonly spellcheck="false"></label>
      </div><section id="challenge" hidden></section><section id="yard-ballot" hidden></section>${rolePicker('lobby-role')}<p id="net-xp" hidden></p><p id="net-room-hint" role="status"></p><button id="net-start" class="primary-button">Начать бой</button><button id="net-back" class="primary-button">Продолжить бой</button>
        <div id="net-supply" hidden><span id="supply-label"></span><strong id="supply-time"></strong></div>
        <div id="net-tactic" hidden></div>
        <details id="net-modules" name="battle-info" class="module-list"><summary></summary><ul></ul></details>
        ${signalGuide()}<div id="net-results"></div><details id="mode-options"><summary>Сменить режим</summary><div id="net-switch-mode" hidden>${roomModes.map(mode=>`<button id="net-switch-${mode}" class="secondary-button" hidden>${BATTLE_MODES[mode].action}</button>`).join('')}<button id="net-cancel-mode" class="secondary-button" hidden>Отменить смену режима</button></div></details></div>
      <p id="net-status" role="status"></p><button id="net-leave" class="text-button">Выйти в главное меню</button></div></div>`;
    root.append(this.element);for(const e of this.element.querySelectorAll<HTMLElement>('[id]'))this.refs[e.id]=e;this.card=this.element.querySelector('.net-card')!;
    bindRoles(this.get('lobby-role'),role=>{
      if(this.get('lobby-role').hidden)return;
      const coop=(game.room?.nextMode??game.room?.battleMode)==='coop';
      if(coop&&!available(role,profile.campaign.unlockedRoles))return;
      game.selectRole(role);
      if(coop)profile.selectRole(role);
    });
    this.challenge=new ChallengeLobby(this.get('challenge'),game,records.storage);
    this.get('open-nights').querySelector('button')!.onclick=()=>void this.listNights();
    this.yard=new YardLobby(this.get('yard-ballot'),game);
    this.eclipse=new EclipseUI(root);
    this.signals=new SquadSignals(this.get('net-names'));
    this.squad=new SquadActions(game,this.element,actions.clearInput,actions.celebrate);
    this.flow=new JoinFlow(profile,request=>{actions.gesture();if(request.battleMode==='eclipse'&&records.storage.eclipseUnlocked)request.eclipsePass=true;game.enter(request);},()=>game.stop());
    const name=this.get<HTMLInputElement>('net-name');name.value=profile.nameConfirmed?profile.name:'';
    name.oninput=()=>{this.flow.error='';this.get('net-name-error').textContent='';name.removeAttribute('aria-invalid');};
    this.get('net-name-form').onsubmit=e=>{e.preventDefault();this.flow.confirm(name.value);name.setAttribute('aria-invalid',String(!!this.flow.error));this.paintEntry();};
    this.get('net-retry').onclick=()=>{
      if(game.rejoinMatchId)this.requestJoin({mode:'rejoin',matchId:game.rejoinMatchId});
      else{this.flow.retry();this.paintEntry();}
    };
    this.get('net-entry-back').onclick=()=>this.backFromEntry();
    this.get('net-confirm-create').onclick=()=>{
      const mode=this.element.querySelector<HTMLInputElement>('[name=room-kind]:checked')?.value==='public'?'public':'private';
      const selected=this.element.querySelector<HTMLInputElement>('[name=room-mode]:checked')?.value;
      this.requestJoin({mode,battleMode:isBattleMode(selected)?selected:'coop'});
    };
    const query=new URLSearchParams(location.search),invitedCode=query.get('room'),inviteMatch=query.get('match');
    const codeField=this.get<HTMLInputElement>('net-code'),codeError=this.get('net-code-error');
    codeField.oninput=()=>{codeField.removeAttribute('aria-invalid');codeError.hidden=true;};
    this.get('net-code-box').onsubmit=e=>{
      e.preventDefault();const code=normalizeRoomCode(codeField.value);
      if(!code){codeError.textContent='Введи четыре цифры кода комнаты.';codeError.hidden=false;codeField.setAttribute('aria-invalid','true');codeField.focus();return;}
      const matchId=code===normalizeRoomCode(invitedCode)&&validMatchId(inviteMatch)?inviteMatch:undefined;
      this.requestJoin({mode:'code',code,matchId});
    };
    this.get('net-settings').onclick=actions.settings;
    this.get('net-leave').onclick=()=>game.leave();this.get('net-start').onclick=()=>{actions.gesture();game.continue();game.start();};this.get('net-back').onclick=()=>this.toggle(false);this.get('net-watch').onclick=()=>game.nextWatch();
    for(const mode of roomModes)this.get(`net-switch-${mode}`).onclick=()=>{
      this.get<HTMLDetailsElement>('mode-options').open=false;
      game.selectMode(mode);
      if(game.state?.phase==='playing')this.toggle(false);
    };
    this.get('net-cancel-mode').onclick=()=>game.selectMode(game.room?.battleMode??'coop');
    const manualCopy=this.get('net-manual-copy'),invitation=this.get<HTMLInputElement>('net-invitation');
    invitation.onclick=()=>invitation.select();
    invitation.oncopy=()=>window.sectorMetrics?.invite();
    const copy=async(text:string)=>{
      if(!text)return;
      manualCopy.hidden=true;
      this.copiedUntil=0;
      try{
        await navigator.clipboard.writeText(text);
        window.sectorMetrics?.invite();
        this.copied='Скопировано';
        this.copiedUntil=performance.now()+5000;
      }catch{
        // A phone visiting the game over local HTTP may have no Clipboard API.
        if(!this.element.isConnected||this.get('net-overlay').hidden)return;
        invitation.value=text;
        manualCopy.hidden=false;
        invitation.focus();
        invitation.select();
      }
    };
    this.get('net-copy-code').onclick=()=>void copy(game.room?.code??'');this.get('net-copy-link').onclick=()=>{
      if(!game.room)return;
      const u=new URL(location.href);u.search='';u.searchParams.set('room',game.room.code);u.searchParams.set('match',game.room.matchId);void copy(u.href);
    };
    if(invitedCode){codeField.value=invitedCode;this.entryPage='code';}
    this.paintEntry();
  }
  backFromEntry(){
    if(this.game.room)return false;
    const mode=this.flow.intent?.mode;
    if((this.flow.stage==='name'||this.flow.stage==='error') && (mode==='code'||mode==='private'||mode==='public')){
      this.flow.back();
      this.paintEntry();
    }else this.game.leave();
    return true;
  }
  requestJoin(intent:JoinIntent){this.flow.request(intent);this.paintEntry();}
  private async listNights(){
    const list=this.get('open-nights').querySelector('div')!;
    list.textContent='Ищем открытые комнаты…';
    try{
      const response=await fetch(networkEndpoint()+'/api/rooms',{cache:'no-store'});
      const rooms=await response.json();
      if(!response.ok||!Array.isArray(rooms))throw Error();
      list.replaceChildren();
      for(const r of rooms){
        const code=normalizeRoomCode(r?.eclipseCode),matchId=r?.roomId;
        if(!code||!validMatchId(matchId)||!Number.isInteger(r.players)||r.players<1||r.players>=4)continue;
        const b=document.createElement('button');
        b.type='button';b.className='secondary-button';
        b.textContent='Затмение · '+code+' · '+r.players+'/4 · '+(r.wave?'В бою':'Подготовка');
        b.onclick=()=>this.requestJoin({mode:'code',code,matchId});
        list.append(b);
      }
      if(!list.childElementCount)list.textContent='Свободных комнат Затмения пока нет';
    }catch{list.textContent='Не удалось загрузить список комнат';}
  }
  private paintEntry(){
    const g=this.game,room=!!g.room,stage=this.flow.stage,entry=!room&&stage==='friends';
    // Room metadata arrives before the first game snapshot. The lobby can also
    // outlive its countdown for a few frames while the host starts the round.
    const loading=room&&(!g.state||(g.state.phase==='menu'&&g.recovering&&!g.needsResume));
    const screen=loading?'loading':room?'room':entry?this.entryPage:stage;
    if(screen===this.entryStage && (room||entry||stage==='connecting'))return;
    const joining=loading||(!room&&stage==='connecting');
    const canRejoin=stage==='error'&&!!g.rejoinMatchId;
    this.get('net-room').hidden=screen!=='room';
    this.get('net-create-options').hidden=!entry||this.entryPage==='code';
    this.get('net-code-box').hidden=!entry||this.entryPage!=='code';
    this.get('open-nights').hidden=screen!=='code';
    if(screen==='code')void this.listNights();
    this.get('net-name-form').hidden=room||stage!=='name';
    this.get('net-joining').hidden=!joining;
    this.get('net-entry-error').hidden=room||stage!=='error';
    this.text('net-entry-message',this.flow.error);
    this.text('net-name-error',stage==='name'?this.flow.error:'');
    this.get('net-status').hidden=!room;
    this.get('net-settings').hidden=joining;
    this.get('net-entry-back').hidden=room||joining;
    this.get('net-leave').hidden=!room&&!joining;
    this.text('net-leave',joining?'Отмена':'Выйти в главное меню');
    if(loading)this.text('net-heading',g.state?'Начинаем бой…':'Подключаемся к комнате…');
    if(!room&&screen!==this.entryStage)this.get('net-heading').textContent=stage==='name'?'Как тебя зовут?':stage==='connecting'?(this.flow.intent?.mode==='quick'?'Ищем отряд…':'Подключаемся…'):canRejoin?'Вернуться в комнату':stage==='error'?'Не удалось войти':entryTitles[this.entryPage];
    if(screen!==this.entryStage){
      this.entryStage=screen;
      this.card.dataset.screen=screen;
      this.card.scrollTop=0;
      if(screen==='room')return;
      this.card.classList.remove('auto-start','yard-lobby','night-lobby');
      if(stage==='name'){
        const name=this.get<HTMLInputElement>('net-name'),mode=this.flow.intent?.mode;
        this.get('net-name-form').querySelector('button')!.textContent=mode==='private'||mode==='public'?'Создать комнату':mode==='code'?'Войти':'В бой';
        if(this.profile.nameConfirmed)name.value=this.profile.name;
        name.focus();
      }
      else if(joining){this.get<HTMLInputElement>('net-name').blur();this.get('net-leave').focus();}
      else if(stage==='error'){
        const retry=this.get('net-retry'),mode=this.flow.intent?.mode;
        retry.textContent=canRejoin?'Присоединиться снова':'Попробовать ещё раз';
        retry.hidden=(mode==='resume'||mode==='rejoin')&&!this.game.lastRoom;
        (retry.hidden?this.get('net-entry-back'):retry).focus();
      }else if(screen==='code')this.get('net-code').focus();
      else if(screen==='eclipse')this.element.querySelector<HTMLInputElement>('[name=room-kind]:checked')?.focus();
      else if(screen==='create')this.element.querySelector<HTMLInputElement>('[name=room-mode]:checked')?.focus();

    }
  }
  private text(id:string,value:string){
    const el=this.get(id);
    if(el.textContent!==value)el.textContent=value;
  }
  get<T extends HTMLElement=HTMLElement>(id:string){return this.refs[id] as T;}
  get controlsBlocked(){return this.blocked||this.squad.choice.open;}
  get blocked(){return this.game.recovering||this.game.needsResume||!this.game.connected||!this.game.room||this.menu||this.game.view.phase!=='playing';}
  toggle(value=!this.menu){this.menu=value;if(!value){this.game.continue();this.actions.gesture();}}
  destroy(){this.eclipse.destroy();this.squad.destroy();for(const id of ['net-team','net-feed','net-connection','net-mode-banner'])this.get(id).remove();this.element.remove();document.body.classList.remove('battle-menu-open','intercept-mode','sector-mode','race-mode','pvp-mode');}
  update(events:GameEvent[],renderer:GameRenderer){
    const g=this.game,s=g.state,room=g.room;this.flow.observe(room,g.error);this.paintEntry();const playing=s?.phase==='playing'||s?.phase==='dying';
    if(room&&room.round!==this.savedRound){this.savedRound=room.round;if(!g.needsResume)this.menu=false;}
    setHidden(this.get('net-overlay'),!!room&&!!playing&&!this.menu&&!g.needsResume&&!g.recovering&&g.connected);
    const overlayOpen=!this.get('net-overlay').hidden;
    const compactCrew=!overlayOpen&&document.body.classList.contains('crew-hud');
    this.eclipse.update(s,g.id,!overlayOpen);
    const night=s?.expedition?.eclipse;
    const overlayChanged=overlayOpen!==document.body.classList.contains('battle-menu-open');
    if(overlayChanged){
      document.body.classList.toggle('battle-menu-open',overlayOpen);
      this.card.scrollTop=0;
      if(!overlayOpen){
        this.get('net-manual-copy').hidden=true;
        for(const section of this.card.querySelectorAll<HTMLDetailsElement>('details[name="battle-info"][open],#signal-guide details[open]'))section.open=false;
      }
      if(overlayOpen && playing)requestAnimationFrame(()=>{
        if(this.menu&&!this.element.inert)this.get('net-back').focus();
      });
    }
    const feedParent=overlayOpen?this.card:document.getElementById('feed-slot')!;if(this.get('net-feed').parentElement!==feedParent)feedParent.append(this.get('net-feed'));
    const connectionParent=overlayOpen?this.card:document.getElementById('context-slot')!;if(this.get('net-connection').parentElement!==connectionParent)connectionParent.append(this.get('net-connection'));
    const modeBanner=this.get('net-mode-banner');
    const bannerParent=overlayOpen?this.get('net-room'):document.getElementById('context-slot')!;
    if(modeBanner.parentElement!==bannerParent)bannerParent.prepend(modeBanner);
    const intercept=!!s?.intercept, teams=s?.intercept?.teams??s?.sector?.teams, sector=s?.sector, race=s?.race;
    const pvp=intercept||!!sector||!!race;
    if(s)this.squad.update(s,renderer,!pvp&&!overlayOpen&&!this.element.inert&&s.phase==='playing');
    else this.squad.choice.hide();
    const mode=room?.battleMode??'coop';
    const pending=room?.nextMode?BATTLE_MODES[room.nextMode].name:null;
    document.body.classList.toggle('intercept-mode',intercept);
    document.body.classList.toggle('sector-mode',!!sector);
    document.body.classList.toggle('race-mode',!!race);
    document.body.classList.toggle('pvp-mode',pvp);
    const instructions=pending&&!compactCrew?`Следующий бой · ${pending}`:s&&playing&&intercept?this.interceptStatus(s):'';
    if(s?.intercept){
      const cargo=CARGO[s.intercept.kind], color='#'+cargo.color.toString(16).padStart(6,'0');
      modeBanner.style.setProperty('--cargo',color);
      const marker=this.get('net-cargo-marker');
      marker.style.setProperty('--cargo',color);
      const label=marker.querySelector('b')!;
      if(label.textContent!==cargo.name)label.textContent=cargo.name;
    }
    const showRace=!!race&&!!playing&&!overlayOpen;
    const touchYard=document.body.classList.contains('touch-mode');
    const raceSlots=race?.carts.flatMap((cart,slot)=>cart.active?[slot]:[])??[];
    const scoreboard=playing&&(intercept||sector)&&teams&&(!touchYard||!teams.sides[g.id])
      ?this.teamScoreboard(teams):'';
    const format=this.get('net-format'), objective=this.get('net-objective');
    const positions=this.get('net-race-positions');
    setHidden(positions,!showRace||raceSlots.length<2);
    modeBanner.classList.toggle('race-positions',!positions.hidden);
    if(race&&!positions.hidden){
      const localLane=race.lanes[g.id];
      const progress=raceSlots.map(slot=>raceProgress(race.carts[slot].x));
      const key=`${touchYard}:${race.teams}:${localLane}:${raceSlots.join(',')}:${progress.join(',')}`;
      if(positions.dataset.key!==key){
        positions.dataset.key=key;
        positions.replaceChildren(...raceSlots.map((slot,i)=>{
          const item=document.createElement('span'), name=raceLaneName(race,slot);
          item.classList.toggle('self',slot===localLane);
          item.style.setProperty('--paint',RACE_COLORS[slot]);
          item.title=`${name} · ${progress[i]}%`;
          item.style.setProperty('--progress',progress[i]+'%');
          const label=slot===localLane?'Вы':race.teams||!touchYard?name:'К'+(slot+1);
          item.textContent=label+' '+progress[i]+'%';
          return item;
        }));
      }
    }
    setHidden(format,!scoreboard);setHidden(modeBanner,!scoreboard&&!instructions&&positions.hidden);
    if(format.textContent!==scoreboard)format.textContent=scoreboard;
    if(objective.textContent!==instructions)objective.textContent=instructions;
    setHidden(this.get('net-cargo-guide'),!intercept||!playing||overlayOpen);
    setHidden(this.get('net-team'),!room||(!overlayOpen&&s?.players.length===1));
    const connection=this.get('net-connection');this.text('net-connection',g.connectionNotice);setHidden(connection,!room||!playing||!g.connected||!g.connectionNotice);
    const loading=this.entryStage==='loading';
    if(overlayOpen||!compactCrew||overlayChanged){
      const status=g.error||(!g.connected?g.status:loading?'':g.recovering?'Восстанавливаем бой…':performance.now()<this.copiedUntil?this.copied:'');
      this.text('net-status',status);
    }
    const now=performance.now();
    const words={joined:'вошёл в отряд',left:'вышел',lost:'потерял связь',returned:'снова на связи'};
    for(const e of g.presence.splice(0))if(e.playerId!==g.id)this.feed.push({text:`${e.name} ${words[e.kind]}`,until:now+5000});
    for(const e of events)if(e.type==='upgrade'&&e.module&&e.actorId!==g.id)this.feed.push({text:`${s?.players.find(p=>p.id===e.actorId)?.name??'Игрок'} установил ${MODULES[e.module].name}`,until:now+5000});

    if(intercept)for(const e of events)if(e.type==='landing'&&e.text&&e.text!=='Ящик на земле')
      this.feed.push({text:e.text,until:now+1700});
    this.feed=this.feed.filter(e=>e.until>now).slice(-3);
    // Landscape sticks occupy the corners. The middle stays playable down to the lower edge.
    const {free,width,height,portrait}=renderer.layout;
    const field=!pvp&&!portrait&&document.body.classList.contains('touch-mode')
      ?{left:0,right:width,top:compactCrew?free.top:Math.min(height*.35,115),bottom:height-16}:free;
    const feed=this.get('net-feed');
    const tip=this.signals.update(s,g.view.enemies,g.id,this.savedRound,renderer,!pvp&&!overlayOpen,feed,(compactCrew||!this.feed.length)&&connection.hidden,field);
    feed.classList.toggle('team-cue',!!tip);
    this.text('net-feed',tip??(compactCrew?'':this.feed.map(e=>e.text).join('\n')));
    if(loading)return;
    if(!s||!room){if(g.error&&this.flow.stage==='friends')this.get('net-heading').textContent='Комната закрыта';return;}
    const color=(member:Member)=>{
      const lane=race?.lanes[member.id];
      if(lane!==undefined)return RACE_COLORS[lane];
      const side=teams?.sides[member.id];
      return side?INTERCEPT_SIDES[side].color:`#${SKINS[member.skin].color.toString(16).padStart(6,'0')}`;
    };
    for(const [id,label] of this.names)if(!s.players.some(p=>p.id===id)){label.remove();this.names.delete(id);}
    // Compact squad icons are fixed by CSS. The local pointer and teammate
    // badges have different heights. Desktop names depend on text and buffs.
    if(this.iconLayout!==renderer.layout||!compactCrew){
      this.iconSizes.clear();
      this.iconLayout=compactCrew?renderer.layout:undefined;
    }
    const tags=[];
    for(const p of s.players){
      let label=this.names.get(p.id);
      if(!label){
        label=document.createElement('span');
        label.className='net-name';
        label.style.left=label.style.top='0px';
        this.names.set(p.id,label);
        this.get('net-names').append(label);
      }
      const own=p.id===g.id;
      label.classList.toggle('self',own);
      label.style.setProperty('--paint',color(p));
      const charging=sector&&sector.boostUntil[p.id]>s.elapsed;
      const text=(charging?'ϟ ':'')+(own?'Вы':p.name);
      paintName(label,text,p,s,compactCrew,own);
      const t=g.view.allies?.find(t=>t.id===p.id)??p.tank;
      const point=renderer.screen(t);
      // In the chase view a plain self label would sit directly on the gun.
      const redundant=own&&renderer.cameraMode==='chase'&&!charging&&label.childElementCount===1;
      if(!playing||overlayOpen||redundant||p.tank.hp<=0||!inside(point,field)){
        setHidden(label,true);
        continue;
      }
      if(!compactCrew||!this.iconSizes.has(own))setHidden(label,false);
      const top=t.role==='guardian'&&(t.netPower??0)>0?4.55:renderer.cameraMode==='classic'?0:1.9;
      const healthSpace=top&&renderer.awareness?.hostiles.some(enemy=>enemy.id===t.id)?28:0;
      const rise=top?Math.max(0,point.y-renderer.screen(t,top).y+5+healthSpace-(compactCrew?25:38)):0;
      tags.push({...point,rise,id:p.id,label,width:0,height:0,self:own,status:compactCrew||own||label.childElementCount>1});
    }
    // Finish the visibility and text changes before measuring the squad in one layout pass.
    for(const tag of tags){
      const size=this.iconSizes.get(tag.self);
      tag.width=size?.width??tag.label.offsetWidth;
      tag.height=size?.height??tag.label.offsetHeight;
      if(compactCrew&&!size&&tag.width&&tag.height)
        this.iconSizes.set(tag.self,{width:tag.width,height:tag.height});
    }
    tags.sort((a,b)=>Number(b.id===g.id)-Number(a.id===g.id));
    const placed=placeNames(tags,field,compactCrew);
    for(const tag of tags){
      const position=placed.find(v=>v.id===tag.id);
      setHidden(tag.label,!position);
      if(position)tag.label.style.transform='translate('+position.x+'px,'+position.y+'px)';
    }
    if(intercept&&playing&&!overlayOpen)this.yardMarkers(s,renderer);
    const challenge=mode==='eclipse';
    const preparing=challenge&&!playing&&room.countdown!==null&&room.stage==='running'&&!g.recovering;
    const squad=(room.nextMode??room.battleMode)==='coop';
    const yard=(mode==='intercept'||mode==='sector'||mode==='race')&&!pending&&!playing&&room.stage==='running'&&!g.recovering;
    const roles=overlayOpen&&(squad||yard||challenge)?new Map(room.players.map(p=>[p.id,(playing?s.players.find(m=>m.id===p.id)?.tank.role:undefined)??p.role??'assault'])):undefined;
    const team=this.get('net-team');
    const order=(member:Member)=>Number(teams?.sides[member.id]==='orange');
    const members=teams?[...s.players].sort((a,b)=>order(a)-order(b)):s.players;
    const dials=!overlayOpen&&!pvp&&playing;
    const teamKey=dials?'crew:'+g.id+':'+members.map(p=>[p.id,p.skin,p.tank.role,p.name].join(':')).join('|'):`${mode}:${g.id}:${overlayOpen&&squad}:${s.intercept?.cargo.carrier}:`+members.map(p=>`${roles?.get(p.id)}:${p.id}:${color(p)}:${p.name}:${Math.ceil(p.tank.hp)}:${p.connected}:${s.intercept?.deliveries[p.id]??0}:${Math.floor(sector?.control[p.id]??0)}`).join('|');
    if(team.dataset.key!==teamKey){
      team.dataset.key=teamKey;
      team.replaceChildren(...members.map(p=>{
        const line=document.createElement('div');
        line.className=p.id===g.id?'self':'';
        line.style.setProperty('--paint',color(p));
        const name=document.createElement('b'), hp=document.createElement('span');
        const carrying=s.intercept?.cargo.carrier===p.id&&playing;
        line.classList.toggle('has-cargo',!!carrying);
        name.textContent=(carrying?'◆ ':'')+p.name;
        hp.textContent=!p.connected?'Нет связи':p.tank.hp<=0?'Подбит':`${Math.ceil(p.tank.hp)} ♥`;
        if(s.intercept&&!teams)hp.textContent+=` · ${personalPoints(s.intercept,p.id)}/${INTERCEPT.pointsToWin}`;
        if(sector&&!teams)hp.textContent+=` · ${Math.floor(sector.control[p.id]??0)} с`;
        if(dials)line.append(roleDial(p));
        line.append(name);
        if(overlayOpen&&(squad||yard||challenge)){
          const tag=document.createElement('small'),r=PILOTS[roles?.get(p.id)??'assault'];
          tag.textContent=r.name;
          tag.style.color=r.color;
          line.append(tag);
          if(!playing&&p.connected)hp.textContent=yard?(p.away?'Отошёл':'100 ♥'):(r.hp+(preparing&&room.players.find(q=>q.id===p.id)?.plan?.modules.includes('armor')?30:0))+' ♥';
        }
        line.append(hp);return line;
      }));
    }
    if(dials&&!team.hidden)members.forEach((m,i)=>updateDial(team.children[i] as HTMLElement,m));
    const roster=this.get('net-overlay').hidden?document.getElementById(compactCrew?'crew-mates':'squad-slot')!:this.get('net-roster');if(team.parentElement!==roster)roster.append(team);
    const self=s.players.find(p=>p.id===g.id);
    const dead=g.view.player.hp<=0&&s.phase==='playing';setHidden(this.get('net-observe'),!dead||this.menu||g.needsResume||g.recovering);setHidden(this.get('net-watch'),s.players.filter(p=>p.tank.hp>0).length<2);
    const waiting=s.intercept?.waiting.includes(g.id);
    const timer=s.intercept?.respawnAt[g.id]??sector?.respawnAt[g.id]??race?.respawnAt[g.id];
    if(dead)this.get('net-observe-note').textContent=pvp?(waiting?'Вступишь при доставке или по таймеру':'Танк вернётся с полной бронёй'):'Вернёшься после завершения волны — с 50 брони';
    this.text('net-watch',pvp?'Другой игрок →':'Другой напарник →');
    if(dead)this.get('net-progress').textContent=pvp?(timer===undefined?'':`Возвращение через ${Math.ceil(Math.max(0,timer-s.elapsed))} с`):s.breakTime>0?'Ищем безопасное место для возвращения':s.capture?`Точка: ${Math.max(0,s.capture.duration-s.capture.progress-s.capture.hold).toFixed(1)} с удержания осталось`:`Волна ${s.wave} · осталось врагов: ${s.enemies.length+s.portals.length+s.remaining}`;

    if(dead&&!pvp&&self?.rescueProgress!==undefined){
      this.text('net-observe-note','Напарник может вернуть тебя в бой. Или дождись передышки.');
      if(self.rescueProgress>0)this.text('net-progress',`Тебя чинят · ${Math.floor(self.rescueProgress/RESCUE.seconds*100)}%`);
    }
    if(dead&&night){
      this.text('net-observe-note',self?.rescueProgress!==undefined?'Тебя может спасти напарник':'Спасение откроется на следующем витке');
      if(!self?.rescueProgress)this.text('net-progress','Время выживания · '+clockText(seconds(night)));
    }
    if(dead&&self?.rescueProgress!==undefined){
      const flight=rescueProgress(s.players.map(p=>p.tank),self.id,s.elapsed);
      if(flight!==undefined){
        this.text('net-observe-note','Спасательные дроны уже летят');
        this.text('net-progress','До возвращения · '+Math.ceil((1-flight)*SHOP.rescue*10)/10+' с');
      }
    }

    // The roster, signals and observer controls stay live. Repaint the lobby
    // on both overlay transitions (including reconnects), and on battle end.
    if(compactCrew&&!overlayChanged&&mode==='coop'&&!pvp&&!night&&s.phase==='playing')return;
    let heading=s.phase==='over'?(s.expedition?.won?`Победа · ${CONFIG.title}`:'Отряд вернулся на базу'):playing?'Бой продолжается':'Собираем отряд';
    this.card.classList.toggle('night-lobby',preparing);
    this.challenge.update(room,preparing);
    if(challenge||night)heading=preparing?'Затмение · Подготовка':s.phase==='over'?'Итоги Затмения':'Затмение';
    if(intercept)heading=s.phase==='over'?'Итоги перехвата':playing?YARDS[s.intercept!.map].name:'Перехват';
    if(sector)heading=s.phase==='over'?'Итоги «Царя сектора»':playing?SECTORS[sector.map].name:'Лобби «Царя сектора»';
    if(race)heading=s.phase==='over'?'Итоги гонки':playing?RACE_ROUTES[race.map].name:'Гонка тележек';
    this.text('net-heading',g.recovering?'Восстанавливаем бой…':heading);
    this.text('room-mode',BATTLE_MODES[mode].name);
    this.text('room-size',`${room.public?'Общая':'Личная'} · ${s.players.length} из 4`);
    this.text('room-digits',room.code);
    const ready=room.players.filter(p=>p.present&&p.connected&&p.foreground).length;
    const owner=room.owner===g.id;
    this.card.classList.toggle('auto-start',mode==='coop'&&room.round===0&&room.countdown!==null);
    let hint=owner?'':'Ждём, когда создатель начнёт бой.';
    if(playing){
      const score=overlayOpen&&document.body.classList.contains('crew-hud')?hudNumber(s.score)+' очков · ':'';
      hint=score+'Твой танк остаётся на арене.';
    }
    else if(minPlayers(mode)===2&&ready<2)hint=s.phase==='over'?'Для реванша нужны два игрока.':sector?'Для старта нужны два игрока.':'Для старта «Перехвата» нужны два игрока.';
    if(room.countdown!==null)hint=room.countdown>0?`Начинаем через ${Math.ceil(room.countdown)} с`:'Начинаем бой…';
    const xp=s.phase==='over'?this.profile.career.earned(room.matchId,room.round):0;
    setHidden(this.get('net-xp'),xp===0);
    if(xp)this.text('net-xp','+'+xp+' опыта за бой · Уровень '+this.profile.career.level);
    this.text('net-room-hint',g.awayMessage||(preparing?'':hint));
    const options=this.get<HTMLDetailsElement>('mode-options');
    setHidden(options,challenge||!owner||(!room.round&&room.countdown!==null));
    if(pending&&!options.hidden&&!options.open)options.open=true;
    setHidden(this.get('net-switch-mode'),options.hidden);
    const cancel=this.get<HTMLButtonElement>('net-cancel-mode');
    setHidden(cancel,!pending);cancel.disabled=g.recovering;
    for(const option of roomModes){
      const button=this.get<HTMLButtonElement>(`net-switch-${option}`);
      setHidden(button,!!pending||mode===option||ready<minPlayers(option));
      button.disabled=g.recovering;
    }
    const start=this.get<HTMLButtonElement>('net-start');
    setHidden(start,challenge&&room.round===0||!!playing||!owner||room.countdown!==null||!!pending||ready<minPlayers(mode));
    this.text('net-start',challenge?'Новая попытка':s.phase==='over'?(pvp?'Реванш':'Ещё бой'):race?'Старт':pvp?`Начать «${BATTLE_MODES[mode].name}»`:'Начать бой');
    setHidden(this.get('net-back'),!playing);
    start.disabled=(this.get('net-back') as HTMLButtonElement).disabled=g.recovering;
    const picker=this.get('lobby-role');
    this.card.classList.toggle('yard-lobby',yard);
    this.yard.update(room,yard);
    setHidden(picker,(!squad&&!yard)||playing||room.stage!=='running'||g.recovering);
    if(!picker.hidden)paintRole(picker,roles?.get(g.id)??this.profile.role,room.nextMode??mode,this.profile.campaign.unlockedRoles);
    if(!picker.hidden)paintAdvice(picker,room.players,g.id,squad,this.profile.campaign.unlockedRoles);
    const guide=this.get<HTMLDetailsElement>('signal-guide');
    setHidden(guide,pvp||s.phase!=='playing'||s.peak<=1);
    const ownModules=self?.tank.modules??[];
    setHidden(this.get('net-supply'),pvp||s.phase!=='playing');
    setHidden(this.get('net-modules'),this.get('net-supply').hidden||!ownModules.length);
    if(overlayOpen){
      const wait=night?night.supplyAt-seconds(night):(s.emergencyReadyAt??0)-s.elapsed;
      this.text('supply-label',night?'Снабжение':'Ремонт с воздуха');
      this.text('supply-time',wait>0?'Через '+Math.ceil(wait)+' с':night?'Доступно':'Готов');
      moduleList(this.get('net-modules'),ownModules,!!night);
    }
    const results=this.get('net-results');
    const resultKey=s.phase==='over'?JSON.stringify([
      room.code,room.round,night,this.records.storage.challengeBest,this.records.storage.eclipseBest,this.records.eclipseWinner,s.intercept,this.records.storage.yardBest,sector,this.records.storage.sectorBest,teams,race,this.records.storage.raceBest,s.score,s.wave,
      s.players.map(p=>[p.id,p.name,p.kills,Math.round(p.damage),p.bestStreak,p.rescues]),this.records.storage.record,
    ]):'';
    if(s.phase==='over'&&results.dataset.key!==resultKey){
      results.dataset.key=resultKey;results.replaceChildren();
      if(race){
        const title=document.createElement('h3');
        const winners=s.players.filter(player=>race.lanes[player.id]===race.winner);
        title.textContent=race.winner===null?'Ничья на финише':race.teams?`Победа · ${raceLaneName(race,race.winner)}`
          :winners[0]?`Первым финишировал ${winners[0].name}`:'Тележка на финише';
        results.append(title);
        const best=this.records.storage.raceBest[raceCategory(race)];
        const partial=race.carts[race.lanes[g.id]!]?.startX>RACE.start;
        results.append(stats(RACE_ROUTES[race.map].name,[
          ['Время',raceClock(s.elapsed*1000)],
          partial?['Поздний старт','Вне рекорда']:['Рекорд',best?raceClock(best.ms):'—'],
        ],'#7ee3d6'));
        const progress=(id:number)=>raceProgress(race.carts[race.lanes[id]??0].x);
        for(const player of [...s.players].sort((a,b)=>progress(b.id)-progress(a.id))){
          const slot=race.lanes[player.id]!;
          const switches=race.stops.filter(stop=>stop.openAt!==null&&stop.priority===slot).length;
          results.append(stats(player.name,[['Путь',progress(player.id)+'%'],['Стрелки',switches],['Урон',Math.round(player.damage)]],color(player)));
        }
      } else if(sector){
        const winner=s.players.find(player=>player.id===sector.winner);
        const title=document.createElement('h3');
        title.textContent=teams?.winner?'Победа · '+INTERCEPT_SIDES[teams.winner].name:winner?'Победитель · '+winner.name:'Матч завершён';
        results.append(title);
        if(teams){
          const tally=document.createElement('p');
          tally.textContent='Синие '+teams.scores.blue.toFixed(1)+' с · '+teams.scores.orange.toFixed(1)+' с Оранжевые';
          results.append(tally);
        }
        const best=this.records.storage.sectorBest;
        results.append(stats('Личные рекорды',[['Контроль',(best.tenths/10).toFixed(1)+' с'],['Усиления',best.boosts]],'#7ee3d6'));
        const seconds=(id:number)=>sector.control[id]??0;
        for(const player of [...s.players].sort((a,b)=>seconds(b.id)-seconds(a.id))){
          results.append(stats(player.name,[['Контроль',seconds(player.id).toFixed(1)+' с'],['Усиления',sector.boosts[player.id]??0]],teams?color(player):undefined));
        }
      } else if(s.intercept){
        const winner=s.players.find(player=>player.id===s.intercept?.winner);
        const title=document.createElement('h3');
        if(teams?.winner)title.textContent=`Победа · ${INTERCEPT_SIDES[teams.winner].name}`;
        else title.textContent=winner?`Победитель · ${winner.name}`:'Перехват завершён';
        results.append(title);
        if(teams){
          const tally=document.createElement('p');tally.textContent=this.teamTally(teams);results.append(tally);
        }
        const best=this.records.storage.yardBest;
        results.append(stats('Рекорды за матч',[['Доставки',best.deliveries],['Выбито',best.steals],['Пасы',best.passes]],'#7ee3d6'));
        const match=s.intercept;
        const deliveries=(id:number)=>personalPoints(match,id);
        for(const player of [...s.players].sort((a,b)=>deliveries(b.id)-deliveries(a.id))){
          const id=player.id;
          const values:Fact[]=[['Очки',personalPoints(match,id)],['Доставки',match.deliveries[id]??0],['Выбито',match.steals[id]??0]];
          if(teams)values.push(['Пасы',match.passes[id]??0]);
          results.append(stats(player.name,values,teams?color(player):undefined));
        }
      } else {
        if(night)results.append(survivalPanel(night,this.records,room.matchId+':'+room.round,challenge));
        else if(this.records.isRecord){const badge=document.createElement('b');badge.className='net-record-badge';badge.textContent='Новый рекорд в отряде!';results.append(badge);}
        const total=document.createElement('h3');total.textContent=challenge||night?ARENAS[s.expedition!.arena]:`${hudNumber(s.score)} очков · волна ${s.wave}`;results.append(total);
        const best=document.createElement('p');best.className='net-record-summary';best.textContent=`Рекорд в отряде: ${recordSummary(this.records.storage.record)}`;if(!night)results.append(best);
        for(const award of honors(s.players)){
          const item=document.createElement('p');item.className='award-row';item.textContent=award;results.append(item);
        }
        const label=document.createElement('h4');label.textContent='Личный вклад';results.append(label);
        for(const p of s.players)results.append(stats(p.name,personalStats(p)));
      }
    }
    setHidden(results,preparing||s.phase!=='over');
    // The final checkpoint and the results snapshot can arrive in either order.
    const awardHere=mode==='coop'&&!results.hidden&&s.expedition?.won&&this.records.eclipseAward===room.matchId+':'+room.round;
    if(!awardHere||room.countdown!==null){
      this.gift?.close();
      this.gift=undefined;
    }else if(this.records.storage.eclipseGiftPending&&!this.element.inert&&!g.recovering){
      this.gift=presentEclipseGift(this.element,this.records.storage);
    }
  }
  private teamTally(teams:InterceptTeams) {
    return `${INTERCEPT_SIDES.blue.name} ${teams.scores.blue}:${teams.scores.orange} ${INTERCEPT_SIDES.orange.name}`;
  }
  private teamScoreboard(teams:InterceptTeams) {
    const side=teams.sides[this.game.id];
    if(!side)return this.teamTally(teams);
    const rival=side==='blue'?'orange':'blue';
    const value=(n:number)=>this.game.view.sector?Math.floor(n+1e-8)+' с':String(n);
    return INTERCEPT_SIDES[side].name+' (вы) '+value(teams.scores[side])+' · '+value(teams.scores[rival])+' '+INTERCEPT_SIDES[rival].name;
  }
  private interceptStatus(state:BattleState) {
    const m=state.intercept!,id=this.game.id,cargo=m.cargo,now=state.elapsed;
    const type=CARGO[m.kind],holder=cargo.carrier,side=m.teams?.sides[id];
    if(m.waiting.includes(id)||state.players.find(p=>p.id===id)?.tank.hp===0)return '';
    if(now<cargo.landsAt)return type.name+' · сброс через '+Math.ceil(cargo.landsAt-now)+' с';
    const label=m.kind==='premium'?'Ценный ×2':m.overtime?'Золотой':type.name;
    if(holder===null)return m.locked===id?'Подбор через '+Math.ceil(m.unlockAt-now)+' с':label+' · Забери груз';
    const ally=side&&side===m.teams?.sides[holder];
    const loss=requiredHits(m,holder)-m.hits;
    if(holder!==id){
      const target=state.players.find(p=>p.id===holder)?.name??'носителя';
      return ally?'Прикрой · '+target:loss===1?'Ещё удар · выбей груз':'Перехвати · '+target;
    }
    const left=Math.ceil(m.fuseUntil-now),gate=m.gate;
    if(left>0&&left<=3)return 'Сброс через '+left+' с'+(side&&this.canPass(m,now)?' · Передай груз':'');
    if(loss===1)return 'Ещё удар — потеря груза';
    if(gate.side*cargo.x>0&&gate.side*cargo.x<yardGate(gate.side).x&&
      (gate.closed||gate.closesAt-now<=INTERCEPT.gateWarning))
      return (gate.side===1?'Ворота':'Депо')+' · Объезжай шлагбаум';
    if(left>0)return 'Вези к выходу · сброс через '+left+' с';
    if(side&&!document.body.classList.contains('touch-mode')&&this.canPass(m,now))return 'Вези к выходу · пас пробелом';
    return label+' · Вези к любому выходу';
  }
  private canPass(m:NonNullable<BattleState['intercept']>,now:number){
    const view=this.game.view;
    return !!passTarget(m,now,view.player,view.allies??[],view);
  }
  private yardMarkers(state:BattleState,renderer:GameRenderer) {
    const v=this.game.view, cargo=state.intercept!.cargo;
    const carrier=v.allies?.find(p=>p.id===cargo.carrier);
    const origin=renderer.screen(v.focus??v.player), free=renderer.layout.free;
    const {portrait,width,height,insets}=renderer.layout;
    // In landscape the sticks only occupy the corners. The middle reaches the bottom edge.
    const landscape=!portrait&&document.body.classList.contains('touch-mode');
    const padX=Math.min(landscape?190:68,(free.right-free.left)*.32);
    const bottom=landscape?height-insets.bottom:free.bottom;
    const padY=Math.min(portrait?38:22,(bottom-free.top)/4);
    const bounds={left:free.left+padX,right:free.right-padX,top:free.top+padY,bottom:bottom-padY};
    // Show one task at a time. Two remote exits can otherwise hide the crate on a short screen.
    const delivering=cargo.carrier===this.game.id;
    const markers=[
      { id:'net-cargo-marker', point:carrier??cargo, hide:delivering },
      { id:'net-exit-depot', point:INTERCEPT.exits[0], hide:!delivering },
      { id:'net-exit-gate', point:INTERCEPT.exits[1], hide:!delivering },
    ];
    for(const {id,point,hide} of markers) {
      const element=this.get(id);
      if(hide){element.hidden=true;continue;}
      const target=renderer.screen(point);
      const offscreen=!inside(target,bounds), pos=offscreen?edgePoint(target,origin,bounds):target;
      element.hidden=!offscreen&&(id!=='net-cargo-marker'||Math.hypot(target.x-origin.x,target.y-origin.y)<70);
      if(element.hidden)continue;
      if(delivering&&'name' in point){
        const distance=Math.ceil(Math.hypot(point.x-v.player.x,point.z-v.player.z));
        const caption=element.querySelector('b')!,text=point.name+' · '+distance+' м';
        if(caption.textContent!==text)caption.textContent=text;
      }
      let x=pos.x;
      const y=Math.max(bounds.top,pos.y-(offscreen?0:54));
      if(Math.abs(x-origin.x)<70&&Math.abs(y-origin.y)<50){
        const direction=target.x>=origin.x?1:-1;
        x=Math.min(width-65,Math.max(65,origin.x+direction*88));
      }
      element.style.left=x+'px';element.style.top=y+'px';
      const arrow=element.querySelector('i')!;
      arrow.hidden=!offscreen;
      arrow.style.transform=`rotate(${Math.atan2(target.y-origin.y,target.x-origin.x)+Math.PI/2}rad)`;
    }
  }

}
