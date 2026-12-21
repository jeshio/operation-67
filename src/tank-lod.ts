import type { TankDetail } from './tank-model';
import type { BattleCamera } from './camera';
import type { Point } from './simulation';
import { Vector3 } from 'three';

export interface DetailBudget {
  emergency?:boolean;
  allies:number;
  opponents:number;
  animation:number;
  suspension:number;
  exhaust:number;
  spray:number;
  marks:number;
}
export const desktopBudget:DetailBudget={allies:3,opponents:12,animation:16,suspension:16,exhaust:16,spray:16,marks:16};

type Entry={
  id:number; seen:number; detail:TankDetail; pending:TankDetail; since:number; hold:number;
  friendly:boolean; local:boolean; visible:boolean; score:number; rank:number; wanted:TankDetail;
};

export function screenDetail(width:number,current:TankDetail):TankDetail{
  if(width>=(current===0?27:32))return 0;
  return width>=(current===2?22:18)?1:2;
}

// The camera and displayed poses must belong to the same frame, including in the drawing worker.
export class TankLod {
  private entries=new Map<number,Entry>();
  private candidates:Entry[]=[];
  private serial=0;
  private center=new Vector3();
  private time=0;
  private cut=true;
  private perspective?:boolean;
  reset(){
    this.entries.clear();
    this.candidates.length=0;
    this.perspective=undefined;
    this.time=0;
  }
  begin(camera:BattleCamera,dt:number){
    const perspective='fov' in camera;
    this.cut=perspective!==this.perspective;
    this.perspective=perspective;
    this.candidates.length=0;
    this.serial++;
    this.time+=dt;
  }
  consider(camera:BattleCamera,width:number,pose:Point,height:number,scale:number,id:number,
    local:boolean,friendly:boolean,distance:number){
    const p=this.center.set(pose.x,height,pose.z).applyMatrix4(camera.matrixWorldInverse);
    const depth=-p.z;
    // Projection includes orthographic zoom. Use CSS pixels so dynamic resolution cannot feed back into LOD.
    const pixels=1.97*scale*width*.5*camera.projectionMatrix.elements[0]/
      (this.perspective?Math.max(camera.near,depth):1);
    p.applyMatrix4(camera.projectionMatrix);
    const radius=pixels*1.6/width;
    const visible=depth>camera.near&&depth<camera.far&&Math.abs(p.x)<1+radius&&
      Math.abs(p.y)<1+radius*camera.projectionMatrix.elements[5]/camera.projectionMatrix.elements[0];
    let v=this.entries.get(id);
    if(!v){
      v={id,seen:0,detail:1,pending:1,since:0,hold:0,friendly,local,visible:false,score:0,rank:Infinity,wanted:1};
      this.entries.set(id,v);
    }
    v.seen=this.serial;
    v.local=local;
    v.friendly=friendly;
    v.rank=Infinity;
    if(!visible){
      v.visible=false;
      v.detail=v.pending=2;
      return;
    }
    const current=this.cut||!v.visible?1:v.detail;
    v.wanted=local?0:screenDetail(pixels,current);
    if(!this.perspective&&!local&&pixels>=29&&distance<(current===0?9:6))v.wanted=0;
    const center=1/(1+.35*p.x*p.x+.2*p.y*p.y);
    // Favour incumbents at a contested cutoff. A stable ID breaks exact ties.
    v.score=local?Infinity:pixels*center*(current===0?1.18:1)*(friendly?1.08:1)/(1+distance*.018);
    this.candidates.push(v);
  }
  resolve(budget:DetailBudget){
    for(const [id,v] of this.entries)if(v.seen!==this.serial)this.entries.delete(id);
    this.candidates.sort((a,b)=>b.score-a.score||a.id-b.id);
    let allies=budget.allies,enemies=budget.opponents,changes=2,rank=0;
    for(const v of this.candidates){
      let target:TankDetail=v.local&&budget.emergency?1:v.wanted;
      if(!v.local&&target===0){
        if(v.friendly?allies<=0:enemies<=0)target=1;
        else if(v.friendly)allies--;
        else enemies--;
      }
      if(!v.visible||this.cut||v.local){
        v.detail=v.pending=target;
        v.hold=this.time+.5;
      }else{
        if(v.pending!==target){v.pending=target;v.since=this.time;}
        if(target!==v.detail&&this.time>=v.hold&&this.time-v.since>=.18&&changes>0){
          v.detail=target;
          v.hold=this.time+.5;
          changes--;
        }
      }
      v.visible=true;
      if(v.detail<2)v.rank=rank++;
    }
    // Enforce hard caps even when the outgoing vehicle is still inside its hold period.
    allies=budget.allies;enemies=budget.opponents;
    for(const v of this.candidates){
      if(v.detail!==0||v.local)continue;
      if((v.friendly?allies--:enemies--)<=0){
        v.detail=v.pending=1;
        v.hold=this.time+.5;
      }
    }
  }
  counts(){
    const levels=[0,0,0];
    for(const v of this.candidates)levels[v.detail]++;
    return levels;
  }
  get(id:number){return this.entries.get(id);}
}
