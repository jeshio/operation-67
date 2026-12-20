import type { Tank } from './simulation';
import type { StickVector } from './touch-state';
import { clamp } from './view';

// Ignore small sideways deviations while aiming straight ahead.
const axis=(n:number)=>Math.sign(n)*clamp((Math.abs(n)-.08)/.92,0,1);
const radians=Math.PI/180;
type ViewTank=Pick<Tank,'angle'|'x'|'z'>;

/** Aim is independent of hull steering and never measured from the turning camera. */
export class ChaseControls {
  private bearing?:number;
  private mouseTurn=0;
  private range=12;

  reset(){
    this.bearing=undefined;
    this.mouseTurn=0;
    this.range=12;
  }
  readTouch(tank:ViewTank,move:StickVector,stick:StickVector|undefined,dt:number){
    // Rotate the stick into world space using this frame's gun and camera.
    // TouchState already applies the radial dead zone and limits the magnitude.
    const {forwardX,forwardZ,aim}=this.sight(tank,stick,dt);
    const forward=-move.y,right=move.x;
    return {x:forward*forwardX-right*forwardZ,z:forward*forwardZ+right*forwardX,aim};
  }
  mouse(dx:number,dy:number){
    // Mouse displacement is already integrated over time. Vertical movement
    // adjusts the target distance for artillery and ground-targeted skills.
    this.mouseTurn+=dx*.24*radians;
    this.range=clamp(this.range-dy*.045,2,17);
  }
  readKeyboard(tank:ViewTank,steer:number,throttle:number){
    return {tankDrive:true as const,x:axis(steer),z:axis(throttle),aim:this.sight(tank).aim};
  }
  private sight(tank:ViewTank,stick?:StickVector,dt=0){
    const elapsed=clamp(dt,0,.1);
    // +X on screen is clockwise, i.e. decreasing atan2(x,z) in this world.
    this.bearing=(this.bearing??tank.angle)-this.mouseTurn;
    this.mouseTurn=0;
    if(stick){
      this.bearing-=axis(stick.x)*150*radians*elapsed;
      this.range=clamp(Math.hypot(stick.x,stick.y)*17,2,17);
    }
    const forwardX=Math.sin(this.bearing),forwardZ=Math.cos(this.bearing);
    return {forwardX,forwardZ,aim:{x:tank.x+forwardX*this.range,z:tank.z+forwardZ*this.range}};
  }
}
