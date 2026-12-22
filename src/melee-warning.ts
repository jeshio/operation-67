import * as THREE from 'three';
import { boreSpec, FAULT, borePosition, tunnel, type Charge, blade, clamp01, DISC, drive, firstPassEnd, guiding, offset, sawBase, swingAt, wingStart, type Sweep } from './melee-shape';
import type { Operation } from './operation';
import type { Point } from './simulation';
import { deckHalfWidth, decks, markerHeight, type Surface } from './crossing-height';

const geometry=new THREE.BoxGeometry();
const danger=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,toneMapped:false,depthWrite:false});
const fill=new THREE.MeshBasicMaterial({color:0xff422b,transparent:true,opacity:.29,depthWrite:false,toneMapped:false});
const white=0xfff3ba,red=0xe72712,amber=0xffa21c;
// A single batch per layer. Geometry comes from the current path sent by the host.
export class GroundMarks {
  protected surface?:Surface;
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
  protected line(a:Point,b:Point,w:number,color?:number,elevation?:number,height=.018){
    const t=this.transform,m=color?this.marks:this.wash;
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    if(length<.002||m.count>=m.instanceMatrix.count)return;
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2;
    t.position.set(x,elevation??markerHeight(this.surface,x,z,Math.hypot(w,length)/2,color ? 0.145 : 0.105),z);
    t.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);
    t.scale.set(w,height,length+.012);t.updateMatrix();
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
  private excavator(m:Charge,t:number,reduced:boolean){
    const b=m.bore!,B=boreSpec(b.variant),locked=t>=m.lock,stop=drive(m,m.end),base=borePosition(m,t);
    const progress=clamp01((t-m.lock)/(m.fire-m.lock));
    const c=locked?red:amber,w=locked ? 0.19 : 0.14;
    if(b.mode==='bridge'){
      if(t>=m.fire)return;
      const {x,z,halfDepth:h}=decks[b.deck!];
      for(const side of [-1,1]){
        const at=(d:number,v=0)=>({x:x+d*side,z:z+v});
        for(let j=0;j<10;j++){
          const d=j*deckHalfWidth/10,end=(j+1)*deckHalfWidth/10;
          this.line(at(d),at(end),2*h);
          for(const edge of [-h,h])this.line(at(d,edge),at(end,edge),.19,j<progress*10?white:red);
        }
        this.line(at(deckHalfWidth,-h),at(deckHalfWidth,h),.17,red);
        for(const d of [1,2.5,4])for(const v of [-1.35,1.35])
          this.arrow(at(d,v),side*Math.PI/2,white);
      }
      return;
    }
    if(b.mode==='fault'&&locked){
      // The outside band is a second impact. Leave the safe shoulder unpainted.
      const active=t>=m.fire,f=clamp01((t-m.fire)/FAULT.delay),n=40;
      const at=(j:number,r:number)=>offset(m.origin,j*2*Math.PI/n,r);
      const middle=(FAULT.inner+FAULT.outer)/2;
      for(let j=0;j<n;j++){
        if(!active&&j%2)continue;
        const tint=!active?amber:j<f*n?white:red;
        for(const radius of [FAULT.inner,FAULT.outer])this.line(at(j,radius),at(j+1,radius),active ? 0.18 : 0.11,tint);
        if(active){
          this.line(at(j,middle),at(j+1,middle),FAULT.outer-FAULT.inner);
          if(j%4===0)this.arrow(at(j,FAULT.inner+.44),j*2*Math.PI/n+Math.PI,white);
        }
      }
    }
    if(tunnel(b.mode)&&t<m.fire){
      if(b.mode==='ford'&&locked){
        const d=Math.hypot(m.origin.x-base.x,m.origin.z-base.z);
        const a=Math.atan2(m.origin.x-base.x,m.origin.z-base.z);
        for(const sign of [-1,1]){
          const p=offset(base,a+Math.PI/2,sign*B.mound);
          for(let i=0;i<d-B.blast;i+=1.25)this.line(offset(p,a,i),offset(p,a,i+.7),.12,amber);
        }
        for(let i=1;i<d-B.blast;i+=2.3)this.arrow(offset(base,a,i),a,white);
      }
      if(t>=m.start+B.dig||b.mode==='ford'&&locked){
        const a=Math.atan2(m.origin.x-base.x,m.origin.z-base.z);
        const edge=(i:number)=>offset(base,a+Math.PI*i/12,B.mound);
        for(let i=-8;i<8;i++)this.line(edge(i),edge(i+1),.19,amber);
        for(const d of [.55,1.1])this.arrow(offset(base,a,d+B.mound),a,d>.6?amber:white);
        const ring=(j:number,r:number)=>offset(m.origin,Math.PI*j/16,r);
        for(let i=0;i<32;i++){
          if(locked||i%2===0)this.line(ring(i,B.blast),ring(i+1,B.blast),w,i<progress*32?white:c);
          if(i%8===0)this.arrow(ring(i,B.blast+.68),Math.PI*i/16,white);
        }
        // Fissures grow inwards after lock, never outside the blast radius.
        if(locked)for(let i=0;i<9;i++){
          const j=i*32/9+.73,depth=reduced?1:clamp01((progress-i%3*.11)*1.4);
          const p=ring(j,B.blast-.13),bend=ring(j+.83*depth,B.blast-depth*(.84+i%3*.24));
          const q=ring(j-depth*.55,B.blast-depth*(1.44+i%4*.33));
          this.line(p,bend,.14,0x642e1a);
          this.line(bend,q,.09,0x642e1a);
          if(i%2)this.line(bend,ring(j+1.93*depth,B.blast-depth*1.72),.08,0x642e1a);
        }
        if(locked)for(let i=-9;i<=9;i++){
          const x=i*B.blast/10,z=Math.sqrt(B.blast**2-x*x);
          this.line({x:m.origin.x+x,z:m.origin.z-z},{x:m.origin.x+x,z:m.origin.z+z},B.blast*.2);
        }
      }
    }
    if(m.length&&t<wingStart(m)&&(!tunnel(b.mode)||t>=m.start+B.dig)){
      const at=(d:number,x=0)=>offset(offset(m.origin,m.angle,d),m.angle+Math.PI/2,x);
      const nose=m.length+B.tip+B.bit;
      if(locked){
        this.line(m.origin,stop,2*B.radius);
        this.line(stop,at(nose),2*B.bit);
      }
      for(const sign of [-1,1]){
        const x=sign*B.radius;
        this.line(at(0,x),at(m.length,x),w,c);
        this.line(at(0,x),at(m.length*progress,x),w,white);
        for(let j=0;j<8;j++){
          const arc=(k:number)=>offset(stop,m.angle+sign*k*Math.PI/16,B.radius);
          this.line(arc(j),arc(j+1),w,c);
        }
        this.line(at(m.length+B.radius-.25,sign*B.bit),at(nose,sign*B.bit),w,c);
      }
      this.line(at(nose,-B.bit),at(nose,B.bit),w,c);
      for(let i=1;i<nose;i+=1.65)this.arrow(at(i),m.angle,locked?white:amber);
    }
    m.wings.forEach((len,i)=>{
      if(len<=B.radius)return;
      const a=m.angle+(i?1:-1)*Math.PI/2;
      const tip=offset(stop,a,len);
      for(const side of [-1,1]){
        const q=offset(stop,m.angle,side*B.width);
        this.line(offset(q,a,B.radius),offset(q,a,len),w,t>=wingStart(m)?white:amber);
      }
      this.arrow(tip,a,white);
      if(locked)this.line(offset(stop,a,B.radius),tip,B.width*2);
      if(b.variant===1&&t>=wingStart(m)){
        const blade=offset(stop,a,len*clamp01((t-wingStart(m))/B.push));
        this.line(offset(blade,m.angle,-B.width),offset(blade,m.angle,B.width),.21,white);
      }
    });
  }
  update(op:Operation,reduced:boolean,surface?:Surface){
    this.surface=surface;
    const m=op.melee,t=op.tick;
    this.marks.count=this.wash.count=0;
    this.root.visible=!!m&&t<m.end;
    if(!m||!this.root.visible)return;
    if(m.kind==='saw')this.mill(m,t,t>=m.lock ? 0.13 : 0.075,reduced);
    else this.excavator(m,t,reduced);
    this.flush();
  }
}
