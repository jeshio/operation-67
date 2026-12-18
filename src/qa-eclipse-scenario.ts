import { mechanisms } from './launch-shape';
import { mission } from './campaign';
import { operation } from './operation';
import { type ArenaId } from './arenas';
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
function practiceCrew(role:Role,arena:ArenaId){
  const sim=new CoopSimulation(6702,6702,arena);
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

export function practiceCampaign(role:Role,wave:number,build=defaultBuild,down=0){
  const {arena}=mission(wave);
  const {sim,driver}=practiceCrew(role,arena);
  // Leave empty slots for testing the actual module offers and delivery rights.
  driver.tank.modules=[];
  driver.tank.hp=driver.tank.maxHp=tankStats(driver.tank).maxHp;
  driver.charge=0;
  equip(driver,wave,build);
  sim.expedition!.operation=operation(wave);
  sim.wave=wave-1;
  sim.beginWave();
  if(wave===67){
    const op=sim.expedition!.operation!;
    op.base!.down=down&7;op.objects=mechanisms(op.base!);
  }
  sim.drainEvents();
  sim.emit('wave',driver.tank,String(wave));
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
