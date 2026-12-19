import type { CoopSimulation } from '../../src/coop';
import { BASE } from '../../src/launch-shape';

// Fast-forward only fixture setup. Use the normal wave entry for map, budget,
// phase state, player choices and checkpoint validation.
export function enter(s:CoopSimulation,wave:number){
  s.wave=wave-1;s.enemies=[];s.portals=[];s.beginWave();
}
export function clearFixture(s:CoopSimulation){
  if(s.wave===65){
    s.expedition!.operation!.tick=BASE.limit-1;s.elapsed+=BASE.limit/60;
    s.updateAll(1/60,new Map());
  }else if(s.wave===67){
    const e=s.createEnemy('citadel',{x:0,z:0});s.enemies.push(e);
    s.killEnemy(e);s.finishWave();
  }else s.finishWave();
}
