import { BALANCE, CONFIG } from './config';
import type { MotionPose } from './motion';
import { clamp } from './view';

// Calculated from the displayed hull once per frame. The drawing worker can
// skip frames without changing the suspension or the engine heard by the driver.
export interface DriveFrame {
  pitch:number;
  roll:number;
  heave:number;
  speed:number;
  forward:number;
  turn:number;
  spray:number;
  dashAge:number;
  dashYaw:number;
}

export const waveDuration=BALANCE.dash.duration+.27;

// Exact step of a damped spring with a constant target over the frame.
class Spring {
  value=0;
  private velocity=0;
  reset(){this.value=this.velocity=0;}
  step(target:number,dt:number){
    const x=this.value-target,v=this.velocity;
    const decay=Math.exp(-13*dt),cos=Math.cos(16*dt),sin=Math.sin(16*dt)/16;
    this.value=target+decay*(x*cos+(v+13*x)*sin);
    this.velocity=decay*(v*cos-(13*v+(13*13+16*16)*x)*sin);
    return this.value;
  }
}

export class DriveMotion {
  private readonly pitch=new Spring();
  private readonly roll=new Spring();
  private readonly heave=new Spring();
  private previous?:MotionPose;
  private vx=0;private vz=0;
  private slowX=0;private slowZ=0;
  private distance=0;
  private dashing=false;
  private frame:DriveFrame={pitch:0,roll:0,heave:0,speed:0,forward:0,turn:0,spray:0,dashAge:waveDuration,dashYaw:0};

  reset(){
    this.previous=undefined;
    this.vx=this.vz=this.slowX=this.slowZ=this.distance=0;
    this.pitch.reset();this.roll.reset();this.heave.reset();
    this.dashing=false;
    const f=this.frame;
    f.pitch=f.roll=f.heave=f.speed=f.forward=f.turn=f.spray=0;
    f.dashAge=waveDuration;
  }

  update(pose:MotionPose,dt:number,dashTime:number){
    const yaw=pose.bodyAngle??0,f=this.frame,last=this.previous;
    const dx=pose.x-(last?.x??pose.x),dz=pose.z-(last?.z??pose.z);
    const travel=Math.hypot(dx,dz);
    // Respawn, room handoff and large prediction corrections are not impacts.
    if(!last||last.id!==pose.id||travel>Math.max(1.2,dt*34+.4)){
      this.reset();
      this.previous={...pose};
      return f;
    }
    if(dt<=0)return f;
    const angle=yaw-(last.bodyAngle??yaw);
    last.x=pose.x;last.z=pose.z;last.bodyAngle=yaw;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    const fast=1-Math.exp(-dt/.045),slow=1-Math.exp(-dt/.16);
    const scale=1/Math.max(dt,travel/36);
    this.vx+=(dx*scale-this.vx)*fast;
    this.vz+=(dz*scale-this.vz)*fast;
    this.slowX+=(dx*scale-this.slowX)*slow;
    this.slowZ+=(dz*scale-this.slowZ)*slow;
    f.speed=Math.hypot(this.vx,this.vz);
    f.forward=this.vx*sin+this.vz*cos;
    f.turn+=(clamp(Math.atan2(Math.sin(angle),Math.cos(angle))/dt,-6,6)-f.turn)*(1-Math.exp(-dt/.08));

    // Difference of two smoothed velocities approximates acceleration without
    // turning the 60 Hz simulation steps into shocks on a 120 Hz display.
    const ax=this.vx-this.slowX,az=this.vz-this.slowZ;
    const surge=clamp((ax*sin+az*cos)/2.8,-1,1);
    const lateral=clamp((ax*cos-az*sin)/2,-1,1);
    this.distance+=travel;
    const moving=clamp(f.speed/CONFIG.player.speed,0,1);
    const tread=moving*Math.sin(this.distance*5.2);
    f.pitch=this.pitch.step(-.061*surge+.009*tread,dt);
    f.roll=this.roll.step(.084*lateral,dt);
    f.heave=this.heave.step(.019*tread-.036*Math.abs(surge)-.018*Math.abs(lateral),dt);
    f.spray=clamp(.85*Math.abs(surge)+Math.abs(lateral)+.14*Math.abs(f.turn),0,1);
    if(dashTime>0&&!this.dashing){
      f.dashAge=0;
      f.dashYaw=travel>.001?Math.atan2(dx,dz):yaw;
    }else f.dashAge=Math.min(waveDuration,f.dashAge+dt);
    this.dashing=dashTime>0;
    return f;
  }
}

export function engineNote(drive:DriveFrame){
  const load=clamp((drive.speed+.75*Math.abs(drive.turn))/CONFIG.player.speed,0,1);
  const boost=clamp((drive.speed-CONFIG.player.speed)/(BALANCE.dash.speed-CONFIG.player.speed),0,1);
  return {hz:34+29*load+38*boost,gain:.045+.08*load+.02*boost};
}

// Presentation only. The sight, engine sound and barrel use the original driver frame.
const response={
  assault:[1.14,1,1.24],guardian:[.74,.68,.85],engineer:[.94,.95,1],
  scout:[1.04,1.18,.82],artillery:[.85,.8,1.55],
} as const;
export class Suspension {
  private drive=new DriveMotion();
  private visual:DriveFrame={pitch:0,roll:0,heave:0,speed:0,forward:0,turn:0,spray:0,dashAge:waveDuration,dashYaw:0};
  private pose:MotionPose={id:0,x:0,z:0};
  private enabled=false;
  reset(){
    if(this.enabled)this.drive.reset();
    this.enabled=false;
  }
  sample(t:import('./simulation').Tank,at:MotionPose,yaw:number,time:number,dt:number,
    driver?:DriveFrame,heavy=false){
    if(driver)this.reset();
    this.enabled=true;
    const p=this.pose;
    p.id=t.id;p.x=at.x;p.z=at.z;p.bodyAngle=yaw;
    const f=Object.assign(this.visual,driver??this.drive.update(p,dt,0));
    const profile=t.role?response[t.role]:undefined;
    const angle=(at.angle??yaw)-yaw;
    const recoil=t.recoil*.031*(profile?.[2]??1);
    const vibration=.0025*Math.sin(time*36+t.id)*Math.max(0,1-f.speed/3);
    f.pitch=f.pitch*(profile?.[0]??(heavy ? 0.72 : 1))-Math.cos(angle)*recoil+vibration;
    f.roll=f.roll*(profile?.[1]??(heavy ? 0.68 : 1))+Math.sin(angle)*recoil;
    return f;
  }
}
