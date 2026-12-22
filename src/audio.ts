import { FIREBOX } from './factory-shape';
import { launchField, millStacks } from './arenas';
import { TABLE } from './launch-table';
import { WALK } from './walker-shape';
import { approachPose } from './launch-sequence';
import { orbitAge, ORBIT } from './orbit';
import { OrbitAudio } from './orbit-audio';
import { PURSUIT } from './omega-shape';
import { DOCK, freight } from './arsenal-shape';
import { RACK } from './ranged-shape';
import { POLE } from './pole-shape';
import { seekersOf, HURRICANE } from './hurricane-shape';
import { ROTOR } from './squall-shape';
import { CONFIG } from './config';
import { excavatorWave } from './boss-size';
import { BORER, borerCues as cue, breakerDeath } from './melee-shape';
import { powered } from './mine-shape';
import { INTRO, MIRRORS, PULSE, seconds, stage } from './eclipse';
import { AudioRecovery } from './audio-recovery';
import { armorHit, hitFeedback } from './feedback';
import { soundPan, type ChaseAwareness } from './chase-awareness';
import { ApproachAudio } from './approach-audio';
import {Flybys,impactMaterial,overRiver} from './battle-contact';
import {onDeck} from './crossing-terrain';
import { engineNote, type DriveFrame } from './drive-motion';
import { BattleMusic } from './music';
import { AnnouncerGate, CALLOUTS, type Callout } from './announcer';
import type { GameEvent, Simulation } from './simulation';
import { isHeavyShell } from './weapons';
import { chargeFromPeak } from './fortress-front';
import { buildWeaponReports, type WeaponReport } from './weapon-audio';
export interface AudioOptions { muted: boolean; musicMuted: boolean; narratorMuted: boolean; }
type Bus = 'sfx' | 'music' | 'voice';
type PlaybackSession = {type:string};
export class GameAudio {
  private ctx?: AudioContext; private buses?: Record<Bus, GainNode>; private noise?: AudioBuffer;
  private reports?:Record<WeaponReport,AudioBuffer>;
  private cleanup=new Map<AudioScheduledSourceNode,()=>void>();
  private sources = new Set<AudioScheduledSourceNode>(); private voice?: AudioBufferSourceNode;
  private clips = new Map<Callout, AudioBuffer>(); private gate = new AnnouncerGate();
  private santaLaugh?:AudioBuffer;
  private roleFanfare?:AudioBuffer;
  private paused=false;
  private radio:AudioBuffer[]=[];
  private radioLoading=false;
  private nightTime?:number;
  private victory=false;
  private nextHunter=0;
  private siren?:GainNode;
  private sirenCycle=-1;
  private nextWallHum=0;
  private ventStroke=-1;
  private launchCue='';
  private nextBeat=0;
  private nextImpact=0;
  private nextSiegeHit=0;
  private nextBrass=0;
  private nextRicochet=0;
  private music?: BattleMusic;
  private arrival?:OrbitAudio;
  private duckUntil = 0; private lastMoved = 0;
  private reactorQuiet=false;
  private flybys=new Flybys();
  private previousHeading?:number;
  private nextServo=0;
  private plank=0;
  private lastDriveTime=0;
  private engine?: OscillatorNode; private engineGain?: GainNode;
  private engineWave?:PeriodicWave;
  private approach?:ApproachAudio;
  options: AudioOptions;
  constructor(options: AudioOptions) { this.options = { muted: options.muted, musicMuted: options.musicMuted, narratorMuted: options.narratorMuted }; }
  private generation=0;
  private recovery=new AudioRecovery(replace=>this.ensureContext(replace));
  private playback?:PlaybackSession;
  private previewTimer?:ReturnType<typeof setTimeout>;
  private get enabled(){return !(this.options.muted&&this.options.musicMuted&&this.options.narratorMuted);}
  // An interruption can happen long after resume() succeeded, without a page hide.
  get needsAction(){
    return this.enabled&&!this.recovery.pending&&(this.ctx?this.ctx.state!=='running':this.recovery.needsAction);
  }
  private playbackMode(active:boolean){
    // Optional on mobile browsers. Leave an existing explicit session alone.
    try{
      if(active){
        const session=(navigator as Navigator & {audioSession?:PlaybackSession}).audioSession;
        if(session?.type==='auto'){session.type='playback';this.playback=session;}
      }else if(this.playback){
        if(this.playback.type==='playback')this.playback.type='auto';
        this.playback=undefined;
      }
    }catch{/* Web Audio also works without Audio Session support. */}
  }
  unlock(replace=false){
    clearTimeout(this.previewTimer);
    if(!this.enabled)return Promise.resolve(false);
    this.paused=false;
    this.playbackMode(true);
    return this.recovery.run(replace);
  }
  retry(){return this.unlock(true);}
  async preview(){
    if(!await this.unlock(this.recovery.needsAction)||!this.ctx){
      this.playbackMode(false);
      return false;
    }
    clearTimeout(this.previewTimer);
    this.stopSources();
    for(const [hz,delay] of [[523,0],[784,.14]]){
      const tone=this.ctx.createOscillator();
      tone.frequency.value=hz;
      this.play(tone,.19,'test',.09,delay);
    }
    this.previewTimer=setTimeout(()=>this.pause(),550);
    return true;
  }
  private ensureContext(replace=false){
    if(!this.ctx||this.ctx.state==='closed'||replace){
      const old=this.ctx;this.reset();for(const bus of Object.values(this.buses??{}))bus.disconnect();
      if(old&&old.state!=='closed')void old.close().catch(()=>{});
      const generation=++this.generation,ctx=this.ctx=new AudioContext();
      this.engineWave=undefined;
      this.buses={sfx:ctx.createGain(),music:ctx.createGain(),voice:ctx.createGain()};
      for(const bus of Object.values(this.buses))bus.connect(ctx.destination);
      this.music = new BattleMusic(ctx, this.buses.music);
      this.noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const data=this.noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      this.reports=buildWeaponReports(ctx);
      // Preload once. A late download must never start a fanfare after its reveal.
      if(!this.roleFanfare)void fetch('./audio/role-unlock.mp3')
        .then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer();})
        .then(b=>ctx.decodeAudioData(b))
        .then(buffer=>{if(generation===this.generation)this.roleFanfare=buffer;}).catch(()=>{});
      for(const key of Object.keys(CALLOUTS) as Callout[])if(!this.clips.has(key))void fetch(`./audio/${key}.wav`).then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer();}).then(b=>ctx.decodeAudioData(b)).then(b=>{if(generation===this.generation)this.clips.set(key,b);}).catch(()=>{});
      // Edited from canucklovingbrit's CC0 recording: https://freesound.org/people/canucklovingbrit/sounds/110642/
      if(!this.santaLaugh)void fetch('./audio/santa-laugh.wav').then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer();})
        .then(b=>ctx.decodeAudioData(b)).then(b=>{if(generation===this.generation)this.santaLaugh=b;}).catch(()=>{});
    }
    this.setOptions(this.options);return this.ctx;
  }
  setOptions(options: AudioOptions) {
    this.options = { muted: options.muted, musicMuted: options.musicMuted, narratorMuted: options.narratorMuted };
    if(!this.enabled){this.pause();return;}
    if (!this.ctx || !this.buses) return;
    this.buses.sfx.gain.setTargetAtTime(options.muted ? 0 : 0.24, this.ctx.currentTime, 0.02);
    if (options.musicMuted) this.music?.pause();
    if (options.muted){this.arrival?.pause();this.approach?.stop();}
    this.buses.voice.gain.setTargetAtTime(options.narratorMuted ? 0 : 0.7, this.ctx.currentTime, 0.02);
    if (options.narratorMuted) this.stopVoice();
  }
  private stopVoice() { if (this.voice) { try { this.voice.stop(); } catch {} this.voice.disconnect();this.voice = undefined; } }
  private stopSources() {
    this.approach?.stop();
    this.siren=undefined;this.sirenCycle=-1;
    this.arrival?.pause();
    this.reactorQuiet=false;
    this.nextBrass=this.nextRicochet=0;this.ventStroke=-1;
    for (const [s,dispose] of this.cleanup) { try { s.stop(); } catch {} dispose(); } this.sources.clear(); this.stopVoice();
    if (this.engine) { try { this.engine.stop(); } catch {} this.engine.disconnect(); } this.engine = undefined; this.engineGain?.disconnect(); this.engineGain = undefined;
  }
  reset(){this.stopSources();
    this.approach=undefined;
    this.arrival=undefined;
    this.launchCue='';
    this.nightTime=undefined;this.nextBeat=0;this.nextImpact=0;this.nextSiegeHit=0;this.victory=false;
    this.music?.reset(); this.gate.reset(); this.duckUntil = this.lastMoved = 0;
  }
  pause() {
    // WebKit can still report "running" until suspend() resolves.
    this.paused=true;
    clearTimeout(this.previewTimer);
    this.recovery.stop();this.music?.pause();this.stopSources();
    if(this.ctx&&this.ctx.state!=='closed')void this.ctx.suspend().catch(() => {});
    this.playbackMode(false);
  }
  resume() { return this.unlock(); }
  private play(source: OscillatorNode | AudioBufferSourceNode, duration: number, bus: 'sfx' | 'voice' | 'test', volume: number, delay = 0, pan = 0, release = duration, priority=false, attack=.008) {
    // Keep the last voice available for a hit on the local tank.
    if (!this.ctx || !this.buses || this.sources.size >= (priority?48:47)) return;
    const ctx = this.ctx, start = ctx.currentTime + delay, gain = ctx.createGain(), panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    const level=Math.max(.002,volume*(this.reactorQuiet&&bus==='sfx' ? .22 : 1));
    gain.gain.setValueAtTime(.001,start);
    gain.gain.exponentialRampToValueAtTime(level,start+attack);
    if(release<duration)gain.gain.setValueAtTime(level,start+duration-release);
    gain.gain.exponentialRampToValueAtTime(.001,start+duration);
    source.connect(gain); gain.connect(panner); panner.connect(bus==='test'?ctx.destination:this.buses[bus]); source.start(start); source.stop(start + duration + 0.025); this.sources.add(source);
    const dispose=()=>{source.disconnect();gain.disconnect();panner.disconnect();this.sources.delete(source);this.cleanup.delete(source);};this.cleanup.set(source,dispose);source.onended=dispose;
    return gain;
  }
  private tone(f: number, duration: number, type: OscillatorType = 'sine', volume = 0.3, end = f, delay = 0, pan = 0) {
    if (!this.ctx || this.options.muted) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, this.ctx.currentTime + delay); o.frequency.exponentialRampToValueAtTime(Math.max(20, end), this.ctx.currentTime + delay + duration); this.play(o, duration, 'sfx', volume, delay, pan);
  }
  private reactorRise(from:number,to:number,duration:number,level:number,pan:number){
    if(!this.ctx||this.options.muted)return;
    const o=this.ctx.createOscillator(),now=this.ctx.currentTime;
    o.type='triangle';
    o.frequency.setValueAtTime(from,now);
    o.frequency.exponentialRampToValueAtTime(to,now+duration);
    this.play(o,duration,'sfx',level,0,pan,.06,false,duration-.12);
  }
  roleUnlocked(elapsed:number){
    const buffer=this.roleFanfare;
    if(this.paused||this.options.muted||this.ctx?.state!=='running'||!buffer)return;
    const source=this.ctx.createBufferSource();
    source.buffer=buffer;
    // Let the intermission theme return under the hall decay.
    this.duckUntil=Math.max(this.duckUntil,elapsed+buffer.duration*.8);
    this.play(source,buffer.duration,'sfx',.86,0,0,.04);
  }
  pressAction() {
    if (this.ctx?.state === 'running') this.tone(620, .045, 'triangle', .16, 125);
  }
  private burst(volume: number, duration: number, pan = 0, delay = 0) {
    if (!this.ctx || !this.noise || this.options.muted) return;
    const b = this.ctx.createBufferSource(); b.buffer = this.noise; b.playbackRate.value = 0.5 + Math.random() * 0.4; this.play(b, duration, 'sfx', volume, delay, pan);
  }
  private weaponReport(report:WeaponReport,volume:number,pan:number,pitch=1,delay=0,attack=.008) {
    if(!this.ctx||!this.reports||this.options.muted)return;
    const source=this.ctx.createBufferSource(), buffer=this.reports[report];
    source.buffer=buffer;
    source.playbackRate.value=pitch*(.95+Math.random()*.1);
    this.play(source,buffer.duration/source.playbackRate.value,'sfx',volume,delay,pan,.009,report==='armor'||report==='plate',attack);
  }
  private rotarySound(e:GameEvent,volume:number,pan:number,delay:number,variant:number){
    if(!this.ctx||this.options.muted)return;
    const at=this.ctx.currentTime+delay;
    const sound=(name:WeaponReport,level:number,position:number,pitch=1,wait=delay)=>
      this.weaponReport(name,level,position,pitch,wait,.0005);
    if(e.type==='shot'){
      const side=e.muzzles?.[0]?.barrel===0?-1:1;
      sound(side<0?'rotorLeft':'rotorRight',1.16*volume,pan*.78+side*.22,variant===1?1.15:variant===3 ? 0.84 : 1);
      // A cascade of brass shares one voice. Keep the delay in sync with
      // the first bounce, leaving room for local damage and other tanks.
      if(at>=this.nextBrass&&this.sources.size<34){
        this.nextBrass=at+.09+Math.random()*.043;
        sound('brass',.84*Math.sqrt(volume),pan*.69+side*.31,.89+Math.random()*.22,delay+ROTOR.caseDrop);
      }
    }else if(armorHit(e)){
      if(at>=this.nextImpact){
        this.nextImpact=at+.043;
        sound('plate',.92+hitFeedback(e).volume*.45,0);
      }
    }else if(at>=this.nextRicochet){
      this.nextRicochet=at+.032;
      const shield=e.type==='shield';
      const surface=shield?'deflect':e.surface==='crate'?'timber':e.target!==undefined?'plate':'steel';
      sound(surface,(shield ? 0.62 : 0.89)*volume,pan,.88+Math.random()*.24);
    }
  }
  handle(events: GameEvent[], sim: Simulation, yaw?:number) {
    if(this.ctx?.state!=='running'||sim.opening)return;
    const night=sim.expedition?.eclipse;
    const age=orbitAge(sim.expedition?.operation);
    if(age>=0&&age<ORBIT.ready){
      if(events.some(e=>e.weapon==='siege-orbit-fall'))this.stopSources();
      // A single hydraulic latch confirms the local pickup. In particular,
      // don't stack the usual rising chime for several simultaneous rescues.
      if(events.some(e=>e.type==='pickup'&&(e.target===sim.localId||e.target===0)))
        this.weaponReport('steel',.31,0,.65);
      if(events.some(e=>e.type==='dash'&&e.actorId===sim.localId))this.burst(.08,.21,0);
      return;
    }
    const salvos=new Set<string>();
    let firstRound:number|undefined;
    let alliedWaves=0;
    for (const e of events) {
      if(armorHit(e)&&(e.armorSide==='front'||e.armorSide==='rear')){
        if(this.ctx.currentTime>=this.nextImpact){
          this.nextImpact=this.ctx.currentTime+.075;
          const level=hitFeedback(e,sim.player.hp,sim.player.maxHp).volume;
          if(e.armorSide==='front'){
            this.weaponReport('deflect',.48+level*.42,0,1.18);
            this.tone(1860,.16,'sine',.085,1410);
          }else{
            this.weaponReport('armor',.84+level,0,.79);
            this.tone(142,.31,'triangle',.52,37);
            this.burst(.18,.14);
          }
        }
        continue;
      }
      if(e.type==='scenery'&&e.weapon==='heat'&&e.actorId===sim.localId){
        const pitch=260+110*(e.amount??1);
        this.tone(pitch,.12,'triangle',.082,pitch*1.35);continue;
      }
      if(e.type==='scenery'&&e.weapon==='overdrive'){
        const gain=e.actorId===sim.localId ? 0.16 : 0.062;
        this.tone(92,.34,'triangle',gain,320);this.tone(195,.53,'sine',gain,46,.15);
        continue;
      }
      if(e.type==='scenery'&&e.weapon==='assault'&&e.actorId===sim.localId){
        this.burst(.17,.13);this.tone(83,.24,'triangle',.17,265);continue;
      }
      if(e.type==='scenery'&&e.weapon==='rod'&&e.actorId===sim.localId){
        const pitch=380+110*(e.amount??1);
        this.tone(pitch,.16,'sine',.09,pitch*1.5);continue;
      }
      if(e.type==='scenery'&&e.weapon==='shift'&&e.actorId===sim.localId){
        this.tone(155,.41,'triangle',.08,510);continue;
      }
      if(e.type==='scenery'&&e.weapon==='discharge'&&e.actorId!==undefined){
        const gain=e.actorId===sim.localId ? 0.19 : 0.08;
        if(e.powered){
          this.burst(gain*1.4,.45);
          this.tone(102,.86,'sine',gain*1.9,26,.04);
          this.weaponReport('heavy',gain*1.6,0,.63,.11);
        }
        this.burst(.13,gain);this.tone(740,.18,'triangle',gain,82);
        this.tone(115,.64,'sine',gain,32,.075);continue;
      }
      if(e.type==='scenery'&&e.weapon==='lightning'){
        this.tone(340,.18,'triangle',.16,50);this.tone(135,.36,'sine',.18,35,.12);continue;
      }
      if(e.type==='scenery'&&e.weapon==='dispatch'){
        const gain=e.actorId===sim.localId||e.target===sim.localId ? 0.1 : 0.04;
        this.tone(260,.18,'triangle',gain,620);this.tone(620,.15,'sine',gain,910,.12);
        continue;
      }
      if(e.type==='scenery'&&e.weapon==='swap'){
        const gain=e.actorId===sim.localId ? 0.12 : 0.045;
        this.tone(960,.13,'sine',gain,180);this.tone(270,.21,'triangle',gain,1120,.075);
        continue;
      }
      if(e.type==='scenery'&&e.weapon==='core'){
        this.tone(180,.26,'triangle',.15,52);continue;
      }
      if(e.type==='scenery'&&e.weapon==='drone'){
        if(e.actorId===sim.localId){
          const block=sim.player.kit?.flight?.beams.find(b=>b.kind==='catch');
          if(block)this.tone(1490,.085,'triangle',.14,290,0,soundPan(block.x-sim.player.x,block.z-sim.player.z,yaw,4));
          else this.tone(440,.09,'triangle',.045,680);
        }
        continue;
      }
      if(e.type==='achievement'&&e.weapon==='duty'){
        if(e.actorId===sim.localId)this.tone(720,.09,'sine',.07,940);
        continue;
      }
      if(e.type==='achievement'&&e.weapon==='pair'){
        if((e.actorId===sim.localId||e.target===sim.localId)&&!salvos.has('pair')){
          const note=360+Math.max(0,Math.min(9,e.amount??0))*36;
          this.tone(note,.18,'sine',.11,note*1.5,.24);salvos.add('pair');
        }
        continue;
      }
      if(e.type==='achievement'&&e.weapon==='combo'){
        const k=sim.player.kit;
        // A single rising chord for the highest step confirmed in this snapshot.
        if(k?.link&&k.link.caster===e.actorId&&k.combo===e.amount&&!salvos.has('combo')){
          salvos.add('combo');
          const top=k.combo===4?1318:k.combo===3?1175:988;
          this.tone(494,.12,'sine',.17,659);
          this.tone(740,.14,'triangle',.13,740,.07);
          this.tone(top,.26,'sine',.18,top,.14);
        }
        continue;
      }
      if(night&&e.type==='over')continue;
      if(night&&e.type==='explode'&&e.target!==undefined&&e.target>1){
        this.tone(294,.45,'triangle',.11,42);
        this.tone(382,.62,'sine',.09,33,.05);
      }
      if(sim.race && e.actorId!==sim.localId && e.type==='ready')continue;
      const pan=soundPan(e.x-sim.player.x,e.z-sim.player.z,yaw,16);
      const volume = 1 / (1 + Math.hypot(e.x - sim.player.x, e.z - sim.player.z) * 0.07);
      if(e.type==='shot'&&e.weapon==='omega-plasma'){
        this.weaponReport('armor',.73*volume,pan,.86);
        this.tone(233,.19,'triangle',.32*volume,49,0,pan);
        continue;
      }
      if(e.type==='scenery'&&e.owner==='citadel'&&e.weapon?.startsWith('omega-')){
        const cue=e.weapon.slice(6),gain=.51+.49*volume;
        if(cue==='fall'||cue==='impact'||cue==='blast'){
          this.weaponReport('armor',gain,pan,.53);
          this.burst(.65*gain,.48,pan);
          this.tone(102,.77,'triangle',gain*.68,29,0,pan);
        }else if(cue==='stun'||cue==='shatter'){
          this.weaponReport('plate',gain,pan,.72);
          this.reactorRise(296,32,.71,gain*.53,pan);
        }else if(cue==='charge'){
          this.weaponReport('steel',.43*gain,pan,.72);
          this.reactorRise(61,235,PURSUIT.lock/60,.46*gain,pan);
        }else if(cue==='beam'||cue==='rush'||cue==='pull'){
          this.burst(.41*gain,cue==='beam'?1.4:.53,pan);
          this.reactorRise(179,46,.72,.46*gain,pan);
        }else{
          const length=cue==='transfer'?2.08:cue==='slam'?1.06:cue==='scissors'?1.4:cue==='link'?1.45:.7;
          this.weaponReport('steel',.59*gain,pan,.58);
          this.reactorRise(36,cue==='transfer'?279:cue==='link'?194:91,length,.45*gain,pan);
        }
        continue;
      }
      if(e.siegeHit&&sim.expedition?.operation?.siege){
        // Limit the entire crew's impacts separately from hits on the driver.
        if(this.ctx.currentTime<this.nextSiegeHit)continue;
        const breach=e.siegeHit==='breach';
        this.nextSiegeHit=this.ctx.currentTime+(breach ? 0.085 : 0.065);
        if(breach){
          this.weaponReport('plate',.83*volume,pan,.71+Math.random()*.11);
          this.tone(152,.23,'triangle',.48*volume,36,.012,pan);
          this.burst(.22*volume,.12,pan,.035);
        }else{
          this.weaponReport('deflect',.45*volume,pan,1.23+Math.random()*.22);
          this.tone(1750,.115,'sine',.065*volume,820,.012,pan);
        }
        continue;
      }
      if(e.type==='scenery'&&e.owner==='citadel'){
        const w=e.weapon;
        if(w?.startsWith('siege-')){
          const gain=.47+.53*volume;
          if(w.startsWith('siege-orbit-'))continue;
          if(w==='siege-short'||w==='siege-reflect'||w==='siege-arc'||w==='siege-sever'){
            this.tone(984,.34,'sawtooth',.17*gain,48,0,pan);
            for(let j=0;j<5;j++)this.burst(.31*gain,.057,pan,j*.053);
            if(w!=='siege-arc')this.weaponReport('plate',.76*gain,pan,.64);
          }else if(w==='siege-prime'||w==='siege-repaired'){
            for(const [i,hz] of [428,642,856].entries())this.tone(hz,.22,'sine',.22*gain,hz,.082*i,pan);
          }else if(w==='siege-rise'||w==='siege-stride'){
            this.tone(39,1.3,'sawtooth',.16*gain,128,0,pan);
            this.burst(.17*gain,.72,pan,.14);
          }else if(w==='siege-stamp'||w==='siege-collapse'||w==='siege-shed'||w==='siege-clamp'){
            const small=w==='siege-clamp';
            this.weaponReport('plate',.73*gain,pan,small?1.07:.51);
            this.tone(small?154:93,small ? 0.24 : 0.87,'triangle',.82*gain,28,.04,pan);
            this.burst(.58*gain,small ? 0.19 : 0.62,pan,.05);
          }else if(w==='siege-beam'||w==='siege-flash'){
            const sweep=w==='siege-beam';
            this.tone(sweep?216:877,sweep?1.29:.23,'sawtooth',.11*gain,sweep?687:229,0,pan);
            this.burst(.23*gain,sweep?1.18:.18,pan);
          }else if(w==='siege-low'||w==='siege-high'||w==='siege-overheat'){
            this.tone(156,.99,'triangle',.34*gain,w==='siege-low'?467:864,0,pan);
          }else if(w==='siege-out'||w==='siege-back'){
            this.reactorRise(w==='siege-out'?52:690,w==='siege-out'?364:127,WALK.pulse/60,.66*gain,pan);
            this.tone(68,.88,'sine',.42*gain,104,0,pan);
          }else if(w==='siege-pulse'){
            this.reactorQuiet=false;
            this.weaponReport('armor',.78*gain,0,.57);
            this.tone(156,1.3,'triangle',1.08*gain,28,0,0);
            this.burst(.53*gain,.86,0);
            for(const side of [-1,1])this.burst(.25*gain,.56,side*.74,.17);
          }else if(w==='siege-inward'){
            this.reactorRise(78,563,WALK.sweep/60,.74*gain,0);
            for(const side of [-1,1])this.reactorRise(182,814+side*14,WALK.sweep/60,.22*gain,side*.8);
            for(let j=0;j<7;j++)this.burst((.12+j*.037)*gain,.13,(j%2?-1:1)*(.84-.11*j),.35+j*.18);
          }else if(w==='siege-absorb'){
            this.tone(471,.48,'triangle',.63*gain,44,0,pan);
            this.weaponReport('plate',.66*gain,pan,.68);
          }else if(w==='siege-roll'){
            this.tone(48,.72,'sawtooth',.12*gain,97,0,pan);
            for(let i=0;i<5;i++)this.burst(.074*gain,.09,pan,.12*i);
          }else if(w==='siege-fan'){
            this.burst(.75*gain,.36,0);
            this.tone(165,.36,'triangle',.79*gain,29);
            for(const side of [-1,1])this.weaponReport('armor',.5*gain,side*.75,.57,.049);
          }else if(w==='siege-fire'){
            this.burst(.59*gain,.34,pan);
            this.tone(168,.41,'triangle',.67*gain,33,.01,pan);
            this.weaponReport('armor',.63*gain,pan,.56,.08);
          }else if(w==='siege-rattle'){
            this.burst(.27*gain,.079,pan);
            this.tone(134,.08,'square',.13*gain,52,0,pan);
          }else if(w==='siege-break'||w==='siege-shatter'||w==='siege-jam'){
            this.burst(.4,.41,pan);
            this.weaponReport('plate',.7,pan,w==='siege-shatter'?1.4:.63);
            this.tone(w==='siege-break'?133:538,.72,'triangle',.48,37,.07,pan);
          }else if(w==='siege-sweep'||w==='siege-hangar'){
            this.tone(53,1.6,'sawtooth',.11,124);
            this.burst(.16,.76,pan,.04);
          }else if(w==='siege-weld'||w==='siege-charge'){
            this.tone(278,.48,'triangle',.22,760,0,pan);
          }else if(w==='siege-stop'){
            for(const [i,hz] of [220,330,440].entries())this.tone(hz,.88,'triangle',.41,hz,.18*i);
          }else{
            for(let i=0;i<2;i++)this.tone(w==='siege-rockets'?840:372,.18,'sine',.23,558,.18*i,pan);
          }
          continue;
        }
        if(w==='system-hit'||w==='lock-base')this.tone(266,.12,'square',.11*volume,98,0,pan);
        else if(w==='unlock'||w==='core-open'||w==='secured'){
          for(let i=0;i<3;i++)this.tone(310*1.5**i,.23,'triangle',.29*volume,420*1.5**i,i*.085,pan);
          if(w==='unlock'&&sim.wave===63){
            this.burst(.21,.93,pan,.08);
            this.weaponReport('plate',.52,pan,.65,.59);
          }
        }else if(w==='offline'){
          // Make the confirmation audible across the entire sabotage route.
          const side=Math.max(-.7,Math.min(.7,pan));
          this.burst(.32,.38,side);
          if(e.x<0){
            this.tone(1250,.56,'triangle',.38,72,0,side);
            this.weaponReport('plate',.64,side,.73,.61);
          }else if(e.x===0){
            for(let i=0;i<5;i++)this.tone(1860-i*220,.21,'sine',.26,830-i*155,i*.064,side);
            this.tone(167,.79,'sawtooth',.12,31,.09,side);
          }else{
            for(let i=0;i<3;i++)this.weaponReport('armor',.74,side,.88-i*.18,i*.16);
            this.tone(107,.48,'square',.095,37,0,side);
          }
        }else if(w==='core-fire'||w==='hangar'){
          this.burst(.48*volume,.35,pan);
          this.tone(191,.46,'sawtooth',.22*volume,42,0,pan);
        }else if(w==='radar'||w==='release'||w==='target-lock'){
          for(let i=0;i<(w==='target-lock'?1:3);i++)this.tone(870,.14,'triangle',.34*volume,576,i*.17,pan);
        }else{
          this.tone(w==='ring'?112:68,1.55,'sawtooth',.1*volume,w==='turn'?404:239,0,pan);
        }
        continue;
      }
      if(e.type==='scenery'&&e.owner==='factory'){
        if(e.weapon==='derail'||e.weapon==='meltdown'||e.weapon==='heavy-order'){
          this.tone(74,1.8,'sawtooth',volume*.23,50,0,pan);
          this.tone(111,1.77,'triangle',volume*.43,75,.05,pan);
          for(let i=0;i<6;i++)this.weaponReport('steel',volume*.54,pan,.51+i*.06,.33+i*.28);
        }else if(e.weapon==='rail-bell'){
          for(const delay of [0,.13,.26])this.tone(1230,.25,'triangle',volume*.24,1000,delay,pan);
        }else if(e.weapon==='mount'){
          this.tone(94,.91,'sawtooth',volume*.14,420,0,pan);
          this.burst(.23*volume,.27,pan);
          this.weaponReport('steel',.86*volume,pan,.71,1.03);
          this.weaponReport('plate',volume,pan,.55,1.27);
        }else if(e.weapon==='pull'||e.weapon==='recycle'){
          this.tone(58,.92,'sawtooth',volume*.11,277,0,pan);
          this.weaponReport('plate',volume*.7,pan,.74,.44);
        }else if(e.weapon==='fuse'){
          this.tone(854,.13,'square',.052*volume,1110,0,pan);
          this.tone(1110,.14,'triangle',.19*volume,1400,.14,pan);
        }else if(e.weapon==='detonation'){
          this.weaponReport('rupture',.85*volume,pan,1.17);
          this.burst(.38*volume,.29,pan);
        }else if(e.weapon==='torch'||e.weapon==='arc'||e.weapon==='patch'){
          this.burst(.18*volume,.18,pan);
          this.tone(540,.27,'sawtooth',.065*volume,e.weapon==='patch'?1050:170,0,pan);
        }else if(e.weapon==='rivet-ready'){
          this.tone(185,.4,'triangle',volume*.19,526,0,pan);
          this.weaponReport('steel',.44*volume,pan,1.26,.27);
        }else if(e.weapon==='piston'||e.weapon==='bumper'||e.weapon==='ratchet'){
          this.weaponReport('steel',.64*volume,pan,e.weapon==='bumper' ? 0.66 : 1.24);
          if(e.weapon==='piston')this.burst(.16*volume,.24,pan);
        }else if(e.weapon==='entry'){
          this.tone(73,1.35,'triangle',.35*volume,96,0,pan);
          for(let i=0;i<7;i++)this.weaponReport('steel',.43*volume,pan,.56+i*.022,i*.16);
        }else if(e.weapon==='dock'){
          this.tone(87,1.4,'sawtooth',.19*volume,76,0,pan);
          this.tone(130,1.6,'triangle',.38*volume,114,.06,pan);
          this.weaponReport('plate',volume,pan,.52,.46);
        }else if(e.weapon==='throw'||e.weapon==='swing'){
          const duration=e.weapon==='swing'?1.36:1.96;
          this.tone(78,duration,'sawtooth',.13*volume,374,0,pan);
          for(let i=0;i<6;i++)this.weaponReport('steel',.38*volume,pan,.66+.08*i,i*.12);
        }else if(e.weapon==='press'||e.weapon==='ram'||e.weapon==='magnet'){
          this.tone(e.weapon==='magnet'?245:58,1,'sawtooth',.12*volume,e.weapon==='ram'?172:566,0,pan);
          this.weaponReport('plate',.58*volume,pan,.68);
        }else if(e.weapon==='forge'){
          for(let i=0;i<3;i++)this.tone(355,.24,'square',.065*volume,460,.35*i,pan);
        }else if(e.weapon==='cable'||e.weapon==='shear'||e.weapon==='scrap'){
          this.weaponReport('steel',volume,pan,e.weapon==='cable'?1.35:.74);
          this.tone(710,.36,'triangle',.28*volume,71,0,pan);
          this.burst(.22*volume,.21,pan);
        }else if(e.weapon==='slam'||e.weapon==='cookoff'){
          this.weaponReport(e.weapon==='slam'?'plate':'rupture',volume,pan,.65);
          this.tone(107,.48,'sine',.51*volume,32,0,pan);
          this.burst(.34*volume,.44,pan);
        }else if(e.weapon==='beam-cut'){
          this.tone(640,.54,'sawtooth',.11*volume,130,0,pan);
          this.tone(860,.86,'triangle',.23*volume,94,.61,pan);
        }else if(e.weapon==='beam-down'){
          this.burst(.38*volume,.42,pan);
          this.tone(138,.52,'triangle',.48*volume,39,0,pan);
        }else if(e.weapon==='reverse'||e.weapon==='overheat'||e.weapon==='jam'){
          this.tone(175,.2,'square',.084*volume,372,0,pan);
          this.tone(372,.32,'triangle',.23*volume,e.weapon==='reverse'?680:110,.18,pan);
        }else if(e.weapon==='conveyor'||e.weapon==='hoist'){
          this.tone(84,.58,'sawtooth',.14*volume,163,0,pan);
          if(e.weapon==='hoist')this.tone(415,.31,'triangle',.33*volume,310,.33,pan);
        }else if(e.weapon==='weld'){
          for(let i=0;i<3;i++)this.tone(900,.082,'square',.045*volume,350,.13*i,pan);
        }else if(e.weapon==='dent'||e.weapon==='snap'){
          this.burst(.23*volume,.16,pan);
          this.tone(810,.21,'triangle',.27*volume,e.weapon==='snap'?65:465,0,pan);
        }else if(e.weapon==='motor')this.tone(53,.46,'sawtooth',.18*volume,198,0,pan);
        else if(e.weapon==='vent-ready'){
          this.tone(144,.86,'triangle',.23*volume,812,0,pan);
          if(sim.expedition?.operation?.boiler)for(const delay of [0,.48]){
            this.tone(340,.24,'triangle',.16*volume,469,delay,pan);
            this.tone(85,.16,'sine',.24*volume,52,delay,pan);
          }
        }
        else if(e.weapon==='vent-open')this.burst(.32*volume,.4,pan);
        continue;
      }
      if(e.type==='scenery'&&(e.owner==='squall'||e.owner==='barrier'||e.owner==='hail')){
        if(e.owner==='hail'&&(sim.expedition?.operation?.thunder||sim.expedition?.operation?.hurricane||sim.expedition?.operation?.pole)){
          const gain=.26+.57*volume;
          switch(e.weapon){
            case 'entry':
              this.tone(39,1.39,'sawtooth',.18*gain,86,0,pan);
              for(let i=0;i<6;i++)this.weaponReport('steel',.48*gain,pan,.47,.16*i);
              this.weaponReport('plate',gain,pan,.64,1.18);
              break;
            case 'flares':
              for(let i=0;i<4;i++)this.weaponReport('steel',gain*.42,pan,.87+i*.11,.055*i);
              this.burst(.28*gain,.52,pan);break;
            case 'flare-burst':
              this.burst(.46*gain,.72,pan);
              this.tone(1420,.94,'sine',.065*gain,906,0,pan);break;
            case 'orbit-fire':
              this.tone(1340,.79,'triangle',.24*gain,91,0,pan);this.burst(.43*gain,.74,pan);break;
            case 'orbit-hit':
              this.weaponReport('rupture',gain,pan,.64);this.tone(97,.91,'sine',.49*gain,27,0,pan);break;
            case 'orbital':case 'trace':case 'curtain':case 'divide':case 'fall':
              for(let j=0;j<4;j++)this.tone((e.weapon==='trace'?550:335)+j*76,.17,'triangle',.3*gain,930,j*.21,pan);
              this.weaponReport('steel',gain*.75,pan,.59);break;
            case 'radar-ready':case 'redirected':case 'dome':case 'silence':
              for(let j=0;j<3;j++)this.tone(442+j*216,.31,'sine',.42*gain,623+j*210,.14*j,pan);break;
            case 'repair':
              for(let i=0;i<4;i++)this.weaponReport('steel',gain*.41,pan,1.52,.23*i);break;
            case 'pack':case 'hunt':case 'lastHunt':
              this.weaponReport('plate',gain,pan,.65);
              this.tone(85,1.42,'triangle',.23*gain,586,0,pan);
              for(const [i,delay] of [0,.38,.7,.95,1.14,1.28,1.39].entries()){
                this.tone(460+i*84,.086,'square',.081*gain,540+i*84,delay,pan);
              }
              break;
            case 'track':case 'cluster':case 'front':case 'cross':case 'panic':
              this.tone(80,.45,'sawtooth',.13*gain,247,0,pan);
              this.weaponReport('steel',.87*gain,pan,.69,.12);
              this.weaponReport('plate',.62*gain,pan,.76,.38);
              for(let i=0;i<(e.weapon==='panic'?4:2);i++)
                this.tone(e.weapon==='cross'?680:470,.11,'square',.091*gain,763,i*.14,pan);
              break;
            case 'retarget':this.tone(400,.16,'triangle',.25*gain,980,0,pan);break;
            case 'split':
              this.weaponReport('plate',.52*gain,pan,1.75);
              for(let i=0;i<3;i++)this.tone(1500-i*200,.35,'triangle',.09*gain,265,i*.038,pan);
              break;
            case 'seek':
              this.tone(1290,.23,'triangle',.31*gain,855,0,pan);
              this.weaponReport('rocket',gain,pan,.71);
              this.burst(.51*gain,.6,pan);break;
            case 'backfire':
              this.weaponReport('plate',gain,pan,.46);
              this.burst(.77*gain,.73,pan);this.tone(336,.76,'sawtooth',.22*gain,38,0,pan);break;
            case 'intercept':this.weaponReport('steel',gain*.79,pan,1.6);this.burst(.33*gain,.26,pan);break;
            case 'ignite':this.burst(.49*gain,.88,pan);this.tone(136,.56,'sawtooth',.12*gain,41,0,pan);break;
            case 'misfire':this.weaponReport('plate',gain*.84,pan,.63);break;
            case 'defence':this.tone(930,.38,'triangle',.39*gain,176,0,pan);break;
            case 'rack-off':case 'radar-off':
              this.weaponReport('plate',gain,pan,.53);
              this.tone(710,.39,'sawtooth',.12*gain,52,0,pan);break;
            case 'overheat':
              this.weaponReport('plate',gain*.76,pan,.62);
              this.tone(332,.81,'triangle',.26*gain,51,0,pan);
              this.burst(.46*gain,1.35,pan);break;
            case 'feed':case 'restart':
              this.burst(.26*gain,.54,pan);
              for(let i=0;i<4;i++)this.weaponReport('steel',gain*.59,pan,.77,.13*i);
              break;
            case 'incoming':this.tone(1260,.36,'triangle',.22*gain,148,0,pan);break;
            case 'splash':this.burst(.31*gain,.53,pan);break;
          }
          continue;
        }
        if(e.owner==='barrier'&&e.weapon==='entry'&&sim.expedition?.operation?.vise){
          this.weaponReport('siren',.42+.33*volume,pan*.68);
          continue;
        }
        if(e.owner==='barrier'&&e.source!==undefined&&sim.expedition?.operation?.vise){
          switch(e.weapon){
            case 'deploy':case 'press':case 'repel':case 'clamp':case 'restore':
              this.tone(62,.54,'sawtooth',.12*volume,e.weapon==='clamp'?250:126,0,pan);
              this.burst(.21*volume,.45,pan);
              this.weaponReport('steel',volume*.8,pan,.68,.32);
              this.weaponReport('steel',volume*.76,pan,.54,.46);
              break;
            case 'lock':
              this.tone(910,.11,'triangle',.31*volume,1220,0,pan);break;
            case 'charged':case 'discharge':
              this.tone(92,e.weapon==='charged' ? 0.25 : 0.8,'sawtooth',.15*volume,638,0,pan);
              this.tone(430,.38,'triangle',.24*volume,831,.12,pan);break;
            case 'wave':
              this.weaponReport('plate',volume,pan,.78);
              this.tone(287,.42,'sawtooth',.14*volume,37,0,pan);
              this.tone(112,.5,'triangle',.51*volume,39,.04,pan);
              this.burst(.24*volume,.32,pan);break;
            case 'crush':case 'slam':case 'pulse':
              this.burst(.46*volume,.27,pan);
              this.tone(e.weapon==='pulse'?355:105,.46,'triangle',.68*volume,28,0,pan);
              this.weaponReport('plate',volume,pan,.62);break;
            case 'seize':case 'drive-off':case 'gun-off':
              this.weaponReport('steel',volume,pan,.5);
              this.tone(490,.53,'sawtooth',.13*volume,28,0,pan);
              this.burst(.25*volume,.68,pan);break;
          }
          continue;
        }
        if(e.weapon==='wall-warn'){
          for(let i=0;i<3;i++)this.tone(286,.24,'triangle',.22*volume,536,.48*i,pan);
        }else if(e.weapon==='grid-pulse'){
          this.burst(.37*volume,.29,pan);
          this.tone(983,.31,'sawtooth',.17*volume,86,0,pan);
          this.tone(117,.59,'triangle',.53*volume,30,.03,pan);
        }else if(e.weapon==='wall-on'){
          if(sim.expedition?.operation?.vise)this.tone(198,1.37,'triangle',.2*volume,936,0,pan);
          this.tone(82,.56,'sawtooth',.12*volume,52,0,pan);
        }else if(e.weapon==='wall-down'||e.weapon==='relay-cut'){
          this.tone(435,.32,'triangle',.34*volume,48,0,pan);
          if(e.weapon==='relay-cut')this.burst(.22*volume,.15,pan);
        }else if(e.weapon==='orbital'){
          for(let i=0;i<3;i++)this.tone(178+i*42,.63,'triangle',.24*volume,380+i*58,.73*i,pan);
        }else if(e.weapon==='redirected'||e.weapon==='radar-ready'){
          this.tone(392,.18,'triangle',.31*volume,494,0,pan);
          this.tone(587,.37,'triangle',.34*volume,e.weapon==='redirected'?988:740,.17,pan);
        }else if(e.weapon==='light-on'||e.weapon==='light-lock'){
          this.tone(118,.33,'triangle',.31*volume,640,0,pan);
          if(e.weapon==='light-lock'){
            this.tone(410,.64,'sawtooth',.14*volume,38,0,pan);
            this.burst(.18*volume,.53,pan);
          }
        }else if(e.owner==='squall'&&e.weapon==='repair'){
          for(let j=0;j<3;j++)this.tone(380+j*150,.115,'triangle',.28*volume,680+j*210,j*.21,pan);
          this.tone(68,.88,'sawtooth',.12*volume,330,0,pan);
        }else if(e.owner==='squall'&&e.weapon==='jam'){
          this.weaponReport('steel',volume,pan);
          this.tone(544,.42,'sawtooth',.18*volume,47,.04,pan);
        }else if(e.weapon==='training-pair'){
          this.burst(.2*volume,.09,pan);
          this.tone(615,.115,'triangle',.15*volume,135,0,pan);
        }else if(e.weapon==='training-hit'||e.weapon==='training-launch'){
          this.burst(.22*volume,.22,pan);
        }else if(e.owner==='squall'&&e.weapon==='runaway'){
          this.tone(395,.13,'triangle',.32*volume,848,0,pan);
          this.tone(540,.13,'triangle',.35*volume,1190,.13,pan);
          this.tone(70,.31,'sawtooth',.14*volume,390,0,pan);
        }else if(e.owner==='squall'&&e.weapon==='purge'){
          this.burst(.28*volume,.19,pan);
          this.tone(172,.16,'triangle',.28*volume,42,0,pan);
        }else if(e.owner==='squall'&&e.weapon==='turn'){
          this.tone(1220,.13,'triangle',.36*volume,330,0,pan);
          this.tone(540,.14,'triangle',.32*volume,1580,.1,pan);
        }else if(e.owner==='squall'&&(e.weapon==='spool'||e.weapon==='reverse')){
          const g=sim.expedition?.operation?.ranged;
          const duration=g?.kind==='squall'?(g.fire-g.start)/60:.62;
          this.tone(66,duration,'sawtooth',.14*volume,338,0,pan);
          this.tone(139,duration,'triangle',.25*volume,769,0,pan);
          if(e.weapon==='reverse')this.burst(.41*volume,.19,pan);
        }else if(e.owner==='squall'&&(e.weapon==='steam'||e.weapon==='coast')){
          const vent=e.weapon==='steam';
          this.tone(325,vent ? 0.67 : 0.31,'triangle',.23*volume,42,0,pan);
          if(vent){
            this.burst(.23*volume,.86,pan);
            this.tone(94,.36,'sine',.38*volume,29,0,pan);
            this.burst(.14*volume,.53,pan,.31);
          }
        }else if(e.weapon==='prime'){
          if(e.owner==='squall')this.tone(133,.92,'sawtooth',.11*volume,735,0,pan);
          if(e.owner==='hail')for(let i=0;i<3;i++)this.tone(148,.11,'square',.065*volume,92,.12*i,pan);
        }else if(e.weapon==='incoming')this.tone(1280,.34,'sine',.22*volume,340,0,pan);
        continue;
      }
      if(e.type==='scenery'&&(e.owner==='saw'||e.owner==='drill')){
        const saw=e.owner==='saw',gain=volume*(saw ? 0.11 : 0.17);
        if(e.weapon==='dig'){
          const dig=BORER.dig/60;
          this.tone(76,.21,'triangle',gain,185,0,pan);
          this.burst(.29*volume,dig*.72,pan,dig*.32);
          this.tone(213,dig*.68,'sawtooth',gain,34,dig*.32,pan);
          this.tone(91,.3,'triangle',gain*1.7,28,dig*.72,pan);
        }else if(e.weapon==='rumble'){
          this.tone(46,.33,'triangle',gain*2.1,77,0,pan);
          this.burst(.11*volume,.27,pan);
        }else if(e.weapon==='bridge'||e.weapon==='collapse'){
          const fall=e.weapon==='collapse';
          this.tone(fall?89:125,.39,'triangle',gain*2.6,34,0,pan);
          for(let i=0;i<5;i++){
            const delay=i*.042;
            this.burst(volume*(.24-.028*i),.09,pan,delay);
            this.tone(360+i*53,.075,'triangle',gain,75,delay,pan);
          }
          if(fall)this.burst(.33*volume,.63,pan,.17);
        }else if(e.weapon==='heave'){
          this.tone(126,.21,'triangle',gain*2,38,0,pan);
          this.burst(.24*volume,.16,pan);
        }else if(e.weapon==='fault'){
          this.tone(102,.58,'sine',gain*3,21,0,pan);
          for(let i=0;i<3;i++)this.burst(volume*(.31-.066*i),.36,pan,i*.084);
        }else if(e.weapon==='erupt'){
          this.burst(.52*volume,.53,pan);
          this.tone(135,.56,'triangle',gain*2.6,28,0,pan);
          this.tone(72,.27,'sawtooth',gain,220,.1,pan);
        }else if(e.weapon==='plough'){
          this.burst(.25*volume,.29,pan);
          this.tone(98,.32,'sawtooth',gain*.64,282,0,pan);
          for(const side of [-1,1])this.tone(173,.15,'triangle',gain*1.7,40,.33,pan+side*.23);
        }else if(e.weapon==='outrigger'){
          this.tone(220,.38,'square',gain*.55,550,0,pan);
        }else if(e.weapon==='pin-shot'){
          this.tone(948,.21,'triangle',.28*volume,374,0,pan);
          this.tone(224,.97,'sawtooth',.1*volume,66,.16,pan);
        }else if(e.weapon==='rockfall'||e.weapon==='seam-break'){
          this.burst(.43*volume,.44,pan);
          this.tone(102,.48,'triangle',.45*volume,29,0,pan);
        }else if(e.weapon==='entry'&&!saw&&excavatorWave(sim.wave)&&sim.expedition?.operation){
          const duration=CONFIG.waves.warning;
          this.tone(31,duration*.76,'triangle',gain*2.2,88,0,pan);
          this.burst(.19*volume,.55,pan);
          this.tone(74,.81,'sawtooth',gain*.83,203,cue.pierce*duration,pan);
          this.burst(.35*volume,.47,pan,cue.breakthrough*duration);
          this.tone(108,.37,'sine',.48*volume,26,cue.breakthrough*duration,pan);
          this.tone(129,.34,'triangle',.48*volume,28,cue.land*duration,pan);
          this.burst(.28*volume,.19,pan,cue.land*duration);
        }else if(e.weapon==='entry'){
          this.tone(saw?294:73,.28,'triangle',gain*1.4,saw?587:49,0,pan);
          this.tone(saw?587:98,.27,'sawtooth',gain,saw?880:42,.22,pan);
        }else if(e.weapon==='spin'){
          this.tone(saw?180:44,.36,'sawtooth',gain,saw?650:117,0,pan);
          this.tone(saw?360:65,.32,'triangle',gain,saw?980:162,.04,pan);
        }else if(e.weapon==='lock'){
          this.burst(.12*volume,.065,pan);
          this.tone(1060,.1,'triangle',gain*1.5,580,0,pan);
        }else if(e.weapon==='chain'||e.weapon==='reel'){
          const reel=e.weapon==='reel';
          this.burst(.18*volume,.16,pan);
          this.tone(reel?192:642,.62,'sawtooth',gain,reel?770:180,0,pan);
          for(let i=0;i<6;i++)this.tone(i%2?1020:1280,.075,'triangle',gain*.82,380,i*.085,pan);
        }else if(e.weapon==='cut'||e.weapon==='surge'){
          this.burst(.15*volume,.38,pan);
          this.tone(saw?920:62,.58,'sawtooth',gain,saw?330:143,0,pan);
        }else if(e.weapon==='metal'||e.weapon==='brake'){
          this.burst(.22*volume,.25,pan);
          this.tone(saw?1420:123,.25,'triangle',gain*1.4,saw?710:32,0,pan);
        }else if(e.weapon==='open'){
          this.burst(.12*volume,.41,pan);
          this.tone(saw?370:120,.42,'triangle',gain,31,0,pan);
        }else if(e.weapon==='restart')this.tone(98,.17,'triangle',gain,277,0,pan);
        continue;
      }
      if((sim.expedition?.operation?.thunder||sim.expedition?.operation?.hurricane||sim.expedition?.operation?.pole)&&e.artillery==='rocket'&&e.type==='explode'){
        const key='strike/'+e.source+'/'+e.tick;
        if(salvos.has(key))continue;
        salvos.add(key);
        this.weaponReport('heavy',.59*volume,pan,.76);
        this.tone(108,.37,'sine',.37*volume,31,0,pan);
        continue;
      }
      if(sim.expedition?.operation?.foundry&&e.weapon==='factory'&&e.type==='explode'){
        this.tone(110,6.6,'sawtooth',volume*.14,23,0,pan);
        for(const t of [.22,.68,1.23,2.11,3.21,4.38,5.11])this.weaponReport('plate',.85*volume,pan,.98-t*.1,t);
        this.weaponReport('rupture',volume,pan,.52,6.4);
        this.burst(.58*volume,1.81,pan,6.4);continue;
      }
      if(sim.expedition?.operation?.boiler&&e.weapon==='factory'&&e.type==='explode'){
        this.tone(244,1.8,'triangle',volume*.27,51,0,pan);
        for(const t of [.28,.82,1.32])this.weaponReport('plate',volume*.74,pan,1.12-t*.32,t);
        this.weaponReport('rupture',volume,pan,.83,FIREBOX.rupture);
        this.burst(.32*volume,.96,pan,FIREBOX.rupture);
        continue;
      }
      if(sim.expedition?.operation?.arsenal&&e.weapon==='factory'&&e.type==='explode'){
        this.tone(184,2.55,'sawtooth',volume*.13,28,0,pan);
        for(const t of [.21,.75,1.42,2.07])this.weaponReport('plate',.77*volume,pan,.92-.18*t,t);
        this.weaponReport('rupture',volume,pan,.63,DOCK.rupture);
        this.burst(.42*volume,.88,pan,DOCK.rupture);
        continue;
      }
      if((sim.expedition?.operation?.thunder||sim.expedition?.operation?.hurricane||sim.expedition?.operation?.pole)&&e.weapon==='hail'&&e.type==='explode'){
        this.tone(163,1.17,'sawtooth',volume*.12,23,0,pan);
        for(let i=0;i<7;i++)this.weaponReport('rocket',.41*volume,pan,.8+i*.06,.51+i*.213);
        for(const delay of sim.expedition.operation.pole?[.51,1.09,1.67,2.25,POLE.rupture]:sim.expedition.operation.thunder?[.52,1.22,RACK.rupture]:[1.02,1.93,2.48]){
          this.weaponReport('rupture',volume,pan,delay>2 ? 0.74 : 1.16,delay);
          this.tone(112,.94,'sine',.66*volume,26,delay,pan);
          this.burst(.45*volume,.73,pan,delay);
        }
        continue;
      }
      if(sim.expedition?.operation?.vise&&e.weapon==='barrier'&&e.type==='explode'){
        this.tone(460,.78,'sawtooth',.14*volume,34,0,pan);
        for(const delay of [.15,.44])this.weaponReport('plate',volume,pan,.58,delay);
        this.tone(96,.5,'triangle',.52*volume,26,.8,pan);
        this.burst(.42*volume,.43,pan,.8);
      }
      if(sim.expedition?.operation&&excavatorWave(sim.wave)&&e.weapon==='drill'&&e.type==='explode'){
        this.burst(.27*volume,.38,pan);
        const final=sim.wave===60,death=final?breakerDeath:cue;
        this.tone(234,final ? 0.86 : 0.39,'sawtooth',.16*volume,29,0,pan);
        for(let j=0;j<3;j++)this.tone(842-j*193,.22,'triangle',.21*volume,92,death.shear+j*(final ? 0.1 : 0.043),pan);
        if(final){
          for(const [i,t] of [breakerDeath.left,breakerDeath.right].entries()){
            const side=pan*.67+(i?1:-1)*.33;
            this.burst(.29*volume,.28,side,t);
            this.tone(159-i*29,.39,'triangle',.42*volume,36,t,side);
          }
          this.tone(53,1.35,'triangle',.29*volume,189,death.shear,pan);
          this.tone(207,.31,'triangle',.43*volume,45,death.rupture,pan);
          this.burst(.18*volume,.85,pan,death.collapse+.28);
          this.tone(47,1.1,'sine',.39*volume,23,death.collapse,pan);
        }
        this.burst(.58*volume,final ? 0.86 : 0.57,pan,death.rupture);
        this.tone(109,final?1.26:.82,'sine',.76*volume,21,death.rupture,pan);
        this.burst(.26*volume,.59,pan,death.collapse);
        this.tone(68,.49,'triangle',.32*volume,23,death.collapse,pan);
        continue;
      }
      if(sim.expedition?.operation){
        const guarded=e.type==='shield'&&e.source!==undefined&&
          (e.weapon==='wall'||e.weapon==='reflect')&&sim.enemies.some(t=>t.id===e.source&&t.kind==='squall');
        if(guarded||e.weapon==='squall'&&(e.type==='shot'||e.type==='hit'||e.type==='shield')){
          // Preserve the tick spacing when a guest receives several rounds together.
          const tick=e.tick??0;
          firstRound??=tick;
          this.rotarySound(e,volume,pan,Math.max(0,Math.min(.1,(tick-firstRound)/60)),sim.expedition.operation.variant);
          continue;
        }
        if(e.weapon==='squall'&&e.type==='phase'){
          this.tone(77,.68,'sawtooth',.16*volume,452,0,pan);
          this.burst(.29*volume,.18,pan,.39);
          this.tone(192,.24,'triangle',.26*volume,38,.53,pan);
          continue;
        }
        if(e.weapon==='squall'&&e.type==='explode'){
          this.tone(359,.85,'sawtooth',.12*volume,34,0,pan);
          for(const delay of [.18,.46]){
            this.burst(.35*volume,.32,pan,delay);
            this.tone(109,.46,'sine',.42*volume,29,delay,pan);
          }
        }
      }
      if(sim.expedition?.operation&&(e.weapon==='saw'||e.weapon==='drill')&&(e.type==='explode'||e.type==='phase')){
        const saw=e.weapon==='saw';
        this.tone(saw?812:131,e.type==='phase' ? 0.3 : 0.62,'sawtooth',.14*volume,e.type==='phase'?368:32,0,pan);
      }
      if(e.type==='scenery'){
        if(e.weapon==='plate'){
          this.burst(.16*volume,.21,pan);
          for(const f of [306,515,822])this.tone(f,.22,'triangle',.067*volume,f*.46,.018,pan);
        }else if(e.weapon==='breaker'){
          const local=e.actorId===sim.localId,level=local?1:.54*volume;
          this.weaponReport('heavy',(.81+.52*(e.amount??0))*level,local?0:pan,1-.32*(e.amount??0));
          this.tone(117,.39,'sine',.34*level,31,0,local?0:pan);
        }else if(e.weapon==='coolant'){
          this.burst(.085*volume,.28,pan);
        }else if(e.weapon==='fortress'){
          const local=e.actorId===sim.localId;
          // Several Guardians can release on the same frame. Make room for
          // the local impact and the announcer without dropping distant waves.
          if(!local&&!alliedWaves){
            alliedWaves=events.filter(f=>f.type==='scenery'&&f.weapon==='fortress'&&f.actorId!==sim.localId).length;
          }
          const level=local ? 1 : .72*volume/Math.sqrt(alliedWaves);
          if(e.powered){
            const charge=chargeFromPeak(e.damage);
            this.weaponReport('rupture',level*(.57+.87*charge),local?0:pan,1.14-.22*charge);
          }else this.weaponReport('deploy',level*1.08,local?0:pan);
        }else if(e.owner==='facade'&&sim.expedition?.operation?.thunder){
          if(e.weapon==='breach')this.weaponReport('rupture',.58*volume,pan,.78);
          this.burst(.13*volume,.29,pan);
          for(const f of [2150,3270,4120])this.tone(f,.18,'sine',.042*volume,f*.81,(f-2100)/14000,pan);
        }else if(e.owner==='alarm'){
          for(const at of [0,.38])this.tone(236,.36,'triangle',.14,520,at);
        }else if(e.owner==='gate'){
          this.burst(.085*volume,.24,pan);
          this.tone(392,.18,'sine',.16*volume,784,0,pan);
        }else if(e.owner==='event'){
          this.tone(164,.85,'triangle',.12,47);this.burst(.1,.72,0);
        }else if(volume>.51&&!salvos.has('scenery')){
          salvos.add('scenery');
          this.burst(.12*volume,.17,pan);
          const glass=e.weapon==='lamp'||e.owner==='facade';
          this.tone(glass?1620:167,.12,'triangle',volume*.095,glass?820:44,0,pan);
        }
        continue;
      }
      if(night&&e.owner==='hazard'&&e.type==='explode'&&(e.weapon==='circle'||e.weapon==='ring')){
        const key=e.weapon+'/'+e.source+'/'+e.tick;
        if(salvos.has(key))continue;
        salvos.add(key);
        if(e.weapon==='ring'){
          this.weaponReport('toll',1.18*volume,pan,.83);
          this.tone(105,.56,'sine',.64*volume,29,0,pan);
        }else{
          this.weaponReport('eclipse',.86*volume,pan,.57);
          this.burst(.19*volume,.22,pan);
        }
        continue;
      }
      if (e.type === 'shot') {
        if(sim.expedition?.operation?.siege?.source===e.source&&e.owner==='enemy'&&
           (e.weapon==='citadel-shell'||e.weapon==='siege-mg'))continue;
        if(e.weapon==='dockRiveter'){
          this.weaponReport('steel',.42*volume,pan,1.67);
          this.weaponReport('cannon',.53*volume,pan,1.42);
        }else if(sim.expedition?.operation&&e.owner==='enemy'&&e.weapon==='barrier'){
          this.weaponReport('heavy',volume,pan,.76);
        }else if(night&&e.owner==='enemy'){
          const key=e.source+'/'+e.tick;
          if(salvos.has(key))continue;
          salvos.add(key);
          const boss=e.weapon==='citadel'||e.weapon==='factory';
          this.weaponReport('eclipse',(boss?1.12:.74)*volume,pan,boss ? 0.68 : e.weapon==='sniper'?1.21:1);
        }else if(e.artillery==='shell')this.weaponReport('mortar',.96*volume,pan,1.14);
        else if(isHeavyShell(e))this.weaponReport('heavy',.31+.94*volume,pan);
        else if(e.powered)this.weaponReport('heavy',.99*volume,pan,1.26);
        else this.weaponReport('cannon',.88*volume,pan,e.owner==='lev'?1.24:e.owner==='enemy' ? 0.9 : 1);
      } else if(e.type==='launch'){
        const rocket=e.artillery==='rocket';
        if(rocket&&sim.expedition?.operation?.hurricane&&e.y===HURRICANE.splitHeight)continue;
        const key=`${e.source}/${e.tick}`;
        if(rocket&&salvos.has(key))continue;
        if(rocket)salvos.add(key);
        if(rocket&&(sim.expedition?.operation?.thunder||sim.expedition?.operation?.hurricane||sim.expedition?.operation?.pole))this.weaponReport('rocket',.17+.47*volume,pan,.88+Math.random()*.26);
        else if(night&&!rocket)this.weaponReport('eclipse',volume*.93,pan,.83);
        else this.weaponReport(rocket?'rocket':'mortar',rocket ? 0.34+.95*volume : 0.2+.76*volume,pan);
      } else if(e.type==='explode'&&e.weapon==='arc'&&e.powered){
        this.weaponReport('heavy',.82*volume,pan,.74);
        this.tone(104,.55,'sine',volume*.76,27,.025,pan);
        this.burst(volume*.36,.38,pan,.08);
      } else if (e.type === 'explode' || e.type === 'crate') {
        if(e.type==='crate'&&sim.expedition?.arena===5&&e.target!==undefined&&freight(e.target)){
          this.weaponReport('steel',.66*volume,pan,.72);
          this.weaponReport('steel',.37*volume,pan,1.27,.12);
          this.burst(.18*volume,.21,pan);
          continue;
        }
        if(e.type==='crate'&&sim.expedition?.arena===6&&millStacks.some(o=>o.id===e.target)){
          this.burst(.24*volume,.18,pan);
          for(const [i,f] of [340,182,118].entries())this.tone(f,.13,'triangle',volume*.37,f*.38,i*.073,pan);
          continue;
        }
        if(overRiver(sim,e)){this.burst(.28*volume,.38,pan);this.tone(151,.22,'sine',.23*volume,48,0,pan);continue;}
        const size = e.blastRadius!==undefined?Math.min(1.7,.9+e.blastRadius*.19):e.tier==='boss'?2.4:e.tier==='mini'?1.5:1;
        this.tone(60 + Math.random() * 30, 0.4 * size, 'sine', volume * 0.7, 22, 0, pan); this.burst(volume * 0.3 * size, 0.3 * size, pan);
      } else if(armorHit(e)){
        if(this.ctx.currentTime>=this.nextImpact){
          this.nextImpact=this.ctx.currentTime+.075;
          this.weaponReport('armor',.6+hitFeedback(e,sim.player.hp,sim.player.maxHp).volume,0);
        }
      } else if (e.type === 'hit') {
        const surface=impactMaterial(sim,e);
        if(surface==='snow')this.burst(.13*volume,.115,pan);
        else if(surface==='wood'||surface==='brick')this.tone(surface==='wood'?220:137,.1,'triangle',.16*volume,55,0,pan);
        else this.tone(surface==='steel'?1190:650,.07,'square',.1*volume,80,0,pan);
      }
      else if (e.type === 'shield') this.tone(800, 0.18, 'sine', 0.25 * volume, 180, 0, pan);
      else if (e.type === 'dash') { this.burst(0.2 * volume, 0.25, pan); this.tone(70, 0.22, 'triangle', 0.3 * volume, 400, 0, pan); }
      else if(e.type==='landing'&&sim.intercept&&e.target!==undefined){
        this.tone(470,.11,'triangle',.24*volume,710,0,pan);
        this.tone(940,.17,'sine',.17*volume,1050,.085,pan);
      }
      else if(e.type==='landing'){this.burst(volume*.07,.09,pan);this.tone(140,.08,'triangle',volume*.12,80,0,pan);}
      else if(e.type==='upgrade'){this.burst(volume*.14,.1,pan);[280,420,840].forEach((f,i)=>this.tone(f,.12,'triangle',volume*.3,f,i*.1,pan));}
      else if(e.type==='supply'&&sim.intercept?.overtime){
        [220,330,440,660].forEach((f,i)=>this.tone(f,.4,'triangle',.17,f,i*.105));
      }
      else if(e.type==='supply'){this.tone(180,.25,'sine',.12*volume,480,0,pan);this.tone(480,.2,'sine',.1*volume,620,.2,pan);}
      else if(e.type==='supplyLand'){this.tone(90,.25,'triangle',.3*volume,35,0,pan);this.tone(370,.12,'square',.05*volume,120,.05,pan);}
      else if(e.type==='evade')this.tone(620,.14,'sine',.16*volume,1240,0,pan);
      else if(e.type==='zoneRepair')this.tone(640,.08,'sine',.035*volume,760,0,pan);
      else if (e.type === 'heal' || e.type === 'pickup' || e.type === 'rescue') [420, 560, 740].forEach((f, i) => this.tone(f, 0.15, 'sine', 0.25 * volume, f, i * 0.09, pan));
      else if (e.type === 'ready') [520, 780].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.3, f, i * 0.13));
      else if(night&&e.type==='warning'&&(e.weapon==='bell'||e.weapon==='mourner')){
        this.weaponReport('toll',volume*.86,pan,e.weapon==='bell'?1:1.55);
      }else if(night&&e.type==='warning'&&e.weapon==='circle'){
        const key='mark/'+e.source+'/'+e.tick;
        if(salvos.has(key))continue;
        salvos.add(key);
        this.tone(174,.84,'triangle',.23*volume,573,0,pan);
        this.tone(261,.74,'sine',.16*volume,882,.09,pan);
      }
      else if(night&&e.weapon==='echo-67'&&e.type==='warning'){
        for(const [i,pitch] of [392,294,196].entries())
          this.tone(pitch,.29,'triangle',.27,pitch*.75,i*.41,pan);
      }
      else if (e.type === 'warning') this.tone(500, 0.1, 'sine', 0.2 * volume, 900, 0, pan);
      else if (e.type === 'capture') this.tone(e.text === 'contested' ? 220 : 660, 0.2, 'triangle', 0.25, e.text === 'contested' ? 160 : 880);
      else if (e.type === 'achievement' || e.type === 'phase') [196, 294, 392].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.22, f, i * 0.07));
      else if (e.type === 'power') {
        const local = !sim.race || e.actorId===sim.localId;
        if(local)this.duckUntil = sim.elapsed + 1.8;
        // The deploying Fortress has its own cue. Keep the announcer below.
        if(events.some(f=>f.type==='scenery'&&f.weapon==='fortress'&&!f.powered&&f.actorId===e.actorId&&f.tick===e.tick))continue;
        [196, 294, 392, 587, 784].forEach((f, i) => this.tone(f, 0.22, 'square', 0.17*(local?1:volume), f, i * 0.1,local?0:pan));
      }
      else if(e.type==='holiday'){
        [880,1174,1567].forEach((f,i)=>{
          this.tone(f,.34,'sine',.16,f,i*.11);
          this.tone(f*1.52,.23,'sine',.055,f*1.52,i*.11);
        });
        if(this.santaLaugh&&!this.options.narratorMuted){
          const laugh=this.ctx.createBufferSource();
          laugh.buffer=this.santaLaugh;
          this.duckUntil = Math.max(this.duckUntil, sim.elapsed + laugh.buffer.duration + 0.1);
          this.play(laugh,laugh.buffer.duration,'voice',.42,.09,.08,.11);
        }
      }
      else if (e.type === 'over') [230, 174, 116].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.3, f, i * 0.16));
    }
    if(night)return;
    const chosen = this.gate.choose(events.flatMap(e => e.callout && !(sim.race && e.type==='power' && e.actorId!==sim.localId) ? [e.callout] : []), sim.elapsed);
    const clip = chosen && this.clips.get(chosen);
    if (clip && this.ctx && this.buses && !this.options.narratorMuted) {
      this.stopVoice(); const source = this.ctx.createBufferSource(); source.buffer = clip; source.connect(this.buses.voice); source.start(); this.voice = source; this.duckUntil = Math.max(this.duckUntil, sim.elapsed + clip.duration + 0.2);
      source.onended = () => { source.disconnect(); if (this.voice === source) this.voice = undefined; };
    }
  }
  private heartbeat(volume:number){
    this.tone(84,.23,'sine',volume,31);
    this.tone(67,.22,'sine',volume*.73,24,.21);
  }
  private breath(inhale:boolean){
    if(!this.ctx||!this.buses||!this.noise||this.options.muted||this.sources.size>=48)return;
    const c=this.ctx,t=c.currentTime,end=t+(inhale?1.06:1.55);
    const air=c.createBufferSource(),throat=c.createBiquadFilter(),gain=c.createGain();
    air.buffer=this.noise;air.loop=true;
    throat.type='bandpass';throat.Q.value=1.1;
    throat.frequency.setValueAtTime(inhale?245:1150,t);
    throat.frequency.exponentialRampToValueAtTime(inhale?1750:150,end);
    gain.gain.setValueAtTime(.001,t);
    gain.gain.linearRampToValueAtTime(inhale?1.28:1.13,t+(inhale ? 0.82 : 0.095));
    gain.gain.exponentialRampToValueAtTime(.001,end);
    air.connect(throat).connect(gain).connect(this.buses.sfx);
    const dispose=()=>{
      air.disconnect();throat.disconnect();gain.disconnect();
      this.cleanup.delete(air);this.sources.delete(air);
    };
    this.cleanup.set(air,dispose);this.sources.add(air);air.onended=dispose;
    air.start(t);air.stop(end);
    this.tone(inhale?39:95,inhale?1:1.5,'sine',.62,inhale?99:24);
  }
  private roar(){
    for(const [i,pitch] of [98,108,148,185].entries())
      this.tone(pitch,1.55,'sawtooth',.09,25+i*2,i*.075,(i-1.5)*.4);
    this.burst(.19,1.1);this.tone(69,1.8,'sine',.63,21);
  }
  private eclipseAudio(sim:Simulation){
    const run=sim.expedition?.eclipse;
    if(!run||!this.ctx||!this.buses)return;
    const ctx=this.ctx,time=seconds(run);
    if(this.nightTime===undefined){
      this.stopSources();this.music?.pause();this.nextBeat=Math.max(-INTRO+4,time);
      if(!this.radioLoading){
        this.radioLoading=true;
        for(const [i,key] of ['lost','echo','whisper'].entries()){
          void fetch('./audio/radio-'+key+'.wav').then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b))
            .then(buffer=>this.radio[i]=buffer).catch(()=>{this.radioLoading=false;});
        }
      }
    }
    const last=this.nightTime??time-.1;
    this.nightTime=time;
    const hit=(at:number)=>last<at&&time>=at&&time-at<.8;
    if(hit(-4))this.roar();
    if(hit(0)||stage(run)>0&&hit(stage(run)*PULSE)){
      this.heartbeat(1.25);this.roar();
    }
    const alone=sim.allies?.some(t=>t.hp>0&&t.adrenaline);
    if((time< -2||alone)&&time>=this.nextBeat){
      this.heartbeat(.88);
      this.nextBeat=time+(alone ? 0.55 : 0.96);
    }
    const dim=run.blackout;
    if(dim&&hit(dim.at))this.breath(true);
    if(dim&&hit(dim.at+1+dim.duration))this.breath(false);
    const whisper=dim?.whisper?dim.at+1.65:Infinity;
    for(const [i,at] of [MIRRORS-5,MIRRORS,whisper].entries()){
      if(!hit(at))continue;
      if(i!==2){this.burst(.21,.4);this.tone(1310,.09,'sine',.15,1010);}
      if(this.options.narratorMuted||!this.radio[i])continue;
      this.stopVoice();const voice=ctx.createBufferSource();
      voice.buffer=this.radio[i];
      const behind=i===2?ctx.createPanner():undefined;
      if(behind){
        // The default listener looks down -Z. Put Lev behind the left shoulder.
        behind.panningModel='HRTF';
        behind.positionX.value=-.38;behind.positionZ.value=.7;
        voice.connect(behind).connect(this.buses.voice);
      }else voice.connect(this.buses.voice);
      this.voice=voice;voice.start(ctx.currentTime+.12);
      this.duckUntil=sim.elapsed+voice.buffer.duration+.25;
      voice.onended=()=>{voice.disconnect();behind?.disconnect();if(this.voice===voice)this.voice=undefined;};
    }
  }
  private launchSounds(sim:Simulation){
    const p=approachPose(sim);
    const cue=p.wave===62&&p.online?'link':p.wave===64?'test'+p.test:
      p.wave===66?'alarm':sim.districtField===launchField?'bridges':'';
    if(cue===this.launchCue)return;
    this.launchCue=cue;
    if(cue==='link'||cue==='test0'){
      if(cue==='link'&&p.signalAge>.5||cue==='test0'&&p.phase>.5)return;
      for(let i=0;i<3;i++)this.tone(650+i*168,.32,'sine',.25,626+i*168,i*.34,(i-1)*.58);
      this.tone(45,1.82,'triangle',.2,149,.14);
    }else if(cue==='test1'){
      this.tone(98,.87,'sawtooth',.085,304);
      this.tone(376,1.28,'sine',.16,530,.2);
    }else if(cue==='test2'||cue==='bridges'){
      this.burst(.12,1.24,0,.54);
      this.tone(74,1.2,'triangle',.27,139,.53);
      for(const side of [-1,1])this.weaponReport('plate',.65,side*.57,.68,1.84+side*.09);
    }else if(cue==='alarm'&&p.t<.6){
      for(let i=0;i<2;i++){
        this.tone(251,.72,'sawtooth',.096,497,1.13*i);
        this.tone(497,.41,'sawtooth',.081,251,1.13*i+.71);
        this.weaponReport('armor',.83,i-.5,.6,1.13*i+1.2);
      }
    }
  }
  private airRaid(sim:Simulation,active:boolean){
    const ctx=this.ctx!,op=sim.expedition?.operation;
    if(!active||!op?.thunder||op.issued||sim.breakTime>0||this.options.muted){
      if(this.siren){
        const gain=this.siren.gain;
        gain.cancelScheduledValues(ctx.currentTime);
        gain.setTargetAtTime(.001,ctx.currentTime,.11);
        this.siren=undefined;
      }
      this.sirenCycle=-1;return;
    }
    // Leave the seeker's accelerating lock tone clear between warnings.
    const cycle=Math.floor(op.tick/720);
    if(cycle===this.sirenCycle||op.tick%720>60||op.thunder.locks)return;
    this.sirenCycle=cycle;
    const horn=ctx.createOscillator(),now=ctx.currentTime;
    horn.type='triangle';
    horn.frequency.setValueAtTime(275,now);
    horn.frequency.exponentialRampToValueAtTime(623,now+1.18);
    horn.frequency.exponentialRampToValueAtTime(307,now+2.85);
    this.siren=this.play(horn,2.9,'sfx',cycle ? 0.048 : 0.145,0,-.26,1.35,false,.39);
  }
  update(sim: Simulation,awareness?:ChaseAwareness,drive?:DriveFrame) {
    if (!this.ctx || this.ctx.state!=='running' || !this.buses || sim.phase === 'paused') return;
    const active = sim.phase==='playing'&&!sim.opening||sim.phase==='intro';
    this.airRaid(sim,active);
    if(sim.expedition?.won&&!this.victory){
      this.victory=true;
      if(!sim.expedition.eclipse)[196,247,294,392,494,587].forEach((n,i)=>this.tone(n,1.7,'triangle',.18,n,i*.145));
    }
    if(sim.expedition?.eclipse&&sim.phase==='playing')this.eclipseAudio(sim);
    const op=sim.expedition?.operation;
    const w=op?.siege?.walk;
    const orbit=orbitAge(op);
    if(active&&!this.options.muted&&op?.siege?.full&&op.phase===3){
      this.arrival??=new OrbitAudio(this.ctx,this.buses.sfx,'engines');
      this.arrival.update(orbit);
    }else this.arrival?.pause();
    this.reactorQuiet=!!(active&&op&&w&&!op.siege!.done&&w.cycle===1&&w.move==='out'&&
      op.tick-w.since>=WALK.pulse-30&&op.tick-w.since<WALK.pulse)||orbit>=0&&orbit<ORBIT.shadow-1;
    if (!this.options.musicMuted) this.music?.update(sim, this.reactorQuiet||sim.elapsed<this.duckUntil);
    if(active&&!this.reactorQuiet&&!this.options.muted&&awareness?.nearest){
      this.approach??=new ApproachAudio(this.ctx,this.buses.sfx);
      this.approach.follow(awareness.nearest);
    }else this.approach?.stop();
    const guided=seekersOf(op);
    if(active&&drive&&!this.options.muted&&!this.reactorQuiet&&sim.player.hp>0){
      const now=this.ctx.currentTime,yaw=awareness?.yaw??sim.player.angle;
      const delta=Math.max(0,Math.min(.1,sim.elapsed-this.lastDriveTime));
      this.lastDriveTime=sim.elapsed;
      const diff=yaw-(this.previousHeading??yaw);
      const speed=Math.abs(Math.atan2(Math.sin(diff),Math.cos(diff)))/Math.max(delta,.008);
      this.previousHeading=yaw;
      if(speed>1.2&&speed<30&&now>this.nextServo){
        this.nextServo=now+.092;
        this.tone(240+Math.min(speed,8)*21,.12,'triangle',.028,220);
      }
      if(sim.expedition?.arena===0&&onDeck(sim.player.x,sim.player.z)){
        this.plank+=drive.speed*delta;
        if(this.plank>=.85){this.plank%=.85;this.tone(136,.085,'triangle',.096,56);this.burst(.026,.047);}
      }else this.plank=0;
      const b=this.flybys.sample(sim);
      if(b){
        const pan=soundPan(b.x-sim.player.x,b.z-sim.player.z,yaw,3);
        this.burst(.068,.15,pan);this.tone(1720,.135,'sine',.065,545,0,pan);
      }
    }else this.previousHeading=undefined;
    if(active&&orbit<0&&op?.base&&(!op.fort||sim.districtField===launchField))this.launchSounds(sim);
    else this.launchCue='';
    if(active&&orbit<0&&sim.districtField===launchField&&sim.expedition){
      const stroke=Math.floor(2*(sim.elapsed-sim.expedition.started)/TABLE.ventPeriod);
      if(stroke!==this.ventStroke){
        this.ventStroke=stroke;
        const {x,z}=sim.player,pan=Math.max(-1,Math.min(1,soundPan(-x,-z,awareness?.yaw,19)));
        const level=Math.min(1,12/Math.max(1,Math.hypot(x,z)));
        this.tone(stroke%2?94:62,1.68,'triangle',.13*level,stroke%2?48:89,0,pan);
        this.burst(.054*level,.65,pan,.19);
        this.tone(154,.23,'sine',.09*level,53,.84,pan);
      }
    }
    if(active&&guided?.length&&this.ctx.currentTime>=this.nextHunter){
      for(const q of guided){
        const x=q.x-sim.player.x,z=q.z-sim.player.z,d=Math.hypot(x,z);
        const near=1-Math.min(1,d/23),pan=Math.max(-1,Math.min(1,soundPan(x,z,awareness?.yaw,11)));
        const pitch=143+near*273;
        this.tone(pitch,.17,'triangle',.034+.155*near,pitch*1.14,0,pan);
        this.burst(.032+.16*near,.15,pan);
      }
      this.nextHunter=this.ctx.currentTime+.092;
    }
    if(active&&op?.mine&&op.mine.lines.some((_,i)=>powered(op,i))){
      if(this.ctx.currentTime>=this.nextWallHum){
        this.tone(72,.16,'triangle',.115,66);
        this.nextWallHum=this.ctx.currentTime+.106;
      }
    }else this.nextWallHum=0;
    if (active && !this.engine) {
      this.engine = this.ctx.createOscillator(); this.engine.type = 'triangle'; this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0; this.engine.connect(this.engineGain); this.engineGain.connect(this.buses.sfx); this.engine.start();
    }
    if(this.engine&&this.engineGain){
      const moving=sim.moved>this.lastMoved+.001;
      const note=drive?engineNote(drive):{hz:sim.dashTime>0?100:moving?57:34,gain:moving ? 0.14 : 0.05};
      // Keep the low idle, with upper harmonics audible on small speakers.
      if(drive&&this.engine.type!=='custom'){
        this.engineWave??=this.ctx.createPeriodicWave(new Float32Array(8),new Float32Array([0,1,.34,.23,.18,.07,.08,.035]));
        this.engine.setPeriodicWave(this.engineWave);
      }else if(!drive&&this.engine.type==='custom')this.engine.type='triangle';
      this.engine.frequency.setTargetAtTime(note.hz,this.ctx.currentTime,drive ? 0.075 : 0.12);
      this.engineGain.gain.setTargetAtTime(active&&!this.reactorQuiet?note.gain:0,this.ctx.currentTime,.1);
      this.lastMoved=sim.moved;
    }
  }
  stats() { return { state:this.ctx?.state??'uninitialized',needsAction:this.needsAction,musicTrack:this.music?.playing,sources: this.sources.size, clips: this.clips.size, engine: !!this.engine, voice: !!this.voice, ...this.options }; }
}
