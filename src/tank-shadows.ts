import * as THREE from 'three';
import { CONFIG } from './config';
import { NET } from './net/config';
import type { Point } from './simulation';
import { alignToSurface, type Surface } from './crossing-height';

function footprint(){
  const size=32, pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4;
    const distance=Math.hypot(x+.5-size/2,y+.5-size/2)/(size/2);
    pixels[i]=pixels[i+1]=pixels[i+2]=255;
    pixels[i+3]=Math.round(185*Math.max(0,1-distance*distance)**2);
  }
  const map=new THREE.DataTexture(pixels,size,size);
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

/** One contact layer below the warnings, using the same poses as the visible hulls. */
export class TankShadows {
  readonly mesh=new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({map:footprint(),color:0x091623,transparent:true,depthWrite:false,toneMapped:false}),
    CONFIG.waves.maxActive+NET.players,
  );
  private pose=new THREE.Object3D();

  constructor(){
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=-3;
    this.clear();
  }

  clear(){
    this.mesh.visible=false;
    this.mesh.count=0;
  }

  add({x,z}:Point,angle:number,scale:number,surface?:Surface){
    const mesh=this.mesh;
    if(mesh.count>=mesh.instanceMatrix.count)return;
    x+=.26*scale;z-=.16*scale;
    this.pose.position.set(x,.038+(surface?.(x,z)??0),z);
    alignToSurface(this.pose.rotation,x,z,angle,surface);
    this.pose.scale.set(3.2*scale,1,3.6*scale);
    this.pose.updateMatrix();
    mesh.setMatrixAt(mesh.count++,this.pose.matrix);
  }

  flush(){
    this.mesh.visible=this.mesh.count>0;
    if(this.mesh.visible)this.mesh.instanceMatrix.needsUpdate=true;
  }
}
