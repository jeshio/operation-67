import {AccountClient} from './account-client';
import {snapshot} from './account';
import {mountAccount} from './account-view';
import { presentEclipseGift } from './eclipse-gift';
import { GuideView } from './guide-view';
import './style.css';
import './hangar.css';
import './battle-ui.css';
import './phone-hud.css';
import { GameProfile } from './profile';
import { Simulation, type Input } from './simulation';
import { GameRenderer } from './render';
import { ArenaThread } from './arena-thread';
import { SquadHudSchedule } from './phone-hud';
import { CONFIG } from './config';
import { Controls } from './input';
import { GameAudio } from './audio';
import { GameStorage } from './storage';
import { BattleRecords } from './records';
import { GameUI } from './ui';
import { NetworkGame, primeNetwork } from './network';
import { readLastRoom } from './last-room';
import type { JoinIntent } from './join-flow';
import { OnlineUI } from './online-ui';
import { emptyInput } from './simulation';
import { guardGameGestures, measureViewport } from './viewport';
import { mountScreenControls } from './screen-controls';

declare global {
  interface Window {
    sectorMetrics?: {stop():void;hangar():void;invite():void;play(round:string,wave:number):void;clear(round:string,wave:number):void};
  }
}
const app = document.querySelector<HTMLElement>('#app')!;
app.innerHTML = '<div id="arena"></div>';
let backend: Storage | null = null;
try { backend = window.localStorage; } catch { /* Optional storage. */ }
const qaMode = import.meta.env.DEV && new URLSearchParams(location.search).has('qa');
const client=new AccountClient();
if(qaMode)boot();
else void client.restore().then(boot);
function boot(){
const playerStorage=client.storage(backend);
const storage = new GameStorage(playerStorage, qaMode ? 'roma-operation-67-qa' : undefined), audio = new GameAudio(storage);
primeNetwork();
setInterval(()=>{if(!document.hidden&&!document.body.classList.contains('network-mode'))primeNetwork();},5000);
const profile=new GameProfile(playerStorage,qaMode?'roma-online-profile-qa':'roma-online-profile');
const solo=new Simulation();let simulation=solo;
const onlineStorage=new GameStorage(playerStorage,qaMode?'roma-online-qa':'roma-online-v1');
profile.useCampaign(onlineStorage);
const soloRecords = new BattleRecords(storage), onlineRecords = new BattleRecords(onlineStorage);
let soloBattle = '';
const recordSolo = () => soloRecords.observe({score:solo.score,wave:solo.wave,time:solo.elapsed,battleId:soloBattle},solo.phase);

try {
  const renderer = new GameRenderer(document.querySelector<HTMLElement>('#arena')!);
  renderer.thread=new ArenaThread(renderer.renderer.domElement,
    ()=>new Worker(new URL('./arena-worker.ts',import.meta.url),{type:'module'}));
  let controls: Controls;
  let network:NetworkGame|undefined,onlineUI:OnlineUI|undefined;
  let qaInput:(()=>ReturnType<typeof controls.read>|undefined)|undefined;
  let queuedSkill:Input['skillAim'];
  let queuedPower = false, queuedDash = false, queuedFire = false;
  let guide: GuideView; let wasAlive = true;let frameReset=true,backgrounded=false,graphicsLost=false;
  const clearInput = () => { controls?.clear(); queuedSkill = undefined; queuedPower = queuedDash = queuedFire = false; network?.releaseInput(); };
  const saveProgress=()=>{if(network)onlineRecords.flush();else{recordSolo();soloRecords.flush();}};
  const gesture=()=>{clearInput();void audio.unlock();};
  const resume = () => { gesture();simulation.resume();frameReset=true; };
  const start = (intro: boolean) => { saveProgress();soloBattle=`solo:${Date.now()}:${Math.random().toString(36).slice(2)}`;audio.reset();gesture();simulation.start(intro);simulation.player.skin=profile.skin;frameReset=true; renderer.reset(); ui.reset(); guide?.reset(); storage.seenIntro = true; storage.save(); };
  const pause = () => { if(ui.settingsOpen){ui.settings(false);return;}if(network){if(onlineUI?.backFromEntry())return;onlineUI?.toggle();clearInput();if(onlineUI?.blocked)audio.pause();else audio.resume();return;} if (simulation.phase === 'paused') { resume(); } else if (simulation.phase === 'playing' || simulation.phase === 'intro' || simulation.phase === 'dying') { simulation.pause(); audio.pause(); } clearInput(); };
  const ui = new GameUI(app, storage, {
    restart: () => start(false), pause,
    resume,
    settings:()=>{clearInput();if(network)onlineUI?.toggle(true);else simulation.pause();audio.pause();ui.settings();},
    repeat:()=>guide.repeat(),
    menu:()=>{saveProgress();clearInput();simulation.phase='menu';renderer.reset();ui.reset();audio.reset();guide.reset();},
    skip: () => simulation.skipIntro(),
    music: () => { storage.musicMuted = !storage.musicMuted; storage.save(); audio.setOptions(storage); ui.sound(); },
    narrator: () => { storage.narratorMuted = !storage.narratorMuted; storage.save(); audio.setOptions(storage); ui.sound(); },
    mute: () => { storage.muted = !storage.muted; storage.save(); audio.setOptions(storage); ui.sound(); },
  },profile,soloRecords,onlineRecords);
  ui.audioControls(()=>audio.preview(),()=>void audio.retry(),()=>audio.pause());
  ui.account=client;
  mountAccount(client,profile,backend,()=>snapshot(profile,storage,onlineStorage));
  guide = new GuideView(app,backend,qaMode?'roma-guide-qa-v2':'roma-guide-v2');
  const suspend = () => { saveProgress();if(network)onlineUI?.toggle(true);else simulation.pause(); clearInput(); audio.pause();frameReset=true; };
  const hide=()=>{if(backgrounded)return;backgrounded=true;renderer.thread?.stop();suspend();void client.flush();network?.sleep();};
  const wake=()=>{if(!backgrounded)return;backgrounded=false;frameReset=true;network?.wake();layoutPending=true;};
  let viewport = measureViewport(document.documentElement.clientWidth,window.innerHeight,window.visualViewport);
  let layoutPending = true;
  const syncOrientation = () => { layoutPending=true; };
  const refreshScreenControls = mountScreenControls(app,client,syncOrientation);
  const applyViewport = () => {
    if (!layoutPending) return;
    layoutPending=false;
    const next=measureViewport(document.documentElement.clientWidth,window.innerHeight,window.visualViewport,viewport);
    if (controls?.touchMode && (next.width>=next.height)!==(viewport.width>=viewport.height)) suspend();
    viewport=next;
    app.style.setProperty('--app-width',`${viewport.width}px`);
    app.style.setProperty('--app-height',`${viewport.height}px`);
    renderer.resize();
  };
  controls = new Controls(renderer.renderer.domElement, renderer, () => simulation.phase === 'playing' && simulation.player.hp>0 && !backgrounded&&!ui.settingsOpen&&(!network || !onlineUI?.controlsBlocked), pause, syncOrientation, () => audio.pressAction());
  if (qaMode && new URLSearchParams(location.search).has('touch')) controls.setTouchMode(true);
  applyViewport();
  const inBattle=()=>!backgrounded&&!ui.settingsOpen&&(!network||!onlineUI?.blocked)&&
    (simulation.phase==='playing'||simulation.phase==='intro'||simulation.phase==='dying');
  guardGameGestures(app,()=>inBattle()&&!onlineUI?.controlsBlocked);
  // Keep the gesture synchronous, including the end of a touch on WebKit.
  // Recovering audio must never release the player's sticks or cancel a shot.
  const recoverSound=(e:Event)=>{
    if(!e.isTrusted||!inBattle()||!audio.needsAction)return;
    if(e.target instanceof Element&&e.target.closest('#audio-retry'))return;
    if(e instanceof KeyboardEvent&&e.repeat)return;
    // Touch activation is granted on release. Don't start a hanging resume on press.
    if(e instanceof PointerEvent&&e.type==='pointerdown'&&e.pointerType!=='mouse')return;
    void audio.unlock();
  };
  for(const name of ['pointerdown','pointerup','touchend','keydown'])
    window.addEventListener(name,recoverSound,{capture:true,passive:true});
  window.addEventListener('blur', suspend);
  document.addEventListener('visibilitychange', () => { if(document.hidden)hide();else wake(); });
  window.addEventListener('pagehide',hide);window.addEventListener('pageshow',wake);
  window.addEventListener('resize', syncOrientation);
  window.visualViewport?.addEventListener('resize',syncOrientation);
  window.addEventListener('orientationchange', () => { if (controls.touchMode) suspend(); });
  let graphicsNotice:HTMLElement|undefined;
  renderer.renderer.domElement.addEventListener('webglcontextlost',e=>{
    renderer.thread?.stop();
    e.preventDefault();graphicsLost=true;suspend();if(graphicsNotice)return;
    graphicsNotice=document.createElement('section');graphicsNotice.className='error-card';graphicsNotice.id='graphics-recovery';
    graphicsNotice.innerHTML='<h2>Восстанавливаем графику…</h2><p>Если арена не вернулась, обнови страницу.</p><button class="primary-button">Обновить игру</button>';
    graphicsNotice.querySelector('button')!.onclick=()=>location.reload();app.append(graphicsNotice);
  });
  renderer.renderer.domElement.addEventListener('webglcontextrestored',()=>{graphicsLost=false;graphicsNotice?.remove();graphicsNotice=undefined;resetPresentation();renderer.resize();});
  const resetPresentation=()=>{clearInput();audio.reset();ui.reset();guide.reset();renderer.reset();frameReset=true;};
  let networkAudioBlocked=true;
  const hudSchedule=new SquadHudSchedule();
  let previous = performance.now(), accumulator = 0, frameCount = 0, sampleTime = previous, fps = 60;
  renderer.renderer.setAnimationLoop(now => {
    if(backgrounded||document.hidden){previous=now;accumulator=0;return;}
    applyViewport();
    if(frameReset){previous=now;accumulator=0;sampleTime=now;frameCount=0;frameReset=false;}
    network?.recordFrame(now-previous);
    const dt = Math.min((now - previous) / 1000, 0.1); previous = now;
    const input = qaInput?.() ?? controls.read(simulation.player,{sim:simulation,dt,settings:storage.touchAim});
    renderer.setAim(simulation.player,input);
    // A render frame can be shorter than a simulation tick. Keep the point from release.
    if(input.skill)queuedSkill??=input.skillAim??input.aim;
    queuedPower ||= input.power; queuedDash ||= !!input.dash; queuedFire ||= !!input.firePressed;
    accumulator += dt;
    while (accumulator >= 1 / 60) {
      if(network){
        const blocked=simulation.opening||ui.settingsOpen||onlineUI?.controlsBlocked||simulation.player.hp<=0;
        network.step(blocked?{...emptyInput(),aim:input.aim}:{
          ...input,skill:queuedSkill!==undefined,skillAim:queuedSkill,power:queuedPower,dash:queuedDash,firePressed:queuedFire,
        });
        queuedSkill=undefined;queuedPower=queuedDash=queuedFire=false;
        accumulator-=1/60;
        continue;
      }
      if (simulation.phase!=='paused' && simulation.phase!=='over') renderer.captureMotion(simulation);
      simulation.update(1 / 60, { ...input, power: queuedPower, dash: queuedDash, firePressed: queuedFire }); queuedPower = false; queuedDash = false; queuedFire = false; accumulator -= 1 / 60;
    }
    if(network)network.render(dt,accumulator*60);else {
      recordSolo();
      if(soloBattle&&window.sectorMetrics){
        if(solo.phase==='playing')window.sectorMetrics.play(soloBattle,0);
        else window.sectorMetrics.stop();
      }
    }
    const alive=simulation.player.hp>0;if(alive!==wasAlive){clearInput();wasAlive=alive;}
    if(network){const blocked=ui.settingsOpen||!!onlineUI?.blocked;if(blocked!==networkAudioBlocked){networkAudioBlocked=blocked;if(blocked)audio.pause();else audio.resume();}}
    const events = network?network.events.splice(0):simulation.drainEvents();
    const audible=!ui.settingsOpen&&(!network||!onlineUI?.blocked);
    renderer.handle(events,simulation);
    ui.handle(events,simulation);guide.handle(events,simulation);
    // Prepare the arena under the lobby before the host starts sending battle frames.
    renderer.kit=profile.career.equipped;
    renderer.hangar(profile.skin,!network&&simulation.phase==='menu'?document.querySelector<HTMLElement>('#hangar-preview')!.getBoundingClientRect():undefined,profile.role==='recruit'?undefined:profile.role);
    const controllable=simulation.phase==='playing'&&!simulation.opening&&alive&&!ui.settingsOpen&&(!network||!onlineUI?.controlsBlocked);
    renderer.aimAllowed=controllable;renderer.aiming=controllable&&(controls.aiming||!!input.firePressed);
    if(!graphicsLost)renderer.render(simulation, dt, network?1:accumulator*60,network?.state?.players);
    if(audible){
      const awareness=graphicsLost?undefined:renderer.awareness;
      audio.handle(events,simulation,awareness?.yaw);
      audio.update(simulation,awareness,graphicsLost?undefined:renderer.drive);
    }
    const layout=controls.touchMode&&controllable?renderer.layout:undefined;
    const pass=hudSchedule.advance(simulation,dt,events,layout,!!(input.skill||input.power||input.dash||renderer.skillPreview));
    if(pass.hud)ui.update(simulation,pass.elapsed,renderer,!!layout);
    else ui.updateActions(simulation,renderer);
    if(pass.online)onlineUI?.update(events,renderer);
    ui.audioRecovery(inBattle()&&audio.needsAction);
    const state=controllable?'active':'inactive';
    if(document.body.dataset.controls!==state)document.body.dataset.controls=state;
    if(pass.hud){
      guide.update(simulation,pass.elapsed,renderer,controllable&&!ui.noticeBusy);
      ui.arrange(simulation,renderer);
    }
    frameCount+=renderer.thread?.active?renderer.thread.takeCompleted():1;
    if (now - sampleTime > 1000) { fps = frameCount * 1000 / (now - sampleTime); frameCount = 0; sampleTime = now; }
  });
  const onlineButton=document.querySelector<HTMLButtonElement>('#online-entry')!;
  const eclipseButton=document.querySelector<HTMLButtonElement>('#eclipse-entry')!;
  const resumeButton=document.querySelector<HTMLButtonElement>('#resume-entry')!;
  const query=new URLSearchParams(location.search);
  const guestKey=`roma-online-token${qaMode?query.get('guest')??'qa':''}`;
  const refreshResumeButton=()=>{resumeButton.hidden=!readLastRoom(backend,guestKey);};
  const clearInvite=()=>{
    const url=new URL(location.href);
    if(!url.searchParams.has('room'))return;
    url.searchParams.delete('room');url.searchParams.delete('match');history.replaceState(null,'',url);
  };
  const enterOnline=(intent?:JoinIntent,entry:'create'|'code'|'eclipse'='create')=>{
    const trigger=document.activeElement;
    if(network)return;
    saveProgress();clearInput();audio.reset();audio.unlock();document.body.classList.add('network-mode');
    network=new NetworkGame(backend,guestKey);simulation=network.view;ui.reset();renderer.reset();renderer.resize();
    onlineUI=new OnlineUI(network,app,profile,onlineRecords,{gesture,clearInput,celebrate:()=>audio.roleUnlocked(simulation.elapsed),settings:()=>{clearInput();onlineUI?.toggle(true);audio.pause();ui.settings();}},entry);
    refreshScreenControls();
    network.onSnapshot=(state,room)=>{
      if(state.phase==='over')window.sectorMetrics?.stop();
      else if(room.stage==='running'&&state.phase==='playing'&&window.sectorMetrics)
        window.sectorMetrics.play(room.matchId+':'+room.round,room.battleMode==='coop'?state.wave:0);
    };
    network.onCommit=commit=>{
      const mode=network?.room?.battleMode??'coop';
      if(mode==='eclipse'){
        if(commit.eclipse)onlineRecords.survival(commit.matchId+':'+commit.round,commit.eclipse,commit.state.phase,true);
        return;
      }
      if(mode==='coop'&&network&&commit.victors?.includes(network.id))onlineRecords.awardEclipse(commit.matchId+':'+commit.round,commit.state.phase);
      profile.career.observe(commit,mode);
      if(mode==='race'&&network&&commit.state.phase==='over'&&commit.race?.winners.includes(network.id))
        onlineRecords.storage.saveRace(commit.race.category,commit.race.time);
      if(mode==='sector'&&network&&commit.sector?.[network.id]&&commit.state.phase==='over')
        onlineRecords.storage.saveSector(commit.sector[network.id]);
      if(mode==='intercept'&&network&&commit.yard?.[network.id]&&commit.state.phase==='over')
        onlineRecords.storage.saveYard(commit.yard[network.id]);
      if(mode!=='coop')return;
      if(commit.eclipse){
        onlineRecords.survival(commit.matchId+':'+commit.round,commit.eclipse,commit.state.phase);
        return;
      }
      if(network&&commit.clearedBy?.includes(network.id)){
        window.sectorMetrics?.clear(commit.matchId+':'+commit.round,commit.state.wave);
        const role=onlineStorage.clearWave(commit.state.wave);
        if(role)network.unlockedRole=role;
      }
      onlineRecords.observe({score:commit.state.score,wave:commit.state.wave,time:commit.state.elapsed,battleId:`${commit.matchId}:${commit.round}`,team:commit.names},commit.state.phase);};
    network.onRound=resetPresentation;network.onRestore=resetPresentation;
    network.onControlReset=clearInput;
    network.onJoined=clearInvite;
    network.onConnectionLoss=()=>{clearInput();audio.pause();onlineUI?.toggle(true);frameReset=true;};
    network.onLeave=(reason)=>{if(!network)return;window.sectorMetrics?.stop();if(reason){const notice=document.createElement('p');notice.className='network-exit-notice';notice.setAttribute('role','status');notice.textContent=reason;app.append(notice);setTimeout(()=>notice.remove(),12000);}onlineRecords.flush();void client.flush();clearInvite();ui.settings(false);onlineUI?.destroy();onlineUI=undefined;network?.stop();network=undefined;simulation=solo;simulation.phase='menu';ui.reset();document.body.classList.remove('network-mode');renderer.reset();renderer.resize();clearInput();audio.pause();audio.reset();guide.reset();refreshResumeButton();
      requestAnimationFrame(()=>{
        if(network)return;
        (trigger instanceof HTMLButtonElement && !trigger.hidden ? trigger : onlineButton).focus({preventScroll:true});
        showReward();
      });
    };
    if(intent)onlineUI.requestJoin(intent);
  };
  const showReward=()=>{
    eclipseButton.hidden=!onlineStorage.eclipseUnlocked;
    if(resumeButton.hidden)presentEclipseGift(app,onlineStorage,eclipseButton);
  };
  eclipseButton.onclick=()=>{
    if(!onlineStorage.eclipseUnlocked)return;
    if(onlineStorage.eclipseGiftPending){presentEclipseGift(app,onlineStorage,eclipseButton);return;}
    enterOnline(undefined,'eclipse');
  };
  onlineButton.onclick=()=>enterOnline();
  document.querySelector<HTMLButtonElement>('#code-entry')!.onclick=()=>enterOnline(undefined,'code');
  document.querySelector<HTMLButtonElement>('#quick-entry')!.onclick=()=>enterOnline({mode:'quick'});
  resumeButton.onclick=()=>{
    const last=readLastRoom(backend,guestKey);
    if(last)enterOnline({mode:'resume',matchId:last.matchId});else refreshResumeButton();
  };
  window.addEventListener('storage',refreshResumeButton);
  window.addEventListener('pageshow',refreshResumeButton);
  refreshResumeButton();
  document.dispatchEvent(new Event('sector-settings-ready'));
  window.sectorMetrics?.hangar();
  if(query.has('room'))enterOnline();else if(!client.returned)showReward();
  // Only local development with an explicit query exposes controls for integration QA.
  if (import.meta.env.DEV && qaMode) {
    void import('./qa-multiplayer').then(({mountMultiplayerQA})=>{
      qaInput=mountMultiplayerQA(()=>{
        enterOnline();
        return profile.roleChosen?profile.role:'guardian';
      },()=>network,()=>({fps}));
    });
    void import('./qa').then(({ mountQA }) => mountQA(simulation, renderer, start, () => ({ fps: +fps.toFixed(1), ...renderer.stats(), audio: audio.stats() }), controls,()=>{onlineUI?.toggle(false);return network;}));
  }
} catch (error) {
  console.error(error);
  app.innerHTML = `<section class="error-card"><span class="kicker">${CONFIG.title}</span><h1>Танку нужна 3D-графика</h1><p>Не удалось запустить WebGL 2. Открой игру в современном Safari или Chrome. На компьютере проверь, что аппаратное ускорение включено.</p><button class="primary-button">ПОПРОБОВАТЬ ЕЩЁ РАЗ</button></section>`;
  app.querySelector('button')!.onclick=()=>location.reload();
}
}
