import * as THREE from 'three';
import { BALANCE, CONFIG } from './config';
import { BULLET_LIFETIME } from './weapons';
import type { Surface } from './crossing-height';
import type { Bullet, GameEvent, Point } from './simulation';

// Share a draw call across the entire volley. Keep space for every live round
// even when a lot of shots have just struck cover.
const flashLimit=48, capacity=CONFIG.limits.bullets+flashLimit+BALANCE.hazards;
interface Flash extends Point {
  y:number; born:number; size:number; kind:number; seed:number; duration:number;
}
function style(weapon?:string){
  switch(weapon){
    case 'echo-assault':return 4;
    case 'echo-engineer':return 5;
    case 'echo-guardian':return 6;
    case 'echo-scout':return 7;
    case 'sniper':return 1;
    case 'light':case 'shooter':return 2;
    case 'factory':case 'citadel':case 'hail':case 'squall':return 3;
    default:return 0;
  }
}

// Orient each ribbon along the projected velocity. Only its tail foreshortens.
// The head stays centred on the interpolated position from the game.
const vertexShader=`
attribute vec3 origin;
attribute vec4 flight;
attribute vec3 style;
varying vec2 p;
varying vec4 fx;
void main(){
  vec4 centre=viewMatrix*vec4(origin,1.);
  vec3 velocity=mat3(viewMatrix)*vec3(flight.x,0.,flight.y);
  float foreshorten=max(.001,length(velocity.xy));
  vec2 dir=velocity.xy/foreshorten;
  float tail=flight.w*foreshorten/flight.z;
  p=position.xy*2.;
  p.x-=(.5-position.x)*tail;
  fx=vec4(style,tail);
  centre.xy+=(dir*p.x+vec2(-dir.y,dir.x)*p.y)*flight.z;
  centre.z+=min(0.,p.x)*velocity.z*flight.z/foreshorten;
  gl_Position=projectionMatrix*centre;
}`;

const fragmentShader=`
uniform float clock;
varying vec2 p;
varying vec4 fx;
const vec3 ink=vec3(.055,.0,.068);
float soft(float radius,float aa,float d){
  return 1.-smoothstep(radius-aa,radius+aa,d);
}
void main(){
  float kind=fx.x, seed=fx.y, age=fx.z;
  bool ghost=kind==2., watcher=kind==1., boss=kind==3.;
  vec3 red=ghost?vec3(1.,.04,.43):watcher?vec3(1.,.29,.0):vec3(1.,.012,.07);
  vec3 heat=ghost?vec3(1.,.79,.98):watcher?vec3(1.,1.,.61):vec3(1.,.76,.36);
  if(kind==4.){red=vec3(1.,.08,.015);heat=vec3(1.,.85,.22);}
  if(kind==5.){red=vec3(.98,.04,.47);heat=vec3(.52,1.,.76);}
  if(kind==6.){red=vec3(.78,.02,.28);heat=vec3(.71,.95,1.);}
  if(kind==7.){red=vec3(.67,.05,1.);heat=vec3(.99,.78,1.);}
  float r=length(p);
  float aa=clamp(length(fwidth(p))*.43,.01,.11);
  float a=atan(p.y,p.x+.00001);
  float t=clock*8.+seed;
  if(watcher){
    // The Watcher fires a travelling eye, not a locked line. Keep the pupil
    // centred on the live projectile and build a tapered wake behind it.
    if(age>=0.){
      float wave=.16+.64*sqrt(age);
      float iris=abs(p.y)+p.x*p.x*1.35;
      float tear=soft(.06,aa,abs(iris-wave*.49))*soft(wave+.08,aa,abs(p.x));
      float flash=soft((1.-age)*.095,aa,abs(p.y)+.11*abs(p.x));
      float shards=soft(.14,aa,abs(r-wave))*pow(max(0.,cos(10.*a+seed)),12.);
      float spark=max(shards,max(tear,flash));
      vec3 col=mix(ink,red,soft(.25,.38,r)+.24);
      gl_FragColor=vec4(mix(col,heat,spark),max(spark,.91*soft(.43,.34,r))*(1.-age*age));
      return;
    }
    float u=clamp(-p.x/max(.001,fx.w),0.,1.);
    float tail=smoothstep(.03,.34,-p.x)*(1.-smoothstep(.72,1.,u));
    float y=abs(p.y);
    float tongue=.36*(1.-u)+.055*sin(18.*u-t);
    float fork=abs(y-tongue);
    float spur=soft(.045,aa,abs(y-.58*(1.-u)-.12*sin(12.*u+t)));
    float ember=soft(.13*(1.-u),aa,fork);
    float edge=soft(tongue+.12,aa,y);
    vec3 col=mix(ink,red,clamp(ember+.6*spur,0.,1.));
    col=mix(col,heat,max(.75*spur,soft(.058,aa,y)*(1.-u)));
    float opacity=tail*max(edge,max(ember,spur));
    float lid=y+.68*p.x*p.x;
    float flare=soft(.52,.46,r);
    float outside=soft(.52,aa,lid);
    float iris=soft(.38,aa,r);
    float slit=soft(.08,aa,abs(p.x)+p.y*p.y*1.29);
    vec3 eye=mix(red,ink,outside);
    eye=mix(eye,red,soft(.37,aa,lid));
    eye=mix(eye,heat,iris);
    eye=mix(eye,vec3(1.),soft(.24,aa,r));
    eye=mix(eye,ink,slit);
    float mask=max(outside,.64*flare);
    gl_FragColor=vec4(mix(col,eye,mask),max(opacity,mask));
    return;
  }
  if(age>=0.){
    // A black star opens into a broken rim and sheds tapering shards.
    float spoke=pow(abs(cos(a*(boss?7.:5.)+seed+.25*sin(3.*a))),9.);
    float ray=pow(abs(cos(a*2.+seed)),22.);
    float wave=(boss?.42:.16)+(boss?.43:.62)*sqrt(age);
    float edge=abs(r-wave*(.89+.065*sin(a*7.+seed)+.18*spoke));
    float ring=soft(.035,aa,edge)*smoothstep(-.95,.12,cos(a*9.+seed));
    float burst=soft((.31+.36*ray+.33*spoke)*(1.-age),aa,r);
    float shard=soft(.13,aa,abs(r-wave)) * spoke;
    float flash=soft(.21*(1.-age),aa,r);
    float light=max(max(shard,ring),burst);
    vec3 col=mix(ink,red,clamp(.18+light+soft(.085,.04,edge)*.45,0.,1.));
    col=mix(col,heat,light*(1.-age)*(boss?.55:1.));
    col=mix(col,vec3(1.,.96,.89),flash);
    float fog=soft(.49,.39,r);
    float opacity=max(light,.56*fog+.55*soft(.09,aa,edge));
    gl_FragColor=vec4(col,opacity*(1.-smoothstep(.2,1.,age)));
    return;
  }
  // Twin filaments peel away from a dark, tapered wake.
  float u=clamp(-p.x/max(.001,fx.w),0.,1.);
  float fade=(1.-u*u)*smoothstep(.0,.32,fx.w)*smoothstep(.0,.27,-p.x);
  float width=(.31+.04*sin(t+11.*u))*(1.-.84*u);
  float y=p.y-.105*sin(9.*u-t)*u;
  float fork=(kind==6. ? .36 : kind==7. ? .09 : ghost ? .32 : .19)*sin(8.*u-t*.76)*sin(u*3.14);
  float side=abs(abs(y)-abs(fork));
  float smoke=soft(width+.09,.15,side);
  float ribbon=soft(width*.52,aa,side);
  float thread=soft(.036,aa,abs(side-width*.9));
  vec3 col=mix(ink,red,ribbon*.87+thread*.75);
  col=mix(col,heat,soft(.047,aa,side)*(1.-u)*.88);
  float opacity=fade*max(thread,max(ribbon,.94*smoke));
  // Hot iris, dark limbus, slit pupil and a moving outer corona.
  float flame=.045*sin(6.*a+t)+.031*sin(11.*a-t*1.6);
  float glow=soft(.5+flame,.48,r);
  float halo=soft(.45+flame,aa,r);
  float rim=soft(.37,aa,r);
  float iris=soft(.288,aa,r);
  float pupil=soft(.085,aa*.78,abs(p.x)+p.y*p.y*1.58);
  vec3 eye=mix(red,ink,halo);
  eye=mix(eye,red,rim);
  eye=mix(eye,heat,iris);
  eye=mix(eye,vec3(1.,1.,.95),soft(.195,aa,r));
  eye=mix(eye,ink,pupil*(boss?1.:.28));
  float mask=max(halo,glow*(boss?.79:.61));
  gl_FragColor=vec4(mix(col,eye,mask),max(opacity,mask));
}`;

function attribute(size:number){
  return new THREE.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(THREE.DynamicDrawUsage);
}
export class EclipseShots {
  private origin=attribute(3);
  private flight=attribute(4);
  private style=attribute(3);
  private mesh:THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  private flashes:Flash[]=[];
  private count=0;
  bullets=0;

  constructor(scene:THREE.Scene){
    const quad=new THREE.PlaneGeometry(),geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',quad.getAttribute('position'));
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('origin',this.origin);
    geometry.setAttribute('flight',this.flight);
    geometry.setAttribute('style',this.style);
    const material=new THREE.ShaderMaterial({
      vertexShader,fragmentShader,uniforms:{clock:{value:0}},transparent:true,depthWrite:false,toneMapped:false,
    });
    this.mesh=new THREE.Mesh(geometry,material);
    this.mesh.name='eclipse-shots';
    this.mesh.frustumCulled=this.mesh.visible=false;
    this.mesh.renderOrder=8;
    scene.add(this.mesh);
  }
  reset(){
    this.flashes.length=this.bullets=this.count=this.mesh.geometry.instanceCount=0;
    this.mesh.visible=false;
  }
  handle(events:GameEvent[],time:number){
    const volleys=new Map<string,Flash>();
    for(const e of events){
      const kind=style(e.weapon);
      if(e.type==='shot'&&e.owner==='enemy'&&e.muzzles?.length){
        const tip=e.muzzles[0],key=e.source+'/'+e.tick;
        const volley=volleys.get(key);
        if(volley){
          // A fan or a full circle gets one crown centred above its caster.
          volley.x=e.x;volley.z=e.z;volley.y=kind===3?3.05:1.55;
          volley.size=e.weapon==='citadel'?4.28:2.54;volley.duration=.38;
          continue;
        }
        const flash={x:tip.x,y:tip.y+.26,z:tip.z,kind,born:time,seed:tip.bulletId%31,
          size:kind===3?1.66:kind===1?2.16:1.28,duration:.21};
        volleys.set(key,flash);
        this.flashes.push(flash);
      }else if(e.type==='launch'&&e.artillery==='shell'){
        this.flashes.push({x:e.x,y:e.y??1,z:e.z,kind:3,born:time,seed:(e.eventId??0)%31,size:1.55,duration:.23});
      }else if(e.type==='hit'&&(e.owner==='enemy'||(e.owner==='roma'&&e.actorId!==undefined&&(e.source??0)>1))){
        this.flashes.push({x:e.x,y:e.y??1.32,z:e.z,kind,born:time,seed:(e.eventId??0)%31,size:kind===1?2.08:1.58,duration:.26});
      }
    }
    if(this.flashes.length>flashLimit)this.flashes.splice(0,this.flashes.length-flashLimit);
  }
  private surface?:Surface;
  begin(time:number,reduced:boolean,dim=false,surface?:Surface){
    this.surface=surface;
    this.mesh.material.depthTest=!dim;
    this.count=this.bullets=0;
    this.mesh.material.uniforms.clock.value=reduced?0:time;
    let live=0;
    for(const flash of this.flashes){
      const age=(time-flash.born)/flash.duration;
      if(age>=1||reduced)continue;
      this.flashes[live++]=flash;
      this.origin.setXYZ(this.count,flash.x,flash.y+(surface?.(flash.x,flash.z)??0),flash.z);
      this.flight.setXYZW(this.count,1,0,flash.size,0);
      this.style.setXYZ(this.count,flash.kind,flash.seed,age);
      this.count++;
    }
    this.flashes.length=live;
  }
  // Artillery supplies the exact arc and smoke. Leave all bullet slots free.
  orb(at:Point&{y:number},id:number){
    if(this.count>=capacity-CONFIG.limits.bullets)return false;
    this.origin.setXYZ(this.count,at.x,at.y,at.z);
    this.flight.setXYZW(this.count,.76,-.65,1.08,0);
    this.style.setXYZ(this.count++,3,id%31,-1);
    return true;
  }
  add(b:Bullet,pose:Point,reduced:boolean){
    if(this.bullets>=CONFIG.limits.bullets)return false;
    const speed=Math.hypot(b.vx,b.vz);
    if(!speed)return false;
    const kind=style(b.weapon);
    const size=kind===6 ? 1.04 : kind===3 ? .94 : kind===1?1.06:.72;
    const length=reduced ? .7 : kind===7?4.8:kind===6?1.6:kind===3?3.55:kind===1?4.6:2.45;
    // The host sweeps a straight segment through cover. Restrict the wake to
    // distance already flown, including when a peer first sees it mid-flight.
    const travel=Math.max(0,(BULLET_LIFETIME-b.life)*speed-Math.hypot(b.x-pose.x,b.z-pose.z));
    this.origin.setXYZ(this.count,pose.x,(b.y??.75)+(this.surface?.(pose.x,pose.z)??0),pose.z);
    this.flight.setXYZW(this.count,b.vx/speed,b.vz/speed,size,Math.min(length,travel));
    this.style.setXYZ(this.count,kind,b.id%31,-1);
    this.bullets++;this.count++;
    return true;
  }
  flush(){
    this.mesh.visible=this.count>0;
    this.mesh.geometry.instanceCount=this.count;
    if(!this.count)return;
    for(const attr of [this.origin,this.flight,this.style]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,this.count*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
}
