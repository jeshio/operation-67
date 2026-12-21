import * as THREE from 'three';
import type { Point } from './simulation';

// One instanced draw for shield plates, repair crosses, sparks and Ghost afterimages.
// Quad dimensions are world units, so they follow the same zoom as the tank.
const maxSprites=128;
const vertexShader=`
attribute vec3 centre;
attribute vec4 style;
varying vec2 coord;
varying vec2 effect;
void main(){
  coord=position.xy*2.;
  effect=style.zw;
  vec4 p=viewMatrix*vec4(centre,1.);
  p.xy+=position.xy*style.xy;
  gl_Position=projectionMatrix*p;
}`;
const fragmentShader=`
varying vec2 coord;
varying vec2 effect;
void main(){
  vec2 q=abs(coord);
  float r=length(q);
  float glow=1.-smoothstep(.0,1.,r);
  float alpha;
  vec3 color;
  if(effect.x<.5){
    float d=max(min(q.x,q.y)-.19,max(q.x,q.y)-.69);
    float aa=min(fwidth(d),.14);
    float crossMark=1.-smoothstep(-aa,aa,d);
    color=mix(vec3(.0,.32,.2),vec3(.16,1.,.51),crossMark);
    color=mix(color,vec3(.86,1.,.93),1.-smoothstep(-.18,.0,d));
    alpha=max(.46*glow,1.-smoothstep(.05,.18,d));
  }else if(effect.x<1.5){
    float core=1.-smoothstep(.04,.42,r);
    color=mix(vec3(1.,.33,.012),vec3(1.,.99,.64),core);
    alpha=min(1.,glow*1.35);
  }else if(effect.x<2.5){
    float streak=1.-smoothstep(.0,.38,q.x+.23*q.y);
    color=mix(vec3(.47,.06,1.),vec3(.95,.83,1.),streak);
    alpha=glow*(.77+.68*streak);
  }else if(effect.x>=6.){
    float mist=1.-smoothstep(.12,1.,length(coord+.1*sin(coord.yx*7.+effect.x*8.)));
    color=mix(vec3(.01,.62,.97),vec3(.92,1.,1.),mist);
    alpha=mist;
  }else if(effect.x>=5.){
    // A cool rim keeps the white exhaust readable against snow.
    float age=effect.x-5.;
    vec2 uv=coord+age*.11*sin(coord.yx*6.+age*7.);
    float mist=1.-smoothstep(.17,1.,length(uv));
    color=mix(vec3(.32,.51,.65),vec3(.98,1.,1.),smoothstep(.18,.75,mist+.1*coord.y));
    alpha=mist;
  }else{
    // Mirrored, bevelled armour plates. Keep the hull visible through the glass.
    float x=coord.x*(effect.x<3.5?-1.:1.), y=coord.y;
    float d=max(abs(x-y*.22)-.52-.11*y,max(y+.44*q.x-.88,-y+.57*q.x-.89));
    float aa=clamp(fwidth(d)*.6,.035,.18);
    float edge=1.-smoothstep(.01,.11+aa,abs(d+.09));
    float shine=1.-smoothstep(.0,.12,abs(y-.33*x-.23));
    color=mix(vec3(.01,.2,.57),vec3(.04,.74,1.),.55+.4*y+.2*shine);
    color=mix(color,vec3(.72,1.,1.),max(edge,.81*shine));
    color=mix(color,vec3(.015,.24,.43),smoothstep(.0,.13,d));
    alpha=max(.21*glow,(1.-smoothstep(.11,.16+aa,d))*(.57+.39*edge+.19*shine));
  }
  gl_FragColor=vec4(color,alpha*effect.y);
}`;

export class RoleParticles {
  private centre=new THREE.InstancedBufferAttribute(new Float32Array(maxSprites*3),3).setUsage(THREE.DynamicDrawUsage);
  private style=new THREE.InstancedBufferAttribute(new Float32Array(maxSprites*4),4).setUsage(THREE.DynamicDrawUsage);
  private mesh:THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  private count=0;
  constructor(scene:THREE.Scene){
    const quad=new THREE.PlaneGeometry(),geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',quad.getAttribute('position'));
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('centre',this.centre);
    geometry.setAttribute('style',this.style);
    const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false});
    this.mesh=new THREE.Mesh(geometry,material);
    this.mesh.name='role-particles';
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    scene.add(this.mesh);
  }
  private add(x:number,y:number,z:number,w:number,h:number,type:number,opacity:number){
    if(this.count>=maxSprites)return;
    this.centre.setXYZ(this.count,x,y,z);
    this.style.setXYZW(this.count,w,h,type,opacity);
    this.count++;
  }
  guard(p:Point,time:number,reduced:boolean,opacity=1){
    const light=opacity*(reduced?1:.93+.07*Math.cos(time*5));
    for(const side of [-1,1]){
      this.add(p.x+side*1.16,.95,p.z-side*.99,1.09,1.82,side<0?3:4,light);
    }
  }
  cross(p:Point,size:number,opacity=1){
    this.add(p.x-1.28,2.56,p.z+1.09,size,size,0,opacity);
  }
  repair(p:Point,time:number,reduced:boolean,opacity=1,station=false){
    for(let i=0;i<(station?1:3);i++){
      const phase=reduced ? 0.42 : (time*.87+i/3)%1;
      const side=i===1?1.32:i===0?-1.23:-2.02;
      const size=i===0 ? 0.96 : 0.76;
      this.add(p.x+side*.76,.78+phase*2.33+(i===0 ? 0.58 : 0),p.z-side*.65,
        size,size,0,opacity*(reduced?1:Math.min(1,phase*6,(1-phase)*4)));
    }
  }
  sparks(p:Point,time:number){
    for(let i=0;i<6;i++){
      const age=(time*(1.15+i*.035)+i*.618)%1;
      const a=i*2.4+age*.35,r=1.1+age*.73;
      this.add(p.x+r*Math.sin(a),.22+age*(1.6+i%3*.45),p.z+r*Math.cos(a),
        .22,.54,1,Math.min(1,(1-age)*3));
    }
  }
  steam(p:Point,yaw:number,age:number,left:number,extended:boolean){
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    for(const side of [-1,1])for(let i=0;i<5;i++){
      const phase=age*1.75+i/5;
      const u=phase%1,offset=side>0 ? 0.5 : 0;
      const lateral=side*((extended?1.38:.83)+u*.51)+Math.sin(phase*4+offset)*.13;
      const back=(extended?1.43:1.05)+u*1.18;
      const size=.42+u*1.18;
      this.add(p.x+cos*lateral-sin*back,(extended?1.1:.85)+u*u*1.72,p.z-sin*lateral-cos*back,
        size,size*1.16,5+u,.87*Math.min(1,age*10,left*3.6,u*9)*(1-u*u));
    }
  }
  coolant(p:Point,yaw:number,age:number){
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    for(const side of [-1,1])for(let i=0;i<6;i++){
      const u=Math.max(0,Math.min(1,age*1.38-i*.076));
      const span=side*(.8+1.4*u),back=1+u*(1+.6*Math.cos(i*4));
      const size=.25+1.45*u;
      this.add(p.x+cos*span-sin*back,.85+u*u*(1+i*.28),p.z-sin*span-cos*back,
        size,size,6+u,.95*(1-u*u));
    }
  }
  ghost(p:Point,life:number){
    this.add(p.x,.92,p.z,1.9*life,2.4*life,2,.8*life);
  }
  flush(){
    this.mesh.visible=this.count>0;
    this.mesh.geometry.instanceCount=this.count;
    if(this.count)this.centre.needsUpdate=this.style.needsUpdate=true;
    this.count=0;
  }
}
