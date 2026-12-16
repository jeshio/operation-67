import * as THREE from 'three';
import { NET } from './net/config';
import type { GameEvent, Point, Tank } from './simulation';
import type { AimArea } from './zone-view';
import { hexGrid } from './role-fields';
import { WALL, wallPose, profile, span } from './wall';

const arcLength=profile.at(-1)!.arc;
const pane=new THREE.PlaneGeometry(2,1,span.length-1,profile.length-1);
for(let j=0;j<profile.length;j++)for(let i=0;i<span.length;i++){
  const row=profile[profile.length-1-j],col=span[i],index=j*span.length+i;
  pane.attributes.position.setXYZ(index,col.u,row.y,-col.back-row.back);
  pane.attributes.uv.setXY(index,col.u,row.arc);
}
const vertexShader=`
varying vec2 p;
void main(){
  p=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader=`
varying vec2 p;
uniform float time, health, radius, age, fade;
uniform vec2 hit;
const float height=${arcLength.toFixed(6)};
${hexGrid}
void main(){
  vec2 m=p*vec2(radius,1.);
  vec2 edge=vec2(radius-abs(m.x),min(m.y,height-m.y));
  // Keep a soft edge in world units even on the wider upgraded wall.
  // The drifting variation only changes the width of the falloff.
  float drift=sin(3.1*m.x+1.7*m.y+time*1.2)*sin(2.8*m.y-1.2*m.x-time*.75);
  vec2 softness=vec2(1.38,1.08)*(1.+.23*drift);
  vec2 mask=smoothstep(vec2(0.),softness,edge);
  float coverage=mask.x*mask.y;
  vec2 cell=m*1.24;
  float aa=clamp(length(fwidth(cell))*.27,.018,.1);
  float wire=smoothstep(.43-aa,.48+aa,hexDistance(cell));
  float glow=1.-smoothstep(.0,1.85,min(edge.x,edge.y));
  float pulse=1.-smoothstep(.01,.4,abs(m.y-(fract(time*.36)*(height+1.)-.5)));
  float shock=(1.-smoothstep(.0,.36,age))*(1.-smoothstep(.0,.5,abs(length(m-hit)-age*8.)));
  float charge=(1.-smoothstep(health-.12,health+.12,abs(p.x)))*(1.-smoothstep(.3,1.55,height-m.y));
  float top=smoothstep(${WALL.upright},height,m.y);
  float light=clamp(.37*wire+.52*glow+.20*pulse+.55*shock+.38*top,0.,1.);
  vec3 base=mix(vec3(.005,.21,.72),vec3(.01,.82,1.),light);
  vec3 color=mix(base,vec3(.58,1.,1.),wire*(.65+.35*pulse));
  color=mix(color,vec3(.73,1.,1.),clamp(.3*charge+shock,0.,1.));
  color=mix(color,vec3(1.,.49,.12),(1.-smoothstep(.18,.32,health))*glow);
  float alpha=.34-.11*top+.14*glow+.15*pulse+.56*wire+.11*charge+.8*shock;
  gl_FragColor=vec4(color,min(1.,alpha)*coverage*fade);
}`;

function screen(scene:THREE.Scene){
  const uniforms={time:{value:0},health:{value:1},radius:{value:4},age:{value:1},hit:{value:new THREE.Vector2()},fade:{value:1}};
  const mesh=new THREE.Mesh(pane,new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,transparent:true,side:THREE.DoubleSide,depthWrite:false,toneMapped:false,
  }));
  mesh.material.forceSinglePass=true;
  mesh.name='energy-wall';
  scene.add(mesh);
  return mesh;
}
type Break={a:Point;b:Point;at:number};
const pieces=36;

export class WallView{
  private panels:ReturnType<typeof screen>[];
  private preview:ReturnType<typeof screen>;
  private hits=new Map<number,Point&{at:number;y:number}>();
  private breaks:Break[]=[];
  private pose=new THREE.Object3D();
  private glass=new THREE.InstancedMesh(new THREE.CylinderGeometry(.42,.42,.08,6),
    new THREE.MeshBasicMaterial({color:0x91faff,toneMapped:false}),NET.players*pieces);
  constructor(scene:THREE.Scene){
    this.preview=screen(scene);
    this.preview.name='energy-wall-preview';
    this.preview.material.uniforms.fade.value=.5;
    this.panels=Array.from({length:NET.players},()=>screen(scene));
    this.glass.name='wall-fragments';this.glass.frustumCulled=false;scene.add(this.glass);
    this.reset();
  }
  reset(){
    this.preview.visible=false;
    for(const p of this.panels)p.visible=false;
    this.glass.visible=false;this.hits.clear();this.breaks.length=0;
  }
  impact(e:GameEvent,clock:number){
    if(e.actorId===undefined)return;
    if(e.weapon==='wall-break'&&e.impacts?.length===2){
      if(this.breaks.length>=NET.players)this.breaks.shift();
      this.breaks.push({a:e.impacts[0],b:e.impacts[1],at:clock});
    }else this.hits.set(e.actorId,{x:e.x,z:e.z,y:e.y??1.44,at:clock});
  }
  update(friends:Tank[],clock:number,reduced:boolean,now:number,point:(t:Tank)=>Point,aim?:AimArea){
    this.preview.visible=aim?.wallAngle!==undefined;
    if(aim?.wallAngle!==undefined){
      this.preview.position.set(aim.center.x,0,aim.center.z);
      this.preview.rotation.y=aim.wallAngle;
      this.preview.scale.x=this.preview.material.uniforms.radius.value=aim.r;
    }
    let n=0;
    for(const t of friends){
      const f=t.kit?.field;
      if(t.role!=='guardian'||t.hp<=0||t.netInactive||!f?.wall||f.until<=now||n>=this.panels.length)continue;
      const p=wallPose(t,f,point(t)),hit=this.hits.get(t.id);
      const mesh=this.panels[n++],u=mesh.material.uniforms;
      // Keep the lip at its collision height throughout activation and fade.
      const fade=reduced?1:.6+.4*Math.min(1,(f.until-now)/.2,(now-f.until+WALL.duration)/.2);
      mesh.visible=true;mesh.rotation.y=p.angle;
      mesh.position.set(p.x,0,p.z);
      mesh.scale.set(p.r,1,1);
      u.fade.value=fade;u.health.value=f.wall.hp/WALL.hp;u.radius.value=p.r;
      u.time.value=reduced?0:clock;u.age.value=hit&&!reduced?clock-hit.at:1;
      if(hit){
        const rise=Math.max(0,hit.y-WALL.upright);
        const arc=Math.min(hit.y,WALL.upright)+WALL.lip*Math.asin(Math.min(1,rise/WALL.lip));
        u.hit.value.set((hit.x-p.x)*Math.cos(p.angle)-(hit.z-p.z)*Math.sin(p.angle),arc);
      }
    }
    for(;n<this.panels.length;n++)this.panels[n].visible=false;
    for(const [id,h] of this.hits)if(clock-h.at>.36)this.hits.delete(id);
    this.glass.count=0;
    for(let j=this.breaks.length-1;j>=0;j--){
      const {a,b,at}=this.breaks[j],u=(clock-at)/.52;
      if(u>=1||reduced){this.breaks.splice(j,1);continue;}
      for(let i=0;i<pieces;i++){
        const f=((i%12)+.5)/12;
        const row=profile[i<12?0:i<24?1:9],width=Math.hypot(b.x-a.x,b.z-a.z)||1;
        const back=WALL.bow*((2*f-1)**2-1)+row.back;
        this.pose.position.set(a.x+(b.x-a.x)*f+(b.z-a.z)/width*back+u*Math.cos(i*3.6),
          row.y+.45+(1.6+i%3)*u-6*u*u,
          a.z+(b.z-a.z)*f-(b.x-a.x)/width*back+u*Math.sin(i*3.6));
        this.pose.rotation.set(1.57+u*4,i+u*5,u*i);
        this.pose.scale.setScalar(1-u);this.pose.updateMatrix();
        this.glass.setMatrixAt(this.glass.count++,this.pose.matrix);
      }
    }
    this.glass.visible=this.glass.count>0;
    if(this.glass.visible)this.glass.instanceMatrix.needsUpdate=true;
  }
}
