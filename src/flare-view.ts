import * as THREE from 'three';
import { relative } from './hurricane-shape';
import { clamp01 } from './melee-shape';
import { dazzled, FLARE, type Pole } from './pole-shape';
import type { StreetMeshes } from './street-models';

// Four launchers, each with a fan of four burning cartridges. The age of a
// cartridge determines the entire trail, including on a joining client.
const plane=new THREE.PlaneGeometry(2,2);
function sparks(){
  const light=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending,
    vertexShader:`varying vec2 p;
      void main(){
        p=position.xy;
        vec4 q=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        q.xy+=p*instanceMatrix[0].x;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`varying vec2 p;
      void main(){
        float d=length(p);
        float crosslight=exp(-44.*min(abs(p.x),abs(p.y)))*(1.-smoothstep(.0,.97,d));
        float halo=exp(-4.8*d);
        vec3 c=mix(vec3(1.,.32,.05),vec3(1.,.96,.75),1.-smoothstep(.07,.24,d));
        gl_FragColor=vec4(c,.93*crosslight+halo+exp(-58.*d*d));
      }`,
  });
  const mesh=new THREE.InstancedMesh(plane,light,16);
  mesh.frustumCulled=false;mesh.renderOrder=5;
  return mesh;
}

// A single rise and decay, no flashing. As vision returns, cold afterimages
// linger behind the hot streaks. The DOM controls and HUD remain usable.
function glare(){
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{amount:{value:0},heat:{value:0},drift:{value:0}},
    vertexShader:`varying vec2 p;
      void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}`,
    fragmentShader:`varying vec2 p;
      uniform float amount,heat,drift;
      void main(){
        vec2 q=p*vec2(1.27,1.);
        float light=0.;
        for(int j=0;j<8;j++){
          float a=float(j)*.7854+.39;
          vec2 axis=vec2(cos(a),sin(a));
          vec2 v=q-axis*(.44+.067*sin(a*3.)+drift);
          float streak=abs(v.y*axis.x-v.x*axis.y);
          light+=exp(-16.*dot(v,v))*(.6+exp(-42.*streak));
        }
        float glow=1.-smoothstep(.05,1.42,length(q));
        vec3 cold=mix(vec3(.08,.12,.24),vec3(.42,.39,.58),glow);
        vec3 hot=mix(vec3(1.,.62,.24),vec3(1.,.98,.84),glow);
        vec3 c=mix(cold,hot,heat)+light*mix(vec3(.22,.15,.39),vec3(.29,.31,.5),heat);
        gl_FragColor=vec4(c,amount*min(.96,.64+.26*glow+.17*light));
      }`,
  });
  const mesh=new THREE.Mesh(plane,material);
  mesh.frustumCulled=false;mesh.renderOrder=90;
  return mesh;
}

export class FlareView {
  readonly root=new THREE.Group();
  private lights=sparks();
  private wash=glare();
  private pose=new THREE.Matrix4();
  constructor(){this.root.add(this.lights,this.wash);}
  update(batch:StreetMeshes,p:Pole,t:number,id:number,reduced:boolean){
    const f=p.flare;
    this.root.visible=!!f&&t<f.start+FLARE.fade;
    if(!f||!this.root.visible)return;
    const age=t-f.start,after=age-FLARE.burst;
    this.wash.visible=dazzled(p,t,id);
    if(this.wash.visible){
      const u=this.wash.material.uniforms;
      const rise=THREE.MathUtils.smoothstep(after,0,reduced?14:6);
      const decay=THREE.MathUtils.smoothstep(age,FLARE.launch+33,FLARE.fade);
      u.amount.value=rise*(1-decay)*(reduced ? .69 : 1);
      u.heat.value=reduced ? .16 : 1-THREE.MathUtils.smoothstep(after,30,77);
      u.drift.value=reduced?0:after*.0029;
    }
    const mesh=this.lights;
    mesh.count=0;
    for(const side of [-1,1])for(const end of [-1,1]){
      const from=relative(f,f.angle,side*FLARE.mountX,end*FLARE.mountZ);
      for(let j=0;j<4;j++){
        const life=age-j*3;
        if(life<0||life>78)continue;
        const angle=f.angle+side*(Math.PI/2-end*(.1+j*.39));
        const path=(time:number)=>{
          const u=time/60;
          const d=(10.5+j*.86)*(1-Math.exp(-1.6*u));
          return {...relative(from,angle,0,d),y:FLARE.mountY+(4.85+j*.94)*u-7.9*u*u};
        };
        const head=path(life);
        if(head.y<.12)continue;
        const burn=clamp01((75-life)/31),pop=clamp01(1-Math.abs(after)/13);
        const size=(reduced ? 0.96 : 1.53+pop*1.38)*burn;
        mesh.setMatrixAt(mesh.count++,this.pose.makeScale(size,size,size).setPosition(head.x,head.y,head.z));
        batch.put('lit',0xfff5ca,head.x,head.y,head.z,.19,.19,.32,angle);
        for(let k=1;k<=(reduced?4:11)&&2*k<life;k++){
          const a=path(life-2*k),r=(.165-.012*k)*burn;
          batch.put('lit',k<3?0xffd269:k<7?0xff8f21:0xc45027,a.x,a.y,a.z,r,r,.22+2*r,angle,
            Math.atan2(15.8*(life-2*k)/60-4-j*.94,11));
          if(k%3===0)batch.put('holo',0xffcf87,a.x,a.y+.04*k,a.z,.1+k*.025,.14,.44,angle);
        }
      }
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
  }
}
