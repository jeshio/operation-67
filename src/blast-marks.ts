import * as THREE from 'three';
import type {Point} from './simulation';

export class BlastMarks {
  private marks:{x:number;z:number;radius:number;life:number}[]=[];
  private pose=new THREE.Object3D();
  readonly mesh:THREE.InstancedMesh;
  constructor(){
    const c=document.createElement('canvas');c.width=c.height=64;
    const ctx=c.getContext('2d')!,v=ctx.createRadialGradient(32,32,1,32,32,32);
    v.addColorStop(0,'#1a2636cb');v.addColorStop(.45,'#4e403787');v.addColorStop(1,'#45556000');
    ctx.fillStyle=v;ctx.fillRect(0,0,64,64);
    const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
    this.mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(),mat,24);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;this.mesh.renderOrder=-2;
    this.pose.rotation.x=-Math.PI/2;
    this.clear();
  }
  clear(){this.marks.length=0;this.mesh.visible=false;}
  add({x,z}:Point,radius:number){
    if(this.marks.length>=24)this.marks.shift();
    this.marks.push({x,z,radius,life:5});
  }
  update(dt:number){
    if(!this.marks.length)return;
    const mesh=this.mesh;mesh.count=0;
    for(const mark of this.marks){
      mark.life-=dt;
      if(mark.life<=0)continue;
      this.pose.position.set(mark.x,.005,mark.z);
      this.pose.scale.setScalar(mark.radius*3.1*Math.min(1,mark.life*.65));
      this.pose.updateMatrix();mesh.setMatrixAt(mesh.count++,this.pose.matrix);
    }
    this.marks.splice(0,this.marks.length-mesh.count);
    mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
  }
}
