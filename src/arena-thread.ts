import type { Member } from './coop';
import type { GameEvent, Point, Simulation } from './simulation';
import type { ArenaLayout } from './view';
import type { LabelRect } from './loot-labels';
import type { CameraFrame } from './camera';
import type { DriveFrame } from './drive-motion';

export interface ArenaFrame {
  view:Simulation;
  members:readonly Member[];
  layout:ArenaLayout;
  exclusions:LabelRect[];
  ratio:number;
  reducedMotion:boolean;
  camera:CameraFrame;
  controls:{aiming:boolean;aimAllowed:boolean;chaseYaw?:number;skillAim?:Point;skillPreview?:Point;kit:number;drive?:DriveFrame};
}
export type ArenaMessage={type:'start';canvas:OffscreenCanvas}|
  (ArenaFrame & {type:'frame';dt:number;events:GameEvent[]});
export type ArenaReply={type:'ready'|'failed'}|
  {type:'drawn';vehicles:{levels:number[];exhaust:number;marks:number};pixelRatio:number;drawCalls:number;triangles:number};

/** Keep the input canvas and its context available for an immediate fallback.
 * Only reveal the second surface once the worker has drawn a complete frame. */
export class ArenaThread {
  private worker?:Worker;
  private output?:HTMLCanvasElement;
  private disabled=false;
  private ready=false;
  private pending=0;
  private completed=0;
  private lastProgress=0;
  private elapsed=0;
  private events:GameEvent[]=[];
  frame?:Extract<ArenaReply,{type:'drawn'}>;
  get active(){return !!this.frame;}
  get available(){return !this.disabled;}

  takeCompleted(){
    const count=this.completed;
    this.completed=0;
    return count;
  }

  constructor(private input:HTMLCanvasElement,private create:()=>Worker){}

  private start(){
    if(typeof OffscreenCanvas==='undefined'||!this.input.transferControlToOffscreen){
      this.disabled=true;
      return;
    }
    const output=this.output=document.createElement('canvas');
    output.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0';
    output.setAttribute('aria-hidden','true');
    const canvas=output.transferControlToOffscreen();
    const worker=this.worker=this.create();
    const failed=()=>{if(this.worker===worker)this.fail();};
    worker.addEventListener('error',failed);
    worker.addEventListener('messageerror',failed);
    worker.onmessage=({data}:MessageEvent<ArenaReply>)=>{
      if(this.worker!==worker)return;
      this.lastProgress=performance.now();
      if(data.type==='failed'){this.fail();return;}
      if(data.type==='ready'){this.ready=true;return;}
      if(data.type==='drawn'){
        this.completed++;
        this.pending--;
        if(!this.active){
          output.style.opacity='1';
          this.input.style.opacity='0';
        }
        this.frame=data;
      }
    };
    this.input.after(output);
    this.lastProgress=performance.now();
    worker.postMessage({type:'start',canvas} satisfies ArenaMessage,[canvas]);
  }

  capture(events:readonly GameEvent[]){
    if(!this.ready)return;
    if(this.events.length+events.length>512){this.fail();return;}
    this.events.push(...events);
  }

  // At most two frames may be in flight. Drop superseded poses, never the
  // accumulated visual events or the time since the last submitted pose.
  submit(dt:number,frame:ArenaFrame){
    if(this.disabled)return false;
    try{
      if(!this.worker)this.start();
      if(!this.worker)return false;
      if(performance.now()-this.lastProgress>(this.active?1500:8000)){
        this.fail();return false;
      }
      if(!this.ready)return false;
      this.elapsed=Math.min(.1,this.elapsed+dt);
      if(this.pending<(this.active?2:1)){
        this.worker.postMessage({...frame,type:'frame',dt:this.elapsed,events:this.events} satisfies ArenaMessage);
        this.events.length=0;this.elapsed=0;this.pending++;
      }
      return this.active;
    }catch{
      this.fail();return false;
    }
  }

  private fail(){
    this.disabled=true;
    this.stop();
  }
  stop(){
    if(this.active)this.input.style.opacity='';
    this.worker?.terminate();
    this.output?.remove();
    this.output=this.worker=this.frame=undefined;
    this.completed=this.pending=this.elapsed=this.events.length=0;
    this.ready=false;
  }
}
