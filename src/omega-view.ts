import * as THREE from 'three';
import { CitadelRays } from './citadel-rays';
import { stroke } from './launch-sequence';
import { at, mix } from './walker-shape';
import { pairDuration, bounded, connector, jawGap, linkedPod, PAIR, plasmaCharge, plasmaPort, PURSUIT, pairWalls, sucking, type Pair } from './omega-shape';
import { launchField, onField } from './arenas';
import type { Enemy, Point } from './simulation';

const orange=0xff5427,ice=0x35dfff,gold=0xffbf12,danger=0xff3220,white=0xfffbdd;
const box=new THREE.BoxGeometry(),circle=new THREE.RingGeometry(.952,1,64).rotateX(-Math.PI/2);
function layer(geometry:THREE.BufferGeometry,count:number,order:number,overlay=false){
  const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,depthTest:!overlay,toneMapped:false,
  }),count);
  mesh.renderOrder=order;mesh.frustumCulled=false;
  return mesh;
}

// Keep all attack geometry in the same ground coordinates as the host.
export class OmegaView{
  root=new THREE.Group();
  private rays=new CitadelRays();
  private plates=layer(box,68,3);
  private rings=layer(circle,12,2);
  private bars=layer(box,12,7,true);
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  private zero=new THREE.Vector3();
  constructor(){this.root.add(this.plates,this.rings,this.bars,this.rays.mesh);}
  private draw(batch:THREE.InstancedMesh,p:Point,y:number,w:number,h:number,d:number,yaw:number,color:number,roll=0){
    const obj=this.pose;
    obj.position.set(p.x,y,p.z);
    obj.rotation.set(0,yaw,roll,'YXZ');
    obj.scale.set(w,h,d);
    obj.updateMatrix();
    batch.setMatrixAt(batch.count,obj.matrix);
    batch.setColorAt(batch.count++,this.color.setHex(color));
  }
  private circle(p:Point,r:number,color:number,y=.16){
    this.draw(this.rings,p,y,r,1,r,0,color);
  }
  private lane(p:Point,q:Point,r:number,color:number,alpha:number){
    const angle=Math.atan2(q.x-p.x,q.z-p.z)+Math.PI/2;
    this.rays.trace(p,q,r,color,alpha*.65);
    for(const side of [-1,1])this.rays.trace(at(p,angle,side*r),at(q,angle,side*r),.2,color,alpha*1.8);
  }
  update(q:Pair,t:number,enemies:Enemy[],still:boolean){
    const age=t-q.since,clock=still?0:t,[a,b]=enemies,m=q.move;
    const rays=this.rays,pulse=.5+.5*Math.sin(clock*.19);
    rays.begin(t,still);
    this.plates.count=this.rings.count=this.bars.count=0;
    for(const [i,e] of enemies.entries()){
      const color=m==='stun'?gold:i?ice:orange;
      if(!e.hp){
        const u=stroke(t,q.lost[i],54);
        rays.flare(e,1.7,6+u*5,color,(1-u)*1.35);
        if(u<1)this.circle(e,2+u*6,orange);
        continue;
      }
      if(m==='deploy'&&age<40)continue;
      const bob=.68+(still?0:Math.sin(clock*.07+i)*.16);
      const f=e.hp/e.maxHp;
      this.draw(this.bars,e,6.52+bob,6.35,.59,.34,.708,0x080b19);
      this.draw(this.bars,at(e,.708+Math.PI/2,3*(f-1)),6.54+bob,6*f,.32,.24,.708,color);
      this.circle(e,PAIR.radius,color);
      const engine=at(e,e.angle,-.65);
      rays.flare(engine,3.9,m==='stun'?4.2:1.8,color,m==='stun' ? 0.7+.28*pulse : 0.47);
      if(m==='stun'){
        const u=stroke(age,0,pairDuration.stun);
        this.circle(e,PAIR.radius+1.4*(1-u),gold);
        for(let n=0;n<4;n++){
          const p=at(e,clock*.043+n*Math.PI/2,3.1);
          rays.shaft(engine,3.5,p,.38,.19,gold,.55);
        }
      }
      const charge=e.state==='windup'?plasmaCharge(m,!i,age):undefined;
      if(e.recoil>.34||charge!==undefined)for(const side of [-1,1]){
        const {tip,angle}=plasmaPort(e,!i,side);
        if(charge===undefined)rays.flare(tip,2.44,2.7,color,e.recoil);
        else{
          const feed=at(tip,e.angle,-3.25*(1-charge));
          rays.shaft(feed,2.44,tip,2.44,.29,color,.92);
          rays.flare(feed,2.44,1.28,white,.82);
          rays.flare(tip,2.44,1.23+charge*1.85,color,.48+.52*charge);
          rays.trace(tip,at(tip,angle,24),.27,color,.84+.5*charge);
        }
      }
      const socket=connector(q,e,!!i,age);
      if(socket){
        this.circle(socket,PAIR.node,gold);
        rays.shaft(socket,.18,socket,3.3,.32,gold);
        rays.flare(socket,3.37,3.5,gold,.63+.22*pulse);
        this.draw(this.bars,socket,3.3,1.49,1.49,.19,.708,gold,Math.PI/4);
        this.draw(this.bars,socket,3.3,.93,.93,.2,.708,0x522002,Math.PI/4);
        this.draw(this.bars,socket,3.3,.54,.54,.22,.708,white,Math.PI/4);
      }
    }
    if(m==='chase'&&b.hp&&age<PURSUIT.release){
      const active=sucking(q,age);
      for(let i=-5;i<=5;i++){
        const angle=b.angle+i*PAIR.cone/5;
        const start=at(b,angle,3),end=at(b,angle,PAIR.reach);
        rays.trace(start,end,Math.abs(i)===5 ? 0.29 : 1.1,ice,Math.abs(i)===5?1:active ? 0.47 : 0.16);
        if(active){
          const d=still?9:PAIR.reach-((clock*.27+Math.abs(i)*.9)%14);
          rays.shaft(at(b,angle,d),.64,at(b,angle,d-2),.85,.14,ice,.84);
        }
      }
    }
    if(m==='slam'&&age<87){
      const u=stroke(age,0,65);
      this.circle(q.center,PAIR.slam,age<65?danger:orange);
      this.circle(q.center,age<65?PAIR.slam*u:PAIR.slam*(1+stroke(age,65,22)*.4),white);
      rays.trace(q.from[0],q.center,2.2,orange,.75);
      rays.flare(q.center,.33,9,orange,age<65 ? 0.33 : 1-stroke(age,65,22));
    }
    if(m==='scissors'&&age<119){
      for(const side of [-1,1]){
        const p=bounded(at(q.center,q.axis,side*16));
        this.lane(p,q.center,PAIR.radius,danger,.84);
        for(let j=0;j<3;j++){
          const u=(j+(clock%25)/25)/3,tip=mix(p,q.center,u);
          for(const k of [-1,1])rays.trace(at(at(tip,q.axis,side*1.3),q.axis+Math.PI/2,k*1.64),tip,.32,orange,1.4);
        }
      }
      this.circle(q.center,3.4-2*stroke(age,0,84),white);
    }
    if(m==='link'&&age<189){
      const live=age>=87;
      const end=linkedPod(q,1,189),start=linkedPod(q,-1,189);
      this.lane(a,b,PAIR.beam,danger,live?1.46:.62);
      rays.trace(start,end,.29,orange,.68);
      for(const [p,target] of [[a,start],[b,end]])rays.trace(p,target,.44,danger,.66);
      rays.shaft(a,2.1,b,2.1,live?1.5:.33,danger,live?1.1:.66);
      if(live)rays.spill(a,b,2.1,danger);
    }
    if(m==='transfer'&&age<142){
      const gun=a.hp?a:b,lock=age>=90,live=age>=125;
      const end=at(gun,q.axis,84);
      if(a.hp&&!live){
        rays.shaft(b,3.1,a,3.1,.59,ice,.64);
        for(let j=0;j<4;j++)rays.flare(mix(b,a,(j+clock%32/32)/4),3.1,1.18,ice);
      }
      this.lane(gun,end,PAIR.blast,lock?danger:orange,lock?1.14:.47);
      rays.flare(at(gun,q.axis,3),2.5,1+4*stroke(age,0,125),orange);
      if(live){
        rays.shaft(gun,2,end,2,2.9,orange);
        rays.spill(gun,end,2,orange);
      }
    }
    if(m==='vise'&&age<196){
      for(const d of [-7,7]){
        const end=at(q.center,q.axis+Math.PI/2,d*1.85);
        if(onField(launchField,end.x,end.z,1))rays.corridor(at(q.center,q.axis+Math.PI/2,d*1.4),end,1.46,true,1);
      }
      for(const side of [-1,1]){
        const p=at(q.center,q.axis,side*jawGap(age));
        if(age<49)this.lane(at(p,q.axis+Math.PI/2,-9.5),at(p,q.axis+Math.PI/2,9.5),.46,danger,.86);
        for(const d of [-7,7]){
          const mid=at(q.center,q.axis+Math.PI/2,d);
          rays.trace(at(p,q.axis+Math.PI/2,d),mid,2.8,danger,.33);
        }
      }
    }
    for(const w of pairWalls(q,t,b)){
      const h=m==='chase'?2.5:1.86,yaw=w.yaw!,color=m==='chase'?ice:w.id>=0?gold:danger;
      const left=at(w,yaw+Math.PI/2,-w.w/2),right=at(w,yaw+Math.PI/2,w.w/2);
      this.draw(this.plates,w,h/2,w.w-.09,h,w.d,yaw,0x202943);
      this.draw(this.plates,w,h,w.w-.07,.16,w.d+.1,yaw,color);
      for(const y of [.27,h-.38])this.draw(this.plates,w,y,w.w-.07,.12,w.d+.1,yaw,color);
      for(const k of [-1,0,1])this.draw(this.plates,at(w,yaw+Math.PI/2,k*w.w*.29),h*.47,.39,h*.57,w.d+.14,yaw,color,.37);
      rays.shaft(left,h,right,h,.42,color,.81);
      if(m==='chase')rays.spill(left,right,h,color);
    }
    rays.end(this.zero);
    for(const mesh of [this.bars,this.plates,this.rings]){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true;
    }
  }
  dispose(){
    this.rays.dispose();
    for(const m of [this.plates,this.rings,this.bars]){m.material.dispose();m.dispose();}
  }
}
