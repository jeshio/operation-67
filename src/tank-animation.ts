import * as THREE from 'three';
import { CONFIG } from './config';
import { NET } from './net/config';
import { HULL } from './tank-shape';
import type { Point } from './simulation';

const radius=.304;
const circuit=2*(HULL.trackLength+.68)-4*.22*(2-Math.SQRT2);
export const pitch=circuit/28;

// Integrate displacement, not elapsed time. This survives missing render frames and LOD changes.
export class TankAnimation {
  constructor(private readonly wheelRadius=radius,private readonly spacing:number=HULL.trackX){}
  readonly phase=new THREE.Vector4(0,0,0,0);
  private x=0;
  private z=0;
  private angle=0;
  private fresh=true;
  left=0;
  right=0;
  speed=0;
  reset(){this.fresh=true;this.left=this.right=this.speed=0;}
  move(p:Point,yaw:number,dt:number,scale=1){
    if(dt<=0)return;
    const dx=p.x-this.x,dz=p.z-this.z,rotation=yaw-this.angle;
    const arc=Math.atan2(Math.sin(rotation),Math.cos(rotation)),heading=yaw-arc/2;
    this.x=p.x;this.z=p.z;this.angle=yaw;
    if(this.fresh||Math.hypot(dx,dz)>Math.max(1.2,dt*34+.4)||Math.abs(arc)>Math.max(.8,dt*12)){
      this.left=this.right=this.speed=0;this.fresh=false;
      return;
    }
    const distance=dx*Math.sin(heading)+dz*Math.cos(heading);
    const a=distance+arc*this.spacing*scale,b=distance-arc*this.spacing*scale;
    this.left=a/dt;this.right=b/dt;
    this.speed=(Math.abs(this.left)+Math.abs(this.right))*.5;
    const v=this.phase;
    v.x=(v.x+a/(this.wheelRadius*scale))%(2*Math.PI);v.y=(v.y+b/(this.wheelRadius*scale))%(2*Math.PI);
    v.z=(v.z+a/(pitch*scale))%1;v.w=(v.w+b/(pitch*scale))%1;
  }
}

// One draw for both sides. The immutable buffer carries a wheel centre or a belt coordinate.
// Shared chassis use per-instance data. Unique boss meshes use a uniform.
export function animatedTracks(phase:THREE.Vector4,hubHeight=.36){
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  bindWheels(material,phase,hubHeight);
  return material;
}

// Large machines have their own painted hull. Some trucks are built around a
// local origin, so both wheel faces must use the side of the parent truck.
export function bindWheels(material:THREE.Material,phase:THREE.Vector4,hubHeight:number,side=0){
  material.onBeforeCompile=shader=>{
    shader.uniforms.axleSide={value:side};
    shader.uniforms.hubHeight={value:hubHeight};
    shader.uniforms.trackPhase={value:phase};
    shader.vertexShader=`
      uniform float axleSide;
      uniform float hubHeight;
      attribute vec2 tread;
      varying vec2 treadUV;
      varying vec2 rimPoint;
      #ifdef USE_INSTANCING
        attribute vec4 trackPhase;
        attribute vec3 hubColor;
      #else
        uniform vec4 trackPhase;
      #endif
    `+shader.vertexShader
      .replace('#include <color_vertex>',`
        #include <color_vertex>
        #ifdef USE_INSTANCING
          if(color.r==1.0 && color.g==0.0 && color.b==1.0)vColor.rgb=hubColor;
        #endif
      `)
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        float angle67=(axleSide==0.0?position.x:axleSide)<0.0?trackPhase.x:trackPhase.y;
        float c67=cos(angle67),s67=sin(angle67);
        mat2 spin67=mat2(c67,s67,-s67,c67);
        if(tread.x>0.5)objectNormal.yz=spin67*objectNormal.yz;
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        rimPoint=position.yz-vec2(hubHeight,tread.y);
        if(tread.x>0.5){
          vec2 pivot67=vec2(hubHeight,tread.y);
          transformed.yz=pivot67+spin67*rimPoint;
        }
        treadUV=vec2(tread.x,tread.y+(position.x<0.0?trackPhase.z:trackPhase.w));
      `);
    shader.fragmentShader='varying vec2 rimPoint; varying vec2 treadUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float blur67=clamp(fwidth(treadUV.y),.025,.45);
      // Local coordinates precede rotation, so the painted bolt rolls with
      // the wheel. One face replaces four nearly coplanar coloured layers.
      if(treadUV.x>1.5){
        float r2=dot(rimPoint,rimPoint);
        vec3 ivory=vec3(1.,.939,.731);
        if(r2>.214*.214) diffuseColor.rgb=vec3(.058,.095,.147);
        if(r2<.112*.112) diffuseColor.rgb=vec3(.0075,.0185,.0369);
        if(r2<.062*.062) diffuseColor.rgb=treadUV.x>2.5?vec3(1.,.418,.015):ivory;
        vec2 bolt=rimPoint-vec2(.16,0.);
        if(dot(bolt,bolt)<.043*.043)diffuseColor.rgb=ivory;
      }
      if(treadUV.x<-.5){
        float link67=1.0-smoothstep(.15-blur67,.15+blur67,abs(fract(treadUV.y)-.5));
        diffuseColor.rgb+=vec3(.11,.135,.15)*link67*(1.0-blur67*1.9);
      }
    `);
  };
}

const capacity=CONFIG.waves.maxActive+NET.players;
class TrackBatch {
  readonly phases=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  readonly colors=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  readonly mesh:THREE.InstancedMesh;
  constructor(source:THREE.BufferGeometry,material:THREE.Material){
    // Per-renderer instance attributes must not leak into the cached source.
    const geometry=new THREE.BufferGeometry();
    for(const [name,attribute] of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
    geometry.setIndex(source.index);
    geometry.setAttribute('trackPhase',this.phases.setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('hubColor',this.colors.setUsage(THREE.DynamicDrawUsage));
    this.mesh=new THREE.InstancedMesh(geometry,material,capacity);
    this.mesh.name='running-gear';
    this.mesh.count=0;
    this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
}

export class TrackBatches {
  private batches=new Map<THREE.BufferGeometry,TrackBatch>();
  private material=animatedTracks(new THREE.Vector4());
  constructor(private scene:THREE.Scene){}
  clear(){
    for(const {mesh} of this.batches.values()){
      mesh.count=0;mesh.visible=false;
    }
  }
  add(part:THREE.Mesh,phase:THREE.Vector4){
    let batch=this.batches.get(part.geometry);
    if(!batch){
      batch=new TrackBatch(part.geometry,this.material);
      this.batches.set(part.geometry,batch);
      this.scene.add(batch.mesh);
    }
    const {mesh,phases,colors}=batch;
    if(mesh.count>=capacity)return;
    part.updateWorldMatrix(true,false);
    const i=mesh.count++;
    mesh.setMatrixAt(i,part.matrixWorld);
    phases.setXYZW(i,phase.x,phase.y,phase.z,phase.w);
    const c:THREE.Color=part.userData.hubColor;
    colors.setXYZ(i,c.r,c.g,c.b);
  }
  flush(){
    for(const {mesh,phases,colors} of this.batches.values()){
      if(!mesh.count)continue;
      mesh.visible=true;
      mesh.instanceMatrix.needsUpdate=phases.needsUpdate=colors.needsUpdate=true;
    }
  }
}
