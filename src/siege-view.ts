import * as THREE from 'three';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { coverHitTime } from './tank-shape';
import { plinthId } from './launch-table';
import { StreetMeshes } from './street-models';
import { CitadelRays } from './citadel-rays';
import { WalkerView } from './walker-view';
import { centerAt, chassisHeight, overheat, venting } from './walker-shape';
import { miniature } from './miniature';
import { BAY, bayRelease, repairStatus, FAN, fanPorts, fanShift, firingPoint, firingWindow, gateLift, gunCenter, mechanism, mount, muzzle, polar, schedule,
  SIEGE, supportingOrder, type Siege, type SiegeOrder } from './siege-shape';

const cyan=0x67f5ff, hot=0xff4619, gold=0xffbc27, white=0xfff8bf, ink=0x141f35;
const stripe=new THREE.BoxGeometry();
const warning=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,depthTest:false,opacity:.82,toneMapped:false});

function fanMounts(armor:THREE.Material){
  // A single instanced mesh shares the keep's cutaway when a driver
  // passes behind the raised gun deck.
  const gun=miniature('citadel-fan',m=>{
    const steel=0x536884,edge=0x8eacc3;
    m.block(ink,0,0,-2.54,1.26,1.17,3.68,.19,.09);
    m.block(steel,0,0,-1.13,1.66,1.52,2.85,.29,.12);
    m.block(0xeaf1ed,0,.77,-1.18,1.36,.25,2.27,.17,.09);
    for(let j=0;j<4;j++)m.block(ink,0,.9,-1.91+j*.25,.92,.05,.13);
    for(const side of [-1,1]){
      m.drum(ink,.67*side,.01,.08,.23,1.98,'z');
      m.drum(gold,.67*side,.01,.71,.25,.21,'z');
    }
    m.drum(ink,0,0,.96,.51,2.28,'z',12);
    m.drum(edge,0,0,.39,.65,.57,'z',12);
    m.drum(gold,0,0,.79,.58,.19,'z',12);
    m.drum(steel,0,0,2.03,.69,.79,'z',12);
    m.drum(edge,0,0,2.41,.62,.09,'z',12);
    m.drum(ink,0,0,2.47,.49,.08,'z',12);
  },armor);
  const mesh=new THREE.InstancedMesh(gun.geometry,armor,fanPorts.length);
  mesh.frustumCulled=false;mesh.receiveShadow=true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

// The ground traces must stay readable across the far side of the keep.
// Only the thin stripe and its direction markers draw over the silhouette.
export class SiegeView extends StreetMeshes {
  private marks=new THREE.InstancedMesh(stripe,warning,512);
  private obj=new THREE.Object3D();
  private tint=new THREE.Color();
  private mounts:THREE.InstancedMesh;
  private rays=new CitadelRays();
  private walker=new WalkerView((c,p,a,w,d)=>this.mark(c,{x:p.x-this.root.position.x,z:p.z-this.root.position.z},a,w,d),this.rays);
  constructor(armor:THREE.Material){
    super();
    this.mounts=fanMounts(armor);
    this.root.add(this.mounts,this.walker.root,this.rays.mesh);
    this.marks.renderOrder=6;this.marks.frustumCulled=false;
    this.root.add(this.marks);
  }
  private mark(color:number,p:Point,angle:number,w:number,d:number,height=.18){
    const m=this.marks,o=this.obj;
    if(m.count>=m.instanceMatrix.count)return;
    o.position.set(p.x,height-this.root.position.y,p.z);o.scale.set(w,.04,d);o.rotation.y=angle;
    o.updateMatrix();m.setMatrixAt(m.count,o.matrix);m.setColorAt(m.count++,this.tint.setHex(color));
  }
  private arc(angle:number,r:number,span:number,color:number,thick:number,n=10){
    for(let j=0;j<n;j++){
      const a=angle+span*((j+.5)*2/n-1);
      this.mark(color,polar(a,r),a,r*span*1.85/n,thick);
    }
  }
  private paintLane(s:Simulation,a:SiegeOrder,t:number,still:boolean){
    const {lock,fire,end,index}=firingWindow(a,t);
    if(t>=end||a.kind==='rockets')return;
    const fixed=t>=lock,c=fixed?0xff452c:gold;
    const burst=a.kind==='burst',fan=a.kind==='sweep';
    if(fan&&(t<lock-14||t>fire))return;
    const offsets=fan?fanPorts:burst?[-.116,.116]:[0];
    offsets.forEach(offset=>{
      const angle=a.angle+offset+(fan?fanShift(a)*index:0),p=firingPoint(a,angle,index%2);
      const x=Math.sin(angle),z=Math.cos(angle);
      const at=(r:number)=>({x:p.x+x*r,z:p.z+z*r});
      const far=at(55);
      const {halfWidth:w,halfDepth:h}=s.arenaBounds;
      let reach=Math.min(55,(w-Math.sign(x)*p.x)/Math.abs(x),(h-Math.sign(z)*p.z)/Math.abs(z));
      if(burst)for(const o of s.obstacles)if(o.id<plinthId){
        const f=coverHitTime(p,far,o,.12);
        if(f!==undefined)reach=Math.min(reach,55*f);
      }
      this.mark(c,at(reach/2),angle,fixed ? .19 : .09,reach);
      const advance=still?0:Math.min(1,Math.max(0,(t-lock)/(fire-lock)));
      this.rays.trace(p,at(reach),burst?1.27:.91,c,fixed ? .64+.29*advance : .35);
      for(let r=1+advance*2;r<reach;r+=5){
        const q=at(r);
        for(const side of [-1,1])this.mark(fixed?white:c,
          {x:q.x+side*z*.23,z:q.z-side*x*.23},angle-side*.78,.12,.67);
      }
    });
  }
  private garage(v:Siege,t:number,still:boolean,disabled:boolean){
    const b=v.bay,open=b?gateLift(b,t):0,blink=still||Math.floor(t/7)%2===0;
    this.put('box',0x0a1422,0,1.28,9.96,3.65,2.52,.1);
    for(const side of [-1,1]){
      this.put('box',0x263c53,side*1.93,1.27,10.16,.45,2.54,1.02);
      this.put('lit',!b?ink:blink===(side>0)?0xff5215:gold,side*1.95,2.73,10.39,.42,.29,.4);
      this.put('lit',disabled?hot:b?gold:ink,side*1.72,1.3,10.64,.12,2.13,.14);
      if(!open)continue;
      this.put('box',ink,side*.76,.088,10.33+open*1.94,.65,.17,open*3.9);
      for(let j=0;j<8;j++){
        const z=10.49+open*j*.47;
        this.put('box',0x60748a,side*.76,.18,z,.65,.08,.22);
        this.put('lit',still||(j-Math.floor(t/4))%4===0?white:gold,side*1.27,.18,z,.12,.08,.32);
      }
    }
    this.put('box',0x455765,0,2.65,10.21,4.37,.41,1.04);
    if(!b)return;
    for(let i=0;i<b.size;i++){
      const age=t-bayRelease(b,i);
      this.put('lit',age<0?gold:age<BAY.roll?0x7bffce:ink,(i-(b.size-1)/2)*.46,2.67,10.76,.32,.18,.09);
      if(still||age<0||age>32)continue;
      for(const side of [-1,1]){
        const f=age/32;
        this.put('stone',0x8b9cab,side*(.73+f),.4+f*.82,10.74+f*1.2,1-f,1-f,1-f,side*f);
      }
    }
  }
  private panel(v:Siege,i:number,t:number,still:boolean){
    const u=v.units[i],angle=(i+.5)*SIEGE.side;
    const charge=u.shield?u.shield/v.armor:0;
    if(v.walk?.grid.cuts[i]&&!v.done){
      // The breach travels with the hull, independently of the scorched
      // pressure plate. Show its exact shooting arc even on the far side.
      this.arc(angle,10.85,SIEGE.shieldArc,gold,.23,7);
      for(let j=-3;j<=3;j++){
        const a=angle+j*SIEGE.shieldArc/3.5,p=polar(a,10.56);
        const glow=still?1:.89+.11*Math.cos(t*.14+j);
        this.put('box',ink,p.x,1.22,p.z,.73,1.57,.28,a);
        const q=polar(a,10.74);
        this.put('lit',gold,q.x,1.22,q.z,.38,glow*1.23,.14,a,0,-.31);
        this.put('lit',white,q.x,1.22,q.z,.12,glow,.15,a,0,-.31);
      }
      return;
    }
    if(!charge){
      if(u.recharge&&u.recharge-t<105)this.arc(angle,10.71,SIEGE.shieldArc,cyan,.14);
      return;
    }
    const segments=7;
    for(let j=0;j<segments;j++){
      const a=angle+SIEGE.shieldArc*((j+.5)*2/segments-1),p=polar(a,10.56);
      const h=1.12+1.84*charge+(still?0:.08*Math.cos(t*.09+j*.66));
      this.put('holo',0x23b4ed,p.x,.52+h/2,p.z,.74,h,.086,a);
      this.put('lit',cyan,p.x,.52+h,p.z,.77,.093,.15,a);
      if(j===0||j===segments-1)this.put('box',ink,p.x,.54+h/2,p.z,.17,h,.22,a);
      else this.put('lit',0xadffff,p.x,.53+charge*1.28,p.z,.53,.051,.12,a);
    }
    this.arc(angle,10.81,SIEGE.shieldArc,cyan,.14,6);
  }
  private gun(v:Siege,i:number,t:number,still:boolean){
    const u=v.units[i],a=i*SIEGE.side,p=mount(i);
    const firing=v.order&&(v.order.gun===i||v.order.support===i)&&(v.order.kind==='salvo'||v.order.kind==='burst')&&t<schedule(v.order,t).end;
    const tint=u.hit&&t-u.hit<9?white:firing?hot:gold;
    const axis=gunCenter(i);
    if(u.hp){
      // Each live battery has a five-segment gauge on the rim where a
      // ground shot actually hits, including behind the high tower.
      this.arc(a,10.82,SIEGE.gunArc,ink,.49,5);
      const n=Math.ceil(5*u.hp/v.hp);
      this.arc(a-(5-n)*SIEGE.gunArc/5,10.82,SIEGE.gunArc*n/5,tint,.29,n);
      this.put('box',ink,axis.x,3,axis.z,1.3,.6,.57,a);
      this.put('lit',tint,axis.x,3.18,axis.z,.88,.16,.59,a);
      this.put('lit',tint,p.x,6.16,p.z,1.14,.12,.34,u.aim);
      if(firing&&v.order!.kind==='burst'){
        this.put('lit',hot,axis.x,3.36,axis.z,1.18,.14,.36,a);
        this.put('box',ink,axis.x,3.09,axis.z,.46,.36,1.14,u.aim);
      }
      if(!still&&u.fired&&t-u.fired<7){
        const mg=v.order?.kind==='burst',q=muzzle(i,u.aim,u.barrel,mg);
        const k=(1-(t-u.fired)/7)*(mg ? 0.52 : 1);
        for(let j=0;j<5;j++){
          const r=k*(.5+.3*j),d=.25+j*.2;
          this.put('lit',j?gold:white,q.x+Math.sin(u.aim)*r,q.y,q.z+Math.cos(u.aim)*r,
            (.86-.12*j)*k,.15+k*.6,1.21*k,u.aim,0,j*d);
        }
        this.put('dome',hot,q.x,q.y-.34,q.z,k*1.6,k*1.9,k*1.6);
      }
    }else{
      this.arc(a,10.82,SIEGE.gunArc,0x3b4760,.25,5);
      for(const side of [-1,1])this.put('box',0x382e39,p.x+side,5.46,p.z,1.7,.81,2.38,u.aim+side*.47,-.51,.22);
    }
    if(!still&&u.hp<v.hp*.61){
      for(let j=0;j<(u.hp?3:7);j++){
        const f=(t/97+j*.29)%1,r=(.26+.6*f)*(u.hp ? 0.7 : 1);
        this.put('stone',j%2?0x29303d:0x495461,p.x+f*1.3,6+f*3.37,p.z+Math.sin(j)*.67,
          r,r*.87,r,j+f);
      }
    }
  }
  private mechanic(job:ReturnType<typeof repairStatus>,t:number,still:boolean){
    if(!job)return;
    const o=this.root.position;
    const x=job.p.x-o.x,z=job.p.z-o.z,dx=job.q.x-job.p.x,dz=job.q.z-job.p.z;
    const yaw=Math.atan2(dx,dz),d=Math.hypot(dx,dz),pulse=still?0:Math.sin(t*.16);
    const y=2.26+.13*pulse-o.y,green=job.working?0x36ff99:0x8bcdbc;
    this.put('ring',green,x,.16-o.y,z,1.22,1,1.22);
    this.put('box',ink,x,y,z,1.6,.83,1.48,yaw);
    this.put('box',0xeaf8f9,x,y+.27,z,1.49,.43,1.27,yaw);
    this.put('box',0x052e29,x,y+.51,z,1.19,.16,1.19,yaw);
    for(const a of [0,Math.PI/2])this.put('lit',green,x,y+.64,z,.31,.11,1.08,yaw+a);
    for(const sign of [-1,1]){
      const px=x+sign*1.03*Math.cos(yaw),pz=z-sign*1.03*Math.sin(yaw);
      this.put('pad',ink,px,y,pz,.39,.64,.39);
      this.put('pad',green,px,y-.3,pz,.33,.19,.33);
      this.put('lit',0xd7ffff,px,y+.34,pz,.2,.06,1.03,still?yaw:yaw+t*.59*sign);
      this.put('dome',green,px,y-.89,pz,.27,.55,.27);
    }
    for(let j=0;j<16*job.health;j++){
      const a=j*Math.PI/8,q=polar(a,1.32);
      this.mark(green,{x:x+q.x,z:z+q.z},a,.41,.13);
    }
    if(!job.working)return;
    const dy=(job.leg?3.55:3.94)-o.y-y;
    const angle=-Math.atan2(dy,d);
    this.rays.shaft(job.p,y+o.y,job.q,y+o.y+dy,.54,green);
    this.rays.flare(job.q,y+o.y+dy,1.56,green,.83);
    for(let j=0;j<3;j++){
      const f=((still?0:t/36)+j/3)%1;
      this.put('lit',0xd7ffec,x+dx*f,y+dy*f,z+dz*f,.41,.4,.41,yaw,angle,.79);
    }
    this.put('dome',green,x+dx,y+dy-.4,z+dz,1.25,1.68,1.25);
    // Show the receiving end even when an upper deck hides the joint.
    const lift=still?0:(t%51)/51;
    const q={x:x+dx,z:z+dz},h=y+dy+o.y+.48+lift*1.6;
    const axes=[Math.PI/4,3*Math.PI/4];
    for(const a of axes)this.mark(0x053a28,q,a,.66,2.06,h);
    for(const a of axes)this.mark(green,q,a,.38,1.78,h+.02);
  }
  update(s:Simulation,op:Operation,still:boolean){
    this.begin();this.marks.count=0;this.mounts.count=0;
    const v=op.siege!,t=op.tick,a=v.order,w=v.walk;
    this.rays.begin(t,still);
    this.walker.root.visible=!!w&&!v.done;
    if(w){
      const p=centerAt(w,t);
      this.root.position.set(p.x,chassisHeight(w,t,v.done),p.z);
      if(!v.done)this.walker.update(s,v,t,still);
    }else this.root.position.set(0,0,0);
    const open=w&&(w.move==='fault'||overheat(w,t)||venting(v));
    for(let i=0;i<4;i++){
      if(!open)this.panel(v,i,t,still);
      this.gun(v,i,t,still);
    }
    this.garage(v,t,still,!!(op.base!.down&4));
    if(a){
      if(a.kind==='sweep'||v.units[a.gun].hp)this.paintLane(s,a,t,still);
      const other=supportingOrder(v,a);
      if(other)this.paintLane(s,other,t,still);
      if(a.kind==='sweep'){
        const drive=mechanism(v,t),c=schedule(a,t).paused?white:0xffea27;
        const {fire,lock}=schedule(a,t);
        // Four triple mounts continue to traverse between successive shots.
        const pulse=Math.min(FAN.count-1,Math.floor((t-fire)/FAN.step));
        fanPorts.forEach(offset=>{
          const angle=drive.yaw+offset,age=pulse<0?-1:t-fire-pulse*FAN.step;
          const recoil=still||age<0?0:Math.max(0,1-age/13)**2;
          const extension=drive.lift*drive.lift;
          const r=5.55+2.92*extension-.65*recoil;
          const p=polar(angle,r),q=polar(angle,r+2.54);
          const height=3.1+3.71*drive.lift;
          if(!drive.lift)return;
          this.obj.position.set(p.x,height,p.z);
          this.obj.rotation.set(0,angle,0);this.obj.scale.setScalar(1);
          this.obj.updateMatrix();
          this.mounts.setMatrixAt(this.mounts.count++,this.obj.matrix);
          this.put('lit',t<lock?c:hot,q.x,height,q.z,.56,.56,.09,angle,0,Math.PI/4);
          this.put('lit',t<lock?gold:hot,p.x,height+.79,p.z,.92,.11,.16,angle);
          if(!still&&age>=0&&age<8){
            const f=1-age/8,m=polar(angle,11.84+1.38*(1-f));
            this.put('lit',white,m.x,height,m.z,1.26*f,1.34*f,2.1*f,angle);
            this.put('dome',hot,m.x,height,m.z,2.3*f,2.34*f,2.1*f,angle);
          }
        });
        if(drive.open){
          this.arc(drive.yaw,11.48,SIEGE.driveArc,ink,1);
          this.arc(drive.yaw,11.48,SIEGE.driveArc,c,.62);
          const arrow=polar(drive.yaw,12.73+(still?0:.26*Math.cos(t*.22)));
          for(const side of [-1,1]){
            const angle=drive.yaw+side*.8;
            const p={x:arrow.x+side*.59*Math.cos(drive.yaw),z:arrow.z-side*.59*Math.sin(drive.yaw)};
            this.mark(ink,p,angle,.94,2.43);
            this.mark(c,p,angle,.48,1.98);
          }
          for(const d of [4.06,10.55]){
            const p=polar(drive.yaw,d);
            this.put('lit',c,p.x,d<5?6.94:1.11,p.z,2.11,.78,.38,drive.yaw);
            this.put('box',ink,p.x,d<5?6.94:1.11,p.z,.51,.98,.41,drive.yaw);
          }
        }
      }
      if(a.kind==='rockets'&&t<schedule(a,t).fire){
        for(let i=0;i<4;i++){
          const p=polar((i+.5)*SIEGE.side,5.95);
          this.put('ring',hot,p.x,5.8,p.z,1.25,1,1.25);
          this.put('dome',gold,p.x,5.74,p.z,1.18,.97,1.18);
        }
      }
    }
    this.mechanic(repairStatus(v,t,s.enemies.find(e=>e.id===v.source)),t,still);
    this.rays.end(this.root.position);
    this.mounts.visible=this.mounts.count>0;
    if(this.mounts.visible)this.mounts.instanceMatrix.needsUpdate=true;
    this.marks.instanceMatrix.needsUpdate=true;
    if(this.marks.instanceColor)this.marks.instanceColor.needsUpdate=true;
    this.end();
  }
  dispose(){
    this.walker.dispose();this.rays.dispose();
    this.root.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();});
  }
}
