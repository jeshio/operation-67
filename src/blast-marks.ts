import { textureCanvas } from './texture-canvas';
import * as THREE from 'three';
import type {Point} from './simulation';
import { alignToSurface, type Surface } from './crossing-height';

// Raised, broken lip with a charred centre. Only the cracks stay hot after the flash.
function craters(){
  const m=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 p;varying float age;
      void main(){
        p=position.xy;age=instanceColor.r;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 p;varying float age;
      void main(){
        float r=length(p),a=atan(p.y,p.x+.0001);
        float grit=sin(28.*p.x+sin(33.*p.y))+sin(47.*p.y-24.*p.x);
        float h=r+.05*sin(5.*a)+.032*sin(13.*a)+.017*grit;
        float rim=smoothstep(.43,.62,h)*(1.-smoothstep(.63,.74,h));
        float fissure=1.-smoothstep(.015,.09,abs(sin(6.*a+2.*r+.08*grit))*r);
        vec3 dirt=vec3(.095,.068,.06)+rim*(.6+.33*sin(a)+.075*grit)*vec3(.49,.33,.23);
        float ember=exp(-age*1.1)*(fissure+.98*rim+.6*(1.-smoothstep(.0,.47,r)));
        vec3 paint=dirt+vec3(1.4,.42,.035)*ember;
        float opacity=(1.-smoothstep(.59,.98,h))*(1.-smoothstep(3.,5.,age));
        gl_FragColor=vec4(paint,opacity*.92);
      }`
  }),20);
  m.name='artillery-craters';m.frustumCulled=false;m.renderOrder=-1;
  return m;
}

export class BlastMarks {
  private marks:{x:number;z:number;radius:number;life:number}[]=[];
  private pose=new THREE.Object3D();
  readonly mesh:THREE.InstancedMesh;
  readonly craters=craters();
  private hits:{x:number;z:number;radius:number;age:number}[]=[];
  private color=new THREE.Color();
  constructor(){
    const c=textureCanvas();c.width=c.height=64;
    const ctx=c.getContext('2d')!,v=ctx.createRadialGradient(32,32,1,32,32,32);
    v.addColorStop(0,'#1a2636cb');v.addColorStop(.45,'#4e403787');v.addColorStop(1,'#45556000');
    ctx.fillStyle=v;ctx.fillRect(0,0,64,64);
    const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
    this.mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(),mat,24);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;this.mesh.renderOrder=-2;
    this.clear();
  }
  clear(){this.marks.length=this.hits.length=0;this.mesh.visible=this.craters.visible=false;}
  impact({x,z}:Point,radius:number){
    if(this.hits.length>=this.craters.instanceMatrix.count)this.hits.shift();
    this.hits.push({x,z,radius,age:0});
  }
  add({x,z}:Point,radius:number){
    if(this.marks.length>=24)this.marks.shift();
    this.marks.push({x,z,radius,life:5});
  }
  private place({x,z}:Point,surface:Surface|undefined,y:number,spin=0){
    this.pose.position.set(x,y+(surface?.(x,z)??0),z);
    alignToSurface(this.pose.rotation,x,z,spin,surface);
    this.pose.rotateX(-Math.PI/2);
  }
  update(dt:number,surface?:Surface){
    if(this.hits.length){
      const m=this.craters;m.count=0;
      for(const hit of this.hits){
        hit.age+=dt;
        if(hit.age>=5)continue;
        this.place(hit,surface,.065,hit.x*5+hit.z);
        this.pose.scale.setScalar(hit.radius);
        this.pose.updateMatrix();
        m.setMatrixAt(m.count,this.pose.matrix);
        m.setColorAt(m.count++,this.color.setRGB(hit.age,0,0));
      }
      this.hits.splice(0,this.hits.length-m.count);
      m.visible=m.count>0;m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }
    if(!this.marks.length)return;
    const mesh=this.mesh;mesh.count=0;
    for(const mark of this.marks){
      mark.life-=dt;
      if(mark.life<=0)continue;
      this.place(mark,surface,.005);
      this.pose.scale.setScalar(mark.radius*3.1*Math.min(1,mark.life*.65));
      this.pose.updateMatrix();mesh.setMatrixAt(mesh.count++,this.pose.matrix);
    }
    this.marks.splice(0,this.marks.length-mesh.count);
    mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
  }
}
