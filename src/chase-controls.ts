import { forEachContact } from './chase-awareness';
import type { Simulation, Tank } from './simulation';
import type { GameStorage } from './storage';
import type { StickVector } from './touch-state';
import { clamp } from './view';

type ViewTank=Pick<Tank,'angle'|'x'|'z'>;
export interface TouchAim {
  sim:Simulation;
  dt:number;
  settings:GameStorage['touchAim'];
}

// Scale only the player's horizontal drag. No target can add a turn, change
// its sign or pull the gun along after the finger has stopped.
function touchTurn(tank:ViewTank,bearing:number,drag:number,{sim,dt,settings}:TouchAim){
  const turn=drag*settings.sensitivity/100;
  if(!settings.assist||dt<=0||sim.breakTime>0||sim.opening||sim.focus)return turn;
  // Ease out of assistance between 90 and 270 degrees per second. A fast
  // sweep to check a flank keeps the same travel even through a crowd.
  const precision=clamp(1.5-Math.abs(drag)/(Math.PI*dt),0,1);
  if(!precision)return turn;
  const middle=bearing-turn/2,sin=Math.sin(middle),cos=Math.cos(middle);
  let strongest=0;
  forEachContact(sim,(target,kind,largeBoss)=>{
    if(kind==='ally')return;
    const dx=target.x-tank.x,dz=target.z-tank.z;
    const forward=dx*sin+dz*cos;
    if(forward<=0||forward>22)return;
    // Projected half-width, capped at about seven degrees at point-blank range.
    const width=Math.min(.125*forward,largeBoss?1.6:.95);
    const offset=Math.abs(dz*sin-dx*cos)/width;
    if(offset>=1)return;
    const weight=1-offset*offset*(3-2*offset);
    if(weight>strongest&&sim.lineOfSight(tank,target))strongest=weight;
  });
  return turn*(1-.3*strongest*precision);
}

/** Aim is independent of hull steering and never measured from the turning camera. */
export class ChaseControls {
  private bearing?:number;
  private turn=0;
  private range=12;
  private swipe?:{pointer:number;x:number;y:number;scale:number};
  private pressed=false;

  get pointer(){return this.swipe?.pointer;}
  beginTouch(pointer:number,x:number,y:number,shortSide:number){
    if(this.swipe)return false;
    // At 100%, a swipe across the short side turns 180° in either orientation.
    this.swipe={pointer,x,y,scale:Math.PI/Math.max(1,shortSide)};
    this.pressed=true;
    return true;
  }
  moveTouch(pointer:number,x:number,y:number){
    const drag=this.swipe;
    if(!drag||drag.pointer!==pointer)return;
    this.turn+=(x-drag.x)*drag.scale;
    this.range=clamp(this.range-(y-drag.y)*.045,2,17);
    drag.x=x;drag.y=y;
  }
  endTouch(pointer:number,cancelled:boolean){
    if(this.pointer!==pointer)return;
    this.swipe=undefined;
    // Preserve a quick tap that began and ended between frames.
    if(cancelled)this.pressed=false;
  }

  reset(){
    this.bearing=undefined;
    this.turn=0;
    this.swipe=undefined;
    this.pressed=false;
    this.range=12;
  }
  readTouch(tank:ViewTank,move:StickVector,context?:TouchAim){
    // Rotate the stick into world space using this frame's gun and camera.
    // TouchState already applies the radial dead zone and limits the magnitude.
    if(this.turn&&context)this.turn=touchTurn(tank,this.bearing??tank.angle,this.turn,context);
    const {forwardX,forwardZ,aim}=this.sight(tank);
    const forward=-move.y,right=move.x;
    const firePressed=this.pressed;
    this.pressed=false;
    return {x:forward*forwardX-right*forwardZ,z:forward*forwardZ+right*forwardX,
      aim,fire:!!this.swipe,firePressed};
  }
  mouse(dx:number,dy:number){
    // Mouse displacement is already integrated over time. Vertical movement
    // adjusts the target distance for artillery and ground-targeted skills.
    this.turn+=dx*.24*Math.PI/180;
    this.range=clamp(this.range-dy*.045,2,17);
  }
  readKeyboard(tank:ViewTank,steer:number,throttle:number){
    return {tankDrive:true as const,x:steer,z:throttle,aim:this.sight(tank).aim};
  }
  private sight(tank:ViewTank){
    // +X on screen is clockwise, i.e. decreasing atan2(x,z) in this world.
    this.bearing=(this.bearing??tank.angle)-this.turn;
    this.turn=0;
    const forwardX=Math.sin(this.bearing),forwardZ=Math.cos(this.bearing);
    return {forwardX,forwardZ,aim:{x:tank.x+forwardX*this.range,z:tank.z+forwardZ*this.range}};
  }
}
