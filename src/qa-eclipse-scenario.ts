import { CoopSimulation } from './coop';
import { CONFIG, FINALE } from './config';
import { COUNTDOWN, INTRO, MIRRORS, PULSE, shadeKind } from './eclipse';
import { NET } from './net/config';
import { tankStats, type Equipped } from './modules';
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

// Only the local preview imports this fixture. Use the campaign's real transition
// and simulate normally from the chosen time with a fresh arena and a full tank.
export function practiceBattle(role:Role,start:keyof typeof practiceStarts){
  const sim=new CoopSimulation();
  const driver=sim.addMember(-1,'Рома',0);
  sim.assignRole(driver,role);
  sim.start(false);
  const tank=driver.tank;
  Object.assign(tank,practiceLoadout(role));
  tank.hp=tank.maxHp=tankStats(tank).maxHp;
  driver.charge=CONFIG.power.max;
  sim.wave=FINALE;
  sim.finishWave();
  driver.vote=1;
  sim.advanceBreak(sim.breakTime);
  sim.drainEvents();
  sim.localId=driver.id;
  sim.allies=[tank];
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
