import type {AccountClient} from './account-client';
import { worldHint } from './living-world';
import { NET } from './net/config';
import { clockText, eclipseTitle, seconds, SHADES, waveArrival } from './eclipse';
import { evolution, patternName } from './boss-patterns';
import { compareRoles } from './role-comparison';
import { hangarMenu,bindHangar,paintHangar } from './hangar-menu';
import { FORTRESS_SLOW_PERCENT,fortressBlast,fortressDamage,powerDuration,powerEffect,ROLES } from './roles';
import { openCareer } from './career-view';
import { DistrictMap } from './district-map';
import { ARENAS, DISTRICTS, arenaId, arrivalAt } from './arenas';
import { EdgeMarkers, hudNumber, setHidden, setLabel, setText } from './hud-dom';
import { ChaseDirections } from './chase-directions';
import { PhoneHudClock, bonusLabel, nearbyModule, nextDelivery, phoneStatus, pickupCaption, rescueName } from './phone-hud';
import { icon } from './ui-icons';
import appIcon from './app-icon.svg?no-inline';
import { TACTICS, vulnerability } from './tactics';
import { breakHint } from './break-hint';
import { crownWarning, SECTOR, SECTORS, secondSite, sectorPhase, sectorScore, sectorWeather } from './sector';
import { courseHint,stationBoss } from './race-guide';
import { RACE, RACE_ROUTES, gateOpen, raceLaneName, raceProgress, raceStop, railPoint } from './race';
import { MODULES } from './modules';
import { UpgradeNotice, MODULE_DETAILS, moduleIcon } from './upgrade-notice';
import { moduleList } from './module-ui';
import { GameProfile, NAME_ERROR } from './profile';
import { FINALE, CONFIG as C, BALANCE as B, ENEMY_META } from './config';
import { CALLOUTS } from './announcer';
import { activeHoliday, holidayStrength, HOLIDAY_EFFECTS } from './holiday';
import { INTERCEPT, INTERCEPT_SIDES, interceptScore, passTarget, YARDS } from './intercept';
import { clamp, groupThreats, inside, edgePoint, targetingBounds } from './view';
import type { GameRenderer } from './render';
import { campaignPlan, mission, nextBoss } from './campaign';
import { baseGuide, baseHint } from './launch-shape';
import { coreHint } from './citadel-shape';
import { repairStatus, siegeStatus } from './siege-shape';
import { ORBIT, orbitAge, omegaCount } from './orbit';
import { PURSUIT, volleyNumber } from './omega-shape';
import { mineHint, mineTarget } from './mine-shape';
import { polarGuide, polarHint, POLAR, lightCooldown } from './polar-shape';
import { worksHint, worksTarget } from './works-shape';
import { steamHint } from './factory';
import { dockTank, FIREBOX, portNames, productionHint, progress } from './factory-shape';
import { millHint as foundryHint, productName, MILL, mounted, names as millNames } from './foundry-shape';
import { arsenalHint } from './arsenal-shape';
import { radiatorOpen, rotaryHeat } from './squall-shape';
import { coreOpen, clutchExposed, isStroke, VISE, viseSpec, viseHint } from './vise-shape';
import { POLE, consoles, consoleNames, dist, hatch, partNames, poleHint, reactor, veiled } from './pole-shape';
import { seekersOf, hurricaneHint, huntArmor, partHP, seekerY } from './hurricane-shape';
import { rangedHint, thunderBonus, thunderHint } from './ranged-shape';
import { BORER, RAM, firstPassEnd, guiding, meleeStage, returnAt } from './melee-shape';
import { stage as strikeStage, type Operation } from './operation';
import { bossCaption, planWave } from './waves';
import type { Simulation, GameEvent } from './simulation';
import { swipeSensitivity, type GameStorage } from './storage';
import { BattleRecords, recordSummary } from './records';
function poleStatus(op:Operation,sim:Simulation){
  const b=op.pole!,w=op.polar!,t=op.tick;
  const seconds=(ticks:number)=>Math.ceil(ticks/60)+'с';
  const nearest=consoles.findIndex(p=>dist(p,sim.player)<3.5);
  const i=w.hold.findIndex(n=>n>0&&n<POLE.hold);
  const target=b.guided.find(q=>q.target===sim.localId);
  const operator=i>=0&&dist(sim.player,consoles[i])<=1.55;
  const control=i>=0?(operator?'ЗАНИМАЮ ПУЛЬТ':'ПРИКРОЙ ОПЕРАТОРА')+' '+Math.floor(w.hold[i]*100/POLE.hold)+'%':
    w.ready?'ПОДМЕНА ГОТОВА':b.suppress>t?'ПОМЕХИ '+seconds(b.suppress-t):b.dome>t?'КУПОЛ '+seconds(b.dome-t):
    b.energy>t?'ПУЛЬТЫ '+seconds(b.energy-t):nearest>=0&&b.disabled[nearest]>t?'СБОЙ '+seconds(b.disabled[nearest]-t):
    nearest>=0&&(nearest||op.phase!==3)?consoleNames[nearest]+' · 1,6с':'ПУЛЬТЫ ГОТОВЫ';
  const health=(i:number)=>b.hp[i]?Math.ceil(b.hp[i]*100/POLE.hp[i])+'%':'×';
  const bank=b.hp.slice(0,4).map((n,j)=>!n?'×':n<POLE.hp[j]/2?'◐':'●').join(' ');
  const signal=target?'РАКЕТЫ НА МНЕ':b.guided.length?'ПРИКРОЙ СОЮЗНИКА':b.ping?.kind==='save'&&b.crew>1?'НУЖНО ПРИКРЫТИЕ':
    reactor(op)?'БЕЙ В ЦЕНТР ×2,5':b.fixing>=0?'БЕЙ СЮДА · '+partNames[hatch(b.fixing)]+' '+seconds(b.repairAt-t):
    veiled(op,sim.player)?'В ОБЛАКЕ':b.spotted?.at!==t?'НЕТ СИГНАЛА':'АНТЕННА '+health(4);
  return '<div class="polar-feeds"><strong>'+bank+'</strong><small>'+signal+'</small><strong class="jam">'+control+'</strong></div>';
}
function foundryStatus(op:Operation){
  const a=op.foundry!,g=op.production!.cycle;
  const rows=g?.kind==='batch'?g.lines.filter(l=>l.result==='pending').sort((l,r)=>l.lane!-r.lane!):[];
  const installed=a.mounts.filter(v=>v.hp&&mounted(v,op.tick));
  const recent=a.mounts.find(v=>v.hp&&op.tick-v.at<MILL.fit+78);
  const job=rows.find(l=>l.upgrade);
  const upgrade=recent?(mounted(recent,op.tick)?'+ ':'МОНТАЖ · ')+millNames[recent.kind]:
    job?productName(job)+' '+Math.floor(progress(job,op.tick)*100)+'%':'';
  const cars=rows.filter(l=>!l.upgrade);
  const next=cars.sort((l,r)=>l.start-r.start)[0];
  const line=next?productName(next)+' '+Math.floor(progress(next,op.tick)*100)+'%':
    a.free?'ОРУДИЯ '+(a.guns.filter(v=>v.hp).length+installed.length):'ЗАХВАТ '+a.captured+'/'+MILL.limit;
  const feed=a.pull>op.tick?'МАГНИТ':a.boost>op.tick?'ФОРСАЖ':'ЛОМ '+a.steel+'/2';
  return '<div class="polar-feeds"><strong>'+line+'</strong><small>'+(a.free?'':feed)+
    '</small><strong class="'+(recent?'restart':'')+'">'+(upgrade||'МОДУЛИ')+'　'+installed.length+'/4</strong></div>';
}
function boilerHint(op:Operation,sim:Simulation){
  const a=op.boiler!,t=op.tick,g=op.production!.cycle;
  if(op.changingUntil)return 'ВТОРОЙ ЦЕХ';
  if(a.hot>t)return 'БЕЙ В КОТЁЛ ×2';
  if(g?.kind==='steam')return steamHint(sim,g,sim.player);
  if(a.volley)return 'ЗАКЛЁПКИ · ВБОК';
  if(g?.kind==='batch'&&g.lines.some(l=>l.result==='pending'&&l.product==='medic'&&progress(l,t)>=FIREBOX.salvage))
    return 'СБЕЙ ШАРНИР · РЕМОНТ';
  return '';
}
function boilerStatus(op:Operation){
  const a=op.boiler!,g=op.production!.cycle,t=op.tick;
  const bay=(side:number)=>{
    const l=g?.kind==='batch'&&g.lines.find(q=>q.side===side);
    if(!l)return '';
    if(l.result!=='pending')return l.result==='built'?'ВЫПУСК':l.result==='stopped'?'СОРВАНО':'ЗАТОР';
    const u=progress(l,t);
    return (l.product==='medic'?(u>=FIREBOX.salvage?'✚ РЕМОНТ':'МЕДИК'):'ЛЁГКИЙ')+' '+Math.floor(u*100)+'%';
  };
  const status=a.hot>t?'КОТЁЛ '+((a.hot-t)/60).toFixed(1).replace('.',',')+' с':
    g?.kind==='steam'?'ПАР':a.volley?'ЗАЛП':g?.kind==='batch'&&t<g.end?'СБОРКА':'ПЕРЕЕЗД';
  return '<div class="polar-feeds"><strong>'+bay(-1)+'</strong><small>'+status+'</small><strong>'+bay(1)+'</strong></div>';
}
function arsenalStatus(op:Operation){
  const a=op.arsenal!,g=op.production!.cycle,t=op.tick;
  const line=(side:number)=>{
    const l=g?.kind==='batch'&&g.lines.find(q=>q.side===side);
    if(!l)return 'ЦЕХ '+(side<0?'I':'II');
    if(t<l.start&&dockTank(l.product))return portNames[l.product];
    if(l.result!=='pending')return l.result==='built'?'ВЫПУСК':l.result==='returned'?'ЗАТОР':'СОРВАНО';
    return (dockTank(l.product)?portNames[l.product]:'ЦЕХ')+' '+Math.floor(progress(l,t)*100)+'%';
  };
  const status=a.hot>t?'КОТЁЛ '+Math.ceil((a.hot-t)/60)+'с':a.boost>t?'ФОРСАЖ '+Math.ceil((a.boost-t)/60)+'с':
    'ПУШКИ '+[0,1,4].filter(i=>a.parts[i].hp).length+'/3';
  return '<div class="polar-feeds"><strong>'+line(-1)+'</strong><small>'+status+'</small><strong>'+line(1)+'</strong></div>';
}
function rocketStatus(op:Operation){
  const armor=huntArmor(op);
  const [left,radar,right]=op.hurricane!.parts.map(({hp,until},i)=>{
    const value=armor<1&&i!==1?'УРОН −'+Math.round(100-100*armor)+'%':hp?Math.ceil(hp*100/partHP(i))+'%':Math.max(0,Math.ceil((until-op.tick)/60))+'с';
    return '<strong class="'+(hp?'':'jam')+'">'+['ЛЕВ','РАДАР','ПРАВ'][i]+' · '+value+'</strong>';
  });
  return '<div class="polar-feeds">'+left+radar+right+'</div>';
}
function viseStatus(op:Operation){
  const v=op.vise!,g=op.ranged,spec=viseSpec(op.variant);
  const arms=v.arms.map((a,i)=>{
    const hp=a.hp?Math.ceil(a.hp*100/spec.drive)+'%':Math.ceil((a.repair-op.tick)/60)+'с';
    return `<strong class="${!a.hp?'jam':''}">${i?'ПРАВ':'ЛЕВ'} · ${hp} ${a.gun?'':'×'}</strong>`;
  });
  const info=isStroke(g)&&coreOpen(g,op.tick)?'ЯДРО ×2':
    isStroke(g)&&clutchExposed(g,op.tick)?'ПРИВОД '+Math.ceil((spec.clutch-g.press.clutch)*100/spec.clutch)+'%':
    op.variant===1?(isStroke(g)&&op.tick<g.end?(g.split?'ДВЕ ВОЛНЫ':'СПЛОШНОЙ ЩИТ'):'БЕЙ ПО КОРПУСУ'):
    isStroke(g)&&g.press.action==='discharge'&&op.tick<g.end?(op.variant===3?'ПРОСВЕТ В ЩИТЕ':'ВЫЙДИ ИЗ СЕКТОРА'):v.charge===VISE.capacity?'ЗАРЯЖЕН!':'ЗАРЯД '+v.charge+'%';
  return `<div class="polar-feeds">${arms[0]}<small>${info}</small>${arms[1]}</div>`;
}
function batteryStatus(op:Operation){
  const w=op.polar;
  if(!w?.guns)return '';
  const feeds=w.guns.map(({hp,repairAt},i)=>{
    const left=repairAt-op.tick;
    const value=hp?Math.ceil(hp*100/POLAR.gunHP)+'%':left<=POLAR.restart?'ПУСК!':'КЛИН '+Math.ceil(left/60)+'с';
    return `<strong class="${hp?'':left<=POLAR.restart?'restart':'jam'}">${i?'ПРАВ':'ЛЕВ'} · ${value}</strong>`;
  });
  const cd=lightCooldown(op),hold=Math.max(...w.hold);
  const tip=w.stoppedUntil>op.tick?'БЕЙ В КОРПУС':hold&&!cd?'СВЕТ '+Math.floor(hold*100/POLAR.lightHold)+'%':
    w.track?'СМЕНИ ПОЗИЦИЮ':cd>POLAR.recharge?'СВЕТ ВКЛЮЧЁН':cd?'СВЕТ ЧЕРЕЗ '+Math.ceil(cd/60)+'с':'ЦЕЛЬСЯ В СТВОЛЫ';
  return `<div class="polar-feeds">${feeds[0]}<small>${tip}</small>${feeds[1]}</div>`;
}

export const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
const number = (n: number) => hudNumber(Math.floor(n));
import { responseHint,trialHint } from './encounters';
import { ultimate } from './evolutions';
import { WALL } from './wall';
import { deliveryPreview,canRedeploy,rescueTarget } from './workshop';
import { canShift,currentDamage,focusDamage,readyRods,TEMPEST } from './tempest';
import { ASSAULT,dashWait,overheatLeft,chargeLevel,exposedSide,rallying,sprinting,stages } from './assault';
import { landing,swapWindow,SWAP } from './scout';
import { jobs,branch,skillDescription,strength } from './skills';
import { visibleComposition,chargePercent } from './cohesion';
import { PAIRS,pairIndex,PRECISION } from './pairings';
import { canChain,COMBO_NOTICE,comboPercent,comboSize } from './combo';
const emblem = `<svg class="brand-mark" viewBox="16 9 480 480" role="img" aria-label="Операция 67"><use href="${appIcon}#emblem"/></svg>`;
export class GameUI {
  account?:AccountClient;
  private districtMap?:DistrictMap;
  private el: Record<string, HTMLElement> = {}; private toastTime = 0; private dialogueTime = 0; private waveTime = 0; private lastPhase = ''; private isRecord = false; private achievementTime = 0; private shieldFlash = 0;
  private settingsFocus?:HTMLElement;
  private stopPreview?:()=>void;
  private upgrades=new UpgradeNotice(); private upgradeMarkup='';
  private crewBusy?:boolean;
  private readouts=new PhoneHudClock();
  private streakFlash=0;
  private pickupTime=0;
  get noticeBusy(){return this.crewBusy??(this.upgrades.waiting||this.lastStandUntil>0||this.achievementTime>0||this.waveTime>0);}

  private shots = new Map<number, number>();
  private readonly edgeMarkers=new EdgeMarkers();
  private readonly chaseDirections=new ChaseDirections();
  private readonly hudObserver?:ResizeObserver;
  private measuredLayout?:GameRenderer['layout'];
  private chaseControls:DOMRect[]=[];
  private markerEls: HTMLElement[] = [];
  private missileMarkers=new Map<number,HTMLElement>();
  private lastStandUntil = 0; private lastStandActor?: number; private bossMarkup = '';
  constructor(private root: HTMLElement, private storage: GameStorage, actions: { pause: () => void; resume: () => void; restart: () => void; skip: () => void; mute: () => void; music: () => void; narrator: () => void; settings:()=>void; repeat:()=>void; menu:()=>void }, private profile:GameProfile, private soloRecords:BattleRecords, private onlineRecords:BattleRecords) {
    root.insertAdjacentHTML('beforeend', `
      <div id="sector-weather" aria-hidden="true"></div><div id="vignette" aria-hidden="true"></div><div id="holiday-glow" aria-hidden="true" hidden></div><div id="damage-flash" aria-hidden="true"></div><div id="shield-flash" aria-hidden="true"></div>
      <header class="topbar">
        <div class="brand">${emblem}<div><b>${C.player.firstName.toUpperCase()}<span class="brand-slash"> / </span>ОПЕРАЦИЯ 67</b><span class="location" id="arena-name">${C.city.toUpperCase()} <span>—</span> ${C.sector.toUpperCase()}</span></div></div>
        <div id="crew-strip">
          <div id="crew-health" aria-label="Броня">${icon('shield')}<b id="crew-hp"></b><i></i></div>
          <div id="crew-stage"><small id="crew-label"></small><b id="crew-wave"></b></div>
          <div id="crew-streak">${icon('flame')}<b id="crew-count"></b></div>
          <div id="crew-mates" aria-label="Напарники"></div>
        </div>
        <div class="top-right"><div id="run-stats" class="run-stats" hidden><div><span class="eyebrow">ВОЛНА</span><b id="wave">01</b></div><div><span class="eyebrow" id="score-label">ОЧКИ</span><b id="score">0</b></div><div class="streak-stat"><span class="eyebrow" id="streak-label">СЕРИЯ</span><b id="streak">0</b></div><span id="time" class="timer">00:00</span></div>
          <button id="battle-camera" class="icon-button" type="button" aria-keyshortcuts="C">
            ${icon('camera')}<span aria-live="polite"></span><kbd>C</kbd><i aria-hidden="true"></i>
          </button>
          <button id="pause" class="icon-button" title="Пауза · Esc" aria-label="Пауза" hidden><span id="pause-text">Ⅱ</span>${icon('menu')}</button>
        </div>
      </header>
      ${hangarMenu(emblem)}
      <div id="settings" class="settings-backdrop" hidden><section class="settings-card" role="dialog" aria-modal="true" aria-labelledby="settings-title"><header><h2 id="settings-title">Настройки</h2><button id="settings-close" class="gear-button" aria-label="Закрыть настройки">${icon('close')}</button></header>
        <section class="settings-channels touch-aim-settings" aria-labelledby="touch-aim-title">
          <h3 id="touch-aim-title">Вид «За танком»</h3>
          <div><label for="swipe-sensitivity">Чувствительность свайпа</label><output for="swipe-sensitivity" id="swipe-value"></output></div>
          <input type="range" id="swipe-sensitivity" min="${swipeSensitivity.min}" max="${swipeSensitivity.max}" step="${swipeSensitivity.step}">
          <button type="button" id="aim-assist" aria-describedby="aim-assist-hint"><span>Помощь в прицеливании</span><i></i></button>
          <small id="aim-assist-hint">Рядом с целью башня поворачивается чуть медленнее. Быстрые свайпы работают как обычно.</small>
        </section>
        <form id="settings-profile" class="profile-field" novalidate><label for="settings-name">Имя в отряде</label><div class="name-edit"><input id="settings-name" maxlength="16" autocomplete="nickname" aria-describedby="settings-name-hint settings-name-error"><button class="text-button" type="submit">Сохранить</button></div><small id="settings-name-hint">Для следующего входа в комнату</small><small id="settings-name-error" class="field-error" role="status"></small></form>
        <div class="settings-channels"><button id="sound"><span>Эффекты</span><i></i></button><button id="music"><span>Музыка</span><i></i></button><button id="narrator"><span>Диктор</span><i></i></button></div><button id="sound-check" class="secondary-button">Проверить звук</button>
        <small id="sound-result" role="status"></small>
        <button id="install-help" class="secondary-button" aria-haspopup="dialog" hidden>Как добавить игру на экран</button>
        <button id="settings-guide" class="secondary-button">Повторить подсказки</button><small id="settings-note" role="status"></small></section></div>
      <button id="audio-retry" hidden>Включить звук</button>
      <div id="intro" class="intro-caption" hidden><span class="eyebrow">СЕКРЕТНЫЙ АНГАР · ДОСТУП ОТКРЫТ</span><h2>Экипаж братьев — на выезд.</h2><button id="skip" class="text-button">Пропустить вступление</button></div>
      <div id="boss-bars" class="boss-bars" hidden></div><div id="objective" class="objective" hidden><div class="objective-heading"><span id="point-arrow">↑</span><b id="point-name"></b></div><span id="point-status"></span><div class="objective-track"><i id="point-fill"></i></div><small id="point-help"></small></div><div id="achievement" class="achievement" aria-live="polite" hidden><small id="achievement-kicker">СЕРИЯ БРАТЬЕВ</small><b id="achievement-title"></b><span id="achievement-sub"></span></div>
      <div id="wave-banner" class="wave-banner" hidden><span id="wave-kicker">ПРИГОТОВЬСЯ</span><b id="wave-title">ВОЛНА 01</b></div>
      <div id="power-banner" class="power-banner" role="status" hidden>SIX <span>SEVEN</span><small>ДВОЙНЫЕ ПУШКИ · ЩИТ АКТИВЕН</small></div>
      <div id="holiday-banner" role="status" hidden>${icon('bolt')}<div><b id="holiday-title"></b><span id="holiday-detail"></span></div><b id="holiday-time" aria-hidden="true"></b><i id="holiday-progress" aria-hidden="true"></i></div>
      <div id="dialogue" class="dialogue" aria-live="polite" hidden><span class="radio-icon">02</span><div><b>${C.lev.firstName.toUpperCase()}</b><p id="dialogue-text"></p></div></div>
      <div id="hud" class="bottom-hud" hidden>
        <section class="health-panel"><div class="panel-heading"><span class="eyebrow">${C.player.name} <span class="dim">/ БРОНЯ</span></span><b><span id="hp">100</span><span class="dim"> / <span id="max-hp">100</span></span></b></div><div class="health-track"><div id="health-fill"></div></div><div class="lev-status"><span>${C.lev.name} · РЕМОНТ</span><b id="heal-status">ГОТОВ</b></div><div class="dash-status"><span><kbd>SHIFT</kbd> РЫВОК</span><b id="dash-status">ГОТОВ</b></div></section>
        <div id="hint" class="control-hint"><span><kbd>W A S D</kbd> движение</span><span id="fire-hint"><kbd>ЛКМ</kbd> огонь</span><span class="power-hint"><kbd>ПРОБЕЛ</kbd> режим 67</span><span><kbd>SHIFT</kbd> рывок и защита</span></div>
        <section id="power-panel" class="power-panel"><div class="power-number" id="charge">0<span>/67</span></div><div class="power-copy"><span class="eyebrow" id="power-label">ЗАРЯД ХАОСА</span><b id="power-action">Попадай. Копи. Удивляй.</b><div class="power-track"><div id="power-fill"></div></div></div><kbd id="power-key">ПРОБЕЛ</kbd></section>
      </div>
      <div id="break-note" class="break-note" hidden></div>
      <div id="modal" class="modal-backdrop" hidden><section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button id="pause-screen" class="gear-button screen-button" hidden></button>
        <span id="modal-kicker" class="kicker">ПЕРЕДЫШКА</span><h2 id="modal-title">Бой на паузе</h2><p id="modal-copy">Экипаж ждёт тебя.</p><div id="result-stats" class="result-stats" hidden></div><p id="solo-supply" class="supply-cooldown"></p><details id="solo-modules" class="module-list"><summary></summary><ul></ul></details><button id="resume" class="primary-button">ПРОДОЛЖИТЬ</button><button id="restart" class="secondary-button">Ещё бой</button><button id="pause-settings" class="secondary-button">Настройки</button><button id="solo-menu" class="text-button">Выйти в главное меню</button><span id="pause-hint" class="modal-footnote">ESC — вернуться в бой</span></section></div>
      <div id="touch-controls" class="touch-controls" aria-label="Сенсорное управление">
        <div id="pickup-note" hidden></div>
        <div id="move-stick" class="stick move-stick" data-touch-action="move" role="group" aria-label="Левый стик — движение"><span class="stick-thumb"></span><small id="move-caption">ДВИЖЕНИЕ</small></div>
        <div id="aim-stick" class="stick aim-stick" data-touch-action="aim" role="group" aria-label="Правый стик — башня и огонь"><span class="stick-thumb"></span><small id="aim-caption">БАШНЯ · ОГОНЬ</small></div>
        <div class="touch-abilities">
          <button id="touch-skill" hidden><span class="action-face"><span id="skill-icon"></span><b id="skill-time"></b><small id="skill-name"></small></span></button>
          <span class="action-halo" aria-hidden="true"></span><span class="action-pulse" aria-hidden="true"></span>
          <button id="touch-dash" data-touch-action="dash" aria-label="Рывок"><span class="action-face"><b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M7 5h12v12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></b><small id="touch-dash-value">РЫВОК</small></span></button>
          <span class="action-halo" aria-hidden="true"></span><span class="action-pulse" aria-hidden="true"></span>
          <button id="touch-power" data-touch-action="power" aria-label="SIX SEVEN"><span class="action-face"><b id="touch-power-icon">67</b><small id="touch-power-value">0 / 67</small><span id="touch-power-name" class="ability-caption">УСИЛЕНИЕ</span></span></button>
          <span class="action-halo" aria-hidden="true"></span><span class="action-pulse" aria-hidden="true"></span>
          <span id="skill-tip" role="status" hidden></span>
          <div id="combo-note" role="status" aria-atomic="true" hidden>
            <b id="combo-title"></b><span id="combo-detail"></span><strong id="combo-gain"></strong>
          </div>
        </div>
      </div>
      <div id="last-stand" role="status" hidden></div><div id="support-status" class="support-status" hidden></div><div id="adrenaline-status" hidden>АДРЕНАЛИН <span>УРОН +30% · СКОРОСТЬ +25%</span></div><div id="supply-marker" class="edge-marker supply-marker" hidden><i>↑</i><b>+</b></div>
      <div id="edge-markers" aria-hidden="true"></div><div id="second-marker" class="edge-marker point-marker" hidden><i>↑</i><b>Б</b></div><div id="relay-marker" class="edge-marker point-marker" hidden><i>↑</i><b>ϟ</b></div><div id="point-marker" class="edge-marker point-marker" hidden><i>↑</i><b>⚑</b></div>

    `);
    root.insertAdjacentHTML('beforeend', `<div id="battle-stack" hidden><div id="squad-slot"></div><div id="context-slot"><div id="crew-rescue" role="status" hidden></div></div><div id="skill-state" hidden></div><div id="world-hint" hidden></div><div id="notice-slot"><aside id="upgrade-notice" role="status" hidden><div id="upgrade-icon"></div><div class="upgrade-copy"><small>УСТАНОВЛЕНО · ДО КОНЦА БОЯ</small><b id="upgrade-title"></b><p id="upgrade-detail"></p></div><i id="upgrade-progress"></i></aside></div><div id="guide-slot"></div><div id="feed-slot"></div></div>`);
    for (const e of root.querySelectorAll<HTMLElement>('[id]')) this.el[e.id] = e;
    for(const id of ['boss-bars','objective','break-note','support-status','adrenaline-status','world-hint','skill-state'])this.el['context-slot'].append(this.el[id]);
    for(const id of ['last-stand','achievement','wave-banner','dialogue'])this.el['notice-slot'].append(this.el[id]);
    for (const [id, fn] of Object.entries({ pause: actions.pause, resume: actions.resume, restart: actions.restart, skip: actions.skip, sound: actions.mute, music: actions.music, narrator: actions.narrator, "menu-settings":actions.settings,"pause-settings":actions.settings,"solo-menu":actions.menu })) this.el[id].addEventListener('click', () => { fn(); if (id !== 'pause' && document.activeElement===this.el[id]) this.el[id].blur(); });
    this.el['career-open'].onclick=()=>openCareer(profile.career,this.account,()=>this.el['account-open'].click());
    this.el['settings-close'].onclick=()=>this.settings(false);
    const slider=this.el['swipe-sensitivity'] as HTMLInputElement,assist=this.el['aim-assist'];
    const paintAim=()=>{
      const label=storage.touchAim.sensitivity+'%';
      this.el['swipe-value'].textContent=label;
      slider.setAttribute('aria-valuetext',label);
      const {min,max}=swipeSensitivity;
      slider.style.setProperty('--fill',100*(storage.touchAim.sensitivity-min)/(max-min)+'%');
      assist.setAttribute('aria-pressed',String(storage.touchAim.assist));
    };
    slider.value=String(storage.touchAim.sensitivity);
    slider.oninput=()=>{storage.touchAim.sensitivity=slider.valueAsNumber;paintAim();};
    slider.onchange=()=>storage.save();
    assist.onclick=()=>{storage.touchAim.assist=!storage.touchAim.assist;paintAim();storage.save();};
    paintAim();
    this.el['settings-profile'].onsubmit=e=>{e.preventDefault();const input=this.el['settings-name'] as HTMLInputElement;
      const ok=profile.rename(input.value);input.setAttribute('aria-invalid',String(!ok));
      this.el['settings-name-error'].textContent=ok?'Имя сохранено':NAME_ERROR;if(ok){input.value=profile.name;this.paintProfile();}
    };
    this.el['settings-name'].oninput=()=>{this.el['settings-name-error'].textContent='';this.el['settings-name'].removeAttribute('aria-invalid');};
    this.el['settings-guide'].onclick=()=>{actions.repeat();this.el['settings-note'].textContent='Подсказки появятся в следующем бою';};
    this.el['compare-roles'].onclick=()=>this.chooseRole();
    bindHangar(this.el.menu,()=>profile.campaign,role=>{profile.selectRole(role);this.paintProfile();});
    this.el['skin-picker'].querySelectorAll<HTMLElement>('[data-skin]').forEach(b=>b.onclick=()=>{profile.select(Number(b.dataset.skin));this.paintProfile();});this.paintProfile();
    this.el['modal'].addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const buttons = [...this.el.modal.querySelectorAll<HTMLButtonElement>('button')].filter(b => !b.hidden); const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    for (let i=0;i<8;i++) { const marker=document.createElement('div'); marker.className='edge-marker';marker.hidden=true;marker.innerHTML='<i>↑</i><b></b><small></small>';this.el['edge-markers'].append(marker);this.markerEls.push(marker); }
    if(typeof ResizeObserver!=='undefined'){
      const invalidate=()=>{this.measuredLayout=undefined;};
      this.hudObserver=new ResizeObserver(invalidate);
      for(const el of root.querySelectorAll('.topbar,.health-panel,#battle-stack,.touch-abilities,.touch-controls .stick'))
        this.hudObserver.observe(el,{box:'border-box'});
      root.addEventListener('scroll',invalidate);
    }
    this.refreshRecords(); this.sound();
  }
  get settingsOpen(){return !this.el.settings.hidden;}
  settings(open=true){
    if(!open&&this.settingsOpen)this.stopPreview?.();
    this.text('sound-result','');
    if(open)this.settingsFocus=document.activeElement as HTMLElement;this.el.settings.hidden=!open;for(const child of this.root.children)if(child instanceof HTMLElement&&child.id!=='settings'&&child.id!=='audio-retry')child.inert=open;document.body.classList.toggle('settings-open',open);if(open){this.sound();this.refreshRecords();(this.el['settings-name'] as HTMLInputElement).value=this.profile.nameConfirmed?this.profile.name:'';this.el['settings-name-error'].textContent='';this.el['settings-name'].removeAttribute('aria-invalid');this.el['settings-note'].textContent='';this.el['settings-close'].focus();}else{this.settingsFocus?.focus({preventScroll:true});this.settingsFocus=undefined;}}
  chooseRole(){
    compareRoles(this.profile.role,this.profile.campaign.unlockedRoles,role=>{
      this.profile.selectRole(role);this.paintProfile();
    });
  }
  paintProfile(){
    paintHangar(this.el.menu,this.profile.role,this.profile.skin,this.profile.campaign);
    this.text('career-level',String(this.profile.career.level));
    this.text('profile-name',this.profile.nameConfirmed?this.profile.name:'');
  }
  audioControls(preview:()=>Promise<boolean>,retry:()=>void,stop:()=>void){
    this.stopPreview=stop;
    this.el['audio-retry'].onclick=retry;
    this.el['sound-check'].onclick=async()=>{
      const ok=await preview();
      if(this.settingsOpen)this.text('sound-result',ok?'Не слышно двух нот? Проверь громкость медиа и подключение наушников.':'Не удалось запустить звук. Нажми ещё раз.');
    };
  }
  audioRecovery(needed:boolean){this.show('audio-retry',needed);}
  private refreshRecords(){this.text('menu-online-record',recordSummary(this.onlineRecords.storage.record));}
  private show(id:string,visible:boolean){
    const el=this.el[id];
    if(el.hidden!==visible)return;
    el.hidden=!visible;
    this.measuredLayout=undefined;
  }
  private actionReady(button:HTMLElement,ready:boolean){
    const disabled=String(!ready);
    if(button.getAttribute('aria-disabled')===disabled)return;
    button.setAttribute('aria-disabled',disabled);
    button.classList.toggle('ready',ready);
  }
  private text(id:string,value:string){setText(this.el[id],value);}
  sound() {
    this.text('sound-result','');
    (this.el['sound-check'] as HTMLButtonElement).disabled=this.storage.muted&&this.storage.musicMuted&&this.storage.narratorMuted;
    for (const [id, muted, name] of [['sound', this.storage.muted, 'эффекты'], ['music', this.storage.musicMuted, 'музыку'], ['narrator', this.storage.narratorMuted, 'диктора']] as const) {
      const button = this.el[id]; button.setAttribute('aria-label', `${muted ? 'Включить' : 'Выключить'} ${name}`); button.title = button.getAttribute('aria-label')!; button.setAttribute('aria-pressed', String(!muted)); button.classList.toggle('muted', muted);
    }
  }
  reset() { this.readouts.reset();this.upgrades.reset();this.upgradeMarkup='';this.show('upgrade-notice',false);this.lastStandUntil=0;this.show('last-stand',false);this.shots.clear(); this.edgeMarkers.finish(); this.measuredLayout=undefined; this.lastPhase = ''; this.isRecord = false; this.achievementTime = this.streakFlash = this.pickupTime = this.shieldFlash = 0;this.el['damage-flash'].style.opacity='0';this.el['shield-flash'].style.opacity='0'; this.dialogueTime = this.waveTime = this.toastTime = 0; this.show('dialogue', false); this.show('power-banner', false); this.show('wave-banner', false); }
  handle(events: GameEvent[],sim?:Simulation) {
    this.upgrades.accept(events,sim?.localId??0,!!sim?.network);
    for(const e of events)if(e.type==='lastStand'){this.lastStandUntil=3;this.lastStandActor=e.actorId;this.el['last-stand'].textContent=e.text??'ВСЯ НАДЕЖДА НА ТЕБЯ!';}
    const awards = events.filter(e => e.type === 'achievement' && e.callout).sort((a, b) => CALLOUTS[b.callout!].priority - CALLOUTS[a.callout!].priority);
    if(awards.some(e=>!sim?.network||e.actorId===undefined||e.actorId===sim.localId))this.streakFlash=1;
    if (awards[0]) { const e = awards[0]; this.achievementTime = 2.5; this.el['achievement-title'].textContent = e.text!; this.el.achievement.dataset.level = e.callout; this.el['achievement-sub'].textContent = e.callout === 'legend' ? 'РОМА И ЛЕВ' : e.callout === 'six' ? '6 ВРАГОВ · 7 СЕКУНД' : ''; this.el['achievement-kicker'].textContent = ['steel', 'unstoppable', 'master', 'legend'].includes(e.callout!) ? 'СЕРИЯ БРАТЬЕВ · БЕЗ УРОНА' : 'ОПЕРАЦИЯ 67'; }
    const touch=document.body.classList.contains('touch-mode');
    for (const e of events) {
      if(touch){
        const caption=pickupCaption(e,sim?.network?sim.localId:undefined,sim?.pvp);
        if(caption){
          this.pickupTime=.7;
          this.text('pickup-note',caption);
          this.el['pickup-note'].dataset.kind=e.pickupKind??'heal';
        }
      }
      if (sim?.network && e.actorId!==sim.localId && (e.type==='ready'||e.type==='power')) continue;
      if(e.type==='shot' && e.owner==='enemy' && e.source!==undefined) this.shots.set(e.source,.45);
      if (e.type === 'rescue') {
        this.lastStandUntil=0;
        if(e.text&&e.actorId===sim?.localId){this.el['dialogue-text'].textContent=e.text;this.dialogueTime=2;}
      }
      if (e.type === 'shield' && e.target === 0) this.shieldFlash = 0.45;
      if (e.text && ['line', 'heal', 'ready'].includes(e.type)) { this.el['dialogue-text'].textContent = document.body.classList.contains('portrait-mode') ? this.shortLine(e) : e.text; this.dialogueTime = document.body.classList.contains('portrait-mode') ? 2 : 4; this.show('dialogue', true); }
      if (e.type === 'power') {
        this.toastTime = 1.8;
        const role=sim?.player.role;
        this.el['power-banner'].querySelector('small')!.textContent=role==='guardian'
          ?'КРЕПОСТЬ · ОГОНЬ ЗАБЛОКИРОВАН · СКОРОСТЬ −'+FORTRESS_SLOW_PERCENT+'%'
          :role&&sim?(ultimate(sim.player,sim.wave)?.join(' · ')??ROLES[role].power.toUpperCase()+' · '+powerEffect(sim.player,sim.soloCrew)):'ДВОЙНЫЕ ПУШКИ · ЩИТ АКТИВЕН';
      }
      if (e.type === 'wave') {
        const wave=Number(e.text),arena=sim?.expedition?.arena,plan=sim?.expedition?.operation?campaignPlan(wave):planWave(wave,arena);
        this.el['wave-title'].textContent = 'ВОЛНА '+e.text!.padStart(2,'0');
        this.el['wave-kicker'].textContent=sim?.expedition?.operation&&mission(wave).objective==='sabotage'?'ДИВЕРСИЯ':plan.bosses.length?bossCaption(plan.bosses):plan.captureIndex!==null?'ЗАХВАТ И УДЕРЖАНИЕ':'ДЕРЖИ ОБОРОНУ';
        if(arena!==undefined&&arrivalAt(wave))
          this.el['wave-kicker'].textContent=ARENAS[arena]+' · '+DISTRICTS[arena].effect;
        else if(sim?.player.tactic&&!sim.pvp&&sim.wave%3===2&&(!sim.expedition?.operation||!plan.bosses.length)){
          const tactic=TACTICS[sim.player.tactic];
          this.el['wave-kicker'].textContent=tactic.name+' · '+tactic.effect;
        }
        this.waveTime = 2; this.show('wave-banner', true); }
    }
  }
  private shortLine(event: GameEvent) {
    const text=event.text ?? '';
    if(event.type==='heal')return 'Броня восстановлена!';
    if(event.type==='ready')return 'Рома, жми 67!';
    if(text.includes('Захватим'))return 'На точку! Я прикрою.';
    if(text.includes('стрелк'))return 'Стрелки! Держись укрытий.';
    if(text.includes('Большой'))return 'Босс! Береги усиление.';
    if(text.includes('на подходе'))return 'Босс на подходе! Готовь 67.';
    if(text.includes('Первая волна'))return 'Первая волна — наша!';
    if(text.includes('Следующая волна'))return 'Чисто! Готовься.';
    return text.length>38 ? `${text.slice(0,35)}…` : text;
  }
  private markers(sim: Simulation, renderer: GameRenderer, dt: number) {
    if(sim.phase!=='paused' && sim.phase!=='over')for(const [id,time] of this.shots) { if(time<=dt)this.shots.delete(id);else this.shots.set(id,time-dt); }
    const layout=renderer.layout, playing=sim.phase==='playing',touch=document.body.classList.contains('touch-mode');
    const destination=nextDelivery(sim);
    const chase=renderer.drive!==undefined;
    if(playing&&destination&&!chase){
      const target=renderer.screen(destination),r=layout.free;
      const panelsBottom=Math.max(0,...['boss-bars','objective','support-status','adrenaline-status','break-note'].filter(id=>!this.el[id].hidden).map(id=>this.el[id].getBoundingClientRect().bottom));
      const rect={left:layout.portrait?r.left+14:touch?150:40,right:layout.portrait?r.right-14:layout.width-(touch?180:40),top:Math.max(r.top+14,panelsBottom+20,70),bottom:layout.portrait?r.bottom-14:layout.height-(touch?100:160)};
      rect.top=Math.min(rect.top,rect.bottom-40);
      if(!inside(target,rect)){
        const origin=renderer.screen(sim.focus??sim.player),p=edgePoint(target,origin,rect),el=this.el['supply-marker'];this.edgeMarkers.place(el,p);
        el.querySelector('i')!.style.transform=`rotate(${Math.atan2(target.y-origin.y,target.x-origin.x)+Math.PI/2}rad)`;
      }
    }
    if(!playing)return;
    const origin=renderer.screen(sim.player);
    const op=sim.expedition?.operation;
    const guided=seekersOf(op);
    if(op&&guided?.length){
      const bounds=targetingBounds(layout);
      for(const q of guided){
        const target=renderer.screen(q,seekerY(op.tick-q.start,q));
        if(inside(target,bounds))continue;
        const pos=edgePoint(target,origin,bounds);
        let el=this.missileMarkers.get(q.slot);
        if(!el){
          el=document.createElement('div');el.className='edge-marker attacking hunter';
          el.innerHTML='<i>▲</i>';this.el['edge-markers'].append(el);
          this.missileMarkers.set(q.slot,el);
        }
        this.edgeMarkers.place(el,pos);
        if(chase)renderer.hudExclusions.push({left:pos.x-16,top:pos.y-16,width:32,height:32});
        el.style.color='mode' in q?q.mode==='lead'?'#6dbcff':q.mode==='flank'?'#ffdc44':'#ff6042':'';
        el.style.transform='translate(-50%,-50%) rotate('+(Math.atan2(target.y-origin.y,target.x-origin.x)+Math.PI/2)+'rad)';
      }
    }
    const bossId=sim.race?stationBoss(sim.race,sim.localId,sim.player):null;
    const railBoss=bossId===null?undefined:sim.enemies.find(e=>e.id===bossId);
    if(layout.portrait||layout.phoneLandscape||renderer.cameraMode!=='classic'){
      const threats=[...(sim.race?sim.enemies.filter(e=>!e.raceBoss):sim.enemies).filter(e=>e.hp>0&&(e.kind!=='hail'||!op?.pole||op.pole.spotted?.at===op.tick)).map(e=>({...renderer.screen(e),id:e.id,boss:ENEMY_META[e.kind].tier!=='regular',attacking:e.state==='windup'||e.state==='execute'||this.shots.has(e.id)||sim.hazards.some(h=>h.source===e.id&&h.delay>0),portal:false})),...sim.portals.map(p=>({...renderer.screen(p),id:p.id,boss:ENEMY_META[p.kind].tier!=='regular',attacking:false,portal:true}))];
      const bounds=layout.portrait||layout.phoneLandscape?targetingBounds(layout):
        {...layout.free,left:26,right:layout.width-26};
      for(const marker of groupThreats(threats,origin,bounds)) {
        if(layout.phoneLandscape){
          // Keep side arrows on the edge above the sticks, bottom arrows between them.
          if(marker.y>=bounds.bottom-1){
            const span=bounds.right-bounds.left;
            marker.x=clamp(marker.x,bounds.left+Math.min(120,span*.3),bounds.right-Math.min(180,span*.4));
          }else{
            const lift=marker.x>origin.x?68:32;
            marker.y=clamp(marker.y,bounds.top,layout.free.bottom-lift);
          }
        }
        // The 28px marker and its count badge must stay clear of pickup labels.
        if(chase||sim.pickups.length)renderer.hudExclusions.push({left:marker.x-14,top:marker.y-14,width:32,height:32});
        const el=this.markerEls[marker.sector];this.edgeMarkers.place(el,marker);
        el.classList.toggle('attacking',marker.attacking);el.classList.toggle('boss',marker.boss);el.classList.toggle('portal',marker.portal);
        el.querySelector('i')!.style.transform=`rotate(${marker.angle+Math.PI/2}rad)`;
        setText(el.querySelector('b')!,marker.boss?'◆':marker.portal?'!':'');
        setText(el.querySelector('small')!,marker.count>1?String(marker.count):'');
      }
    }
    const lane=sim.race?.lanes[sim.localId];
    const task=sim.expedition?.operation;
    const guide=task?.base?baseGuide(sim.wave,task,sim.player):task?.mine?mineTarget(sim.wave,task,sim.player):task?.polar?polarGuide(sim.wave,task,sim.player):task?.works&&worksTarget(sim.wave,task,sim.player);
    const marker=guide?.point??railBoss??(lane!==undefined&&sim.race?railPoint(lane,sim.race.carts[lane].x,sim.race.map)
      :(chase||layout.portrait||layout.phoneLandscape||sim.sector||sim.expedition)&&sim.capture?.status!=='complete'?sim.capture:null);
    const second=sim.sector&&secondSite(sim.sector);
    const relay=sim.sector&&sim.sector.finalAt===null&&sim.elapsed>=sim.sector.relayReady&&!second;
    const flag=this.el['point-marker'].querySelector('b')!;
    this.el['point-marker'].classList.toggle('race-boss-target',!!railBoss);
    const label=guide?guide.label:railBoss?'БОСС · '+Math.ceil(Math.hypot(railBoss.x-sim.player.x,railBoss.z-sim.player.z))+' м':second?'А':'⚑';
    if(flag.textContent!==label)flag.textContent=label;
    const goals=[['point-marker',marker],['second-marker',second],['relay-marker',relay&&SECTOR.relay]] as const;
    if(chase){
      this.chaseDirections.show(sim,renderer,this.edgeMarkers,this.el['edge-markers'],
        [...goals.map(([id,point])=>[this.el[id],point] as const),[this.el['supply-marker'],destination]],destination);
      return;
    }
    // The sticks leave a corridor between them below the usual safe rectangle.
    const short=sim.sector&&!layout.portrait&&touch;
    let first:{x:number;y:number}|undefined;
    for(const [id,point] of goals) {
      if(!point)continue;
      const target=renderer.screen(point);
      const bounds=railBoss?{...layout.free,left:layout.free.left+21,right:layout.free.right-21}:layout.free;
      if(!inside(target,bounds)) {
        // The point uses an inner border so its flag never hides a threat marker.
        const r=bounds, gap=Math.min(26,(r.bottom-r.top)/4,(r.right-r.left)/4);
        const inner={left:r.left+gap,right:r.right-gap,top:r.top+gap,bottom:r.bottom-gap};
        if(short&&target.y>origin.y){
          const pad=Math.min(layout.width*.29,189);
          inner.left=pad;inner.right=layout.width-pad;
          inner.bottom=layout.height-layout.insets.bottom-27;
          // A visible circle in the gap between the sticks needs no off-screen arrow.
          if(inside(target,inner))continue;
        }
        const p=edgePoint(target,origin,inner), el=this.el[id];
        if((sim.sector||(sim.expedition&&touch))&&Math.hypot(origin.x-p.x,origin.y-p.y)<70){
          p.x=Math.min(inner.right,Math.max(inner.left,origin.x+(target.x>origin.x?78:-78)));
        }
        if(first&&Math.hypot(first.x-p.x,first.y-p.y)<38){
          if(id==='relay-marker')continue;
          p.x=first.x+(first.x>layout.width/2?-42:42);
        }
        first=p;
        if(touch&&sim.pickups.length)renderer.hudExclusions.push({left:p.x-13,top:p.y-13,width:26,height:26});
        this.edgeMarkers.place(el,p);
        el.querySelector('i')!.style.transform=`rotate(${Math.atan2(target.y-origin.y,target.x-origin.x)+Math.PI/2}rad)`;
      }
    }
  }
  private raceObjective(sim: Simulation, renderer: GameRenderer, touch: boolean) {
    const race=sim.race!, lane=race.lanes[sim.localId];
    if(lane===undefined||sim.phase!=='playing'){this.show('objective',false);return;}
    const cart=race.carts[lane], point=railPoint(lane,cart.x,race.map), index=raceStop(cart.x), stop=race.stops[index];
    const near=Math.hypot(sim.player.x-point.x,sim.player.z-point.z)<=RACE.pushRadius;
    const bossId=stationBoss(race,sim.localId,sim.player);
    const boss=bossId===null?undefined:sim.enemies.find(e=>e.id===bossId);
    const approaching=boss&&cart.x<RACE.stops[index].x-RACE.switchApproach;
    const blocked=stop&&cart.x>=RACE.stops[index].x&&!gateOpen(stop,lane,sim.elapsed);
    this.show('objective',true);
    this.text('point-name',index<0?'Финиш':touch&&!renderer.layout.portrait?['Склад','Депо','Эстакада','Терминал'][index]:RACE.stops[index].name);
    this.el.objective.dataset.status=boss&&!approaching?(stop.contested?'contested':stop.priority===lane?'hold':'capture'):'away';
    if(approaching){
      this.text('point-status','БОСС ВПЕРЕДИ');
      this.text('point-help','Веди тележку к станции · '+Math.ceil(RACE.stops[index].x-cart.x)+' м');
    }else if(boss){
      const clamped=stop.clamp?.slot===lane;
      const ram=index===3&&boss.state==='windup';
      const solo=race.field===1;
      const status=stop.contested?'СПОР ЗА СТРЕЛКУ'
        :stop.priority===lane?(solo?'СТРЕЛКА ВЗЯТА':'ВЫЕЗД ЗА ТОБОЙ')
        :stop.priority!==null?`ПРИОРИТЕТ · ${raceLaneName(race,stop.priority)}`:'ЗАХВАТИ СТРЕЛКУ';
      this.text('point-status',touch&&ram?'ТАРАН':touch&&clamped?'ТЕЛЕЖКА ЗАЖАТА':status);
      const hint=index===0&&!boss.raceBoss?.move?'Заслон прикрывает лоб. Бей с фланга или пока он едет.'
        :ram?'Бронепоезд готовится к тарану. Уйди с его пути.':stop.priority===lane?'Добей босса и возвращайся к тележке':`Удержание стрелки ${RACE.holdTime} с даёт фору.`;
      const shortHint=ram?'Уйди с пути Бронепоезда':clamped?'Попади по Сцепщику'
        :index===0&&!boss.raceBoss?.move?'Обойди Заслона с фланга':stop.priority===lane?'Добей босса':`Удерживай стрелку ${RACE.holdTime} с`;
      const soloHint=solo&&stop.priority===null&&!clamped&&!ram;
      this.text('point-help',soloHint?`Удержи стрелку ${RACE.holdTime} с для щита на ${RACE.soloShield} с`
        :touch?shortHint:clamped?'Попади по Сцепщику, чтобы освободить тележку.':hint);
    }else if(blocked&&stop.openAt!==null){
      this.text('point-status',`ВОРОТА ЧЕРЕЗ ${Math.ceil(stop.openAt+RACE.priorityTime-sim.elapsed)} С`);
      this.text('point-help','Встань рядом с тележкой перед открытием.');
    }else{
      const [status,hint]=courseHint(race,lane,sim.elapsed,near,this.onlineRecords.storage.raceBest);
      this.text('point-status',status);
      this.text('point-help',hint);
    }
    const legStart=index>0?RACE.stops[index-1].x:index===0?RACE.start:RACE.stops.at(-1)!.x;
    const legEnd=RACE.stops[index]?.x??RACE.finish;
    this.el['point-fill'].style.width=`${boss&&!approaching?stop.hold/RACE.holdTime*100:(cart.x-legStart)/(legEnd-legStart)*100}%`;
    const target=renderer.screen(boss??point), origin=renderer.screen(sim.player);
    this.el['point-arrow'].style.transform=`rotate(${Math.atan2(target.y-origin.y,target.x-origin.x)+Math.PI/2}rad)`;
  }
  private updateSkill(sim:Simulation,playing:boolean,alive:boolean,touch:boolean,compactCrew:boolean){
    const ability=sim.player.role,loadout=sim.player.kit;
    this.show('power-panel',!sim.player.recruit);
    this.show('touch-power',!sim.player.recruit);
    setHidden(this.el.hint.querySelector<HTMLElement>('.power-hint')!,!!sim.player.recruit);
    const hasSkill=!!ability&&!!loadout&&playing&&alive&&!sim.opening;
    this.show('touch-skill',hasSkill);
    const link=loadout?.link;
    const precision=hasSkill&&!sim.breakTime&&loadout.recentPair?.index===PRECISION&&sim.elapsed>=loadout.recentPair.at&&sim.elapsed-loadout.recentPair.at<COMBO_NOTICE;
    const confirmed=precision||hasSkill&&link&&sim.elapsed>=link.at&&sim.elapsed-link.at<COMBO_NOTICE;
    const combo=hasSkill&&!sim.breakTime&&!precision?comboSize(sim.player,sim.allies,sim.elapsed):0;
    this.show('combo-note',compactCrew&&!!(combo||confirmed));
    this.show('skill-state',hasSkill&&!touch&&(!sim.breakTime||!!confirmed));
    if(hasSkill){
      // Keep all three touch targets stationary while the wave and cooldown timers run together.
      const swap=!sim.breakTime&&swapWindow(sim.player,sim.elapsed);
      const pad=swap?landing(sim,sim.player):undefined;
      const blocked=typeof pad==='string'?pad:'';
      const readySwap=swap&&!blocked&&sim.elapsed-loadout.last>=SWAP.delay;
      const patient=deliveryPreview(sim);
      const shift=!sim.breakTime&&canShift(sim.player,sim.elapsed);
      const charging=ability==='assault'&&!!loadout.field&&!sim.breakTime;
      const level=chargeLevel(loadout.last,sim.elapsed);
      const percent=Math.floor(level*100)+'%';
      const recipient=patient?.id===sim.localId?'Себе':patient?.displayName?.slice(0,12)??'Союзнику';
      const seconds=Math.ceil(Math.max(sim.breakTime,loadout.next-sim.elapsed)),name=charging?'Выстрел':shift?'Сдвиг':patient?'Вылет':swap?'Обмен':jobs[ability][0];
      this.el['touch-skill'].classList.toggle('chain',!!combo);
      this.el['skill-state'].classList.toggle('chain',!!(combo||confirmed));
      const button=this.el['touch-skill'],field=loadout.field;
      if(button.dataset.role!==ability||button.classList.contains('swap')!==swap||button.classList.contains('dispatch')!==!!patient||button.classList.contains('shift')!==shift||button.classList.contains('charging')!==charging){
        button.dataset.role=ability;
        button.classList.toggle('swap',swap);
        button.classList.toggle('dispatch',!!patient);
        button.classList.toggle('shift',shift);
        button.classList.toggle('charging',charging);
        // The clipped button and its outer light share the role colour.
        button.parentElement!.style.setProperty('--skill-color',ROLES[ability].color);
        this.el['skill-icon'].innerHTML=icon(charging?'breaker':shift?'shift':patient?'drone':swap?'swap':ability);
        this.text('skill-name',name);
      }
      const active=charging||field&&field.until>sim.elapsed&&!sim.breakTime&&seconds>0;
      const durability=active&&field?.wall?Math.ceil(field.wall.hp):0;
      this.text('skill-name',blocked||(durability?String(durability):ability==='assault'&&!charging?'Пробой':name));
      const state=active?'active':seconds<=0?'ready':'cooling';
      if(button.dataset.state!==state)button.dataset.state=state;
      const until=field?Math.min(field.until,swap?loadout.next:Infinity):0;
      const fraction=charging?level:active?(until-sim.elapsed)/Math.max(.01,until-loadout.last)
        :sim.breakTime?0:(loadout.next-sim.elapsed)/Math.max(.01,loadout.next-loadout.last);
      const arc=Math.round(Math.max(0,Math.min(1,fraction))*100)+'%';
      if(button.style.getPropertyValue('--arc')!==arc)button.style.setProperty('--arc',arc);
      this.text('skill-time',charging?percent:seconds>0?String(seconds):'');
      const status=durability?'Прочность '+durability:combo?'Доступно комбо ×'+combo:active?'Действует':seconds>0?'Через '+seconds+' с':'Готово';
      const remaining=charging?Math.max(0,until-sim.elapsed).toFixed(1).replace('.',',')+' с':shift?(until-sim.elapsed-TEMPEST.travel).toFixed(1)+' с':swap?Math.ceil(until-sim.elapsed)+' с':'';
      const label=charging?'Разрушитель брони. Заряд '+percent+'. Нажми, чтобы выстрелить сейчас. Автоматически через '+remaining:
        shift?'Перенести грозу. Нажми для автоцели или потяни для выбора места. Осталось '+remaining:
        patient?'Вылет. '+recipient+'. Свернуть станцию и доставить оставшийся ремонт':swap?'Обмен местами с копией. '+(blocked||'Осталось '+remaining):name+'. '+skillDescription(sim.player,sim.wave)+'. '+status;
      setLabel(button,label);
      this.actionReady(button,swap?readySwap:charging||shift||!!patient||seconds<=0);
      const action=charging?percent+' · ПКМ / E · авто через '+remaining:patient?recipient+' · ПКМ / E':swap||shift?(blocked||'ПКМ / E')+' · '+remaining:durability?durability+'/'+WALL.hp+' · '+Math.ceil(field!.until-sim.elapsed)+' с':seconds>0?seconds+' с':'ПКМ / E';
      if(combo||confirmed){
        const title=precision?'✓ Комбо':combo?'Комбо ×'+combo:'✓ Комбо ×'+loadout.combo;
        const peer=combo?sim.allies?.find(a=>canChain(sim.player,a,sim.elapsed)):undefined;
        const pair=PAIRS[peer?.role?pairIndex(ability,peer.role):loadout.recentPair?.index??-1];
        const detail=precision?PAIRS[PRECISION][2]:combo?'Жми «'+name+'»':(pair?.[2]??'Сила навыков')+' +'+comboPercent(loadout.combo)+'%';
        const gain=!precision&&!combo&&link?.charge?'Заряд +'+link.charge:'';
        this.el['combo-note'].classList.toggle('confirmed',!combo);
        this.text('combo-title',title);
        this.text('combo-detail',detail);
        this.text('combo-gain',gain);
        this.text('skill-state',[title,combo?pair?.[2]??name:detail,gain,swap||patient||shift||charging||precision?name:'',action].filter(Boolean).join(' · '));
      }else this.text('skill-state',[sim.wave>60?'Финальная форма':branch(sim.player),name,action].filter(Boolean).join(' · '));
    }
  }
  updateActions(sim:Simulation,renderer:GameRenderer){
    this.el['damage-flash'].style.opacity=String(renderer.damageOpacity);
    this.updateSkill(sim,true,true,true,true);
  }
  update(sim: Simulation, dt: number, renderer: GameRenderer, scheduled=false) {
    if(sim.phase==='menu'&&this.lastPhase!=='menu'){this.refreshRecords();this.paintProfile();}
    if(sim.phase==='playing')for(const [id,time] of this.shots){if(time<=dt)this.shots.delete(id);else this.shots.set(id,time-dt);}

    const playing = sim.phase === 'playing', intro = sim.phase === 'intro';
    const alive=sim.player.hp>0;document.body.classList.toggle('tank-dead', !alive);
    if(this.lastPhase!==sim.phase){
      const name=sim.network?'Меню':'Пауза';
      this.text('pause-text',sim.network?name:'Ⅱ');
      this.el.pause.setAttribute('aria-label',name);
      this.el.pause.title=name+' · Esc';
    }
    if(playing)this.lastStandUntil=Math.max(0,this.lastStandUntil-dt);
    const survivor=sim.allies?.find(t=>t.id===this.lastStandActor&&t.hp>0);
    const lastStand=playing&&this.lastStandUntil>0&&!!survivor;
    if(survivor){const p=renderer.screen(survivor);this.el['last-stand'].style.left=`${Math.max(140,Math.min(renderer.layout.width-140,p.x))}px`;this.el['last-stand'].style.top=`${Math.max(renderer.layout.free.top+12,Math.min(renderer.layout.free.bottom-50,p.y-78))}px`;}
    const touch = document.body.classList.contains('touch-mode'),race=sim.race;
    if(touch&&this.districtMap){
      this.districtMap.canvas.remove();
      this.districtMap=undefined;
    }else if(!touch&&!this.districtMap&&playing&&sim.expedition){
      this.districtMap=new DistrictMap();
      this.root.append(this.districtMap.canvas);
    }
    this.districtMap?.update(sim);
    if(this.pickupTime>0)this.pickupTime=Math.max(0,this.pickupTime-dt);
    const playerScreen=touch&&playing&&alive&&this.pickupTime>0?renderer.screen(sim.player):undefined;
    const collected=playerScreen!==undefined&&playerScreen.y-70>renderer.layout.free.top;
    this.show('pickup-note',collected);
    if(collected){
      const style=this.el['pickup-note'].style;
      style.left=Math.round(playerScreen.x)+'px';
      style.top=Math.round(playerScreen.y-57)+'px';
      style.opacity=String(Math.min(1,this.pickupTime/.2));
    }
    const compactCrew=playing&&touch&&sim.network&&!sim.pvp;
    document.body.classList.toggle('crew-hud',compactCrew);
    this.text('pause-hint', touch ? 'Вернись в бой, когда будешь готов' : 'ESC — вернуться в бой');
    if (sim.phase !== this.lastPhase) {
      this.show('menu', sim.phase === 'menu'); this.show('intro', intro);
      this.show('run-stats', sim.phase !== 'menu'); this.show('pause', playing || intro); this.show('hud', sim.phase !== 'menu' && !intro);
      this.show('modal', !sim.network && (sim.phase === 'paused' || sim.phase === 'over'));
      document.body.dataset.phase = sim.phase;
      if (sim.phase === 'paused') {
        this.text('modal-kicker', 'ПЕРЕДЫШКА'); this.text('modal-title', 'Бой на паузе'); this.text('modal-copy', `${C.player.firstName} и ${C.lev.firstName} ждут тебя на позиции.`);
        this.show('result-stats', false); this.show('resume', true); this.show('pause-hint', true); this.text('restart', 'Начать заново'); this.el.resume.focus();
      }
      if (sim.phase === 'over' && !sim.network) {
        this.isRecord = this.soloRecords.isRecord;
        this.text('modal-kicker', this.isRecord ? 'НОВЫЙ ОДИНОЧНЫЙ РЕКОРД' : 'ЭКИПАЖ ВЕРНУЛСЯ НА БАЗУ'); this.text('modal-title', this.isRecord ? 'Вот это было мощно!' : `Хороший бой, ${C.player.firstName}.`);
        this.text('modal-copy', `${C.lev.firstName} уже чинит танк. Ещё одна попытка?`);
        this.el['result-stats'].innerHTML = `<div><b>${number(sim.score)}</b><span>ОЧКОВ</span></div><div><b>${sim.wave}</b><span>ВОЛНА</span></div><div><b>${formatTime(sim.elapsed)}</b><span>В БОЮ</span></div><p>Одиночный рекорд <strong>${number(this.soloRecords.storage.record.score)}</strong></p>`;
        this.show('result-stats', true); this.show('resume', false); this.show('pause-hint', false); this.text('restart', 'Ещё бой'); this.el.restart.focus();
      }
      this.lastPhase = sim.phase;
    }
    if (sim.phase !== 'paused' && sim.phase !== 'over') { this.toastTime -= dt; this.dialogueTime -= dt; this.waveTime -= dt; this.achievementTime -= dt; this.streakFlash-=dt; this.shieldFlash = Math.max(0, this.shieldFlash - dt * 2); }
    this.el['touch-power'].classList.toggle('burst',compactCrew&&this.toastTime>1);
    this.show('power-banner',!compactCrew&&this.toastTime>0&&playing&&!(race&&touch));
    const holiday=playing?activeHoliday(sim.holiday,sim.elapsed):undefined;
    const compactHoliday=sim.sector&&renderer.layout.width<760&&holiday;
    this.show('holiday-banner',!!holiday&&!compactHoliday);
    this.show('holiday-glow',!!holiday);
    if(holiday){
      const effect=HOLIDAY_EFFECTS[holiday.effect];
      const age=sim.elapsed-holiday.from;
      const level=holidayStrength(holiday,sim.elapsed);
      const banner=this.el['holiday-banner'], glow=this.el['holiday-glow'];
      const parent=compactCrew?this.el['touch-controls']:touch&&!race?this.el['battle-stack']:this.root;
      if(banner.parentElement!==parent)parent.append(banner);
      banner.style.setProperty('--holiday-color',effect.color);
      glow.style.setProperty('--holiday-color',effect.color);
      glow.style.opacity=String(level*(.37+.53*Math.max(0,1-age/1.6)));
      banner.style.opacity=compactCrew?'1':String(Math.min(1,level*3));
      this.el['holiday-progress'].style.transform=`scaleX(${Math.max(0,1-age/effect.duration)})`;
      this.text('holiday-title',compactCrew?bonusLabel[holiday.effect]:effect.title);
      setLabel(banner,effect.title+' · '+effect.detail+' · '+Math.ceil(holiday.until-sim.elapsed)+' с');
      this.text('holiday-detail',effect.detail);
      this.text('holiday-time',`${Math.ceil(holiday.until-sim.elapsed)} с`);
    }
    this.el['damage-flash'].style.opacity = String(playing?renderer.damageOpacity:0); this.el['shield-flash'].style.opacity = String(this.shieldFlash);
    this.updateSkill(sim,playing,alive,touch,compactCrew);
    const point=sim.capture;
    if(point){
      const target=renderer.screen(point), origin=renderer.screen(sim.player);
      this.el['point-arrow'].style.transform = `rotate(${Math.atan2(target.y-origin.y,target.x-origin.x)+Math.PI/2}rad)`;
    }
    // An externally paced pass has already waited for the readout clock.
    const quiet=!scheduled&&compactCrew&&alive&&!sim.expedition?.eclipse&&!sim.breakTime&&!sim.powerTime&&
      !lastStand&&!this.upgrades.waiting&&!sim.rescueSites.length&&!this.bossMarkup&&
      !sim.enemies.some(e=>ENEMY_META[e.kind].tier!=='regular')&&
      !sim.portals.some(p=>ENEMY_META[p.kind].tier!=='regular');
    if(!quiet)this.readouts.reset();
    else if(!this.readouts.due(sim,dt))return;
    const role=sim.player.role&&ROLES[sim.player.role];
    const dashBlocked=sim.dashCooldown>0&&!sim.player.extraDash;
    const rally=rallying(sim.player,sim.elapsed),personal=sprinting(sim.player,sim.elapsed);
    const hot=overheatLeft(sim.player,sim.elapsed);
    const hotTime=(Math.ceil(hot*10)/10).toFixed(1).replace('.',',')+' с';
    const dashLeft=dashWait(sim.player,sim.elapsed,sim.dashCooldown).toFixed(1)+' С';
    const scoutDash=sim.player.role==='scout'?(sim.dashCooldown>0&&!sim.player.kit?.dodge?.spare?'×1':'×2'):'';
    const night=sim.expedition?.eclipse;
    const records=this.onlineRecords.storage;
    const best=night&&(sim.expedition?.standalone?records.challengeBest:records.eclipseBest)[night.size-1];
    this.text('streak-label',night?'РЕКОРД':'СЕРИЯ');
    this.text('streak',night?(best?clockText(best/NET.tickRate):'—'):String(sim.streak));
    this.text('dash-status', sim.dashTime > 0 ? 'РЫВОК!' : dashBlocked ? dashLeft+(rally?(personal?' · ×2':' · ×1,5'):'') : 'ГОТОВ '+scoutDash);
    const pad=sim.districtBonus(sim.player);
    const location=pad!==undefined?ARENAS[pad]+' · '+DISTRICTS[pad].effect:C.city+' · '+ARENAS[sim.expedition?.arena??arenaId(sim.obstacles)];
    this.text('arena-name',(sim.intercept?YARDS[sim.intercept.map].name:sim.sector?SECTORS[sim.sector.map].name:sim.race?RACE_ROUTES[sim.race.map].name:sim.pvp?C.city:location).toUpperCase());
    if(compactCrew){
      const armor=sim.player.hp/sim.player.maxHp;
      this.text('crew-hp',String(Math.ceil(sim.player.hp)));
      this.el['crew-health'].style.setProperty('--armor',100*armor+'%');
      this.el['crew-health'].classList.toggle('low',armor<.35);
      this.text('crew-label',night?'ВРЕМЯ':'ВОЛНА');
      this.text('crew-wave',night?clockText(seconds(night)):String(sim.wave||1).padStart(2,'0'));
      this.text('crew-count',String(night?.kills??sim.streak));
      setLabel(this.el['crew-streak'],night?'Уничтожено врагов':'Серия');
      this.el['crew-streak'].classList.toggle('hot',this.streakFlash>0);
    }
    const station=race?stationBoss(race,sim.localId,sim.player):null;
    const bosses = sim.enemies.filter(e => ENEMY_META[e.kind].tier !== 'regular'
      &&(!race||e.id===station||Math.hypot(e.x-sim.player.x,e.z-sim.player.z)<30)
      &&(!sim.intercept||Math.hypot(e.x-sim.player.x,e.z-sim.player.z)<22));
    const groups=new Map<string|number,{enemy:typeof bosses[number];count:number;hp:number;maxHp:number}>();
    for(const enemy of bosses){
      const key=sim.expedition?.operation?.siege?.omega?.pair?'omega':night&&enemy.shade?enemy.shade.type:enemy.id;
      const group=groups.get(key);
      if(group){
        group.count++;group.hp+=enemy.hp;group.maxHp+=enemy.maxHp;
        if(trialHint(enemy,sim.elapsed)||enemy.state==='windup'&&!trialHint(group.enemy,sim.elapsed))group.enemy=enemy;
      }else groups.set(key,{enemy,count:1,hp:enemy.hp,maxHp:enemy.maxHp});
    }
    const compact=groups.size>=2&&!race;
    this.el['boss-bars'].classList.toggle('crowded',compact||groups.size>2);
    this.el['boss-bars'].classList.toggle('compact',compact);
    const arrival=!sim.pvp&&!bosses.length?sim.portals.find(p=>ENEMY_META[p.kind].tier!=='regular'):undefined;
    const boss=!!arrival||bosses.length>0;
    const warning=arrival?.kind==='saw'&&sim.expedition?.operation?
      ['Уйди с линии распила','Берегись возврата диска','Меняй курс во время удара'][sim.expedition.operation.variant-1]:
      (arrival?.kind==='squall'||arrival?.kind==='barrier'&&sim.expedition?.operation?.vise)&&sim.expedition?.operation?mission(sim.wave).hint:
      arrival?.shade?'ПОГЛОЩЁННЫЕ':arrival?.kind==='drill'?(sim.wave===60&&sim.expedition?.operation?'Замани под груз, сбей крепление':sim.wave===20?'Уйди от подкопа, бей по двигателю':'Уходи от тарана вбок'):arrival?.kind==='hail'?(sim.expedition?.operation?.pole?'Пульт ◎ · удержи 1,6 с':sim.expedition?.operation?.hurricane?'Меняй курс, сбей радар':sim.expedition?.operation?.thunder?'Сбей ракету или заведи её в Града':'Выходи из красных зон'):
      arrival?.kind==='citadel'&&sim.expedition?.operation?.fort?'Освободи центр':arrival?.kind==='factory'?(sim.expedition?.operation?.foundry?'Перехвати продукцию в зелёном круге':sim.expedition?.operation?.arsenal?'Перебей трос над Заводом':sim.expedition?.operation?.boiler?'Дважды попади в шарнир':'Оставь путь для отхода'):'Держи дистанцию';
    let bossWarning=!!arrival;
    const bossMarkup = arrival?
      `<div class="boss-bar arrival"><div><b>⚠ ${arrival.shade?SHADES[arrival.shade].name:arrival.kind==='factory'&&sim.expedition?.operation?.foundry?'ЗАВОД III · КОМБИНАТ':arrival.kind==='factory'&&sim.expedition?.operation?.arsenal?'ЗАВОД II · АРСЕНАЛ':arrival.kind==='factory'&&sim.expedition?.operation?.boiler?'ЗАВОД I · КОТЕЛЬНАЯ':arrival.kind==='hail'&&sim.expedition?.operation?.pole?'ГРАД III · ПОЛЮС':arrival.kind==='hail'&&sim.expedition?.operation?.hurricane?'ГРАД II · УРАГАН':arrival.kind==='hail'&&sim.expedition?.operation?.thunder?'ГРАД I · РАСКАТ':arrival.kind==='barrier'&&sim.expedition?.operation?.vise?['','БАРЬЕР I · ЗАСЛОН','БАРЬЕР II · ТИСКИ','БАРЬЕР III · БЛОКАДА'][sim.expedition.operation.variant]:arrival.kind==='squall'&&sim.expedition?.operation?'ШКВАЛ '+['','I','II','III'][sim.expedition.operation.variant]:arrival.kind==='drill'&&sim.expedition?.operation&&sim.wave===60?'БУР III':arrival.kind==='drill'&&sim.wave===20&&sim.expedition?.operation?'БУР II':arrival.kind==='drill'&&sim.wave===5&&sim.expedition?.operation?'БУР I':ENEMY_META[arrival.kind].name}</b><span>${warning}</span></div><i><em style="width:${Math.round(100*(1-arrival.remaining/C.waves.warning))}%"></em></i></div>`
      :[...groups.values()].map(({enemy:e,count,hp,maxHp}) => {
      const stop=race?.stops.findIndex(item=>item.bossId===e.id)??-1;
      const op=sim.expedition?.operation;
      const rank=op?.variant??(sim.expedition&&!night?evolution(sim.wave,e):1);
      const pattern=!op&&sim.expedition&&e.state==='windup'&&(e.kind==='citadel'||e.attack%2)?patternName(sim.wave,e):undefined;
      const stroke=op&&isStroke(op.ranged)?op.ranged:undefined;
      const multiplier=op?.boiler&&op.boiler.hot>op.tick||op?.arsenal&&op.arsenal.hot>op.tick?2:op?.thunder?thunderBonus(op):op?.pole&&reactor(op)?2.5:op?.hurricane&&e.state==='recover'||stroke&&op&&coreOpen(stroke,op.tick)?2:radiatorOpen(op,e.id,e.kind)?1.75:vulnerability(e);
      let arrivalTime=Infinity;
      if(e.shade?.type==='bell')for(const h of sim.hazards){
        if(h.ring&&bosses.some(b=>b.id===h.source))arrivalTime=Math.min(arrivalTime,waveArrival(h,sim.player));
      }
      const ring=arrivalTime<Infinity;
      const dodge=arrivalTime<=.32&&!dashBlocked&&sim.dashTime<=0&&sim.powerTime<=0;
      const trial=trialHint(e,sim.elapsed);
      const drum=op?.ranged&&'mode' in op.ranged?op.ranged:undefined;
      const warning=!!trial||ring||e.state==='windup'||!!(op?.melee||op?.production||op?.attack||op?.hurricane||op?.thunder||stroke||drum?.mode==='spin')&&e.state==='execute';
      bossWarning||=warning;
      const percent=Math.max(0,Math.ceil(hp/maxHp*100));
      if(op?.siege&&e.kind==='citadel'){
        const age=orbitAge(op);
        if(age>=0){
          const omega=op.siege.omega;
          if(omega?.pair){
            const q=omega.pair,age=op.tick-q.since;
            const pct=Math.ceil(100*omega.hp/omega.maxHp);
            const [name,hint]=q.finished?['ЯДРО ПОГАШЕНО','Обе машины уничтожены']:{
              deploy:['РАЗДЕЛЕНИЕ','Альфа атакует · Бета прикрывает'],
              chase:age<PURSUIT.release?(q.lost[1]?['АЛЬФА','Держи дистанцию']:['ПРИТЯЖЕНИЕ','Уйди из синего сектора']):
                ['ЗАЛП '+volleyNumber(age)+'/2','Уйди вбок от линий прицела'],
              slam:['УДАР','Покинь круг'],
              link:['СВЯЗЬ','Бей в любой золотой разъём'],
              scissors:['НОЖНИЦЫ','Выйди из полосы столкновения'],
              transfer:[q.lost[0]?'ПЕРЕГРУЗКА':'ПЕРЕДАЧА',age<125?'Бей в золотой разъём Беты':'Уходи с линии огня'],
              vise:['ТИСКИ',q.panels.includes(0)?(dashBlocked?'Выезжай через брешь':'Рывок готов · Выезжай через брешь'):
                'Выбей жёлтую секцию или уходи в торец'],
              stun:['СБОЙ',!dashBlocked&&!q.lost.includes(q.since)?'Рывок готов · Урон ×2':'Бей в корпус · урон ×2'],
            }[q.move];
            return `<div class="boss-bar boss citadel siege omega"><div><b>ЦИТАДЕЛЬ Ω · ${pct}%</b><span>${name}</span></div><i><em style="width:${pct}%"></em></i><small>${hint}</small></div>`;
          }
          if(omega?.hp){
            const pct=Math.round(100*omega.hp/omega.maxHp*Math.min(1,(age-ORBIT.ignite)/42));
            return `<div class="boss-bar boss citadel siege omega"><div><b>ЦИТАДЕЛЬ Ω · ${pct}%</b><span>СЕКЦИЙ · ${omegaCount(omega.crew)}</span></div><i><em style="width:${pct}%"></em></i><small>Общее ядро активно</small></div>`;
          }
          const label=age<ORBIT.shadow?'Корпус разрушен':age<ORBIT.entry?'Сигнал с орбиты':
            age<ORBIT.brake?'Вход в атмосферу':age<ORBIT.dock?'Торможение':age<ORBIT.split?'Стыковка':'Разделение';
          const hint=age<ORBIT.recover?'Орудия замолчали':age<ORBIT.brake?'Подбери ремонт у обломков':
            age<ORBIT.dock?'Отойди от двигателей':age<ORBIT.split?'Модуль захватил обломки':'Запуск двигателей';
          return `<div class="boss-bar boss citadel siege omega"><div><b>${label}</b></div><small>${hint}</small></div>`;
        }
        const job=repairStatus(op.siege,op.tick,e);
        const title=job?.hull?'✚ ЦИТАДЕЛЬ':'ЦИТАДЕЛЬ';
        return `<div class="boss-bar boss citadel siege${op.siege.full?' ground':''}${warning?' danger':''}${job?.hull?' mending':''}"><div><b>${title} · ${percent}%</b><span>${coreHint(op)}</span></div><i><em style="width:${percent}%"></em></i><small>${siegeStatus(op.siege,op.tick,job)}</small></div>`;
      }
      const full=eclipseTitle(e);
      const name=compact&&e.shade?.type==='crimson'?'ЦИТАДЕЛЬ':full;
      const plate=e.plate&&e.plate.until>sim.elapsed?e.plate:undefined;
      const flank=plate?['ЛОБ','ЛЕВЫЙ БОРТ','КОРМА','ПРАВЫЙ БОРТ'][plate.side]:'';
      const action=op&&({aim:'НАВЕДЕНИЕ',locked:'ВБОК!',impact:'УДАР',recover:'ОГОНЬ!',transition:'ПЕРЕСТРОЙКА',idle:''})[strikeStage(op)];
      const tool=op?.melee,step=op&&tool&&meleeStage(tool,op.tick);
      const mill=tool?.kind==='saw'&&tool.mill;
      const millHint=mill&&op&&tool?.kind==='saw'&&(
        guiding(tool,op.tick)?({cut:'ВЗМАХ',rush:'РЫВОК',intercept:'ПЕРЕХВАТ',circle:'КРУГ',chain:'ЦЕПЬ'}[mill.mode]+' · СМЕНИ КУРС'):
        mill.mode==='chain'?(tool.repeat&&op.tick>=firstPassEnd(tool)?'ДИСК НАЗАД':'ЦЕПЬ · ВБОК!'):
        mill.mode==='circle'?'ВЫЙДИ ИЗ КОЛЬЦА':
        mill.mode==='rush'?(mill.variant===3?'РЫВОК · ВБОК!':'РАСПИЛ · ВБОК!'):
        mill.mode==='intercept'?'ПЕРЕХВАТ · ПОВЕРНИ!':'');
      const clock=(Math.ceil(e.stateTime*10)/10).toFixed(1).replace('.',',');
      const motor=e.excavator;
      const bridge=tool?.kind==='drill'&&tool.bore.mode==='bridge'&&op&&op.tick<tool.end;
      const collapse=bridge&&op.phase===2&&(op.bridges?.broken??tool.bore.deck)===tool.bore.deck;
      const dig=tool?.kind==='drill'&&tool.bore&&op&&motor?(
        bridge?(op.tick<tool.fire?
          (collapse?'МОСТ РУХНЕТ':'С МОСТА!')+' · '+clock+' с':collapse?'ОБВАЛ!':'УДАР СНИЗУ'):
        tool.bore.mode==='fault'&&op.tick>=tool.lock&&op.tick<tool.end?
          (op.tick<tool.fire?'РАЗЛОМ · МЕЖДУ КОЛЬЦАМИ':'РАЗЛОМ · УЙДИ С КРАСНОГО'):
        motor.vent==='engine'?(rank===1?'БЕЙ ×2 · ':'КОРМА ×2 · ')+clock+' с':motor.vent==='belly'?'БРЮХО ×1,5':
        step==='recover'?(tool.recover-tool.end===BORER.turn?'РАЗВОРОТ':'ОТКАТ'):
        tool.bore.mode==='ford'?(op.tick<tool.lock?'ПОДКОП':'ПЕРЕПРАВА · ВБОК!'):
        rank===1&&tool.wings.length&&tool.wings.some(len=>len>RAM.radius)?
          (step==='push'?'ОТВАЛЫ · К КОРМЕ':'ТАРАН И ОТВАЛЫ'):
        step==='push'?'БОКОВЫЕ БУРЫ':tool.bore.mode==='ram'?(tool.repeat?'ЕЩЁ ТАРАН':'ТАРАН · ВБОК'):
        tool.bore.mode==='flank'?'БОКОВЫЕ БУРЫ':!motor.buried&&op.tick<tool.fire?'ПОДКОП':
        op.tick<tool.lock?'ОТ ВАЛА ВБОК!':
        tool.bore.mode==='breach'?'ПРОРЫВ · ВБОК':tool.bore.mode==='cutoff'?'ПЕРЕХВАТ':'ИЗ КРУГА!'):undefined;
      const toolHint=dig||(tool&&op?step==='recover'?(multiplier>1?
        (tool.kind==='saw'?'ПРИВОД ×1,5':'КОРМА ×2')+' · '+clock+' с':
        tool.kind==='drill'&&op.phase===2&&op.variant>=2&&!tool.repeat&&!tool.wall?'РАЗВОРОТ':'ОТКАТ'):
        millHint|| (step==='push'?'К КОРМЕ':step==='return'?'ЕЩЁ ВЗМАХ':tool.kind==='saw'?(tool.repeat&&op.tick<returnAt(tool)?'ДВА ВЗМАХА':'ЗА ДУГУ'):
        tool.repeat?'ЕЩЁ ТАРАН':'ВБОК!'):undefined);
      const phaseLabel=op?.boiler?(op.phase===1?'ПУСК':'РАЗГОН'):op?.foundry?['','ЗАПУСК','ФОРСАЖ','ПРОРЫВ'][op.phase]:op?.arsenal?['','СБОРКА','ШТУРМ','АВАРИЯ'][op.phase]:op?.pole&&op.changingUntil?'СМЕНА ФАЗЫ':op?.pole?['','ОСАДА','ОХОТА','ОБВАЛ'][op.phase]:op?.hurricane&&op.phase===2&&percent<=20?'АВАРИЯ':drum?.mode==='spin'?'АВАРИЯ':drum&&op&&!compact&&op.tick<drum.end?
        'ФАЗА '+op.phase+(touch?' · ':' · НАГРЕВ ')+Math.floor(rotaryHeat(drum,op.tick)*100)+'%':motor&&!bridge&&!compact&&motor.heat&&motor.vent==='closed'?'ФАЗА '+op?.phase+' · НАГРЕВ '+motor.heat+'/3':e.kind==='saw'&&op&&op.variant>1&&percent<=20?'АВАРИЯ':'ФАЗА '+op?.phase;
      const status=op?(phaseLabel+' · '+((op.boiler&&boilerHint(op,sim))||(op.foundry&&foundryHint(op,sim.player))||(op.arsenal&&arsenalHint(op))||(op.thunder&&thunderHint(op,sim.localId))||(op.pole&&poleHint(op,sim.localId))||(op.hurricane&&hurricaneHint(op,sim.localId))||(op.fort&&coreHint(op))||(op.mine&&mineHint(sim,op,sim.player))||(op.polar&&polarHint(sim.wave,op))||(op.works&&(!tool||op.works.spans.some(t=>t>0))&&worksHint(sim.wave,op))||(op.production&&productionHint(op.production,op.tick))||(stroke&&op.vise&&viseHint(stroke,op.tick,op.vise))||(op.ranged&&rangedHint(op.ranged,op.tick))||toolHint||action||(plate?flank+' +35%':percent+'%'))):plate&&!warning?(exposedSide(e,sim.player,sim.elapsed)?'БЕЙ! +35%':flank+' ОТКРЫТ')+' · '+Math.ceil(plate.until-sim.elapsed)+' с':trial?(compact?trial.split(' · ').at(-1):trial):compact?(
        ring?(dodge?'РЫВОК!':'ВОЛНА!'):pattern?pattern.toUpperCase()+'!':warning?(e.kind==='drill'?'ВБОК!':'АТАКА!'):
        multiplier>1?'×'+String(multiplier).replace('.',',')+' · '+Math.ceil(e.stateTime)+' с':
        (e.enraged&&e.kind!=='citadel'?'II · ':'')+percent+'%'
      ):ring?(dodge?'УХОДИ РЫВКОМ':'ЗВУКОВАЯ ВОЛНА'):multiplier>1
        ? `УРОН ×${String(multiplier).replace('.',',')} · ${(Math.ceil(e.stateTime*10)/10).toFixed(1).replace('.',',')} с`
        : pattern?pattern.toUpperCase()+'!'
        : e.state==='windup' && e.kind==='drill' ? 'ТАРАН · УЙДИ ВБОК'
        : (e.enraged&&e.kind!=='citadel'?'ФАЗА 2 · ':'')+(e.state==='windup'?'АТАКА!':`${Math.ceil(hp)} / ${Math.ceil(maxHp)}`);
      return `<div class="boss-bar ${ENEMY_META[e.kind].tier}${op?.fort?' citadel':op?.foundry?' foundry':''}${e.enraged?' enraged':''}${multiplier>1||plate?' vulnerable':''}${warning?' danger':''}"><div><b>${RACE.stops[stop]?.boss??name}${count>1?' ×'+count:''}${rank>1||op?.boiler&&e.kind==='factory'||op&&(e.kind==='hail'||e.kind==='drill'||e.kind==='squall'||e.kind==='barrier')?' '+['','I','II','III'][rank]:''}${op?.boiler&&!touch?' · КОТЕЛЬНАЯ':op?.foundry&&!touch?' · КОМБИНАТ':op?.arsenal&&!touch?' · АРСЕНАЛ':op?.pole&&!touch?' · ПОЛЮС':op?.hurricane&&!touch?' · УРАГАН':op?.thunder&&!touch?' · РАСКАТ':''}</b><span>${status}</span></div><i><em style="width:${compact?percent:Math.max(0, hp / maxHp * 100)}%"></em></i>${op?.boiler?boilerStatus(op):op?.foundry?foundryStatus(op):op?.arsenal?arsenalStatus(op):op?.pole?poleStatus(op,sim):op?.hurricane?rocketStatus(op):op?.vise&&e.kind==='barrier'?viseStatus(op):op&&e.kind==='squall'?batteryStatus(op):''}</div>`;
    }).join('');
    if (bossMarkup!==this.bossMarkup) { this.el['boss-bars'].innerHTML=bossMarkup;this.bossMarkup=bossMarkup; }
    const nearby=compactCrew?nearbyModule(sim):'';
    const arrivalName=compactCrew&&this.waveTime>0&&sim.wave>1&&arrivalAt(sim.wave)&&sim.expedition
      ?ARENAS[sim.expedition.arena]:'';
    const operation=sim.expedition?.operation;
    const sabotage=operation?.base&&!operation.fort?baseHint(sim.wave,operation,sim.player):'';
    const tip=sabotage||(!bosses.length&&operation?.mine&&mineHint(sim,operation,sim.player))||(!bosses.length&&operation?.polar&&polarHint(sim.wave,operation))||(!bosses.length&&operation?.works&&worksHint(sim.wave,operation))||nearby||arrivalName||worldHint(sim)||(operation?(bosses.length||operation.wreck?'':mission(sim.wave).hint):responseHint(sim))||'';
    const status=compactCrew?phoneStatus(sim,{boss,warning:bossWarning,upgrade:this.upgrades.waiting,lastStand,hint:tip}):null;
    // Wave 2 has a permanent capture objective and wave 3 a mini-boss.
    // Button-local hints fit alongside both, but yield to attack warnings and rescues.
    this.crewBusy=compactCrew?!!status&&status!=='objective'&&(status!=='boss-bars'||bossWarning):undefined;
    this.show('crew-rescue',status==='crew-rescue');
    if(status==='crew-rescue'){
      const name=rescueName(sim);
      this.text('crew-rescue',name?'✚  '+name+' зовёт на помощь':'✚  Спасательные дроны в пути');
    }
    this.show('boss-bars',compactCrew?status==='boss-bars':boss&&playing);
    const important=touch&&(sim.intercept||sim.sector&&(sim.sector.finalAt!==null||sim.sector.switchAt-sim.elapsed<=SECTOR.previewTime));
    this.show('world-hint',compactCrew?status==='world-hint':!!tip&&!important);
    if(tip)this.text('world-hint',tip);
    const sector=sim.sector;
    const objective=this.el.objective;
    objective.classList.toggle('crown',!!sector&&sector.finalAt!==null);
    objective.classList.toggle('rotation',!!sector&&sector.finalAt===null&&sector.switchAt-sim.elapsed<=SECTOR.previewTime);
    const weather=sector&&playing?sectorWeather(sector,sim.elapsed):undefined;
    const veil=this.el['sector-weather'];
    if(veil.className!==(weather??''))veil.className=weather??'';
    if(weather){
      const p=renderer.screen(sim.focus??sim.player);
      veil.style.setProperty('--focus',Math.round(p.x)+'px '+Math.round(p.y)+'px');
    }
    this.show('objective',compactCrew?status==='objective':playing&&!!point&&point.status!=='complete');
    if (point) {
      const holding = point.progress >= B.capture.capture, remaining = Math.max(0, point.duration - point.progress - point.hold);
      this.text('point-name', point.name); this.el.objective.dataset.status = point.status;
      if(sector){
        const left=Math.max(0,Math.ceil(sector.switchAt-sim.elapsed));
        const second=secondSite(sector),side=sector.teams?.sides[sim.localId];
        const state=(holder:number|null,blocked:boolean)=>blocked?'Спор':holder===null?'Свободно'
          :holder===sim.localId?'Вы':side&&side===sector.teams?.sides[holder]?'Союзник':'Враг';
        const first=state(sector.holder,point.status==='contested');
        const phase=sectorPhase(sector.round),final=sector.finalAt!==null;
        const short=touch&&!renderer.layout.portrait||renderer.layout.width<360;
        const header=sector.overtime?'Овертайм':final?'Корона':second
          ?'А · '+(short?'':point.name+' · ')+first:point.name;
        this.text('point-name',header);
        this.text('point-status',second?'Б · '+(short?'':second.name+' · ')+state(sector.secondHolder,sector.secondContested):first);
        const nextPhase=sectorPhase(sector.round+1);
        const next=nextPhase==='double'?'Две точки':SECTORS[sector.map].sites[sector.nextSite].name;
        const warning=crownWarning(sector,sim.elapsed,sim.allies??[sim.player]);
        const leader=sector.holder??sim.localId;
        const needed=sector.overtime?SECTOR.overtimeTime-sector.overtimeHold:SECTOR.controlToWin-sectorScore(sector,leader);
        const finish=sector.holder===null?(sector.overtime?'Удержи 3 с подряд':'Удерживай центр · до 40 с')
          :(first==='Враг'?'Враг победит через ':'До победы ')+Math.max(0,Math.ceil(needed-1e-8))+' с';
        const hint=final?finish
          :warning?warning:left<=SECTOR.previewTime?'Смена через '+left+' с · '+next
          :(second?'Две точки':phase==='moving'?'Круг движется':'Смена')+' · '+left+' с';
        const boost=(sector.boostUntil[sim.localId]??0)-sim.elapsed;
        const effect=boost>0?'ϟ Разгон '+Math.ceil(boost)+' с'
          :sector.relayProgress>0?'ϟ '+Math.floor(100*sector.relayProgress/SECTOR.relay.hold)+'%'
          :weather==='blackout'?'Нет света':weather==='night'?'Ночь':weather==='fog'?'Туман'
          :!second&&sector.relayReady<=sim.elapsed?'ϟ Центр · 2 с':'';
        const holidayInfo=compactHoliday?({
          repair:'Щит',rapid:'Залп ×2',blizzard:'Метель −25%',tailwind:'Ветер +30%',express:'Экспресс'
        }[compactHoliday.effect])+' · '+Math.ceil(compactHoliday.until-sim.elapsed)+' с':'';
        const extra=final||warning||left<=SECTOR.previewTime?'':boost>0||sector.relayProgress>0?effect:holidayInfo||effect;
        this.text('point-help',hint+(extra?'   ·   '+extra:''));
      }else{
        this.text('point-status', `${point.status === 'contested' ? 'ОСПАРИВАЕТСЯ' : point.status === 'away' ? 'ДВИГАЙСЯ К ТОЧКЕ' : holding ? 'УДЕРЖАНИЕ' : 'ЗАХВАТ'} · ${remaining.toFixed(1)} С`);
        this.text('point-help', point.status === 'contested' ? 'Убери врагов из круга' : point.status === 'away' ? 'Встань в светящийся круг' : 'Оставайся в круге до конца захвата');
      }
      const progress=sector&&!sector.overtime?sectorScore(sector,sim.localId):point.progress+point.hold;
      this.el['point-fill'].style.width = `${progress/point.duration*100}%`;
    }
    const ability=sim.player.role,loadout=sim.player.kit;
    if(race)this.raceObjective(sim,renderer,touch);
    const intercept=sim.intercept;
    const cart=race?.carts[race.lanes[sim.localId]??-1];
    const teams=touch?(sector??intercept)?.teams:null,side=teams?.sides[sim.localId];
    const teamLabel=side?INTERCEPT_SIDES[side].name.toUpperCase()+' · ДО '+(sector?SECTOR.controlToWin:INTERCEPT.pointsToWin):'';
    const teamScore=teams&&side?Math.floor(teams.scores[side]+1e-8)+' : '+Math.floor(teams.scores[side==='blue'?'orange':'blue']+1e-8):'';
    this.text('score-label',teamLabel||(night?'ВРЕМЯ':race?'МАРШРУТ':sector?'КОНТРОЛЬ':'ОЧКИ'));
    this.text('wave',night?'∞':String(sim.wave || 1).padStart(2, '0'));
    this.text('score',teamScore||(night?clockText(seconds(night)):race?`${cart?raceProgress(cart.x):0}%`:sector?`${Math.floor(sectorScore(sector,sim.localId)+1e-8)}/${SECTOR.controlToWin} с`:intercept?`${interceptScore(intercept,sim.localId)}/${INTERCEPT.pointsToWin}`:number(sim.score)));
    const remainingTime=sector?SECTOR.duration-sim.elapsed:INTERCEPT.duration-sim.elapsed;
    this.text('time',night?'×'+night.kills:intercept?.overtime||sector?.overtime?'ОВЕРТАЙМ':formatTime(!race&&sim.pvp?Math.max(0,Math.ceil(remainingTime)):sim.elapsed));
    this.text('hp', String(Math.ceil(sim.player.hp))); this.text('max-hp',String(sim.player.maxHp)); moduleList(this.el['solo-modules'],sim.player.modules??[],!!night); this.el['health-fill'].style.width = `${100*sim.player.hp/sim.player.maxHp}%`; this.el['health-fill'].classList.toggle('low', sim.player.hp/sim.player.maxHp < .35);
    this.text('solo-supply',`Экстренный ремонт с воздуха: ${sim.elapsed>=sim.emergencyReadyAt?'готов':`через ${Math.ceil(sim.emergencyReadyAt-sim.elapsed)} с`}`);
    this.show('adrenaline-status',compactCrew?status==='adrenaline-status':playing&&!!sim.player.adrenaline&&alive);
    const delivery=nextDelivery(sim),zone=sim.repairZone;
    const supplyText=delivery?(sim.elapsed<delivery.startAt?`Ремонт с воздуха через ${Math.ceil(delivery.startAt-sim.elapsed)} с`:!delivery.landed?'Снабжение · ящик в центре арены':'Ремонт доставлен · к зелёной метке'):'';
    this.text('support-status',[supplyText,zone?`Ремонтная зона · ${Math.ceil(zone.until-sim.elapsed)} с`:null].filter(Boolean).join(' / '));this.show('support-status',compactCrew?status==='support-status':playing&&!!(delivery||zone));
    this.text('heal-status', sim.healTimer > 0 ? `${Math.ceil(sim.healTimer)} С` : 'ГОТОВ');
    const power = sim.powerTime > 0, ready = sim.charge >= C.power.max;
    const fortress=sim.fortressActive,release=sim.canReleaseFortress;
    const energy=sim.player.kit?.core?.energy??0;
    const wave=release?fortressDamage(energy):undefined;
    const waveHint=wave?'Центр '+Math.round(wave.center)+' · край '+Math.round(wave.edge):'';
    const autoIn=release?Math.ceil((sim.powerTime-fortressBlast.lead)*10)/10:0;
    this.show('fire-hint',!fortress);
    this.text('move-caption',hot?'ПЕРЕГРЕВ · '+hotTime:'ДВИЖЕНИЕ');
    this.el['move-stick'].classList.toggle('overheated',hot>0);
    setLabel(this.el['move-stick'],hot?'Перегрев. Скорость снижена на 25 процентов, темп огня на 30 процентов':'Левый стик — движение');
    this.text('aim-caption',fortress?'ПЕРИСКОП':'БАШНЯ · ОГОНЬ');
    setLabel(this.el['aim-stick'],fortress?'Правый стик — поворот перископа без стрельбы':'Правый стик — башня и огонь');
    this.text('touch-dash-value', dashBlocked ? dashLeft : 'РЫВОК'+scoutDash);
    this.el['touch-dash'].classList.toggle('rally',rally);
    setLabel(this.el['touch-dash'],personal?'Рывок. Восстановление вдвое быстрее':rally?'Рывок. Восстановление в 1,5 раза быстрее':'Рывок');
    this.actionReady(this.el['touch-dash'],playing&&alive&&!dashBlocked&&sim.dashTime<=0);
    const passing=!!intercept?.teams&&intercept.cargo.carrier===sim.localId;
    const available=passing&&!!passTarget(intercept,sim.elapsed,sim.player,sim.allies??[],sim);
    this.el['touch-power'].classList.toggle('yard-pass',passing);
    const bonus=sim.expedition&&sim.allies?chargePercent(visibleComposition(sim.allies)):0;
    const boost=bonus?'+'+bonus+'%':'';
    const lift=canRedeploy(sim.player,sim.powerTime)&&!sim.breakTime?
      sim.soloCrew?'БРОНЯ':rescueTarget(sim.player,sim.allies??[],sim.rescueSites)?'СПАСТИ':'':'';
    const thunder=ability==='artillery'&&power&&!sim.breakTime&&!!loadout;
    const rods=thunder?readyRods(sim.player,sim.elapsed):0;
    const focus=rods?loadout?.circuit?.rods.find(r=>r.charge)?.charge:undefined;
    const fury=ability==='assault'&&power&&!sim.breakTime&&!!loadout;
    const heat=fury?stages(sim.player):0;
    const repeat=heat?'ФОРСАЖ':rods?'РАЗРЯД':lift;
    const touchBoost=release||repeat?'':boost;
    if(this.el['touch-power-icon'].dataset.boost!==touchBoost)this.el['touch-power-icon'].dataset.boost=touchBoost;
    this.el['touch-power'].classList.toggle('release',release);
    this.el['touch-power'].classList.toggle('redeploy',!!repeat);
    this.text('touch-power-icon',repeat|| (passing?'ПАС':release?'РАНЬШЕ':'67'));
    const special=ultimate(sim.player,sim.wave);
    const powerName=special?(sim.wave>60?'Слияние':special[0]):role?.power;
    setLabel(this.el['touch-power'],heat?'Форсаж на '+heat+' с. Ускорить восстановление рывка отряду. Автоматически через '+sim.powerTime.toFixed(1)+' с':
      rods?'Разрядить сейчас. Зарядов '+rods+' из 3. '+(focus?focusDamage(focus)+' урона в центре. ':'')+'Автоматически через '+sim.powerTime.toFixed(1)+' с':
      lift?(sim.soloCrew?'Обменять двух дронов на 20 брони на 8 секунд':'Отправить двух дронов за подбитым напарником'):release?'Раскрыться раньше. Волна автоматически через '+autoIn+' с. '+waveHint:passing?'Пас напарнику':compactCrew&&powerName?'67 · '+powerName:'SIX SEVEN');
    this.text('touch-power-name',passing?'':powerName?.toUpperCase()??'УСИЛЕНИЕ');
    let passHint='ГОТОВ';
    if(passing&&!available){
      const sides=intercept.teams!.sides;
      const mate=sim.allies?.find(t=>t.id!==sim.localId&&sides[t.id]===sides[sim.localId]);
      passHint=sim.elapsed<intercept.passAt?'ПАУЗА':!mate||mate.netInactive||mate.hp<=0?'НЕКОМУ':
        Math.hypot(mate.x-sim.player.x,mate.z-sim.player.z)>INTERCEPT.passRange?'БЛИЖЕ':'СТЕНА';
    }
    this.text('touch-power-value',passing?passHint:release?'Авто '+Math.ceil(autoIn)+'с':heat||rods?(heat||rods)+'/3 · '+Math.ceil(sim.powerTime)+'с':power ? `${sim.powerTime.toFixed(1)} С` : ready ? 'ГОТОВО' : `${sim.charge} / 67`);
    this.actionReady(this.el['touch-power'],playing&&alive&&(passing?available:!!repeat||release||ready&&!power));
    const fill=fortress?energy/fortressBlast.capacity:power?sim.powerTime/powerDuration(sim.player):sim.charge/67;
    this.el['touch-power'].style.setProperty('--charge', `${passing?(available?100:0):fill*100}%`);
    const chargeMarkup = power ? `${(release?autoIn:sim.powerTime).toFixed(1)}<span>СЕК</span>` : `${sim.charge}<span>/67</span>`;
    if (this.el.charge.innerHTML!==chargeMarkup) this.el.charge.innerHTML=chargeMarkup;
    this.el['power-fill'].style.width = `${fill*100}%`;
    this.text('power-key',repeat?'ПРОБЕЛ · '+repeat:release?'ПРОБЕЛ · РАНЬШЕ':'ПРОБЕЛ');
    this.text('power-label',release?'ДО ВТОРОЙ ВОЛНЫ':powerName?'67 / '+powerName.toUpperCase()+(boost?' · '+boost:''):power ? 'SIX SEVEN АКТИВЕН' : ready ? 'ГОТОВО К ХАОСУ' : 'ЗАРЯД ХАОСА');
    let powerHint = race ? 'Попадай по танкам ИИ' : sim.network && !sim.pvp ? 'Рывок в момент удара даёт +7' : 'Попадания заряжают режим';
    if (sim.rapidTime>0) powerHint=`Скорострельность ×2 · ${sim.rapidTime.toFixed(1)} с`;
    if (ready) powerHint='Нажми пробел для усиления';
    if (fortress) powerHint=waveHint||'Крепость раскрывается';
    else if (hot) powerHint='Перегрев · ход −25% · огонь −30% · '+hotTime;
    else if (personal) powerHint='Скорость +20% · восстановление рывка ×2';
    else if (fury) powerHint=loadout.heat?.spent?'Форсаж использован · двойной огонь':
      heat?'Форсаж '+heat+' с · авто в конце «Ярости»':'Попадания для форсажа · '+(loadout.heat?.hits??0)+' / '+ASSAULT.thresholds[0];
    else if (thunder) powerHint=loadout.circuit?.fired?'Финальная молния ударит сама':
      focus?'В точке ×'+focus+' · '+focusDamage(focus)+' урона в центре · авто в конце':
      rods?'Заряды '+rods+'/3 · '+Math.round(currentDamage(rods)*strength(loadout))+' урона · авто в конце':'Бей в одну точку или соедини три';
    else if (lift) powerHint=sim.soloCrew?'Два дрона → 20 брони на 8 с':'Два дрона спасут напарника за 0,9 с';
    else if (power&&loadout?.airlift)powerHint=loadout.airlift.landed?'Дроны выполнили задачу':'Дроны в пути';
    else if (power) powerHint=special?special[0]:role?powerEffect(sim.player,sim.soloCrew):'Двойные пушки. Полная защита.';
    this.text('power-action', powerHint);
    this.el['power-panel'].classList.toggle('ready', ready || power); this.el['power-key'].classList.toggle('charged', ready||release||!!repeat);
    this.show('hint', playing && alive && sim.elapsed<15 && !(sim.moved > 8 && sim.fired >= 3));
    const victoryVote=sim.expedition?.fork?.maps===null&&sim.expedition.fork.locked===undefined;
    this.show('break-note',!victoryVote&&(compactCrew?status==='break-note':playing&&sim.breakTime>0));
    if(sim.breakTime>0){
      const breakText=compactCrew?nearby||number(sim.score)+' очков':breakHint(sim);
      const title=`${sim.wave===FINALE&&!night?'ПОБЕДА':(sim.wave>0&&nextBoss(sim.wave))&&sim.breakTime<=5?'БОСС ЧЕРЕЗ':'ПЕРЕДЫШКА'} · ${Math.ceil(sim.breakTime)} с`;
      const markup=`<strong>${title}</strong><span>${breakText}</span>`;
      if(this.el['break-note'].innerHTML!==markup)this.el['break-note'].innerHTML=markup;
    }

    const priority=compactCrew?(status==='last-stand'||status==='upgrade-notice'?status:null)
      :lastStand?'last-stand':playing&&this.upgrades.waiting?'upgrade-notice'
      :playing&&this.achievementTime>0?'achievement':playing&&this.waveTime>0&&!((sim.expedition?.operation?.thunder||sim.expedition?.operation?.boiler||sim.expedition?.operation?.arsenal)&&sim.expedition.operation.tick>=48)?'wave-banner'
      :(playing||intro)&&this.dialogueTime>0&&sim.breakTime<=0?'dialogue':null;
    // On the shortest viewports, the installation/major announcement temporarily owns
    // the secondary status row. Delivery markers and tank effects remain visible.
    if(!compactCrew&&touch&&renderer.layout.height<700&&priority&&priority!=='dialogue'){this.show('support-status',false);this.show('adrenaline-status',false);}
    const menuOpen=this.settingsOpen||document.body.classList.contains('battle-menu-open');
    this.upgrades.update(dt,priority==='upgrade-notice'&&!menuOpen);
    const module=this.upgrades.current;
    if(module&&this.upgradeMarkup!==module){
      this.upgradeMarkup=module;const meta=MODULES[module],card=this.el['upgrade-notice'];
      card.style.setProperty('--module-color',`#${meta.color.toString(16).padStart(6,'0')}`);
      this.el['upgrade-icon'].innerHTML=moduleIcon(module);this.text('upgrade-title',meta.name);this.text('upgrade-detail',MODULE_DETAILS[module]);
      card.dataset.module=module;
    }
    this.el['upgrade-progress'].style.transform=`scaleX(${this.upgrades.progress})`;
    for(const id of ['last-stand','achievement','wave-banner','dialogue','upgrade-notice'])this.show(id,id===priority&&(id!=='upgrade-notice'||!!module));
    this.show('notice-slot',!!priority);
    this.show('feed-slot',compactCrew?!status:!priority);
    this.show('battle-stack',playing||intro);
  }
  arrange(sim:Simulation,renderer:GameRenderer){
    // In touch co-op the HUD is anchored to the viewport. Resize, safe-area
    // and mode changes replace renderer.layout. Panel resizes invalidate it too.
    const cache=this.hudObserver&&sim.player.hp>0&&document.body.classList.contains('crew-hud');
    if(!cache||this.measuredLayout!==renderer.layout){
      this.measureHud(sim,renderer);
      this.measuredLayout=cache?renderer.layout:undefined;
    }
    renderer.hudExclusions.length=0;
    if(renderer.cameraMode==='chase')renderer.hudExclusions.push(...this.chaseControls);
    this.markers(sim,renderer,0);
    this.edgeMarkers.finish();
  }
  private measureHud(sim:Simulation,renderer:GameRenderer){
    if(this.root.scrollTop||this.root.scrollLeft)this.root.scrollTo(0,0);
    const header=this.root.querySelector<HTMLElement>('.topbar')!,health=this.root.querySelector<HTMLElement>('.health-panel')!;
    const touch=document.body.classList.contains('touch-mode'),compactRace=touch&&!!sim.race,stack=this.el['battle-stack'];
    const healthBounds=health.getBoundingClientRect();
    const headerBottom=Math.max(header.getBoundingClientRect().bottom,touch&&!this.el.hud.hidden?healthBounds.bottom:0);
    let stackTop=headerBottom+6;
    if(compactRace&&!renderer.layout.portrait&&!stack.hidden){
      const stackBounds=stack.getBoundingClientRect();
      const statsBounds=header.querySelector<HTMLElement>('.top-right')!.getBoundingClientRect();
      if(stackBounds.left>=healthBounds.right+8&&stackBounds.right<=statsBounds.left-8)stackTop=renderer.layout.insets.top;
    }
    stack.style.top=`${Math.round(stackTop)}px`;
    const guide=this.root.querySelector<HTMLElement>('#guide');if(guide&&guide.parentElement!==this.el['guide-slot'])this.el['guide-slot'].append(guide);
    let bottom=renderer.layout.height-(touch?160:150);
    this.chaseControls.length=0;
    if(touch&&sim.player.hp>0){
      // Reserve the actual thumb controls for off-screen guides. Side buttons
      // do not have to raise the entire lower edge of a landscape battlefield.
      const sideArc=!renderer.layout.portrait&&(document.body.classList.contains('crew-hud')||!!sim.intercept||!!sim.sector);
      let controlTop=Infinity;
      for(const control of this.root.querySelectorAll<HTMLElement>('.touch-abilities,.touch-controls .stick')){
        const rect=control.getBoundingClientRect();
        if(!rect.height)continue;
        if(renderer.cameraMode==='chase')this.chaseControls.push(rect);
        if(!sideArc||control.classList.contains('stick'))controlTop=Math.min(controlTop,rect.top);
      }
      if(Number.isFinite(controlTop))bottom=controlTop-(compactRace?14:22);
    }
    const top=stack.hidden?headerBottom:Math.max(headerBottom,stack.getBoundingClientRect().bottom+(compactRace?12:20));
    renderer.setHudBounds(top,bottom);
  }
}
