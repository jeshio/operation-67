import { CONFIG } from './config';
import { BORER as B, borerCues as cue, breakerDeath, boreRun, clamp01, tunnel, wingStart, type Charge } from './melee-shape';

type Moment={remaining:number}|{age:number;final?:boolean}|{charge:Charge;tick:number};

// Displacements in the camera plane. Each impact has a short rebound,
// while the rumble follows the distance to the travelling drill head.
export function borerShake(moment:Moment,distance:number,reduced:boolean){
  if(reduced||distance>=23)return {x:0,y:0};
  const strength=clamp01((23-distance)/18);
  let x=0,y=0;
  function hit(t:number,force:number,duration:number,side=.39){
    if(t<0||t>=duration)return;
    const u=t/duration,envelope=force*(1-u)**2;
    x+=side*envelope*Math.sin(15*u);
    y-=envelope*Math.cos(10*u);
  }
  function rumble(t:number,power:number){
    x+=power*Math.sin(t*64);
    y+=power*(.63*Math.sin(t*53)+.37*Math.cos(t*79));
  }
  if('remaining' in moment){
    const duration=CONFIG.waves.warning,t=duration-moment.remaining;
    const u=clamp01(t/(duration*cue.breakthrough));
    rumble(t,.054*Math.sin(u*Math.PI));
    hit(t-cue.pierce*duration,.086,.16);
    hit(t-cue.breakthrough*duration,.17,.23);
    hit(t-cue.land*duration,.23,.29);
  }else if('age' in moment){
    const t=moment.age;
    hit(t,.13,.19);
    const death=moment.final?breakerDeath:cue;
    if(moment.final){
      const {left,right,rupture}=breakerDeath;
      if(t<rupture)rumble(t,.065*(t/rupture)**2);
      hit(t-left,.14,.26,-1.36);
      hit(t-right,.17,.28,1.36);
    }
    hit(t-death.shear,.17,.19,1.15);
    hit(t-death.rupture,moment.final ? 0.52 : 0.43,moment.final ? 0.6 : 0.44);
    hit(t-death.collapse,moment.final ? 0.31 : 0.18,moment.final ? 0.54 : 0.29);
  }else{
    const {charge:m,tick}=moment;
    if(m.bore&&tunnel(m.bore.mode)){
      const t=(tick-m.start)/60,exit=(tick-m.fire)/60,dig=B.dig/60;
      hit(t-dig*.32,.12,.17);
      if(t>dig*.32&&t<dig)rumble(t,.057);
      hit(t-dig,.16,.19);
      if(t>=dig&&exit<0)rumble(t,.094*clamp01((10-distance)/8));
      hit(exit,.33,.32);
      hit(exit-B.rise/60,.145,.21);
      if(m.bore.mode==='fault'){
        const crack=(tick-m.end)/60;
        if(crack<0&&exit>0)rumble(exit,.046);
        hit(crack,.38,.36,.7);
      }
    }
    if(m.length>0){
      hit((tick-boreRun(m))/60,.1,.16,1.3);
      hit((tick-wingStart(m))/60,m.wall ? 0.27 : 0.125,.24,1.3);
      if(m.bore.variant===1&&m.wings.length)hit((tick-m.end)/60,.105,.16,1.55);
    }
  }
  return {x:x*strength,y:y*strength};
}
