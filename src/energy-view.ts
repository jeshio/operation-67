import * as THREE from 'three';
import type {GameEvent,Point,Tank} from './simulation';
import {fortressPhase,stowTurret} from './fortress-view';
import {NET} from './net/config';

export class EnergyView{
  private cores=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.25),new THREE.MeshBasicMaterial({toneMapped:false}),NET.players);
  private ticks=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),NET.players*3);
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  private index=0;
  private discharged=new Map<number,number>();
  private pulses:{mesh:THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;start:number;radius:number}[]=[];
  constructor(scene:THREE.Scene){
    const ring=new THREE.RingGeometry(.92,1,48).rotateX(-Math.PI/2),bar=new THREE.BoxGeometry();
    for(let i=0;i<16;i++){
      const mesh=new THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>(bar,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false}));
      mesh.userData.ring=ring;mesh.userData.bar=bar;scene.add(mesh);
      this.pulses.push({mesh,start:-1,radius:0});
    }
    this.ticks.name='core-charge';
    for(const m of [this.cores,this.ticks]){m.frustumCulled=false;scene.add(m);}
    this.reset();
  }
  reset(){
    this.discharged.clear();
    this.cores.visible=this.ticks.visible=false;
    for(const p of this.pulses){p.mesh.visible=false;p.start=-1;}
  }
  lightning(e:GameEvent,clock:number){
    for(const target of (e.impacts??[]).slice(0,3)){
      const mid={x:(target.x+e.x)/2+.5,z:(target.z+e.z)/2-.35};
      this.event({...e,impacts:[mid]},clock);
      this.event({...e,...mid,impacts:[target]},clock);
    }
    for(let i=0;i<3;i++){
      const p=this.pulses[this.index++%this.pulses.length],mesh=p.mesh;
      p.start=clock;p.radius=0;mesh.geometry=mesh.userData.bar;
      mesh.material.color.setHex(i%2?0xa891ff:0xe9faff);
      mesh.rotation.set(0,0,i===1?-.36:.36);
      mesh.scale.set(.22,3.45,.22);
      mesh.position.set(e.x,1.6+i*3.05,e.z);
    }
    for(const factor of [1,.65,.34])this.event({...e,impacts:[],blastRadius:(e.blastRadius??6)*factor},clock);
  }
  event(e:GameEvent,clock:number){
    // At 150 the host discharges before sending the frame. Keep the third light
    // on for the duration of the wave, independently of the next charge cycle.
    if(e.weapon==='core'&&e.blastRadius===6&&e.actorId!==undefined)this.discharged.set(e.actorId,clock+.45);
    const p=this.pulses[this.index++%this.pulses.length],mesh=p.mesh;
    const target=e.impacts?.[0];
    p.start=clock;p.radius=target?0:e.blastRadius??1;
    mesh.material.color.setHex(0x68e6ff);
    mesh.position.set(e.x,.2,e.z);mesh.rotation.set(0,0,0);
    if(target){
      mesh.geometry=mesh.userData.bar;
      mesh.position.set((e.x+target.x)/2,1,(e.z+target.z)/2);
      mesh.scale.set(.095,.095,Math.hypot(target.x-e.x,target.z-e.z));
      mesh.rotation.y=Math.atan2(target.x-e.x,target.z-e.z);
    }else mesh.geometry=mesh.userData.ring;
  }
  update(crew:Tank[],clock:number,reduced:boolean,point:(t:Tank)=>Point){
    this.cores.count=this.ticks.count=0;
    for(const [id,until] of this.discharged)if(clock>=until)this.discharged.delete(id);
    for(const t of crew){
      if(t.role!=='guardian'||t.hp<=0||t.netInactive)continue;
      const p=point(t),c=t.kit?.core,level=this.discharged.has(t.id)?1:(c?.energy??0)/150;
      const folded=stowTurret(fortressPhase(t,reduced));
      if(folded<1){
        this.pose.position.set(p.x,1.82,p.z);
        this.pose.rotation.y=reduced?0:clock*2;
        this.pose.scale.setScalar((.68+level*.8)*(1-folded));this.pose.updateMatrix();
        this.cores.setMatrixAt(this.cores.count,this.pose.matrix);
        this.cores.setColorAt(this.cores.count++,this.tint.setRGB(.12+level*.65,.3+level*.7,.45+level*.55));
      }
      this.pose.rotation.y=-.7+1.41*folded;this.pose.scale.set(.37-.11*folded,.085,.09);
      const gap=1-.32*folded;
      for(let i=-1;i<=1;i++){
        this.pose.position.set(p.x+i*.35*gap+.51*folded,2.21-.16*folded,p.z-i*.3*gap+.6*folded);this.pose.updateMatrix();
        this.ticks.setMatrixAt(this.ticks.count,this.pose.matrix);
        this.ticks.setColorAt(this.ticks.count++,this.tint.setHex(level*3>=i+2?0x65e9ff:0x264055));
      }
    }
    for(const m of [this.cores,this.ticks]){
      m.visible=m.count>0;m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }
    for(const {mesh,start,radius} of this.pulses){
      const age=(clock-start)/(radius?.45:.21);
      mesh.visible=start>=0&&age>=0&&age<1;
      if(!mesh.visible)continue;
      if(radius)mesh.scale.setScalar(radius*(reduced?1:.18+.82*age));
      mesh.material.opacity=(1-age)*.9;
    }
  }
}
