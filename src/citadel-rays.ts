import * as THREE from 'three';
import type { Point } from './simulation';

// Camera-facing light shafts, impact glows and ground projections share one
// instanced quad. Width is in world metres, independent of camera zoom.
const material=()=>new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
  uniforms:{clock:{value:0}},
  vertexShader:`
    attribute vec4 startWidth,finishAlpha,tintMode;
    varying vec4 tint;
    varying vec2 st;
    varying float mode,span;
    void main(){
      mode=tintMode.w;
      tint=vec4(tintMode.rgb,finishAlpha.w);
      st=vec2(position.x,position.y);
      vec3 a=startWidth.xyz,b=finishAlpha.xyz;
      span=length(b-a);
      vec3 p=mix(a,b,st.y);
      if(mode==5.){
        p.y=.12+(st.x*.5+.5)*startWidth.w;
      }else if(mode>=2.){
        vec2 tangent=(b-a).xz/max(span,.001);
        p.xz+=vec2(tangent.y,-tangent.x)*st.x*startWidth.w;
      }
      vec4 view=modelViewMatrix*vec4(p,1.);
      if(mode==1.)view.xy+=vec2(st.x,2.*st.y-1.)*startWidth.w;
      if(mode==0.){
        vec2 axis=(modelViewMatrix*vec4(b-a,0.)).xy;
        view.xy+=vec2(axis.y,-axis.x)/max(.001,length(axis))*st.x*startWidth.w;
      }
      gl_Position=projectionMatrix*view;
    }`,
  fragmentShader:`
    uniform float clock;
    varying vec4 tint;
    varying vec2 st;
    varying float mode,span;
    void main(){
      float d=abs(st.x),travel=st.y*span;
      float flow=.5+.5*sin(travel*1.67+(mode==4.?1.:-1.)*clock*14.);
      vec3 rgb=tint.rgb;
      float alpha;
      if(mode==0.){
        float bright=1.-smoothstep(.025,.135,d);
        rgb=mix(rgb,vec3(1.,.995,.95),bright);
        alpha=exp(-4.8*d*d)*(.75+.17*flow)+bright;
      }else if(mode==1.){
        vec2 q=vec2(st.x,2.*st.y-1.);
        float r=length(q);
        float flare=exp(-30.*abs(q.y))*(1.-smoothstep(.1,.96,r));
        rgb=mix(rgb,vec3(1.),1.-smoothstep(.05,.35,r));
        alpha=1.13*exp(-5.8*r*r)+.58*flare;
      }else if(mode==2.){
        alpha=exp(-4.7*d*d)*(.55+.21*flow);
      }else if(mode==5.){
        // Faint scattered light below an elevated beam, down to the hit line.
        alpha=(.08+.27*pow(.5+.5*st.x,2.))*(.79+.21*flow);
      }else{
        // The leading edge draws the lane in the same direction as the wave.
        float u=mode==3.?st.y:1.-st.y;
        float front=tint.a*1.22-u;
        float edge=smoothstep(.55,1.,d);
        float sweep=exp(-65.*front*front);
        rgb=mix(rgb,vec3(.75,1.,.9),.56*sweep+.31*edge);
        alpha=(.45+.29*edge+.14*flow+.22*sweep)*smoothstep(-.05,.19,front);
        gl_FragColor=vec4(rgb,alpha);
        return;
      }
      gl_FragColor=vec4(rgb,min(1.,alpha*tint.a));
    }`,
});

const data=()=>new THREE.InstancedBufferAttribute(new Float32Array(4*64),4).setUsage(THREE.DynamicDrawUsage);
export class CitadelRays {
  private from=data();
  private to=data();
  private style=data();
  readonly mesh=new THREE.Mesh(new THREE.InstancedBufferGeometry(),material());
  constructor(){
    const g=this.mesh.geometry;
    g.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));
    g.setIndex([0,1,2,2,1,3]);
    g.setAttribute('startWidth',this.from);
    g.setAttribute('finishAlpha',this.to);
    g.setAttribute('tintMode',this.style);
    this.mesh.renderOrder=4;
    this.mesh.frustumCulled=false;
  }
  begin(tick:number,still:boolean){
    this.mesh.geometry.instanceCount=0;
    this.mesh.material.uniforms.clock.value=still?0:tick/60;
  }
  private add(p:Point,y:number,q:Point,h:number,width:number,color:number,strength:number,mode:number){
    const g=this.mesh.geometry;
    if(strength<=0||g.instanceCount>=this.from.count)return;
    const i=g.instanceCount++;
    this.from.setXYZW(i,p.x,y,p.z,width);
    this.to.setXYZW(i,q.x,h,q.z,strength);
    this.style.setXYZW(i,(color>>16)/255,((color>>8)&255)/255,(color&255)/255,mode);
  }
  shaft(p:Point,y:number,q:Point,h:number,width:number,color:number,strength=1){
    this.add(p,y,q,h,width,color,strength,0);
  }
  flare(p:Point,y:number,r:number,color:number,strength=1){
    this.add(p,y,p,y,r,color,strength,1);
  }
  trace(p:Point,q:Point,width:number,color:number,strength:number){
    this.add(p,.12,q,.12,width,color,strength,2);
  }
  spill(p:Point,q:Point,height:number,color:number){
    this.add(p,0,q,0,height,color,1,5);
  }
  corridor(p:Point,q:Point,width:number,out:boolean,progress:number){
    this.add(p,.13,q,.13,width,0x02977e,progress,out?3:4);
  }
  end(offset:THREE.Vector3){
    this.mesh.position.copy(offset).negate();
    this.mesh.visible=this.mesh.geometry.instanceCount>0;
    if(this.mesh.visible)this.from.needsUpdate=this.to.needsUpdate=this.style.needsUpdate=true;
  }
  dispose(){
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
