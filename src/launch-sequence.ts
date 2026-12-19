import type { Simulation } from './simulation';

export function stroke(seconds:number,start:number,duration:number){
  const x=Math.max(0,Math.min(1,(seconds-start)/duration));
  return x*x*(3-2*x);
}

// The host clock keeps running during resupply, while operation.tick stops
// exactly on capture. Joining or resuming reconstructs the same test cycle.
export const testInterval=3.6;
export function launchSequence(wave:number,seconds:number,down:number,signalAge=0,still=false){
  const online=wave>62||wave===62&&signalAge>0;
  const t=still?0:seconds;
  const cycle=seconds%(3*testInterval);
  const test=wave===64?Math.floor(cycle/testInterval):-1;
  const phase=cycle%testInterval;
  const energized=online?(wave===62&&!still?stroke(signalAge,1.55,.65):1):0;
  const scan=still?0:.74*(wave===62?Math.max(0,signalAge-1.55):t);
  const open=wave===63&&signalAge>0?(still?1:stroke(signalAge,0,.63)):0;
  const radar=online&&!(down&1);
  const shield=wave>=64&&!(down&2);
  const hangar=wave>=64&&!(down&4);
  const check=wave===64&&!still;
  const lift=check?stroke(cycle,.4,1.75)-stroke(cycle,8.6,1.85):0;
  const turn=check?stroke(cycle,1.65,7.5):0;
  const plates=wave===63?open:check?lift:0;
  const alert=wave<66?0:wave===66&&!still?stroke(t,.3,2.3):1;
  const deploy=wave===67?(still?1:stroke(t,.65,1.6)):0;
  const barrier=!shield?0:check?stroke(cycle,3.6,.74)-stroke(cycle,6.35,.78):1;
  const gate=!hangar?0:check?stroke(cycle,7.2,.56)-stroke(cycle,10.17,.55):0;
  const chassis=check?gate*(stroke(cycle,7.78,.97)-stroke(cycle,9.24,.96)):0;
  return {wave,t,down,online,energized,scan,radar,test,phase,lift,turn,plates,
    alert,deploy,barrier,gate,chassis,signalAge,still,fall:down&1?1:0,jam:down&4?1:0};
}
export type LaunchPose=ReturnType<typeof launchSequence>;

export function approachPose(s:Simulation,still=false){
  const run=s.expedition!,op=run.operation!;
  const seconds=Math.max(0,s.elapsed-run.started);
  const trigger=s.wave===62&&op.settled?op.tick:s.wave===63?op.base!.opened:undefined;
  return launchSequence(s.wave,seconds,op.base!.down,trigger?Math.max(0,seconds-trigger/60):0,still);
}
