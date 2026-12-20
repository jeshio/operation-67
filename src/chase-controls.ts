import type { Tank } from './simulation';
import type { StickVector } from './touch-state';
import { clamp } from './view';

// A small sideways deviation while pushing either stick forward is common.
const axis=(n:number)=>Math.sign(n)*clamp((Math.abs(n)-.08)/.92,0,1);
const radians=Math.PI/180;
const reverseCos=Math.cos(25*radians);

/** Aim is independent of hull steering and never measured from the turning camera. */
export class ChaseControls {
  private bearing?:number;
  private moveOrigin?:number;
  private mouseTurn=0;
  private range=12;

  reset(){
    this.bearing=undefined;
    this.releaseMove();
    this.mouseTurn=0;
    this.range=12;
  }
  releaseMove(){this.moveOrigin=undefined;}
  readTouch(tank:Pick<Tank,'angle'|'bodyAngle'|'x'|'z'>,move:StickVector,stick:StickVector|undefined,dt:number){
    // Use the view at the start of this gesture. Aiming with the other thumb
    // must not curve a straight drive or make a held sideways stick spin forever.
    const view=this.bearing??tank.angle;
    const drive=this.read(tank,0,0,stick,dt);
    const length=Math.hypot(move.x,move.y),speed=axis(length);
    if(!speed){
      this.releaseMove();
      return drive;
    }
    this.moveOrigin??=view;
    if(move.y>=length*reverseCos){
      drive.z=-speed;
      return drive;
    }
    const direction=Math.atan2(move.x,-move.y);
    const target=this.moveOrigin-direction;
    const delta=tank.bodyAngle-target;
    const error=Math.atan2(Math.sin(delta),Math.cos(delta));
    // Turn in place for sharp changes, then accelerate into the chosen heading.
    // Ease steering near the target so a held stick settles even at low FPS.
    drive.x=Math.abs(error)<.1*radians?0:clamp(error/(12*radians),-1,1);
    drive.z=speed*clamp(2*Math.cos(error)-1,0,1);
    return drive;
  }
  mouse(dx:number,dy:number){
    // Mouse displacement is already integrated over time. Vertical movement
    // adjusts the target distance for artillery and ground-targeted skills.
    this.mouseTurn+=dx*.24*radians;
    this.range=clamp(this.range-dy*.045,2,17);
  }
  read(tank:Pick<Tank,'angle'|'x'|'z'>,steer:number,throttle:number,stick:StickVector|undefined,dt:number){
    const elapsed=clamp(dt,0,.1);
    // +X on screen is clockwise, i.e. decreasing atan2(x,z) in this world.
    this.bearing=(this.bearing??tank.angle)-this.mouseTurn;
    this.mouseTurn=0;
    if(stick){
      this.bearing-=axis(stick.x)*150*radians*elapsed;
      this.range=clamp(Math.hypot(stick.x,stick.y)*17,2,17);
    }
    return {
      tankDrive:true as const,x:axis(steer),z:axis(throttle),
      aim:{x:tank.x+Math.sin(this.bearing)*this.range,z:tank.z+Math.cos(this.bearing)*this.range},
    };
  }
}
