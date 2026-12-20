import * as THREE from 'three';
import { launchField } from './arenas';
import { pulseRadius, WALK, type Walker } from './walker-shape';

// One connected mesh. Negative rows lie on the floor behind the shock,
// zero is the damage front and positive rows curl up into the crest.
function shell(){
  const n=384,rows=[-1,-.58,-.22,-.075,0,.08,.21,.44,.7,.88,1];
  const vertices:number[]=[],triangles:number[]=[];
  for(const [j,row] of rows.entries())for(let i=0;i<n;i++){
    const a=i*Math.PI*2/n;
    vertices.push(Math.sin(a),row,Math.cos(a));
    if(!j)continue;
    const u=j*n+i,v=j*n+(i+1)%n;
    triangles.push(u-n,v-n,u,v-n,v,u);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(triangles);
  return geometry;
}

const vertexShader=`
  uniform float radius,clock,direction,amplitude;
  varying vec2 ground;
  varying float band;
  void main(){
    band=position.y;
    vec2 dir=position.xz;
    float h=max(0.,band);
    float swell=sin(dot(dir,vec2(21.,-13.))+clock*2.6)
               +.63*cos(dot(dir,vec2(39.,46.))-clock*4.)
               +.41*sin(dot(dir,vec2(105.,-83.))+clock*3.);
    float curl=h*(1.45-2.54*h+.23*swell);
    float shift=direction*(5.4*min(0.,band)+curl);
    ground=dir*(radius+shift);
    float y=.124+h*(3.97+amplitude*.74*swell);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(ground.x,y,ground.y,1.);
  }
`;

const fragmentShader=`
  varying vec2 ground;
  varying float band;
  uniform float clock,direction,power,gap;
  uniform int count;
  uniform vec2 lanes[8];
  uniform vec2 origin;
  uniform vec3 bounds;
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 v){
    vec2 cell=floor(v),f=fract(v);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),f.x),
               mix(hash(cell+vec2(0.,1.)),hash(cell+1.),f.x),f.y);
  }
  void main(){
    vec2 q=abs(ground+origin);
    if(q.x>bounds.x||q.y>bounds.y||q.x+q.y>bounds.z)discard;
    // Same world-space strip as safeGap(), including overlapping squad lanes.
    float edge=100.;
    for(int i=0;i<8;i++){
      if(i>=count)break;
      vec2 dir=lanes[i];
      if(dot(ground,dir)>0.)edge=min(edge,abs(dot(ground,vec2(dir.y,-dir.x)))-gap);
    }
    if(edge<0.)discard;
    float h=max(band,0.),trail=max(-band,0.);
    vec2 drift=vec2(1.87,-1.36)*(clock-h*.63);
    float n=noise(ground*.78+drift);
    float sparks=noise(ground*3.1+drift*2.+n*1.7);
    float flow=n*.69+sparks*.31;
    float rim=1.-smoothstep(.005,.13,abs(band));
    float fork=abs(h-(.31+.37*(n-.5)+.16*(sparks-.5)));
    float arc=1.-smoothstep(.008,.047,fork);
    float border=1.-smoothstep(.02,.43,edge);
    float flame=1.-smoothstep(.21,.89,h+.66*(.5-flow));
    float fade=1.-smoothstep(.62,1.,h);
    float fracture=1.-smoothstep(.008,.043,abs(flow-.52));
    vec3 deep=direction>0.?vec3(.83,.047,.012):vec3(.39,.042,.91);
    vec3 middle=direction>0.?vec3(1.,.54,.026):vec3(1.,.14,.73);
    vec3 core=direction>0.?vec3(1.,1.,.71):vec3(.86,.96,1.);
    float energy=direction>0.?flame*.72+arc*.47:flame*.45+.29*flow+arc*.85;
    float alpha=fade*(.32+.58*flame+.16*sparks+.22*arc);
    if(band<0.){
      energy=.8*fracture+.2*flow;
      alpha=(1.-smoothstep(0.,.98,trail))*(.29+.56*fracture+.13*sparks);
    }
    vec3 color=mix(deep,middle,smoothstep(.11,.72,energy));
    color=mix(color,core,clamp(max(rim,smoothstep(.8,1.1,energy))+border*.8,0.,1.));
    gl_FragColor=vec4(color,power*min(1.,max(rim,alpha)+border*.53*fade*(1.-trail)));
  }
`;

export class ReactorWave {
  private uniforms={
    lanes:{value:Array.from({length:8},()=>new THREE.Vector2())},count:{value:0},
    origin:{value:new THREE.Vector2()},gap:{value:WALK.gap},
    bounds:{value:new THREE.Vector3(launchField.halfWidth,launchField.halfDepth,
      Math.max(...launchField.sides.map(p=>Math.abs(p.x)+Math.abs(p.z))))},
    clock:{value:0},radius:{value:0},direction:{value:1},power:{value:1},amplitude:{value:1},
  };
  readonly wall=new THREE.Mesh(shell(),new THREE.ShaderMaterial({
    uniforms:this.uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,
    side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
  }));
  constructor(){
    this.wall.frustumCulled=false;
    this.wall.renderOrder=3;
  }
  update(w:Walker,t:number,still:boolean){
    const dt=t-w.since-WALK.pulse;
    this.wall.visible=(w.move==='out'||w.move==='back')&&dt>=0&&dt<=WALK.sweep;
    if(!this.wall.visible)return;
    const u=this.uniforms;
    u.origin.value.set(w.origin.x,w.origin.z);
    this.wall.position.set(w.origin.x,0,w.origin.z);
    u.clock.value=still?0:dt/60;
    u.radius.value=pulseRadius(w,t);
    u.direction.value=w.move==='out'?1:-1;
    u.power.value=still ? .74 : 1;
    u.amplitude.value=still ? .36 : 1;
    u.count.value=w.gaps.length;
    w.gaps.forEach((a,i)=>u.lanes.value[i].set(Math.sin(a),Math.cos(a)));
  }
}
