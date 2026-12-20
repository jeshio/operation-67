import { advanceOrbit, ORBIT } from './orbit';
import { releasePair } from './omega';
import { mechanisms } from './launch-shape';
import { mission } from './campaign';
import { operation } from './operation';
import { launchField, type ArenaId } from './arenas';
import { TABLE, tableObstacles } from './launch-table';
import { testInterval } from './launch-sequence';
import { engage } from './walker';
import { duration, WALK } from './walker-shape';
import { finishSiege } from './siege';
import { SIEGE, siegeState } from './siege-shape';
import { CoopSimulation } from './coop';
import { CONFIG, FINALE } from './config';
import { COUNTDOWN, INTRO, MIRRORS, PULSE, shadeKind } from './eclipse';
import { NET } from './net/config';
import { tankStats, type Equipped } from './modules';
import type { Build,Side } from './evolutions';
import type { Role } from './roles';

export const practiceStarts={
  intro:-INTRO,
  fight:0,
  dark:3*PULSE+4,
  echo:MIRRORS-8,
  bosses:7*PULSE-3,
} as const;

export function practiceLoadout(role:Role):Equipped{
  return {role,tactic:'guard',talents:['drive','haste'],
    modules:['armor','cannon','loader','tracks','magnet','repair','ballistics','turbo','pierce','splash','capacitor']};
}

// Imported only by the local preview. Both entries use a fresh, fully equipped driver.
function practiceCrew(role:Role,arena:ArenaId,sim=new CoopSimulation(6702,6702,arena)){
  const driver=sim.addMember(-1,'Рома',0);
  sim.assignRole(driver,role);
  sim.start(false);
  const tank=driver.tank;
  Object.assign(tank,practiceLoadout(role));
  tank.hp=tank.maxHp=tankStats(tank).maxHp;
  driver.charge=CONFIG.power.max;
  sim.localId=driver.id;
  sim.allies=[tank];
  return {sim,driver};
}

export type PracticeBuild={spec:Side;mods:Build};
function equip(driver:ReturnType<typeof practiceCrew>['driver'],wave:number,build:PracticeBuild){
  const k=driver.tank.kit!;
  k.learned=['drive','haste'];k.bonus=Math.min(20,Math.floor(wave/5)*2);
  if(wave>10)k.spec=build.spec;
  for(const w of [15,30,50] as const)if(wave>w)k.mods[w]=build.mods[w]??0;
}
const defaultBuild:PracticeBuild={spec:0,mods:{}};
export function practiceDistrict(role:Role,arena:ArenaId,wave=6,build=defaultBuild){
  const {sim,driver}=practiceCrew(role,arena);
  equip(driver,wave,build);
  delete sim.expedition!.operation;
  sim.wave=wave-1;
  sim.beginWave(arena);
  sim.drainEvents();
  return {sim,driver,run:undefined,offset:0};
}

export type Rehearsal='siege'|'ground'|'walk'|'emergency'|'orbit'|'pair';
class TableTour extends CoopSimulation {
  quiet=false;
  siege?:Rehearsal;
  override get districtField(){return this.wave===67?launchField:super.districtField;}
  override updateAll(...args:Parameters<CoopSimulation['updateAll']>){
    if(this.quiet&&this.wave<67&&this.phase==='playing'&&!this.breakTime){
      const op=this.expedition!.operation!;
      // Keep capture, the service gate and the timed sabotage interactive.
      // End the guard-only objectives after the demonstration has played.
      if(this.wave===63?op.base!.opened&&op.tick-op.base!.opened>=150:
        this.wave===64?op.tick>=60*3*testInterval:
        (this.wave===61||this.wave===66)&&op.tick>=300)this.remainingToSpawn=0;
    }
    super.updateAll(...args);
  }
  override beginWave(destination?:ArenaId){
    super.beginWave(destination);
    if(this.quiet)this.spawnTimer=Infinity;
    if(this.wave!==67)return;
    this.obstacles=tableObstacles();
    if(!this.siege){this.life=undefined;this.spawnTimer=Infinity;}
    this.bullets=[];this.hazards=[];
    for(const m of this.members.values())if(m.present){
      this.spawn(m,m.tank.hp,{x:0,z:TABLE.entry});
      m.tank.angle=m.tank.bodyAngle=Math.PI;
    }
    for(const p of this.pickups)if(!this.walkable(p.x,p.z,.5))
      Object.assign(p,this.landingSpot({x:0,z:TABLE.entry},2,0));
    if(this.siege){
      const boss=this.createEnemy('citadel',{x:0,z:0});
      boss.maxHp*=SIEGE.health;
      boss.hp=boss.maxHp;
      const op=this.expedition!.operation!;
      op.siege=siegeState(boss.id,this.peak);
      if(this.siege!=='siege')op.siege.full=true;
      if(this.siege==='walk'||this.siege==='emergency'||this.siege==='orbit'||this.siege==='pair'){
        boss.hp=boss.maxHp*(this.siege==='walk'?SIEGE.stop:WALK.critical);
        engage(op,boss,this.siege==='walk'?2:3);
      }
      this.enemies=[boss];this.portals=[];this.remainingToSpawn=0;this.spawnIndex=1;
    }
  }
}

export function practiceCampaign(role:Role,wave:number,build=defaultBuild,down=0,tour:boolean|'quiet'|Rehearsal=false,crew=1){
  const {arena}=mission(wave);
  const {sim,driver}=practiceCrew(role,arena,tour&&arena===8?new TableTour(6702,6702,arena):undefined);
  if(sim instanceof TableTour){
    sim.quiet=tour==='quiet';
    if(typeof tour==='string'&&tour!=='quiet')sim.siege=tour;
  }
  // Leave empty slots for testing the actual module offers and delivery rights.
  driver.tank.modules=[];
  driver.tank.hp=driver.tank.maxHp=tankStats(driver.tank).maxHp;
  driver.charge=0;
  equip(driver,wave,build);
  sim.expedition!.operation=operation(wave);
  sim.wave=wave-1;
  sim.beginWave();
  if(wave===66||wave===67){
    const op=sim.expedition!.operation!;
    op.base!.down=down&7;op.objects=mechanisms(op.base!);
  }
  sim.drainEvents();
  if((tour==='orbit'||tour==='pair')&&wave===67){
    const op=sim.expedition!.operation!;
    op.tick=SIEGE.entry+duration.shed-1;
    sim.elapsed=op.tick/NET.tickRate;
    if(tour==='orbit')driver.tank.hp=55;
    else crew=1;
    for(let i=1;i<Math.min(4,crew);i++){
      const ally=sim.addMember(-1-i,'Пилот '+(i+1),i);
      sim.assignRole(ally,'guardian');
      ally.tank.hp=0;ally.deadWave=67;
    }
    sim.allies=[...sim.members.values()].map(m=>m.tank);
    finishSiege(sim,sim.enemies[0],op);
    if(tour==='pair'){
      for(const at of [ORBIT.split,ORBIT.ignite]){
        op.tick=op.siege!.done+at;
        advanceOrbit(sim,op);
      }
      sim.drainEvents();
      op.tick=op.siege!.done+ORBIT.ready+1;
      sim.elapsed=op.tick/NET.tickRate;
      releasePair(sim,op);
    }
  }else sim.emit('wave',driver.tank,String(wave));
  return {sim,driver,run:undefined,offset:0};
}

export function practiceBattle(role:Role,start:keyof typeof practiceStarts,arena:ArenaId=0,build=defaultBuild){
  const {sim,driver}=practiceCrew(role,arena);
  equip(driver,68,build);
  sim.wave=FINALE;
  sim.finishWave();
  driver.vote=1;
  sim.advanceBreak(sim.breakTime);
  sim.drainEvents();
  const run=sim.expedition!.eclipse!;
  const offset=practiceStarts[start];
  run.ticks=offset*NET.tickRate;
  sim.elapsed=INTRO+offset;
  // Let the selected encounter appear before sending ordinary reinforcements.
  if(start==='dark'){
    run.blackout={at:offset+4,duration:7,whisper:true};
    for(const type of ['mourner','hound','hive','maw','mourner','phantom'] as const){
      if(sim.queueEnemy(shadeKind(type)))sim.portals.at(-1)!.shade=type;
    }
    sim.spawnTimer=4;
  }
  if(start==='echo')sim.spawnTimer=MIRRORS+COUNTDOWN-offset;
  if(start==='bosses')sim.spawnTimer=7*PULSE+5-offset;
  while(run.supplyAt<=offset)run.supplyAt+=55+Math.floor(run.supplyAt/PULSE)*14;
  return {sim,driver,run,offset};
}
