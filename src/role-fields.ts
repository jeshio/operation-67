import * as THREE from 'three';

// Effects are composited before the red attack warnings. Keep depth testing so
// the far edge can disappear behind cover and avoid writing to the depth buffer.
const dome=new THREE.SphereGeometry(1,48,20,0,Math.PI*2,0,Math.PI/2);
const floor=new THREE.CircleGeometry(1.09,72).rotateX(-Math.PI/2);
const vertexShader=`
varying vec3 localPos;
varying vec3 viewNormal;
void main(){
  localPos=position;
  viewNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// A stereographic projection keeps the cells continuous over the crown.
// viewNormal.z is the facing term for the game's orthographic camera.
const shellShader=`
varying vec3 localPos;
varying vec3 viewNormal;
uniform float time, surge, age, strength;
uniform vec3 impact;
float hexDistance(vec2 p){
  vec2 period=vec2(1.,1.73205);
  vec2 a=mod(p,period)-period*.5, b=mod(p+period*.5,period)-period*.5;
  vec2 q=abs(dot(a,a)<dot(b,b)?a:b);
  return max(q.x,dot(q,vec2(.5,.866025)));
}
void main(){
  vec3 n=normalize(localPos);
  float facing=clamp(normalize(viewNormal).z,0.,1.);
  float rim=1.-smoothstep(.08,.72,facing);
  float lip=1.-smoothstep(.08,.25,facing);
  float foot=1.-smoothstep(.0,.28,n.y);
  vec2 cell=n.xz*(6.3/(1.+n.y));
  float aa=clamp(length(fwidth(cell))*.35,.012,.09);
  float hex=hexDistance(cell);
  float grid=smoothstep(.437-aa,.47+aa,hex);
  float seam=smoothstep(.32,.45,hex)-grid;
  float travel=fract(time*.32)*1.7-.35;
  float sweep=1.-smoothstep(.01,.16,abs(n.y-travel));
  float d=distance(n,impact);
  float hit=(1.-smoothstep(.0,.54,age))*(1.-smoothstep(.0,.18,abs(d-age*1.95)));
  float ignition=1.-smoothstep(.0,.21,abs(n.y-(surge*1.46-.23)));
  float wave=max(ignition,sweep*.86);
  float glow=clamp(.65*rim+.44*foot+.58*wave+hit,0.,1.);
  vec3 blue=mix(vec3(.01,.16,.78),vec3(.0,.58,1.),glow);
  vec3 color=mix(blue,vec3(.01,.16,.51),seam*.52);
  color=mix(color,vec3(.12,.95,1.),grid);
  color=mix(color,vec3(.76,1.,1.),clamp(lip+grid*glow*.91+hit,0.,1.));
  float opacity=.13+.57*rim+.26*lip+.18*foot+grid*(.3+.36*glow)+.15*seam+.1*wave+.73*hit;
  float flare=max(ignition,hit);
  color=mix(color,vec3(.78,1.,1.),flare*.79);
  opacity+=.28*ignition;
  gl_FragColor=vec4(color,min(opacity,.98)*strength);
}`;

// One surface draws the contact glow, high-contrast boundary, moving notches
// and outward pulse. The bright centre line is always at the gameplay radius.
const floorShader=`
varying vec3 localPos;
uniform float time, surge, strength;
uniform bool repair;
void main(){
  vec2 p=localPos.xz;
  float r=length(p);
  float angle=atan(p.y,p.x)/6.2831853;
  float dist=abs(r-1.);
  float aa=clamp(fwidth(r),.003,.04);
  float edge=1.-smoothstep(.011,.018+aa,dist);
  float border=1.-smoothstep(.035,.044+aa,dist);
  float light=1.-smoothstep(.01,.1,dist);
  float dash=step(.24,fract(angle*20.-time*.6));
  float ticks=step(.18,fract(angle*12.+time*.35))*(1.-smoothstep(.008,.015+aa,abs(r-.926)));
  float pulse=repair?fract(time*.53):1.-surge;
  float scan=(1.-smoothstep(.0,.055,abs(r-pulse)))*smoothstep(.08,.38,pulse)*(1.-smoothstep(.82,1.,pulse));
  float hot=.5+.5*cos(angle*18.84956+time*2.7);
  float stroke=repair?dash:1.;
  vec3 ink=repair?vec3(.0,.23,.17):vec3(.0,.16,.49);
  vec3 tint=repair?vec3(.02,1.,.51):vec3(.04,.77,1.);
  vec3 core=repair?vec3(.72,1.,.84):vec3(.78,1.,1.);
  vec3 color=mix(tint,ink,border*stroke);
  color=mix(color,mix(tint,core,hot*.86+.14),max(ticks,edge*stroke));
  float opacity=max(border*stroke*.96,ticks*.85)+light*(.21+.18*hot);
  opacity+=r<1. ? (repair?.08:.03)+scan*(repair?.5:.48) : .0;
  if(repair){
    // Six crosses inset in the broken ring, oriented towards the centre.
    vec2 uv=vec2((fract(angle*6.+.5)-.5)*.84,r-.805);
    vec2 q=abs(uv);
    float crossDist=max(min(q.x,q.y)-.029,max(q.x,q.y)-.083);
    float pad=1.-smoothstep(.012,.026,crossDist);
    color=mix(color,mix(ink,core,1.-smoothstep(-.008,.006,crossDist)),pad);
    opacity=max(opacity,pad*.93);
  }
  gl_FragColor=vec4(color,min(1.,opacity)*strength*(repair?.86:1.));
}`;

export function roleField(scene:THREE.Scene){
  const uniforms={
    time:{value:0},surge:{value:0},strength:{value:1},repair:{value:false},
    impact:{value:new THREE.Vector3()},age:{value:1},
  };
  const shader=(fragmentShader:string)=>new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false,
  });
  const edge=new THREE.Mesh(floor,shader(floorShader));
  const shell=new THREE.Mesh(dome,shader(shellShader));
  const group=new THREE.Group();
  group.name='squad-field';
  group.renderOrder=-1;
  shell.renderOrder=1;
  group.add(edge,shell);
  scene.add(group);
  return {group,edge,shell,uniforms};
}

// A small, role-coloured glint around the vehicle leaves the hull legible.
export function personalField(color:number){
  return new THREE.ShaderMaterial({
    uniforms:{tint:{value:new THREE.Color(color).convertLinearToSRGB()}},
    vertexShader,transparent:true,depthWrite:false,toneMapped:false,
    fragmentShader:`
      varying vec3 viewNormal;
      uniform vec3 tint;
      void main(){
        float z=clamp(normalize(viewNormal).z,0.,1.);
        float fringe=1.-smoothstep(.06,.77,z);
        float core=1.-smoothstep(.15,.35,z);
        gl_FragColor=vec4(mix(tint,vec3(1.),.76*core),.045+.68*fringe+.22*core);
      }`,
  });
}
