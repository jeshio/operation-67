import * as THREE from 'three';
import { blade, clamp01, DISC, drive, firstPassEnd, guiding, offset, sawBase, RAM, swingAt, wingStart, type Sweep } from './melee-shape';
import type { Operation } from './operation';
import type { Point } from './simulation';

const geometry=new THREE.BoxGeometry();
const danger=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,toneMapped:false,depthWrite:false});
const fill=new THREE.MeshBasicMaterial({color:0xff422b,transparent:true,opacity:.29,depthWrite:false,toneMapped:false});
const white=0xfff3ba,red=0xe72712,amber=0xffa21c;
// A single batch per layer. Geometry comes from the current path sent by the host.
export class GroundMarks {
  root=new THREE.Group();
  marks=new THREE.InstancedMesh(geometry,danger,240);
  wash=new THREE.InstancedMesh(geometry,fill,64);
  private transform=new THREE.Object3D();
  private tint=new THREE.Color();
  constructor(){
    this.root.add(this.wash,this.marks);
    this.marks.renderOrder=5;this.wash.renderOrder=4;
    for(const m of [this.marks,this.wash]){m.frustumCulled=false;m.count=0;}
  }
  protected line(a:Point,b:Point,w:number,color?:number){
    const t=this.transform,m=color?this.marks:this.wash;
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    if(length<.002||m.count>=m.instanceMatrix.count)return;
    t.position.set((a.x+b.x)/2,color?.145:.105,(a.z+b.z)/2);
    t.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);
    t.scale.set(w,.018,length+.012);t.updateMatrix();
    m.setMatrixAt(m.count,t.matrix);
    if(color)m.setColorAt(m.count,this.tint.setHex(color));
    m.count++;
  }
  protected arrow(p:Point,a:number,c:number){
    for(const side of [-1,1])this.line(p,offset(p,a+Math.PI+side*.63,.47),.13,c);
  }
  protected flush(){
    this.marks.instanceMatrix.needsUpdate=this.wash.instanceMatrix.needsUpdate=true;
    if(this.marks.instanceColor)this.marks.instanceColor.needsUpdate=true;
  }
}
export class MeleeWarning extends GroundMarks {
  private mill(m:Sweep,t:number,width:number,reduced:boolean){
    const locked=t>=m.lock,reverse=m.repeat&&t>=firstPassEnd(m);
    const tip=swingAt(m,t),progress=clamp01((t-m.lock)/(m.fire-m.lock));
    const path=Array.from({length:DISC.sweep+1},(_,i)=>blade(m,i/DISC.sweep,reverse));
    const tangent=(i:number)=>{
      const a=path[Math.max(0,i-1)],b=path[Math.min(DISC.sweep,i+1)];
      return Math.atan2(b.x-a.x,b.z-a.z);
    };
    const edge=(i:number,side:number)=>offset(path[i],tangent(i)+Math.PI/2,side*DISC.radius);
    const color=reverse?amber:red;
    for(let i=0;i<DISC.sweep;i++){
      const u=i/DISC.sweep;
      const spent=t>=m.fire&&(reverse?u>tip:(i+1)/DISC.sweep<tip);
      if(spent&&(!m.repeat||reverse)){
        if(!reduced&&Math.abs(u-tip)<.15)this.line(path[i],path[i+1],.085,amber);
        continue;
      }
      const c=locked&&u<=progress&&!reverse&&!spent?white:spent?amber:color;
      for(const k of [-1,1])this.line(edge(i,k),edge(i+1,k),width,c);
      if(locked){
        this.line(path[i],path[i+1],DISC.radius*2);
        if(i%5===2)this.line(edge(i,-.76),edge(i+1,.76),.066,color);
      }
      if(i%11===6)this.arrow(path[i],tangent(i)+(reverse||spent?Math.PI:0),reverse||spent?amber:white);
      if(!reverse&&m.mill.back&&i%2===0){
        const outer=(j:number)=>{
          const b=blade(m,j/DISC.sweep,true);
          return offset(b,b.angle,DISC.radius);
        };
        this.line(outer(i),outer(i+1),.08,amber);
      }
    }
    for(const i of [0,DISC.sweep]){
      if(t>=m.fire&&!m.repeat&&i===0||reverse&&i===DISC.sweep&&tip<1)continue;
      const arc=(j:number)=>offset(path[i],tangent(i)+(i?0:Math.PI)+Math.PI*(j/10-.5),DISC.radius);
      for(let j=0;j<10;j++)this.line(arc(j),arc(j+1),width,color);
    }
    if(m.repeat&&!reverse)this.arrow(path[11],tangent(11)+Math.PI,amber);
    // Twin lights point along the chassis correction, separate from the
    // arrows on the blade path. Both stay legible with motion reduced.
    const home=m.mill.home;
    if(home&&guiding(m,t)){
      const base=sawBase(m,tip,reverse),dx=m.origin.x-home.x,dz=m.origin.z-home.z;
      const heading=Math.hypot(dx,dz)>.06?Math.atan2(dx,dz):m.angle;
      for(const side of [-1,1]){
        const point=offset(offset(base,heading,2.08),heading+Math.PI/2,side*.88);
        this.arrow(point,heading,amber);
      }
    }
    if(m.mill.travel>1){
      const end=offset(m.origin,m.angle,m.mill.travel);
      for(const side of [-1,1]){
        const a=offset(m.origin,m.angle+Math.PI/2,side*1.24);
        const b=offset(end,m.angle+Math.PI/2,side*1.24);
        this.line(a,b,.07,amber);this.arrow(b,m.angle,amber);
      }
    }
  }
  update(op:Operation,reduced:boolean){
    const m=op.melee,t=op.tick;
    this.marks.count=this.wash.count=0;
    this.root.visible=!!m&&t<m.end;
    if(!m||!this.root.visible)return;
    const locked=t>=m.lock,active=t>=m.fire;
    const progress=clamp01((t-m.lock)/(m.fire-m.lock));
    const width=locked?.13:.075;
    if(m.kind==='saw'){
      this.mill(m,t,width,reduced);
    }else{
      const at=(d:number,side=0)=>offset(offset(m.origin,m.angle,d),m.angle+Math.PI/2,side);
      const stop=drive(m,wingStart(m)),nose=m.length+RAM.tip+RAM.bit;
      if(t<wingStart(m)){
        if(locked){
          this.line(m.origin,stop,RAM.radius*2);
          this.line(stop,at(nose),RAM.bit*2);
        }
        for(const sign of [-1,1]){
          const x=sign*RAM.radius;
          this.line(at(0,x),at(m.length,x),width,red);
          this.line(at(0,x),at(m.length*progress,x),width,white);
          for(let i=0;i<8;i++){
            const p=(i:number)=>offset(stop,m.angle+sign*Math.PI*i/16,RAM.radius);
            this.line(p(i),p(i+1),width,red);
          }
          this.line(at(m.length+1,sign*RAM.bit),at(nose,sign*RAM.bit),width,red);
        }
        this.line(at(nose,-RAM.bit),at(nose,RAM.bit),width,red);
        for(let i=1;i<m.length;i+=1.6)this.arrow(at(i),m.angle,active?white:amber);
      }
      m.wings.forEach((length,i)=>{
        if(length<=RAM.radius)return;
        const dir=m.angle+(i?1:-1)*Math.PI/2;
        for(const sign of [-1,1]){
          const p=offset(stop,m.angle,sign*RAM.width);
          this.line(offset(p,dir,RAM.radius),offset(p,dir,length),.085,amber);
        }
        this.arrow(offset(stop,dir,length),dir,amber);
        if(t>=wingStart(m)){
          const p=offset(stop,dir,length*(t-wingStart(m))/RAM.push);
          this.line(offset(p,m.angle,RAM.width),offset(p,m.angle,-RAM.width),.2,white);
        }
      });
      if(!reduced&&active){
        const cur=drive(m,t);
        for(const side of [-.85,.85])this.line(at(0,side),offset(cur,m.angle+Math.PI/2,side),.24,0x654537);
      }
    }
    this.flush();
  }
}
