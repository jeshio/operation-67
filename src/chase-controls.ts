import type { Tank } from './simulation';
import type { StickVector } from './touch-state';
import { clamp } from './view';

type ViewTank=Pick<Tank,'angle'|'x'|'z'>;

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
    // A swipe across the short side turns through 180° in either orientation.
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
  readTouch(tank:ViewTank,move:StickVector){
    // Rotate the stick into world space using this frame's gun and camera.
    // TouchState already applies the radial dead zone and limits the magnitude.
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
