import './style.css';
import './hangar.css';
import './battle-ui.css';
import './qa-eclipse.css';
import { ARENAS, isArena } from './arenas';
import { GameAudio } from './audio';
import { clockText, seconds } from './eclipse';
import { EclipseUI } from './eclipse-ui';
import { Controls } from './input';
import { CONFIG } from './config';
import { tankStats } from './modules';
import { NET } from './net/config';
import { GameProfile } from './profile';
import { practiceBattle, practiceDistrict, practiceLoadout, practiceStarts } from './qa-eclipse-scenario';
import { BattleRecords } from './records';
import { GameRenderer } from './render';
import { bindRoles, paintRole, rolePicker } from './role-picker';
import { powerEffect, ROLES, type Role } from './roles';
import { GameStorage } from './storage';
import { GameUI } from './ui';
import { guardGameGestures, measureViewport } from './viewport';

type Start=keyof typeof practiceStarts|'day';
type Battle=ReturnType<typeof practiceBattle|typeof practiceDistrict>;
const app=document.querySelector<HTMLElement>('#app')!;
const renderer=new GameRenderer(document.querySelector('#arena')!);
// No room, network identity, persistent profile, career or leaderboard.
const storage=new GameStorage(null),profile=new GameProfile(null);
const audio=new GameAudio(storage),records=new BattleRecords(storage);
let battle:Battle|undefined;
let role:Role='assault',accumulator=0,previous=0;
const dialog=document.createElement('dialog');
dialog.id='practice';
dialog.setAttribute('aria-labelledby','practice-title');
dialog.innerHTML=`
  <small>ОПЕРАЦИЯ 67　 /　 ТРЕНИРОВКА</small>
  <h1 id="practice-title">Затмение</h1>
  <p id="practice-info">Один игрок · Полная броня и заряд · 11 модулей</p>
  <button id="practice-resume" hidden>Продолжить</button>
  ${rolePicker('lobby-role')}
  <div class="practice-field"><label for="practice-field">Карта</label>
    <select id="practice-field">${ARENAS.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select>
    <button data-start="day" title="Обычный бой на выбранной карте с шестой волны">Волна 6</button>
  </div>
  <button data-start="intro">Затмение со вступлением</button>
  <div class="practice-jumps">
    <button data-start="fight">Сразу в бой<small>00:00</small></button>
    <button data-start="dark">Слепота<small>${clockText(practiceStarts.dark)}</small></button>
    <button data-start="echo">Двойник<small>${clockText(practiceStarts.echo)}</small></button>
    <button data-start="bosses">Боссы<small>${clockText(practiceStarts.bosses)}</small></button>
  </div>
  <footer><span>Рекорды и опыт не сохраняются</span><button id="practice-sound"></button></footer>`;
document.body.append(dialog);
document.body.classList.add('network-mode','practice-home');
const resume=document.querySelector<HTMLButtonElement>('#practice-resume')!;
const sound=document.querySelector<HTMLButtonElement>('#practice-sound')!;
const picker=document.querySelector<HTMLElement>('#lobby-role')!;
function choose(value:Role){
  role=value;paintRole(picker,value);
  const loadout=practiceLoadout(role),stats=tankStats(loadout);
  picker.querySelector('.role-info strong + span')!.textContent=
    stats.maxHp+' брони · '+Math.round(100*stats.speed/CONFIG.player.speed)+'% скорости · '+({guardian:'Усиленная броня',engineer:'Ремонтный дрон',scout:'Двойной рывок',assault:ROLES.assault.passive})[role];
  picker.querySelector('b + span')!.textContent=powerEffect(loadout,true);
}
choose(role);bindRoles(picker,choose);
function toggleSound(){
  storage.muted=storage.narratorMuted=storage.musicMuted=!storage.muted;
  audio.setOptions(storage);ui.sound();
  sound.textContent=storage.muted?'Звук выключен':'Звук включён';
}
sound.textContent='Звук включён';
sound.onclick=toggleSound;

function showMenu(){
  if(!battle||dialog.open)return;
  const {sim,run,offset}=battle;
  const done=sim.phase==='over';
  if(!done)sim.pause();
  controls.clear();audio.pause();
  document.body.dataset.controls='inactive';
  eclipse.update(undefined,-1,false);
  resume.hidden=done;
  const duration=clockText(run?seconds(run)-Math.max(0,offset):sim.elapsed);
  dialog.querySelector('h1')!.textContent=done?'Итоги тренировки':'Пауза';
  const score=run?'Уничтожено '+run.kills+' · Боссов '+run.bosses:'Волна '+sim.wave+' · Уничтожено '+battle.driver.kills;
  dialog.querySelector('p')!.textContent=duration+' в бою · '+score;
  dialog.showModal();
}
function play(){
  dialog.close();controls.clear();accumulator=previous=0;
  document.body.classList.remove('practice-home');
  void audio.unlock();
}
resume.onclick=()=>{battle?.sim.resume();play();};
dialog.oncancel=e=>{e.preventDefault();if(!resume.hidden)resume.click();};
function start(mode:Start){
  const arena=Number(dialog.querySelector<HTMLSelectElement>('#practice-field')!.value);
  const id=isArena(arena)?arena:0;
  battle=mode==='day'?practiceDistrict(role,id):practiceBattle(role,mode,id);
  renderer.reset();ui.reset();audio.reset();
  play();
}
for(const button of dialog.querySelectorAll<HTMLButtonElement>('[data-start]')){
  button.onclick=()=>start(button.dataset.start as Start);
}

const ui=new GameUI(app,storage,{
  pause:showMenu,resume:()=>resume.click(),menu:showMenu,restart:()=>start('intro'),
  settings:showMenu,skip:()=>start('fight'),repeat:()=>start('intro'),
  mute:toggleSound,music:toggleSound,narrator:toggleSound,
},profile,records,records);
const eclipse=new EclipseUI(app);
const active=()=>!!battle&&!dialog.open&&battle.sim.phase==='playing'&&!battle.sim.opening&&battle.driver.tank.hp>0;
const resize=()=>{
  const size=measureViewport(document.documentElement.clientWidth,innerHeight,visualViewport);
  app.style.setProperty('--app-width',size.width+'px');
  app.style.setProperty('--app-height',size.height+'px');
  renderer.resize();
};
const controls=new Controls(renderer.renderer.domElement,renderer,active,showMenu,resize);
guardGameGestures(app,active);
window.addEventListener('resize',resize);
window.visualViewport?.addEventListener('resize',resize);
window.addEventListener('blur',showMenu);
document.addEventListener('visibilitychange',()=>{if(document.hidden)showMenu();});
resize();dialog.showModal();
const dt=1/NET.tickRate;
renderer.renderer.setAnimationLoop(now=>{
  if(!battle||dialog.open)return;
  const {sim,driver}=battle;
  const delta=previous?Math.min(.1,(now-previous)/1000):0;
  previous=now;accumulator+=delta;
  while(accumulator>=dt){
    renderer.captureMotion(sim);
    const input=controls.read(driver.tank);
    sim.updateAll(dt,new Map([[driver.id,input]]));
    accumulator-=dt;
  }
  const enabled=active();
  document.body.dataset.controls=enabled?'active':'inactive';
  renderer.aimAllowed=enabled;renderer.aiming=enabled&&controls.aiming;
  driver.tank.netRepairing=(driver.repairingUntil??0)>sim.elapsed;
  driver.tank.netPower=driver.powerTime;driver.tank.netShield=driver.shield+driver.dashTime;
  const events=sim.drainEvents();
  for(const event of events)if(event.target===driver.id)event.target=0;
  sim.inPlayer(driver,()=>{
    renderer.handle(events,sim);
    audio.handle(events,sim);audio.update(sim);
    ui.handle(events,sim);
    renderer.render(sim,delta,accumulator/dt,[driver]);
    ui.update(sim,delta,renderer);
    eclipse.update(sim.state(),driver.id,true);
    ui.audioRecovery(audio.needsAction,()=>void audio.retry());
    ui.arrange(sim,renderer);
  });
  if(sim.phase==='over')showMenu();
});
