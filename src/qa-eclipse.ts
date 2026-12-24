import './style.css';
import './hangar.css';
import './battle-ui.css';
import './phone-hud.css';
import './qa-eclipse.css';
import { ChoiceDialog } from './choice-dialog';
import type { Input } from './simulation';
import { talentWindow } from './tactics';
import { campaign, mission } from './campaign';
import { ARENAS, launchField } from './arenas';
import { GameAudio } from './audio';
import { clockText, seconds } from './eclipse';
import { EclipseUI } from './eclipse-ui';
import { Controls } from './input';
import { CONFIG } from './config';
import { tankStats } from './modules';
import { NET } from './net/config';
import { ORBIT, orbitAge } from './orbit';
import { GameProfile } from './profile';
import { practiceCampaign, practiceBattle, practiceDistrict, practiceLoadout, practiceStarts, type Rehearsal } from './qa-eclipse-scenario';
import { BattleRecords } from './records';
import { GameRenderer } from './render';
import { bindRoles, paintRole, rolePicker } from './role-picker';
import { powerEffect, ROLES, type Role } from './roles';
import { upgrades,ultimates,milestones,type Side } from './evolutions';
import { jobs } from './skills';
import { GameStorage } from './storage';
import { GameUI } from './ui';
import { guardGameGestures, measureViewport } from './viewport';

type Start=keyof typeof practiceStarts|'day'|'campaign'|'table'|'quiet'|Rehearsal;
let overview=false;
type Battle=ReturnType<typeof practiceBattle|typeof practiceDistrict>;
const app=document.querySelector<HTMLElement>('#app')!;
const renderer=new GameRenderer(document.querySelector<HTMLElement>('#arena')!);
// No room, network identity, persistent profile, career or leaderboard.
const storage=new GameStorage(null),profile=new GameProfile(null);
const audio=new GameAudio(storage),records=new BattleRecords(storage);
let battle:Battle|undefined;
let role:Role='assault',accumulator=0,previous=0;
const dialog=document.createElement('dialog');
dialog.id='practice';
dialog.setAttribute('aria-labelledby','practice-title');
dialog.innerHTML=`
  <small>${CONFIG.title}　 /　 ТРЕНИРОВКА</small>
  <h1 id="practice-title">Отряд и Затмение</h1>
  <p id="practice-info">Один игрок · В «Отряде» и осаде старт без модулей</p>
  <button id="practice-resume" hidden>Продолжить</button>
  ${rolePicker('lobby-role')}
  <details id="practice-build"><summary>Специализация и навыки</summary><div></div></details>
  <div class="practice-field">
    <select id="practice-wave" aria-label="Волна">${campaign.map(({wave,arena})=>'<option value="'+wave+'"'+(wave===6?' selected':'')+'>Волна '+wave+' · '+ARENAS[arena]+'</option>').join('')}</select>
    <button data-start="day">Свободный бой</button>
  </div>
  <label id="practice-disabled" hidden>Вне строя
    <select aria-label="Системы вне строя">${Array.from({length:8},(_,mask)=>'<option value="'+mask+'">'+(['Радар','Генератор','Цех'].filter((_,i)=>mask&(1<<i)).join(' + ')||'Все работают')+'</option>').join('')}</select>
  </label>
  <button data-start="ground" hidden>Цитадель · первая жизнь<small>От осады до боя с Альфой и Бетой</small></button>
  <div id="practice-fort" class="practice-jumps" hidden>
    <button data-start="siege">Осада<small>100–65%</small></button>
    <button data-start="walk">Ходьба<small>65–0%</small></button>
    <button data-start="emergency">Авария<small>30–0%</small></button>
  </div>
  <div id="practice-orbit" class="practice-jumps" hidden>
    <button data-start="orbit">Прибытие с орбиты<small>Сразу к переходу · 14 с</small></button>
    <select aria-label="Состав в сцене прибытия">
      <option value="1">Соло</option><option value="2">2 танка</option>
      <option value="3">3 танка</option><option value="4">4 танка</option>
    </select>
    <button data-start="pair">Альфа и Бета<small>Сразу в бой · соло · полная броня</small></button>
  </div>
  <details id="practice-tactics" hidden>
    <summary>Как вывести из строя системы Цитадели</summary>
    <p><b>Альфа и Бета.</b> Сначала Бета притягивает танки в синем секторе. После отключения поля жди два залпа. Как только загорятся линии прицела, меняй направление и уходи вбок.</p>
    <p><b>Возврат рывка всему отряду.</b> Прострели золотой разъём во время связи или передачи энергии. В «Ножницах» всем нужно уйти из-под удара. На время сбоя урон по обеим машинам удваивается. В «Тисках» первый пролом жёлтой секции тоже возвращает рывок.</p>
    <p><b>Броня.</b> Холодные искры означают, что броня гасит удар. Бей в золотые секции и по открытому приводу. Когда засветится весь обод, стреляй в корпус.</p>
    <p><b>Передышка.</b> На переходах при 65% и 30% у Цитадели каждый уцелевший танк восстанавливает до 25 ед. брони.</p>
    <p><b>✚ Дрон цеха.</b> Пока горит зелёный луч, дрон каждую секунду возвращает Цитадели до 1% здоровья и чинит пушку. Сбей его до пятого импульса. У цеха четыре дрона.</p>
    <p><b>Цилиндр.</b> Бей по нему до удара ноги. Когда Цитадель просядет, корпус получит двойной урон. Сбей дрон до заполнения шкалы, чтобы сломать опору навсегда и сорвать лечение корпуса до 5%.</p>
    <p><b>Жёлтая плита.</b> Встань на неё до замаха и уходи, как только появится круг. Удар сломает ногу и щит. Берегись разрядов на плите.</p>
    <p><b>Фиолетовая катушка.</b> Проедь по ней перед лазером и отойди. Если луч попадёт в заряженную катушку, один блок лазеров сгорит.</p>
  </details>
  <button data-start="table" hidden><span>Осмотр Цитадели</span><small>Новая площадка · без обстрела</small></button>
  <button data-start="quiet" hidden>Пробуждение без охраны<small>Общий план · пульты и диверсия работают</small></button>
  <button data-start="campaign">Отряд · по номеру волны<small>Без модулей · все 67 волн</small></button>
  <button data-start="intro">Затмение со вступлением</button>
  <div class="practice-jumps">
    <button data-start="fight">Сразу в бой<small>00:00</small></button>
    <button data-start="dark">Слепота<small>${clockText(practiceStarts.dark)}</small></button>
    <button data-start="echo">Двойник<small>${clockText(practiceStarts.echo)}</small></button>
    <button data-start="bosses">Боссы<small>${clockText(practiceStarts.bosses)}</small></button>
  </div>
  <footer><span>Рекорды и опыт не сохраняются</span><button id="practice-sound"></button></footer>`;
document.body.append(dialog);
const pickerWave=dialog.querySelector<HTMLSelectElement>('#practice-wave')!;
const disabledSystems=dialog.querySelector<HTMLElement>('#practice-disabled')!;
const preset=new URLSearchParams(location.search).get('wave');
if(preset&&campaign.some(row=>String(row.wave)===preset))pickerWave.value=preset;
const table=dialog.querySelector<HTMLButtonElement>('[data-start=table]')!;
const quiet=dialog.querySelector<HTMLButtonElement>('[data-start=quiet]')!;
const ground=dialog.querySelector<HTMLButtonElement>('[data-start=ground]')!;
const fort=dialog.querySelector<HTMLElement>('#practice-fort')!;
const orbit=dialog.querySelector<HTMLElement>('#practice-orbit')!;
const tactics=dialog.querySelector<HTMLElement>('#practice-tactics')!;
const showDefense=()=>{
  const wave=Number(pickerWave.value);
  disabledSystems.hidden=wave<66;
  quiet.hidden=wave<61||wave>66;
  ground.hidden=fort.hidden=orbit.hidden=tactics.hidden=wave!==67;
  table.hidden=wave<61;
  table.querySelector('span')!.textContent=wave===67?'Осмотр Цитадели':'Подступы к Цитадели';
  table.querySelector('small')!.textContent=wave===67?'Новая площадка · без обстрела':'Бой до 66-й волны · затем осмотр площадки';
};
pickerWave.onchange=showDefense;showDefense();
document.body.classList.add('network-mode','practice-home');
const resume=document.querySelector<HTMLButtonElement>('#practice-resume')!;
const sound=document.querySelector<HTMLButtonElement>('#practice-sound')!;
const picker=document.querySelector<HTMLElement>('#lobby-role')!;
const buildOptions=document.querySelector<HTMLElement>('#practice-build div')!;
function choose(value:Role){
  role=value;paintRole(picker,value,'eclipse');
  buildOptions.replaceChildren();
  for(const w of [10,...milestones] as const){
    const row=document.createElement('label');
    row.textContent='После '+w;
    const select=document.createElement('select'),help=document.createElement('small');
    select.id='practice-'+w;
    for(const i of [0,1] as const)select.add(new Option(w===10?jobs[role][2+i*2]:upgrades[role][w][i][0],String(i)));
    const describe=()=>{help.textContent=w===10?('67 · '+ultimates[role][select.selectedIndex].join(' · ')):upgrades[role][w][select.selectedIndex][1];};
    select.onchange=describe;describe();row.append(select,help);buildOptions.append(row);
  }
  const loadout=practiceLoadout(role),stats=tankStats(loadout);
  picker.querySelector('.role-info strong + span')!.textContent=
    stats.maxHp+' брони · '+Math.round(100*stats.speed/CONFIG.player.speed)+'% скорости · '+({artillery:'Удар по области',guardian:'Усиленная броня',engineer:'Ремонтный дрон',scout:'Двойной рывок',assault:ROLES.assault.passive})[role];
  picker.querySelector('.role-power span')!.textContent=powerEffect(loadout,true);
}
choose(role);bindRoles(picker,id=>{if(id!=='recruit')choose(id);});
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
  const result=sim.expedition?.operation?.siege;
  const age=orbitAge(sim.expedition?.operation);
  const pair=result?.omega?.pair;
  const cleared=!!result?.done&&(!result.full||!!pair?.finished||age>=ORBIT.ready&&(result.omega?.crew??0)>2)&&sim.targetPlayers().length>0;
  const done=sim.phase==='over'||cleared;
  if(!done)sim.pause();
  if(sim.districtField===launchField){
    pickerWave.value=String(sim.wave);
    disabledSystems.querySelector('select')!.value=String(sim.expedition!.operation!.base!.down);
    showDefense();
  }
  choices.hide();pending=undefined;
  controls.clear();audio.pause();
  document.body.dataset.controls='inactive';
  eclipse.update(undefined,-1,false);
  resume.hidden=done;
  const duration=clockText(pair?((pair.finished||sim.expedition!.operation!.tick)-result!.done-ORBIT.ready-1)/NET.tickRate:
    result?.done?result.done/NET.tickRate:run?seconds(run)-Math.max(0,offset):sim.elapsed);
  dialog.querySelector('h1')!.textContent=cleared?pair?'Альфа и Бета уничтожены':result.full?'Цитадель Ω на связи':'Осада пройдена · 65%':done?'Итоги тренировки':'Пауза';
  const score=pair?'Прочность Ω '+Math.ceil(100*result!.omega!.hp/result!.omega!.maxHp)+'% · Броня '+Math.ceil(Math.max(0,battle.driver.tank.hp)):result?'Орудия сбиты '+result.units.filter(u=>!u.hp).length+'/4 · Броня '+Math.ceil(Math.max(0,battle.driver.tank.hp)) :
    run?'Уничтожено '+run.kills+' · Боссов '+run.bosses:'Волна '+sim.wave+' · Уничтожено '+battle.driver.kills;
  dialog.querySelector('p')!.textContent=cleared&&result.full&&!pair?'Конец просмотра · Гамма и Дельта появятся на следующем этапе':duration+(pair?' против Ω · ':' в бою · ')+score;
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
  const {wave,arena}=mission(Number(pickerWave.value));
  const selection=(w:number):Side=>dialog.querySelector<HTMLSelectElement>('#practice-'+w)?.value==='1'?1:0;
  const build={spec:selection(10),mods:{15:selection(15),30:selection(30),50:selection(50)}};
  overview=mode==='quiet';
  const rehearsal=mode==='siege'||mode==='ground'||mode==='walk'||mode==='emergency'||mode==='orbit'||mode==='pair'||mode==='quiet';
  battle=mode==='campaign'||mode==='table'||rehearsal?
    practiceCampaign(role,wave,build,Number(disabledSystems.querySelector('select')!.value),rehearsal?mode:mode==='table',Number(orbit.querySelector('select')!.value))
    :mode==='day'?practiceDistrict(role,arena,wave,build):practiceBattle(role,mode,arena,build);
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
ui.audioControls(()=>audio.preview(),()=>void audio.retry(),()=>audio.pause());
const eclipse=new EclipseUI(app);
const active=()=>!!battle&&!dialog.open&&battle.sim.phase==='playing'&&!battle.sim.opening&&battle.driver.tank.hp>0;
const resize=()=>{
  const size=measureViewport(document.documentElement.clientWidth,innerHeight,visualViewport);
  app.style.setProperty('--app-width',size.width+'px');
  app.style.setProperty('--app-height',size.height+'px');
  renderer.resize();
};
const controls=new Controls(renderer.renderer.domElement,renderer,active,showMenu,resize,()=>audio.pressAction());
let pending:Input['tactic'];
const choices=new ChoiceDialog({chooseTactic(slot){
  if(!battle)return;
  const {sim,driver}=battle,wave=sim.wave;
  if(sim.expedition?.fork&&slot!==2)pending={wave,slot,route:true};
  else if(driver.offer&&talentWindow(wave,sim.breakTime))pending={wave,slot,talent:true};
  else if(slot!==2)pending={wave,slot};
}},app,()=>controls.clear());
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
    const input=controls.read(driver.tank,{sim,dt,settings:storage.touchAim});renderer.setAim(driver.tank,input);
    if(pending){input.tactic=pending;pending=undefined;}
    sim.updateAll(dt,new Map([[driver.id,input]]));
    accumulator-=dt;
  }
  const enabled=active();
  document.body.classList.toggle('table-tour',sim.districtField===launchField);
  document.body.classList.toggle('launch-overview',overview);
  document.body.dataset.controls=enabled?'active':'inactive';
  renderer.aimAllowed=enabled;renderer.aiming=enabled&&controls.aiming;
  driver.tank.netRepairing=(driver.repairingUntil??0)>sim.elapsed;
  driver.tank.netPower=driver.powerTime;driver.tank.netShield=driver.shield+driver.dashTime;
  const events=sim.drainEvents();
  for(const event of events)if(event.target===driver.id)event.target=0;
  sim.inPlayer(driver,()=>{
    renderer.handle(events,sim);
    audio.handle(events,sim,renderer.awareness?.yaw);
    ui.handle(events,sim);
    renderer.render(sim,delta,accumulator/dt,sim.members.size>1?[...sim.members.values()]:[driver],overview);
    audio.update(sim,renderer.awareness,renderer.drive);
    ui.update(sim,delta,renderer);
    const state=sim.state();
    choices.update(state,driver,!!sim.expedition?.operation);
    eclipse.update(state,driver.id,true);
    ui.audioRecovery(audio.needsAction);
    ui.arrange(sim,renderer);
  });
  const op=sim.expedition?.operation;
  const v=op?.siege;
  const end=v?.full?(v.omega&&v.omega.crew>2?v.done+ORBIT.ready:v.omega?.pair?.finished):v?.done;
  if(sim.phase==='over'||op&&end&&op.tick>end+105)showMenu();
});
