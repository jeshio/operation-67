import * as THREE from 'three';
import { artilleryPosition } from './artillery';
import { clamp01, offset } from './melee-shape';
import { circle, miniature } from './miniature';
import type { Operation } from './operation';
import { beams, dish, junction, lightOn, lightStage, panelsAvailable, POLAR, practiceFan,
  receiver, snow, ringLights, stationPanels, lightCooldown } from './polar-shape';
import { gunOffline, rotorRay, volley } from './squall-shape';
import { FAN, fanOrder, fanRay, RACK, rocket } from './ranged-shape';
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
    uniforms:{clock:{value:0},wind:{value:0},focus:{value:new THREE.Vector2()},
      flashes:{value:[new THREE.Vector3(),new THREE.Vector3()]},
      whiteout:{value:false},beacons:{value:ringLights.map(p=>new THREE.Vector2(p.x,p.z))},
      a:{value:new THREE.Vector4()},b:{value:new THREE.Vector4()},count:{value:0}},
    vertexShader:`varying vec2 at;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        at=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`varying vec2 at;
      uniform float wind,clock,count;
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
      float beam(vec4 light){
        vec2 edge=light.zw-light.xy, v=at-light.xy;
        float u=clamp(dot(edge,v)/max(.01,dot(edge,edge)),0.,1.);
        float d=length(v-u*edge);
        if(!whiteout)return smoothstep(.65,2.75,d);
        float corridor=smoothstep(1.+u,3.+2.*u,d);
        // Allow for the top of the radar projecting beyond the hull.
        float target=smoothstep(3.6,6.2,length(at-light.zw+vec2(1.,1.2)));
        return mix(.035,1.,min(corridor,target));
      }
      void main(){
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
          for(int i=0;i<${ringLights.length};i++)beacon=min(beacon,distance(at,beacons[i]));
          opacity*=mix(.37,1.,smoothstep(.45,2.25,beacon));
          if(count>0.)opacity*=beam(a);
          if(count>1.)opacity*=beam(b);
          vec3 color=mix(vec3(.56,.72,.84),vec3(1.,1.,1.),cloud);
          color+=vec3(.052)*smoothstep(.61,.94,spindrift);
          color=mix(color,vec3(1.),flake*.68);
          for(int i=0;i<2;i++){
            vec3 f=flashes[i];
            float light=f.z*(1.-smoothstep(.08,1.72,distance(f.xy,at)));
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
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(86,86),shader);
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
export class PolarView extends StreetMeshes {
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
    this.root.add(this.lights.root,this.wind,this.antenna,...this.shafts);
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
  private pedestal(p:Point,angle:number,on:boolean,tall=false){
    const h=tall?2.68:1.53;
    this.put('pad',ink,p.x,.18,p.z,.49,.36,.49);
    this.put('pad',steel,p.x,h/2,p.z,.14,h,.14);
    this.put('box',ink,p.x,h,p.z,1.03,.73,.86,angle);
    for(const side of [-1,1]){
      const q=offset(offset(p,angle,.48),angle+tau/4,side*.24);
      this.put('lit',on?0xfff8c1:steel,q.x,h+.01,q.z,.38,.5,.15,angle);
    }
    this.put('box',amber,p.x,h+.41,p.z,.91,.11,.68,angle);
  }
  private control(op:Operation,p:Point,i:number,lights:boolean,boss?:Point){
    const w=op.polar!,on=lightOn(op,i),active=lights?on:!!w.ready;
    const cooldown=lightCooldown(op);
    const c=active?mint:cooldown?steel:amber;
    this.put('pad',ink,p.x,.045,p.z,POLAR.radius,.08,POLAR.radius);
    this.ring(p,POLAR.radius,c);
    for(let j=0;j<20;j++){
      const a=j*tau/20,q=offset(p,a,1.26);
      const u=on?(w.until[i]-op.tick)/POLAR.light:cooldown?1-cooldown/(POLAR.light+POLAR.recharge):
        w.hold[i]/(lights?POLAR.lightHold:POLAR.hold);
      this.put('lit',j<20*u?ice:steel,q.x,.14,q.z,.29,.045,.18,a);
    }
    if(lights){
      const aim=boss??{x:p.x,z:-10};
      const mast=w.guns?{x:p.x*1.084,z:p.z*1.084}:{x:p.x+Math.sign(p.x)*1.25,z:p.z+.6};
      this.pedestal(mast,bearing(mast,aim),on,true);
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
      this.reticle(p,.61,c);
      this.put('pad',c,p.x,.18,p.z,.18,.21,.18);
      const a=bearing(p,dish);
      for(let j=0;j<6;j++){
        const q=offset(p,a,1.82+j*.44);
        this.put('lit',j===Math.floor(w.hold[i]/16)||active?mint:steel,q.x,.097,q.z,.13,.025,.32,a);
      }
    }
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
  update(s:Simulation,still:boolean,low:boolean){
    const op=s.expedition!.operation!,w=op.polar!,g=op.ranged,t=op.tick;
    const light=lightStage(s.wave),strength=snow(s.wave,op);
    const boss=s.enemies.find(e=>e.kind==='squall');
    const rays=light?beams(s.wave,op,boss):[];
    this.begin();this.root.visible=true;
    this.lights.update(s,rays,low);
    this.wind.visible=strength>0;
    const u=this.wind.material.uniforms,whiteout=s.wave===45;
    this.wind.material.depthTest=!whiteout;
    this.wind.renderOrder=whiteout?3:1;
    this.wind.scale.setScalar(whiteout?2:1);
    u.whiteout.value=whiteout;
    u.wind.value=strength;u.clock.value=still?0:t/60;u.count.value=rays.length;
    const focus=s.focus??s.player;
    u.focus.value.set(focus.x,focus.z);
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
            // Project the elevated flash onto the ground-aligned snow sheet.
            v.set(tip.x-tip.y*29/43,tip.z-tip.y*34/43,still?.62:1-age/6);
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
    if(panelsAvailable(s.wave,op))stationPanels(s.wave).forEach((p,i)=>this.control(op,p,i,light,boss));
    if(boss&&rays.length){
      this.ring(boss,3.87,ink);this.ring(boss,3.74,amber,.18);
      for(const side of [-1,1])this.put('lit',amber,boss.x+side*.44,5.36,boss.z,.91,.14,.18,0,0,side*.62);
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
    if(g?.kind==='hail'&&g.orbital){
      const lock=g.fire-RACK.lift;
      if(t<g.fire){
        const color=t<lock?amber:hot;
        if(t<lock)this.reticle(g.center,RACK.radius,color);
        if(t<lock)this.ring(g.center,RACK.radius+1.8*clamp01((lock-t)/POLAR.signal),ice);
        else for(let i=0;i<g.rows*3;i++)this.ring(rocket(g,i).point,RACK.radius,hot);
      }
      if(g.orbital.returned&&t<g.end){
        this.reticle(g.origin,1.18,hot,4.12);
        this.ring(g.origin,.84,ice,4.14);
        this.put('lit',hot,g.origin.x,4.16,g.origin.z,.37,.08,.37);
      }
    }
    this.end();
  }
}
