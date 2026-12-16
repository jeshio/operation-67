import * as THREE from 'three';
import type {Tank,Point} from './simulation';
import {NET} from './net/config';
import {droneCount,MAX_DRONES} from './drones';

// Hull, twin rotors, lamps and beams share two draw calls for the entire squad.
export class DroneView{
  private parts=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),
    NET.players*MAX_DRONES*6);
  private lights=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),
    NET.players*MAX_DRONES*5);
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  private delta=new THREE.Vector3();
  private forward=new THREE.Vector3(0,0,1);
  constructor(scene:THREE.Scene){
    this.parts.name='drone-hulls';this.lights.name='drone-lights';
    for(const mesh of [this.parts,this.lights]){
      mesh.frustumCulled=false;mesh.visible=false;mesh.count=0;scene.add(mesh);
    }
  }
  reset(){this.parts.visible=this.lights.visible=false;}
  private draw(mesh:THREE.InstancedMesh,color:number){
    this.pose.updateMatrix();mesh.setMatrixAt(mesh.count,this.pose.matrix);
    mesh.setColorAt(mesh.count++,this.color.setHex(color));
  }
  private box(mesh:THREE.InstancedMesh,x:number,y:number,z:number,w:number,h:number,d:number,angle:number,color:number){
    this.pose.position.set(x,y,z);this.pose.scale.set(w,h,d);this.pose.rotation.set(0,angle,0);
    this.draw(mesh,color);
  }
  update(crew:Tank[],clock:number,reduced:boolean,point:(t:Tank)=>Point,wave:number,elapsed:number){
    this.parts.count=this.lights.count=0;
    for(const t of crew){
      if(t.role!=='engineer'||t.hp<=0||t.netInactive)continue;
      const f=t.kit?.flight,n=droneCount(wave,(t.netPower??0)>0),p=point(t);
      const phase=reduced?0:clock;
      for(let i=0;i<n;i++){
        const a=phase*.9+i*2*Math.PI/n;
        const x=p.x+1.35*Math.cos(a),z=p.z+1.35*Math.sin(a),y=1.64+.12*Math.sin(phase*4+i);
        const lamp=(t.netPower??0)>0?0xffdb78:wave>30?0x7aeaff:0x69ffba;
        this.box(this.parts,x,y,z,.55,.26,.48,0,0x1d4c52);
        this.box(this.lights,x,y+.15,z,.38,.04,.12,0,lamp);
        this.box(this.lights,x,y+.15,z,.12,.04,.38,0,lamp);
        for(const side of [-1,1]){
          this.box(this.parts,x+.35*side,y,z,.2,.16,.22,0,0x7799a2);
          this.box(this.lights,x+.35*side,y+.11,z,.1,.035,.5,side*phase*16,lamp);
        }
        if(wave>10)this.box(this.parts,x,y,z+.28,.28,.19,.16,0,t.kit?.spec===1?0xee8556:0x4ef8ac);
        if(!f||f.next-elapsed<.89)continue;
        const beam=f.beams.find(b=>b.unit===i);
        if(!beam)continue;
        this.delta.set(beam.x-x,.65-y,beam.z-z);
        this.pose.position.copy(this.delta).multiplyScalar(.5);
        this.pose.position.x+=x;this.pose.position.y+=y;this.pose.position.z+=z;
        this.pose.scale.set(.055,.055,this.delta.length());
        this.pose.quaternion.setFromUnitVectors(this.forward,this.delta.normalize());
        this.draw(this.lights,beam.kind==='repair'?0x4eff99:beam.kind==='arc'?0xffb063:0x82eaff);
      }
    }
    for(const mesh of [this.parts,this.lights]){
      mesh.visible=mesh.count>0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    }
  }
}
