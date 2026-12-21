import * as THREE from 'three';
import type {GameEvent,Point} from './simulation';
import {NET} from './net/config';

// One repeating noise tile shared by every bank of vapour. Generate it once,
// without consuming simulation randomness or downloading a texture.
function turbulence(){
  let seed=149;
  const data=new Uint8Array(128*128);
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const tile=new THREE.DataTexture(data,128,128,THREE.RedFormat);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.magFilter=tile.minFilter=THREE.LinearFilter;
  tile.needsUpdate=true;
  return tile;
}
const noise=turbulence();

// In view space the cloud keeps its rounded top and broad rain shelf when the
// camera zooms. The front and back billows have independent wind and lighting.
export function cloudBanks(){
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},tile:{value:noise}},
    vertexShader:`varying vec2 p; varying vec3 weather;
      void main(){
        p=position.xy;weather=instanceColor;
        vec4 centre=modelViewMatrix*instanceMatrix[3];
        centre.xy+=p*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`varying vec2 p; varying vec3 weather;
      uniform sampler2D tile; uniform float time;
      float fog(vec2 q){
        return texture2D(tile,q*.018).r*.50+texture2D(tile,q*.037).r*.27+
          texture2D(tile,q*.078).r*.16+texture2D(tile,q*.165).r*.07;
      }
      float puff(vec2 q,vec2 centre,vec2 span){
        return 1.-length((q-centre)/span);
      }
      float volume(vec2 q){
        float n=puff(q,vec2(-.52,-.06),vec2(.34,.49));
        n=max(n,puff(q,vec2(-.20,.13),vec2(.4,.68)));
        n=max(n,puff(q,vec2(.18,.08),vec2(.36,.54)));
        n=max(n,puff(q,vec2(.45,-.06),vec2(.32,.41)));
        n=max(n,puff(q,vec2(.69,-.19),vec2(.21,.25)));
        return max(n,puff(q,vec2(.0,-.27),vec2(.81,.35)));
      }
      void main(){
        float flash=weather.r;
        // A charged rod pulls the cloud into a spinning funnel.
        if(weather.g>1.5){
          float r=length(p),a=atan(p.y,p.x+.00001)+3.9*r-time*1.8;
          vec2 q=vec2(cos(a),sin(a))*r;
          float n=fog(q*3.+time*.03);
          float crest=fog(q*5.+vec2(.1,.2));
          float h=r+.44*(n-.5)+.08*sin(a*4.);
          float cloud=(1.-smoothstep(.63,.96,h))*smoothstep(.025,.26,h);
          vec3 tint=mix(vec3(.07,.11,.2),vec3(.64,.76,.9),smoothstep(.31,.7,n+.24*(crest-.5)));
          tint+=vec3(.68,.81,1.)*(.35+flash)*exp(-4.*r)*(.5+crest);
          gl_FragColor=vec4(tint,weather.b*cloud);
          return;
        }
        float cold=weather.g;
        vec2 wind=vec2(time*.047,0.);
        vec2 uv=p*vec2(2.65,1.);
        float n=fog(uv+wind)-.5;
        float detail=fog(uv*1.41-wind*2.2+3.7)-.5;
        vec2 q=p+vec2(.14*n,.16*detail+.17*n);
        float mass=volume(q)+.28*n+.14*detail;
        float rim=smoothstep(-.20,.20,mass);
        float light=clamp((mass-volume(q+vec2(-.09,.17)))*1.42+.26+p.y*.43+n,0.,1.);
        float shelf=smoothstep(-.36,.2,p.y+.55*detail+.19*n);
        vec3 shade=mix(vec3(.115,.163,.23),vec3(.115,.28,.37),cold);
        vec3 tint=mix(shade,vec3(.46,.53,.63),.42+detail*1.18+.27*p.y);
        tint=mix(tint,vec3(.89,.95,.99),light*shelf*.81);
        float glow=exp(-dot(p+vec2(.04,.32),p+vec2(.04,.32))*4.);
        tint+=vec3(.39,.56,.79)*flash*glow*(.76+n*1.5+detail);
        float wisp=smoothstep(-.6,.0,mass)*.32;
        float edge=1.-smoothstep(.83,1.,max(abs(p.x),abs(p.y)));
        gl_FragColor=vec4(tint,weather.b*edge*mix(wisp,.95,rim));
      }`
  }),NET.players*2); // One storm and at most one concentrated charge per tank.
  mesh.renderOrder=2;
  return mesh;
}

// Each instance stores two world-space endpoints and a radius. A soft
// camera-facing profile wraps the white arc in a narrow coloured corona.
function channels(){
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 d; varying vec4 arc;
      void main(){
        vec3 a=(modelViewMatrix*vec4(instanceMatrix[0].xyz,1.)).xyz;
        vec3 b=(modelViewMatrix*vec4(instanceMatrix[1].xyz,1.)).xyz;
        vec2 delta=b.xy-a.xy;
        float len=length(delta);
        vec2 dir=len>.0001?delta/len:vec2(0.,1.);
        float r=instanceMatrix[2].x;
        d=position.xy*vec2(.5*len+5.*r,5.*r);
        arc=vec4(.5*len,instanceMatrix[2].xyz);
        vec3 p=.5*(a+b);
        p.xy+=d.x*dir+d.y*vec2(-dir.y,dir.x);
        p.z+=.5*(b.z-a.z)*position.x;
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec2 d; varying vec4 arc;
      void main(){
        float r=length(vec2(max(0.,abs(d.x)-arc.x),d.y))/arc.y;
        float core=1.-smoothstep(.10,.76,r);
        vec3 tint=mix(vec3(.23,.59,1.),vec3(1.,.58,.09),arc.w);
        float corona=(1.-smoothstep(.0,4.9,r))*.37;
        float alpha=core*min(1.,arc.z*1.7)+arc.z*corona;
        gl_FragColor=vec4(mix(tint,vec3(.98,1.,1.),smoothstep(.04,.71,core)),min(1.,alpha));
      }`
  }),NET.players*512);
  mesh.name='tempest-arcs';mesh.renderOrder=3;mesh.frustumCulled=false;
  mesh.visible=false;
  return mesh;
}

export class Lightning{
  private mesh=channels();
  private matrix=new THREE.Matrix4();
  private hits:{point:GameEvent;at:number}[]=[];
  constructor(scene:THREE.Scene){scene.add(this.mesh);}
  reset(){this.hits.length=0;this.mesh.visible=false;this.mesh.count=0;}
  hit(point:GameEvent,clock:number){
    // The finale emits both a lightning marker and its area damage.
    if(point.weapon==='storm'&&this.hits.some(q=>q.at===clock&&q.point.weapon==='lightning'&&
      q.point.x===point.x&&q.point.z===point.z))return;
    if(this.hits.length===NET.players*5)this.hits.shift();
    this.hits.push({point,at:clock});
  }
  private segment(x:number,y:number,z:number,bx:number,by:number,bz:number,r:number,alpha:number,warm:boolean){
    if(this.mesh.count>=this.mesh.instanceMatrix.count)return;
    this.matrix.set(x,bx,r,0,y,by,alpha,0,z,bz,Number(warm),0,0,0,0,1);
    this.mesh.setMatrixAt(this.mesh.count++,this.matrix);
  }
  bolt(a:Point,y:number,b:Point,h:number,size:number,strength:number,seed:number,warm=false){
    if(size<.005||strength<=.01)return;
    const len=Math.hypot(a.x-b.x,a.z-b.z,y-h);
    const bend=Math.min(1,len*.19);
    let x=a.x,z=a.z,py=y;
    for(let j=1;j<=14;j++){
      const u=j/14,v=(j===14?0:Math.sin(Math.PI*u)**.48)*bend;
      const nx=a.x+(b.x-a.x)*u+v*(.51*Math.sin(seed+j*.72)+.25*Math.sin(seed*4+j*4.2));
      const nz=a.z+(b.z-a.z)*u+v*(.42*Math.cos(seed+j*.57)+.29*Math.cos(seed*2+j*3.7));
      const ny=y+(h-y)*u+v*.21*Math.cos(j*2.48+seed);
      this.segment(x,py,z,nx,ny,nz,size*(1.1-.38*u),strength,warm);
      if(j===3||j===7||j===10){
        let fx=nx,fy=ny,fz=nz;
        const angle=seed+j*2.51;
        for(let i=0;i<5;i++){
          const turn=angle+.83*Math.sin(i*2.9+seed);
          const dx=bend*Math.sin(turn)*.46,dz=bend*Math.cos(turn)*.46;
          const dy=(h-y)*.047+.14*Math.cos(i*2.2+seed);
          this.segment(fx,fy,fz,fx+dx,fy+dy,fz+dz,size*(.62-.081*i),strength*(.82-.1*i),warm);
          fx+=dx;fy+=dy;fz+=dz;
        }
      }
      x=nx;py=ny;z=nz;
    }
    this.segment(b.x,h,b.z,b.x,h+.035,b.z,size*2.4,strength*.69,warm);
  }
  begin(clock:number,still:boolean){
    this.mesh.count=0;
    for(let i=this.hits.length-1;i>=0;i--){
      const {point:p,at}=this.hits[i],age=clock-at;
      if(age>.41){this.hits.splice(i,1);continue;}
      const major=p.weapon==='lightning';
      const intensity=still ? 0.53 : Math.max(0,1-age/.41)**1.4;
      const seed=p.x*.78+p.z*1.1+(still?0:at);
      this.bolt({x:p.x-.43,z:p.z-.55},major?9:5.18,p,.18,major ? 0.21 : 0.135,intensity,seed);
      for(const q of p.impacts?.slice(0,3)??[])this.bolt(p,.8,q,.54,.09,intensity,seed+q.x);
    }
  }
  finish(){
    this.mesh.visible=this.mesh.count>0;
    if(this.mesh.visible)this.mesh.instanceMatrix.needsUpdate=true;
  }
}
