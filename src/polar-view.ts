import * as THREE from 'three';
import { districtSurface, stationHeight } from './district-height';
import { FlareView } from './flare-view';
import { CONFIG } from './config';
import { cloudsAt, consoles, ORBIT, orbitSignal, POLE, poleSalvo, wallBurns, impactCenter, combined } from './pole-shape';
import { relative } from './hurricane-shape';
import { artilleryPosition } from './artillery';
import { clamp01, offset } from './melee-shape';
import { circle, miniature } from './miniature';
import type { Operation } from './operation';
import { beams, dish, junction, lightOn, lightStage, panelsAvailable, POLAR, practiceFan,
  receiver, snow, ringLights, stationPanels, lightCooldown } from './polar-shape';
import { gunOffline, radiatorOpen, rotorRay, volley } from './squall-shape';
import { FAN, fanOrder, fanRay } from './ranged-shape';
import { clipped, Searchlights } from './ranged-warning';
import type { Point, Simulation } from './simulation';
import { StreetMeshes } from './street-models';

const steel=0x46617a,ink=0x192945,ice=0xd8f2fc,amber=0xffaf28,mint=0x44ffe1,hot=0xff4726;
const bearing=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const tau=2*Math.PI;
// The lessons use ground drift. The whiteout veils the whole scene, with
// the same world-space projection for the driver, beacons and searchlights.
// GroundMarks render above it so incoming attacks remain readable.
function drift(){
  const shader=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{contact:{value:new THREE.Vector3()},cloudCount:{value:0},banks:{value:Array.from({length:5},()=>new THREE.Vector4())},
      tanks:{value:Array.from({length:4},()=>new THREE.Vector2())},clock:{value:0},wind:{value:0},focus:{value:new THREE.Vector2()},
      flashHeight:{value:[0,0]},flashes:{value:[new THREE.Vector3(),new THREE.Vector3()]},
      whiteout:{value:false},beacons:{value:ringLights.map(p=>new THREE.Vector2(p.x,p.z))},
      a:{value:new THREE.Vector4()},b:{value:new THREE.Vector4()},count:{value:0}},
    vertexShader:`varying vec2 ground;
      varying vec3 sight;
      uniform bool whiteout;
      uniform float cloudCount;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        if(whiteout||cloudCount>0.)world.y=.071;
        ground=world.xz;
        vec2 clip=uv*2.-1.;
        vec2 screen=(clip+projectionMatrix[2].xy)/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        sight=vec3(screen,-1.)*mat3(viewMatrix);
        gl_Position=!isOrthographic&&(whiteout||cloudCount>0.)?
          vec4(clip,0.,1.):projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`varying vec2 ground;
      varying vec3 sight;
      vec2 at;
      vec3 ray;
      uniform float flashHeight[2];
      uniform float wind,clock,count,cloudCount;
      uniform vec4 banks[5];
      uniform vec3 contact;
      uniform vec2 tanks[4];
      uniform vec2 focus;
      uniform vec4 a,b;
      uniform bool whiteout;
      uniform vec3 flashes[2];
      uniform vec2 beacons[${ringLights.length}];
      float hash(vec2 p){
        vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float gust(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      float flakes(vec2 p){
        vec2 cell=floor(p);
        float seed=hash(cell);
        vec2 d=fract(p)-.18-.64*vec2(seed,hash(cell+15.));
        return smoothstep(.48,.91,fract(27.1*seed))*(1.-smoothstep(.02,.185,length(d)));
      }
      // In chase view a ground-plane offset cannot follow a barrel as
      // the camera turns. Measure distance to the real 3D viewing ray.
      float gap(vec2 xz,float height){
        vec3 v=vec3(xz.x,height,xz.y)-cameraPosition;
        return length(v-ray*max(0.,dot(ray,v)));
      }
      float beam(vec4 light){
        vec2 edge=light.zw-light.xy, v=at-light.xy;
        float u=clamp(dot(edge,v)/max(.01,dot(edge,edge)),0.,1.);
        float d=length(v-u*edge);
        if(!whiteout)return smoothstep(.65,2.75,d);
        float corridor=smoothstep(1.+u,3.+2.*u,d);
        float hull=isOrthographic?length(at-light.zw+vec2(1.,1.2)):gap(light.zw,2.25);
        float target=smoothstep(3.6,6.2,hull);
        return mix(.035,1.,min(corridor,target));
      }
      void main(){
        at=ground;
        ray=normalize(sight);
        if(!isOrthographic&&(whiteout||cloudCount>0.)){
          // Stop the texture before it aliases at the horizon. Fade into
          // airborne snow above it, keeping the near field transparent.
          float height=whiteout ? .07 : 1.24;
          float travel=min(68.,max(.1,cameraPosition.y-height)/max(.001,-ray.y));
          at=cameraPosition.xz+ray.xz*travel;
        }
        if(cloudCount>0.){
          if(!isOrthographic&&ray.y>=0.)discard;
          vec2 p=at-vec2(.95,.32)*clock;
          float a=gust(.34*p), b=gust(.68*p+vec2(a,clock*.51));
          float edge=(a*.7+b*.3-.5)*.54;
          float shade=0., mist=0.;
          for(int i=0;i<5;i++){
            if(float(i)>=cloudCount)break;
            vec4 c=banks[i];
            vec2 v=(at-c.xy)/c.zw;
            float f=i==0?.34:1.;
            shade=max(shade,f*(1.-smoothstep(.8,1.27,length(v-vec2(.12,.17))+edge)));
            mist=max(mist,f*(1.-smoothstep(.67,1.19,length(v)+edge)));
          }
          if(shade+mist<.01)discard;
          float feather=1.;
          for(int j=0;j<4;j++)feather=min(feather,smoothstep(.95,2.65,
            isOrthographic?distance(at,tanks[j]-vec2(.36,.46)):gap(tanks[j],.9)));
          float flake=flakes(at*vec2(1.74,2.7)-clock*vec2(6.,2.)+b);
          vec3 fog=mix(vec3(.53,.69,.86),vec3(1.),.22+.49*a+.26*b+.5*flake);
          vec3 color=mix(vec3(.08,.21,.37),fog,smoothstep(.03,.53,mist));
          for(int j=0;j<2;j++){
            vec3 f=flashes[j];
            color=mix(color,vec3(1.,.67,.28),f.z*(1.-smoothstep(.1,3.7,distance(at,f.xy))));
          }
          // A radar return opens only a soft window in the passing cloud.
          float hull=1.-smoothstep(3.2,8.6,isOrthographic?
            length(at-contact.xy+vec2(1.7,2.)):gap(contact.xy,2.54));
          float fogAlpha=mix(.08,1.,feather)*max(mist*.94,shade*.34);
          gl_FragColor=vec4(color,fogAlpha*(1.-.46*hull*contact.z));
          return;
        }
        if(whiteout){
          vec2 p=vec2(at.x+.25*at.y,at.y-.25*at.x);
          float billow=gust(p*vec2(.14,.22)-clock*vec2(.51,.18));
          float flake=flakes(p*vec2(1.12,2.35)-clock*vec2(9.,.9)+billow*2.);
          p.y+=billow*2.4;
          float mist=gust(p*vec2(.26,.74)-clock*vec2(1.83,.14));
          float spindrift=gust(p*vec2(.42,3.)-clock*vec2(4.7,.3));
          float cloud=.50*billow+.34*mist+.16*spindrift;
          float distanceFade=smoothstep(2.75,9.4,length(at-focus)+4.2*(cloud-.5));
          float opacity=mix(.035,.945+.05*cloud,distanceFade);
          float beacon=100.;
          for(int i=0;i<${ringLights.length};i++){
            vec2 p=beacons[i];
            float d=distance(at,p);
            if(!isOrthographic)d=min(d,gap(p*1.084,2.2));
            beacon=min(beacon,d);
          }
          opacity*=mix(.37,1.,smoothstep(.45,2.25,beacon));
          if(!isOrthographic)opacity*=mix(.07,1.,smoothstep(1.03,2.2,gap(focus,.93)));
          if(count>0.)opacity*=beam(a);
          if(count>1.)opacity*=beam(b);
          vec3 color=mix(vec3(.56,.72,.84),vec3(1.,1.,1.),cloud);
          color+=vec3(.052)*smoothstep(.61,.94,spindrift);
          color=mix(color,vec3(1.),flake*.68);
          if(!isOrthographic){
            float sky=smoothstep(-.26,-.055,ray.y);
            color=mix(color,vec3(.75,.84,.94)-.23*max(ray.y,0.),sky);
            opacity*=1.-.51*smoothstep(.02,.35,ray.y);
          }
          for(int i=0;i<2;i++){
            vec3 f=flashes[i];
            float d=isOrthographic?distance(f.xy-flashHeight[i]*vec2(29.,34.)/43.,at):gap(f.xy,flashHeight[i]);
            float light=f.z*(1.-smoothstep(.08,isOrthographic?1.72:1.03,d));
            color=mix(color,vec3(1.,.52,.13),light*light);
          }
          gl_FragColor=vec4(color,wind*opacity);
          return;
        }
        float strip=at.y*1.7+at.x*.29-clock*3.;
        float flurry=.54+.19*sin(strip)+.1*sin(3.3*strip+at.x*.2)+.12*sin(at.y*.4+clock*2.);
        float distanceFade=smoothstep(3.,14.,distance(at,focus));
        float strength=wind*mix(.15,.89,distanceFade)*(.56+.44*flurry);
        if(count>0.)strength*=beam(a);
        if(count>1.)strength*=beam(b);
        vec3 haze=mix(vec3(.26,.44,.63),vec3(.74,.88,.97),flurry*flurry);
        gl_FragColor=vec4(haze,strength);
      }`,
  });
  // Only the two banks need subdivisions. Extend the flat border in
  // four strips, keeping UVs linear for the full-screen boss passes.
  const sheet=new THREE.PlaneGeometry(86,86,42,16);
  const {position,uv}=sheet.attributes;
  for(let j=0;j<=16;j++)for(let i=0;i<=42;i++){
    const n=j*43+i,x=i===0?-43:i===42?43:i-21,z=j===0?-43:j===16?43:j-8;
    position.setXYZ(n,x,-z,stationHeight(x,z));
    uv.setXY(n,.5+x/86,.5-z/86);
  }
  const mesh=new THREE.Mesh(sheet,shader);
  mesh.frustumCulled=false;
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.071;mesh.renderOrder=1;
  return mesh;
}
function reflector(){
  const head=miniature('polar/antenna',m=>{
    m.loft('y',0,0,0,ice,[[-.35,circle(.29,18)],[.23,circle(1.09,18),steel],
      [.31,circle(1.09,18),ice],[.12,circle(.83,18)],[-.2,circle(.24,18)]]);
    m.drum(ink,0,.32,0,.065,1.04);
    m.drum(amber,0,.87,0,.18,.28);
  });
  head.rotation.x=1.03;
  const pivot=new THREE.Group();pivot.position.set(dish.x,1.76,dish.z);pivot.add(head);
  return pivot;
}
function fallingRelay(){
  const model=miniature('pole/relay',m=>{
    m.block(ink,0,0,0,1.82,1.41,2.42,.29,.1);
    m.drum(amber,0,0,0,.95,1.86,'z',8);
    m.drum(steel,0,0,0,.115,8.3,'x');
    m.loft('z',0,0,0,ice,[[.85,circle(.33,14)],[1.49,circle(1.13,14)],[1.57,circle(1.13,14),steel],[1,circle(.39,14)]]);
    for(const k of [-1,1]){
      m.block(ice,k*3,0,0,3.2,.14,2.4);
      for(let i=0;i<4;i++)for(let j=-1;j<=1;j++)
        m.block(i%2?0x2775b2:0x194780,k*(1.86+i*.76),0,j*.76,.71,.21,.71);
    }
  });
  model.visible=false;
  return model;
}
// These fixtures can be driven through. Keep the ground markings when
// passing between a beacon and the chase camera.
function foreground(p:Point,eye:Point,driver:Point){
  const x=eye.x-driver.x,z=eye.z-driver.z;
  const u=((p.x-driver.x)*x+(p.z-driver.z)*z)/Math.max(.01,x*x+z*z);
  return u>=0&&u<=1&&Math.hypot(p.x-driver.x-x*u,p.z-driver.z-z*u)<1.18;
}

export class PolarView extends StreetMeshes {
  private eye?:Point;
  private driver!:Point;
  private relay=fallingRelay();
  private flares=new FlareView();
  private contactTick=-100;
  readonly lights=new Searchlights();
  readonly wind=drift();
  // An elevated beam identifies the chassis even when a building cuts its
  // footprint on the ground. No dynamic lights or shadow maps are needed.
  readonly shafts=ringLights.map(()=>{
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.23,1.35,1,16,1,true),
      new THREE.MeshBasicMaterial({color:0xffcf45,transparent:true,opacity:.26,toneMapped:false,depthWrite:false}));
    mesh.renderOrder=2;
    return mesh;
  });
  readonly antenna=reflector();
  constructor(){
    super();
    this.root.add(this.flares.root,this.lights.root,this.wind,this.antenna,this.relay,...this.shafts);
  }
  private ring(p:Point,r:number,c:number,y=.15){
    this.put('ring',c,p.x,y,p.z,r,1,r);
  }
  private reticle(p:Point,r:number,c:number,y=.18){
    this.ring(p,r,c,y);
    for(let j=0;j<4;j++){
      const a=j*tau/4,q=offset(p,a,r);
      this.put('lit',c,q.x,y+.04,q.z,.135,.035,.68,a);
    }
  }
  private pedestal(p:Point,angle:number,on:boolean,tall=false,color=amber,charge=0){
    if(this.eye&&foreground(p,this.eye,this.driver))return;
    const h=tall?2.68:1.53;
    this.put('pad',ink,p.x,.18,p.z,.49,.36,.49);
    this.put('pad',steel,p.x,h/2,p.z,.14,h,.14);
    this.put('box',ink,p.x,h,p.z,1.03,.73,.86,angle);
    for(const side of [-1,1]){
      const q=offset(offset(p,angle,.48),angle+tau/4,side*.24);
      this.put('lit',on?0xfff8c1:steel,q.x,h+.01,q.z,.38,.5,.15,angle);
    }
    this.put('lit',color,p.x,h+.41,p.z,1.07,.12,.89,angle);
    if(!tall)return;
    // Side rails and a rear repeater can be seen from the approach,
    // even while the projector itself is aiming away from the driver.
    const back=offset(p,angle,-.44);
    for(const side of [-1,1]){
      const wing=offset(p,angle+tau/4,side*.58);
      this.put('lit',color,wing.x,h,wing.z,.1,.48,.44,angle);
      const q=offset(back,angle+tau/4,side*.19);
      this.put('lit',color,q.x,h,q.z,.46,.12,.08,angle,0,side*.62);
    }
    this.put('box',ink,p.x,1.34,p.z,.36,1.96,.36,angle);
    for(let j=0;j<5;j++)this.put('lit',j<5*charge?color:steel,p.x,.62+.33*j,p.z,.38,.1,.38,angle);
  }
  private control(op:Operation,p:Point,i:number,lights:boolean,boss?:Point){
    const w=op.polar!,on=lightOn(op,i),active=lights?on:!!w.ready;
    const cooldown=lightCooldown(op);
    const c=active?mint:cooldown?steel:amber;
    this.put('pad',ink,p.x,.045,p.z,POLAR.radius,.08,POLAR.radius);
    this.ring(p,POLAR.radius,c);
    const duration=lights?POLAR.lightHold:POLAR.hold;
    const u=on?(w.until[i]-op.tick)/POLAR.light:cooldown?1-cooldown/(POLAR.light+POLAR.recharge):
      active?1:w.hold[i]<duration?w.hold[i]/duration:0;
    for(let j=0;j<20;j++){
      const a=j*tau/20,q=offset(p,a,1.26);
      this.put('lit',j<20*u?ice:steel,q.x,.14,q.z,.29,.045,.18,a);
    }
    if(lights){
      const aim=boss??{x:p.x,z:-10};
      const mast=w.guns?{x:p.x*1.084,z:p.z*1.084}:{x:p.x+Math.sign(p.x)*1.25,z:p.z+.6};
      this.pedestal(mast,bearing(mast,aim),on,true,c,u);
      const shaft=this.shafts[i];
      shaft.visible=on;
      if(on){
        const target=new THREE.Vector3(aim.x,boss?2.34:.25,aim.z);
        const axis=new THREE.Vector3(mast.x,2.68,mast.z).sub(target);
        shaft.position.copy(target).addScaledVector(axis,.5);
        shaft.scale.y=axis.length();
        shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
      }
      for(let k=0;k<8;k++){
        const a=k*tau/8,q=offset(p,a,.72);
        this.put('lit',c,q.x,.18,q.z,.12,.04,.28,a);
      }
      this.ring(p,.51,c,.19);
    }
    else{
      this.console(p,0,c,u,false);
      this.reticle(p,.61,c);
      this.put('pad',c,p.x,.18,p.z,.18,.21,.18);
      const a=bearing(p,dish);
      for(let j=0;j<6;j++){
        const q=offset(p,a,1.82+j*.44);
        this.put('lit',j<6*u?mint:steel,q.x,.097,q.z,.13,.025,.32,a);
      }
    }
  }
  // Repeat the floor glyph above the outer edge of a panel. The sign
  // faces the driver and uses the same shared charge as the ground ring.
  private console(p:Point,index:number,color:number,progress:number,disabled:boolean){
    if(!this.eye)return;
    const base=offset(p,bearing({x:0,z:0},p),1.42);
    if(foreground(base,this.eye,this.driver))return;
    const a=bearing(base,this.eye);
    const bar=(x:number,y:number,w:number,h:number,roll=0)=>{
      const q=offset(offset(base,a,.135),a+tau/4,x);
      this.put('lit',color,q.x,y,q.z,w,h,.07,a,0,roll);
    };
    this.put('box',ink,base.x,.81,base.z,.13,1.58,.14,a);
    this.put('box',ink,base.x,1.95,base.z,1.09,1.04,.22,a);
    if(disabled)for(const d of [-1,1])bar(0,1.95,.13,.99,d*.79);
    else if(index===1)for(let k=-2;k<=2;k++)bar(k*.183,1.95,.104,k%2 ? 0.4 : k ? 0.25 : 0.76);
    else{
      const sides=index===2?6:8;
      for(let j=0;j<sides;j++){
        const b=tau*j/sides;
        bar(.34*Math.sin(b),1.95+.34*Math.cos(b),index===2 ? 0.43 : 0.32,.098,-b);
      }
      if(!index)bar(0,1.95,.18,.18);
    }
    for(let j=0;j<5;j++)this.put('lit',j<5*progress?ice:steel,base.x,.46+j*.19,base.z,.23,.115,.21,a);
  }
  private tutorialFan(t:number){
    const g=practiceFan();
    if(t>g.end+54)return;
    this.pedestal(dish,0,t>=g.start);
    if(t<g.start)return;
    fanOrder.forEach((index,j)=>{
      const {tip,angle}=fanRay(g,index,false);
      const end=offset(tip,angle,6.55);
      if(t<g.fire)this.put('lit',amber,(end.x+tip.x)/2,.14,(end.z+tip.z)/2,.08,.02,6.55,angle);
      for(let i=0;i<2;i++){
        const age=t-g.fire-(2*j+i)*FAN.step;
        if(age<0||age>32)continue;
        const q=offset(tip,angle,age*FAN.speed/60);
        this.put('lit',0xff64bc,q.x,.87,q.z,.14,.12,.91,angle);
        this.put('lit',ice,q.x,.89,q.z,.17,.11,.31,angle);
      }
    });
    for(const side of [-1,1])this.put('lit',mint,side*.74,.16,7.56,.18,.035,2.48);
  }
  private training(s:Simulation,op:Operation){
    const t=op.tick,w=op.polar!,trial=w.training;
    this.reticle(receiver,1.18,mint);
    if(!trial){
      this.reticle(s.targetPlayers()[0]??junction,1.25,amber);
      return;
    }
    const age=t-POLAR.practiceLock;
    const c=trial.returned?mint:amber;
    if(age<POLAR.practiceFlight){
      this.reticle(trial.center,1.27,c);
      const q=artilleryPosition({style:'rocket',from:{...dish,y:2.25},duration:1.5},trial.center,age/POLAR.practiceFlight);
      this.put('pad',steel,q.x,q.y,q.z,.19,1.13,.19);
      this.put('lit',c,q.x,q.y+.53,q.z,.33,.27,.33);
      this.ring(q,.43,ink);
    }else if(age<POLAR.practiceFlight+36)this.ring(trial.center,.5+(age-POLAR.practiceFlight)*.085,c);
  }
  private pole(s:Simulation,op:Operation,still:boolean){
    const p=op.pole!,w=op.polar!,t=op.tick,g=poleSalvo(op);
    this.flares.update(this,p,t,s.localId,still);
    const u=this.wind.material.uniforms,cells=cloudsAt(t,p.crew);
    u.cloudCount.value=cells.length;
    cells.forEach((c,i)=>u.banks.value[i].set(c.x,c.z,c.rx,c.rz));
    const team=s.allies??s.targetPlayers();
    for(let i=0;i<4;i++){
      const q=team[i]??s.player;
      u.tanks.value[i].set(q.x,q.z);
    }
    const boss=s.enemies.find(e=>e.kind==='hail'),site=s.portals.find(e=>e.kind==='hail');
    const fx=p.guided.filter(q=>t-q.start<15);
    for(let i=0;i<2;i++){
      const q=fx[i]??p.craters.at(-1-i);
      u.flashes.value[i].set(q?.x??0,q?.z??0,q&&!still?clamp01(1-(t-q.start)/15):0);
    }
    // Broken floes pushed away from the entry lane.
    if(site){
      const approach=bearing(site,s.player),u=clamp01(1-site.remaining/CONFIG.waves.warning);
      for(let i=0;i<34;i++){
        const f=still?1:clamp01(2*u-i/26),k=i%2?1:-1;
        const q=relative(site,approach,k*(1.8+i%4+f*3.5),6*u+.21*(i%6));
        this.put('stone',i%3?ice:0x77bde6,q.x,.23+Math.sin(f*Math.PI)*(1+i%4),q.z,.36+i%4*.15,.49,.84,i,f*4,i*.6);
      }
    }
    if(!op.issued&&!op.settled)consoles.forEach((q,i)=>{
      const active=[!!w.ready,p.suppress>t,p.dome>t][i];
      const disabled=p.disabled[i]>t||!i&&(op.phase===3||op.pending===3),cool=p.energy>t;
      const color=disabled?hot:active?mint:cool?steel:[amber,0xed8aff,0x39c9ff][i];
      this.put('pad',ink,q.x,.057,q.z,1.54,.12,1.54);
      this.ring(q,1.55,color);
      const progress=disabled?0:active?1:cool?1-(p.energy-t)/POLE.recharge:
        w.hold[i]<POLE.hold?w.hold[i]/POLE.hold:0;
      this.console(q,i,color,progress,disabled);
      for(let j=0;j<18;j++){
        const a=j*tau/18,pos=offset(q,a,1.21);
        this.put('lit',j<18*progress?ice:steel,pos.x,.18,pos.z,.32,.055,.15,a);
      }
      if(disabled)for(const k of [-1,1])this.put('lit',hot,q.x,.15,q.z,.22,.07,1.51,k*.79);
      else if(!i)this.reticle(q,.55,color);
      else if(i===1)for(let k=-2;k<=2;k++)this.put('lit',color,q.x+k*.29,.16,q.z,.13,.054,k ? 0.56+(k%2 ? 0.47 : 0) : 1.68);
      else this.put('dome',color,q.x,.16,q.z,.74,.78,.74);
      if(w.hold[i]&&w.hold[i]<POLE.hold&&!cool){
        this.ring(q,1.7,mint,1.72);this.put('lit',mint,q.x,2.45,q.z,.19,.63,.19);
      }
      if(i===2&&active){
        this.put('dome',0x58fafa,q.x,.11,q.z,POLE.shield,4.29,POLE.shield);
        this.ring(q,POLE.shield,mint);
      }
    });
    if(!op.issued&&p.ping?.kind==='cover'&&w.hold.some(n=>n>0&&n<POLE.hold)){
      for(const k of [-1,1])this.put('lit',mint,p.ping.x+k*.29,2.9,p.ping.z,.73,.15,.19,0,0,k*.63);
    }
    for(const q of team){
      const inbound=p.guided.filter(r=>r.target===q.id);
      if(!inbound.length||q.hp<=0)continue;
      const y=1.86+(still?0:.14*Math.sin(t*.14));
      for(const [i,r] of inbound.entries()){
        const x=q.x+(i-(inbound.length-1)/2)*.51;
        const color=r.mode==='lead'?0x408fff:r.mode==='flank'?amber:hot;
        this.put('lit',color,x,y,q.z,.28,.65,.28);
        this.put('lit',ice,x,y+.35,q.z,.25,.16,.25);
      }
    }
    const contact:THREE.Vector3=u.contact.value;
    const reveal=boss&&p.spotted?.at===t?1:0;
    const dt=Math.max(0,t-this.contactTick);
    const fade=t<this.contactTick||dt>60?reveal:contact.z+(reveal-contact.z)*(1-Math.exp(-dt/14));
    this.contactTick=t;
    contact.set(boss?.x??0,boss?.z??0,boss?fade:0);
    const orbit=g?.orbital,signal=orbitSignal(op);
    if(g&&orbit&&signal){
      const locked=signal!=='tracking',hit=t-g.fire-ORBIT.flight;
      if(boss&&t<g.fire&&fade>.01)
        this.put('holo',0x46daff,boss.x,10,boss.z,.34*fade,13,.34*fade);
      const points=locked&&combined(g)?[impactCenter(g)]:orbit.second?[g.center,orbit.second]:[g.center];
      if(hit<0)for(const at of points){
        if(!locked){
          const u=clamp01((t-g.start)/(g.fire-ORBIT.lift-g.start));
          this.put('holo',amber,at.x,7.04,at.z,.11,14,.11);
          // A tightening scanner indicates acquisition, not the impact area.
          for(let i=0;i<4;i++){
            const a=i*tau/4+(still?0:u*2.4);
            const pt=offset(at,a,1.65-u*.69);
            this.put('lit',amber,pt.x,.19,pt.z,.44,.06,.12,a);
          }
        }else{
          const c=signal==='returned'?mint:hot;
          this.put('holo',c,at.x,7.04,at.z,.56,14,.56);
          // The last pulse descends only after the strike point is fixed.
          // It stays above the hull if the ground circle is out of view.
          if(this.eye){
            const y=still?2.5:1.94-4.7*hit/(ORBIT.lift+ORBIT.flight);
            this.ring(at,.59,c,y);this.ring(at,.46,ice,y+.11);
          }
          if(hit>-16)this.put('lit',ice,at.x,7,at.z,.15,14,.15);
        }
      }
    }
    if(p.wall&&t>=p.wall.start){
      for(let i=-23;i<=23;i++){
        const at=relative(p.wall,p.wall.angle,i*.81,0);
        if(!wallBurns(p.wall,at,t))continue;
        const height=still?1:1.33+.67*Math.sin(t*.31+i*9);
        this.put('lit',hot,at.x,height/2,at.z,.56,height,.69,p.wall.angle,.18);
        this.put('lit',amber,at.x,.33,at.z,.68,.69,.86,p.wall.angle);
      }
    }
    for(const q of p.craters){
      const r=t-q.start;
      this.put('pad',ink,q.x,.042,q.z,1.88,.082,1.88);
      this.ring(q,2.04,r<120?hot:steel);
      for(let j=0;j<8;j++){
        const a=j*tau/8,pt=offset(q,a,1.72);
        this.put('stone',j%2?steel:ice,pt.x,.17,pt.z,.51,.39,.38,a,j*.3);
      }
    }
    const wreck=op.wreck;
    if(wreck){
      const age=(t-wreck.start)/60;
      if(age<POLE.rupture){
        const u=clamp01((age-2.21)/1.64);
        this.reticle(wreck,8-6*u,hot);
        if(u){
          this.relay.visible=!still;
          this.relay.position.set(wreck.x-6*(1-u),2.42+15*(1-u*u),wreck.z+3*(1-u));
          this.relay.rotation.set(1.24+u*3.5,u*2.35,.52+u*3.19);
          this.put('holo',hot,wreck.x,9,wreck.z,.25+u*u*2,18,.25+u*u*2);
          this.put('lit',ice,wreck.x,18-15*u*u,wreck.z,.44,5,.44);
        }
      }else{
        this.put('pad',ink,wreck.x,.043,wreck.z,6.24,.087,6.24);
        this.put('box',0x283042,wreck.x,.24,wreck.z,6.5,.56,10,wreck.angle);
        for(let i=0;i<22;i++){
          const pt=offset(wreck,i*2.4,1+i%6);
          this.put('box',i%4?ink:steel,pt.x,.31,pt.z,1.9,.59,1.7,i,.24,i*.31);
          if(i%4===0)this.put('lit',hot,pt.x,.67,pt.z,.17,.12,1.27,i);
        }
      }
    }
  }
  update(s:Simulation,still:boolean,low:boolean,camera?:THREE.Camera){
    this.eye=camera instanceof THREE.PerspectiveCamera?camera.position:undefined;
    this.driver=s.focus??s.player;
    const op=s.expedition!.operation!,w=op.polar!,g=op.ranged,t=op.tick;
    const light=lightStage(s.wave),strength=snow(s.wave,op);
    const boss=s.enemies.find(e=>e.kind==='squall');
    const rays=light?beams(s.wave,op,boss):[];
    this.begin(districtSurface(4,s.districtField));this.root.visible=true;this.relay.visible=false;this.flares.root.visible=false;
    this.lights.update(s,rays,low);
    this.wind.visible=!!op.pole||strength>0;
    const u=this.wind.material.uniforms,whiteout=s.wave===45;
    u.cloudCount.value=0;
    this.wind.material.depthTest=!whiteout&&!op.pole;
    this.wind.renderOrder=whiteout||op.pole?3:1;
    this.wind.scale.setScalar(whiteout?2:1);
    u.whiteout.value=whiteout;
    u.wind.value=strength;u.clock.value=still?0:t/60;u.count.value=rays.length;
    u.focus.value.set(this.driver.x,this.driver.z);
    rays.forEach(({origin,aim},i)=>{
      const end=whiteout?aim:clipped(s,origin,bearing(origin,aim),Math.hypot(aim.x-origin.x,aim.z-origin.z));
      (i?u.b:u.a).value.set(origin.x,origin.z,end.x,end.z);
    });
    if(strength&&whiteout){
      const shots=g?.kind==='squall'?volley(g):[];
      const flashes:THREE.Vector3[]=u.flashes.value;
      flashes.forEach((v,i)=>{
        v.z=0;
        const side=i?1:-1;
        if(g?.kind!=='squall'||gunOffline(op,side)||t<g.fire||t>=g.end)return;
        for(let j=shots.length-1;j>=0;j--){
          const age=t-g.fire-shots[j];
          if(age<0||j%2!==i)continue;
          if(age<6){
            const {tip}=rotorRay(g,side,t,op);
            u.flashHeight.value[i]=tip.y;
            v.set(tip.x,tip.z,still ? 0.62 : 1-age/6);
          }
          break;
        }
      });
    }
    if(strength){
      for(const o of s.obstacles){
        const c=o.kind==='cover'?0xb5e7ff:0x80b7cc;
        for(const sign of [-1,1]){
          this.put('lit',c,o.x+sign*(o.w/2+.04),.1,o.z,.085,.03,o.d+.1);
          this.put('lit',c,o.x,.1,o.z+sign*(o.d/2+.04),o.w+.1,.03,.085);
        }
      }
      if(!still)for(let i=0;i<(low?24:72)*strength;i++){
        const x=(i*17.4+t*.32)%44-22,z=(i*13.2+t*.06)%42-21;
        this.put('lit',ice,x,.35+i%8*.27,z,.58+(i%4)*.28,.034,.035,-.18);
      }
    }
    for(const shaft of this.shafts)shaft.visible=false;
    if(op.pole){this.antenna.visible=false;this.pole(s,op,still);this.end();return;}
    if(panelsAvailable(s.wave,op))stationPanels(s.wave).forEach((p,i)=>this.control(op,p,i,light,boss));
    if(boss&&rays.length){
      const open=radiatorOpen(op,boss.id,boss.kind);
      const color=open?mint:amber;
      this.ring(boss,3.87,ink);this.ring(boss,3.74,color,.18);
      for(const side of [-1,1])this.put('lit',color,boss.x+side*.44,5.36,boss.z,.91,.14,.18,0,0,side*.62);
      if(open){
        const left=Math.max((w.stoppedUntil-t)/POLAR.brake,
          g?.kind==='squall'&&g.hot&&t>=g.end?(g.recover-t)/(g.recover-g.end):0);
        for(let j=0;j<24*clamp01(left);j++){
          const a=tau*j/24,p=offset(boss,a,3.98);
          this.put('lit',mint,p.x,.24,p.z,.73,.095,.21,a);
        }
      }
    }
    if(s.wave===44)this.tutorialFan(t);
    if(s.capture){
      this.ring(junction,2.82,mint);
      if(s.wave===47&&s.capture.progress>=3)this.reticle(junction,1.98,mint);
    }
    this.antenna.visible=!light;
    if(!light){
      const a=bearing(dish,g?.kind==='hail'&&g.orbital?.returned?g.origin:s.targetPlayers()[0]??junction);
      this.antenna.rotation.y=a;
      this.put('pad',steel,dish.x,.6,dish.z,.32,1.32,.32);
      this.put('pad',ink,dish.x,.18,dish.z,.82,.36,.82);
      this.ring(dish,.94,w.ready?mint:amber);
    }
    if(s.wave===48)this.training(s,op);
    this.end();
  }
}
