import * as THREE from 'three';
import {echoPosition,echoes} from './scout';
import {NET} from './net/config';
import type {Tank,Point} from './simulation';

export class ScoutView{
  private copies=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({
    color:0xbc92ff,transparent:true,opacity:.52,depthWrite:false,toneMapped:false,
  }),NET.players*echoes.length*5);
  private sparks=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.24),new THREE.MeshBasicMaterial({
    color:0xffdb64,toneMapped:false,
  }),NET.players);
  private pose=new THREE.Object3D();
  constructor(scene:THREE.Scene){
    this.copies.name='ghost-crew';this.sparks.name='perfect-evade';
    this.copies.frustumCulled=this.sparks.frustumCulled=false;
    scene.add(this.copies,this.sparks);this.reset();
  }
  reset(){this.copies.visible=this.sparks.visible=false;}
  update(crew:Tank[],point:(t:Tank)=>Point){
    this.copies.count=this.sparks.count=0;
    for(const t of crew){
      if(t.role!=='scout'||t.hp<=0||t.netInactive)continue;
      const p=point(t);
      if(t.kit?.dodge?.double){
        this.pose.position.set(p.x,2,p.z);this.pose.scale.set(1,1.6,1);this.pose.updateMatrix();
        this.sparks.setMatrixAt(this.sparks.count++,this.pose.matrix);
      }
      if((t.netPower??0)<=0)continue;
      for(const offset of echoes){
        const pos=echoPosition(p,t.angle,offset);
        const box=(side:number,h:number,f:number,x:number,y:number,z:number,a:number)=>{
          this.pose.position.set(pos.x+side*Math.cos(a)+f*Math.sin(a),h,pos.z-side*Math.sin(a)+f*Math.cos(a));
          this.pose.rotation.y=a;this.pose.scale.set(x,y,z);this.pose.updateMatrix();
          this.copies.setMatrixAt(this.copies.count++,this.pose.matrix);
        };
        box(0,.42,0,1,.54,1.35,t.bodyAngle);
        for(const side of [-.56,.56])box(side,.27,0,.24,.48,1.52,t.bodyAngle);
        box(0,.85,0,.76,.42,.76,t.angle);
        box(0,.92,.87,.14,.14,1.1,t.angle);
      }
    }
    for(const mesh of [this.copies,this.sparks]){
      mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
    }
  }
}
