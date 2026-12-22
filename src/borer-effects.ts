import { millHeight, mineHeight } from './district-height';
import * as THREE from 'three';
import { FIELDS } from './arenas';
import { CONFIG } from './config';
import { surfaceTick, boreSpec, BORER, FAULT, borerCues as cue, breakerDeath, boreRun, clamp01, tunnel, wingStart, type Charge } from './melee-shape';
import type { Enemy, Point } from './simulation';

const shard=new THREE.DodecahedronGeometry(1);
const facet=new THREE.OctahedronGeometry(1);
const earth=new THREE.MeshStandardMaterial({flatShading:true,roughness:1});
const powder=new THREE.MeshBasicMaterial({transparent:true,opacity:.28,depthWrite:false});
const hot=new THREE.MeshBasicMaterial({toneMapped:false});
const earthTones=[0x482e28,0x80513a,0x643e33,0xa57952,0x474052];
const snowTones=[0xcde1e8,0xf4efe0,0x92afbe];
const noise=(i:number)=>{const n=Math.sin(i*37.19+4.3)*823.18;return n-Math.floor(n);};
const tau=Math.PI*2;
interface Print extends Point { angle:number; tick:number; track:boolean; seed:number }

// Three batches for all ground effects. Keep the world coordinates of actual
// contact points so changing the future exit never rotates the old trench.
export function borerEffects(body:THREE.Group,variant:number){
  const rock=variant===3?[0x423456,0x5f446d,0x48314b,0x976958,0x332749]:earthTones;
  const chips=variant===3?[0xc799ff,0xebe1ff,0x9973cd]:snowTones;
  const surface=variant===2?millHeight:variant===3?mineHeight:undefined;
  const B=boreSpec(variant),scale=B.radius/BORER.radius;
  const root=new THREE.Group(),transform=new THREE.Object3D(),tint=new THREE.Color();
  const soil=new THREE.InstancedMesh(shard,earth,variant===3?540:410);
  const mist=new THREE.InstancedMesh(shard,powder,variant===3?112:72);
  const light=new THREE.InstancedMesh(facet,hot,variant===3?208:108);
  const batches=[soil,mist,light];
  for(const batch of batches){batch.frustumCulled=false;batch.count=0;root.add(batch);}
  soil.receiveShadow=true;
  body.add(root);
  const prints:Print[]=[];
  let serial=0,start=-1,heading=0,driving=false;
  let contact:Point|undefined;
  let last:Point|undefined;
  function put(batch:THREE.InstancedMesh,c:number,x:number,y:number,z:number,w:number,h:number,d:number,a=0,pitch=0,roll=0){
    if(batch.count>=batch.instanceMatrix.count||h<.001)return;
    transform.position.set(x,y+(surface?.(x,z)??0),z);
    transform.rotation.set(pitch,a,roll,'YXZ');
    transform.scale.set(w,h,d);transform.updateMatrix();
    batch.setMatrixAt(batch.count,transform.matrix);
    batch.setColorAt(batch.count++,tint.setHex(c));
  }
  // A broken rim with independent soil, snow crust and angular chips.
  function crater(p:Point,r:number,u:number){
    if(u<=0)return;
    r*=Math.sqrt(u);
    put(soil,0x362625,p.x,.03,p.z,r,.075*u,r,1);
    put(soil,0x201b20,p.x,.06,p.z,r*.72,.068*u,r*.69,.37);
    for(let i=0;i<18;i++){
      const a=i*tau/18,h=(.17+noise(i)*.26)*u;
      const d=r*(.79+.2*noise(i+4));
      const x=p.x+Math.sin(a)*d,z=p.z+Math.cos(a)*d;
      put(soil,rock[i%5],x,h*.4,z,r*.28,h,r*.23,a,.3);
      if(i%3)put(soil,chips[i%3],x,h*1.2,z,r*.2,h*.32,r*.18,a,-.4);
      if(i%2)put(soil,rock[i%5],p.x+Math.sin(a)*r*.64,h*.22,p.z+Math.cos(a)*r*.64,
        r*.17,h*.47,r*.14,a,.25);
    }
  }
  function spray(p:Point,time:number,scale:number,direction?:number){
    if(time<0||time>48)return;
    for(let i=0;i<38;i++){
      const k=noise(i),a=direction===undefined?i*2.4:direction+(k-.5)*2.4;
      const dt=(time-i%6)/60,life=.31+noise(i+5)*.43;
      if(dt<=0||dt>=life)continue;
      const u=dt/life,r=scale*(.96+dt*(4.5+noise(i+2)*4.5));
      const y=.2+scale*(14+8*k)*dt*(1-u);
      const w=scale*(.08+noise(i+3)*.22)*Math.min(1,(1-u)*6);
      const x=p.x+Math.sin(a)*r,z=p.z+Math.cos(a)*r;
      if(i%4===0)put(light,0xffaa34,x,y,z,w*.32,w*.34,w*2.3,a,u*2-1);
      else put(soil,i%3?rock[i%5]:chips[i%3],x,y,z,w,w*.7,w*1.34,a,u*7,k+u*11);
    }
    for(let i=0;i<18;i++){
      const u=(time-i%7)/38;
      if(u<=0||u>=1)continue;
      const a=direction===undefined?i*2.4:direction+(noise(i)-.5)*2.5;
      const r=scale*(1.15+Math.sqrt(u)*(1.9+noise(i)*1.9));
      const w=scale*(.44+noise(i+7)*.95)*Math.sin(u*Math.PI);
      put(mist,i%3?0xffefd7:0xd7bb9a,p.x+Math.sin(a)*r,.28+u*.98,p.z+Math.cos(a)*r,w,w*.68,w,a);
    }
  }
  function trace(e:Enemy,t:number,track:boolean){
    if(!last){last={x:e.x,z:e.z};return;}
    const dx=e.x-last.x,dz=e.z-last.z,d=Math.hypot(dx,dz);
    if(d<.01)return;
    heading=Math.atan2(dx,dz);
    const step=track ? 0.52 : 0.6;
    for(let i=step;i<=d;i+=step){
      prints.push({x:last.x+dx*i/d,z:last.z+dz*i/d,angle:heading,tick:t,track,seed:serial++});
      if(prints.length>78)prints.shift();
    }
    const f=Math.floor(d/step)*step/d;
    last.x+=dx*f;last.z+=dz*f;
  }
  const inRiver=(p:Point)=>variant===1&&FIELDS[0].water.some(w=>
    Math.abs(w.x-p.x)<w.w/2&&Math.abs(w.z-p.z)<w.d/2);
  function trail(t:number,reduced:boolean){
    while(prints.length&&t-prints[0].tick>112)prints.shift();
    for(const p of prints){
      const i=p.seed,a=p.angle,dx=Math.cos(a),dz=-Math.sin(a),age=t-p.tick;
      const fade=clamp01((112-age)/40);
      if(p.track){
        for(const k of [-1,1]){
          const x=p.x+k*dx*2.4*scale,z=p.z+k*dz*2.4*scale;
          put(soil,0x856753,x,.008,z,.65*fade,.055*fade,.46,a);
          put(soil,0x533a2c,x,.025,z,.55*fade,.056*fade,.126,a+k*.21);
          if(!reduced&&age<21)put(mist,0xe6ded1,x,.14+age/35,z,.68,.39*(1-age/21),.6,a);
        }
        continue;
      }
      if(inRiver(p)){
        for(const k of [-1,1]){
          const spread=k*(.48+age*.019),f=clamp01(1-age/60);
          put(mist,0x8ae4ff,p.x+dx*spread,.16,p.z+dz*spread,.35*f,.16*f,.75,a+k*.42);
          put(light,0xc0faff,p.x+dx*spread,.18,p.z+dz*spread,.11*f,.045*f,.48,a+k*.42);
        }
        continue;
      }
      put(soil,0x462f29,p.x,.03,p.z,(.72+.24*noise(i))*fade,.083*fade,.65,a);
      for(const k of [-1,1]){
        const u=clamp01(age/26),h=fade*(.23+.27*noise(i+k)+(reduced?0:.28*(1-u)));
        const d=k*(.71+noise(i+k*4)*.34+.29*u);
        const x=p.x+dx*d,z=p.z+dz*d;
        put(soil,rock[(i+2+k)%5],x,h*.5,z,.52,h,.58,a,0,k*.35);
        if(i%3)put(soil,chips[(i+1+k)%3],x+dx*k*.24,h*1.27,z,.39,h*.36,.47,a+.35,k*.24,k*.52);
      }
    }
  }
  function crown(p:Point,t:number,reduced:boolean){
    const wet=inRiver(p);
    put(soil,wet?0x1c759f:0x392729,p.x,.14,p.z,B.mound,.46,B.mound);
    for(let i=0;i<24;i++){
      const a=i*2.4,u=reduced?noise(i):(t/26+noise(i))%1;
      const d=.12+u*B.mound,h=.3+Math.sin(u*Math.PI)*(.32+.67*noise(i+2));
      const x=p.x+Math.sin(a)*d,z=p.z+Math.cos(a)*d,r=.31+noise(i+4)*.28;
      put(soil,wet?(i%3?0x66c2eb:0xe4fbff):i%4?rock[i%5]:chips[i%3],x,h,z,r,r*.72,r*1.15,a,u*2.7,u*1.5);
      if(!reduced&&i%2){
        const f=u,dist=B.mound+f*.96,size=.18*(1-f);
        put(soil,wet?0xe4fbff:i%3?0x79513c:0xfdf4d4,p.x+Math.sin(a)*dist,.15+4*f*(1-f),p.z+Math.cos(a)*dist,size,size,size,a,f*9);
        put(mist,wet?0x8feaff:0xfce3ba,x,.37+u*.46,z,.46,.45*(1-u),.43);
      }
    }
    // Flash the forward cutting edge only. The long brown wake is harmless.
    for(let j=-10;j<=10;j++){
      const a=heading+j*.16,r=B.mound;
      const x=Math.sin(a),z=Math.cos(a);
      const wave=reduced ? 0.5 : 0.5+.5*Math.sin(t*.36-j*.47);
      put(light,0xff5310,p.x+x*r,.67,p.z+z*r,.26,.16,.28,a);
      put(light,0xffde63,p.x+x*(r+.07),.76,p.z+z*(r+.07),.19,.145,.16,a);
      if(j%2===0)put(light,j%4?0xff9a1c:0xfff4ad,p.x+x*1.14,1.08+wave*.31,p.z+z*1.14,
        .084,.16+.27*wave,.1,a,-.48);
    }
  }
  // World-space particles outlive the portal and the first movement of the tank.
  let site:(Point&{at:number})|undefined;
  function begin(p:Point){
    for(const b of batches)b.count=0;
    // The parent follows the machine. Cancel its yaw and position for
    // debris that has already left the tracks.
    root.rotation.y=-body.rotation.y;
    root.position.set(-p.x,-(surface?.(p.x,p.z)??0),-p.z).applyAxisAngle(up,-body.rotation.y);
  }
  // These teeth sit within the warned annulus. They crumble immediately
  // after the single damage tick and never become solid obstacles.
  function fault(p:Point,age:number,reduced:boolean){
    if(age< -FAULT.delay||age>=36)return;
    const warning=clamp01(1+age/FAULT.delay);
    const rise=age<0?0:clamp01((age+2)/7)*clamp01((31-age)/18);
    for(let j=0;j<48;j++){
      const a=j*tau/48,d=FAULT.inner+.83+noise(j)*1.33;
      const x=p.x+d*Math.sin(a),z=p.z+d*Math.cos(a);
      if(age<0){
        const size=warning*(.47+.36*noise(j+3));
        put(soil,0x4f2324,x,.07,z,.19,size*.2,size,a+.63);
        put(light,0xffb027,x,.19,z,.086,size*.23,size*.93,a+.63);
      }else{
        const h=(reduced ? 0.45 : 1.05+noise(j+5)*1.43)*rise;
        put(soil,j%2?0x453447:0x724450,x,.24*h,z,.74,h,.81,a,-.31);
        put(light,j%3?0xff582b:0xffb825,x,.46*h,z,.25,h*.93,.39,a,-.39);
        if(!reduced){
          const f=age/36,w=.72*Math.sin(Math.PI*f);
          put(mist,0xecc8a4,x,.25+f,z,w,w*.85,w,a);
          const r=d+f*(noise(j+1)-.5)*3.25,k=.22*(1-f);
          put(soil,chips[j%3],p.x+Math.sin(a)*r,4*f*(1-f)*3.52,p.z+Math.cos(a)*r,k,k,k*1.49,a,7*f);
        }
      }
    }
  }
  function fight(e:Enemy,m:Charge|undefined,t:number,reduced:boolean,yaw:number){
    begin(e);
    if(site){
      const age=t-site.at;
      if(age>=42)site=undefined;
      else if(!reduced)landing(site,age);
    }
    const bore=m?.bore,buried=e.excavator!.buried;
    if(m&&bore){
      const dive=tunnel(bore.mode),age=t-m.start,exit=t-surfaceTick(m);
      if(start!==m.start){
        start=m.start;last=undefined;heading=m.angle;driving=false;contact=undefined;
      }
      if(dive&&bore.mode!=='bridge'&&age>=B.dig&&exit<=0){
        last??={...bore.from};trace(e,t,false);
      }
      if(m.length&&t>=boreRun(m)&&t<=wingStart(m)){
        if(!driving){last={...m.origin};driving=true;}
        trace(e,t,true);
      }
      if(bore.mode==='fault')fault(m.origin,t-m.end,reduced);
      if(dive){
        const dig=age/B.dig,sink=clamp01((dig-.36)/.45);
        if(dig>=.32&&dig<1){
          contact??={x:e.x+Math.sin(yaw)*5.32*scale,z:e.z+Math.cos(yaw)*5.32*scale};
          const bite=clamp01((dig-.32)*7);
          const x=contact.x+(e.x-contact.x)*sink,z=contact.z+(e.z-contact.z)*sink;
          crater({x,z},(1.08+sink*1.56)*scale,bite);
          if(!reduced){
            for(let i=0;i<21;i++){
              const a=i*2.4,u=(age/13+noise(i))%1,r=.48+u*1.58;
              put(light,i%3?0xffae1d:0xfff4ba,x+Math.sin(a)*r,.18+u*(1-u)*3,z+Math.cos(a)*r,
                .055,.062,.37*(1-u),a,(u-.5)*1.8);
            }
          }
        }
        if(dig>=1)crater(bore.from,2.64*scale,clamp01((B.dig+96-age)/34));
        if(exit>=0)crater(m.origin,B.blast,clamp01((exit+3)/8)*clamp01((m.recover-t)/18));
        if(buried&&bore.mode!=='bridge')crown(e,t,reduced);
        if(!reduced){
          if(contact)spray(contact,age-B.dig*.32,.78);
          spray(bore.from,age-B.dig*.67,1.03);
          spray(m.origin,exit+5,1.38);
          // Snow kicked out by the tracks when the chassis comes down.
          snow(e,(exit-B.rise+2)/23);
          if(bore.mode!=='bridge'&&exit>=0&&exit<18){
            const u=exit/18,r=B.blast*(.74+.41*Math.sqrt(u));
            for(let i=0;i<38;i++){
              const a=i*tau/38;
              put(light,i%3?0xffcc64:0xfff5ce,m.origin.x+Math.sin(a)*r,.49,m.origin.z+Math.cos(a)*r,
                r*.14,.18*(1-u),.24*(1-u),a);
            }
          }
        }
      }
      if(!reduced&&m.length){
        const a=m.angle,stop=wingStart(m),hit=t-stop;
        if(variant===1&&hit>0&&hit<B.push+12){
          m.wings.forEach((len,i)=>{
            if(len<=B.radius)return;
            const side=i?1:-1,r=side*len*clamp01(hit/B.push);
            for(let j=0;j<9;j++){
              const u=(hit/12+noise(j))%1,d=(noise(j+5)-.5)*1.7;
              const x=e.x+Math.cos(a)*r+Math.sin(a)*d,z=e.z-Math.sin(a)*r+Math.cos(a)*d;
              put(mist,0xffdb9b,x,.22+u*.55,z,.29,.46*(1-u),.31,a);
              put(light,0xffad28,x,.28+u*(1-u)*2.3,z,.047,.05,(1-u)*.45,a+side*1.45,u);
            }
          });
        }
        if(m.wall&&hit>=0){
          const r=m.length+B.tip;
          spray({x:m.origin.x+Math.sin(a)*r,z:m.origin.z+Math.cos(a)*r},hit,.82,a+Math.PI);
        }
        if(t>=boreRun(m)&&hit<0){
          for(const k of [-1,1])for(let i=0;i<12;i++){
            const u=(t/13+noise(i))%1,x=k*(2.38+u*1.12),z=-1.8-u*2.7;
            put(light,i%2?0xff8d20:0xffe6a8,e.x+x*Math.cos(a)+z*Math.sin(a),.1+u*(1-u)*2,
              e.z+z*Math.cos(a)-x*Math.sin(a),.045,.045,(1-u)*.54,a-k*.32);
          }
        }
      }
    }
    if(!reduced&&!buried&&(!m?.bore||!tunnel(m.bore.mode)||t>=m.fire)&&(e.excavator!.vent==='engine'||e.hp<=e.maxHp*.25)){
      const a=e.bodyAngle,open=e.excavator!.vent==='engine';
      for(const side of [-1,1])for(let i=0;i<7;i++){
        const u=(t/32+i/7+side*.17+1)%1,size=(open ? 0.58 : 0.35)*Math.sin(Math.PI*u);
        const x=side*((open ? 0.46 : 1.55)+u*.94),z=-1.7-u*u*1.55;
        put(mist,open?0xf1ffff:0x4e4c51,e.x+Math.cos(a)*x+Math.sin(a)*z,2.53+u*2.7,
          e.z+Math.cos(a)*z-Math.sin(a)*x,size,size*1.3,size,u*5);
      }
    }
    trail(t,reduced);
    flush();
  }
  function snow(p:Point,u:number){
    if(u<=0||u>=1)return;
    for(let i=0;i<24;i++){
      const a=i*tau/24,r=2.1+(1.8+noise(i))*Math.sqrt(u);
      const size=(.65+noise(i)*.46)*Math.sin(Math.PI*u);
      put(mist,0xfff8eb,p.x+Math.sin(a)*r,.18+u*.5,p.z+Math.cos(a)*r,size,size*.59,size,a);
    }
  }
  function landing(p:Point,age:number){
    const duration=CONFIG.waves.warning*60;
    crater(p,3.22*scale,clamp01((age+duration*(1-cue.pierce))/23)*clamp01((42-age)/32));
    spray(p,age+duration*(1-cue.breakthrough),1.48);
    snow(p,(age+duration*(1-cue.land))/33);
  }
  function entry(p:Point,t:number,remaining:number,reduced:boolean){
    begin(p);
    const u=clamp01(1-remaining/CONFIG.waves.warning);
    site={x:p.x,z:p.z,at:t+remaining*60};
    // A bolted amber rim counts down to the first targetable frame.
    for(let i=0;i<48;i++){
      const a=i*tau/48,r=B.radius+.38;
      const x=p.x+Math.sin(a)*r,z=p.z+Math.cos(a)*r;
      put(light,i<48*u?0xffec8c:0xff841b,x,.16,z,.32,.09,i%4 ? 0.11 : 0.28,a);
    }
    for(let i=0;i<12;i++){
      const a=i*tau/12+.17,spread=reduced?1:clamp01((u-.09*noise(i))/.31);
      const length=spread*(2.45+noise(i)*.76);
      let x=p.x,z=p.z;
      for(let j=0;j<4;j++){
        const b=a+.6*(noise(4*i+j)-.5),d=length/4;
        const dx=Math.sin(b)*d,dz=Math.cos(b)*d;
        put(soil,0x3c2c2b,x+dx/2,.04,z+dz/2,(.22-.036*j)*spread,.074,d*.7,b);
        if(j<3&&u>.16)put(light,0xffac25,x+dx/2,.1,z+dz/2,.085*spread,.052,d*.62,b);
        x+=dx;z+=dz;
      }
      if(!reduced&&u<cue.breakthrough){
        const h=spread*(.21+.22*noise(i)+.06*Math.sin(u*49+i));
        put(soil,chips[i%3],x,h*.32,z,.44*spread,h,.37*spread,a,h*1.7);
      }
    }
    if(reduced)crater(p,2,1);
    else{
      spray(p,(u-cue.pierce)*CONFIG.waves.warning*60,.72);
      landing(p,-remaining*60);
    }
    flush();
  }
  // Short-lived hot cores, then cooling smoke and a fan of metal fragments.
  function rupture(p:Point,y:number,age:number,size:number){
    if(age<0||age>=.82)return;
    const flare=clamp01((age+.04)/.11)*clamp01((.38-age)/.29);
    for(let i=0;i<9;i++){
      const a=i*2.4,r=size*age*(2+noise(i)),k=size*(.47+noise(i+6)*.51);
      const x=p.x+r*Math.sin(a),z=p.z+r*Math.cos(a);
      if(flare>0)put(light,i%3?0xff7619:0xffd15c,x,y+age*2,z,k*flare,k*flare*1.4,k*flare,a);
      const f=clamp01((age-.07*i/9)/.82),w=k*1.21*Math.sin(f*Math.PI);
      put(mist,i%3?0x362d31:0x65554a,x,y+f*2.45,z,w,w,w,a);
    }
    if(flare>0)put(light,0xfffbc4,p.x,y+.12,p.z,size*flare,size*flare*1.43,size*flare);
    for(let i=0;i<25;i++){
      const a=i*2.4,v=age/(.4+.37*noise(i)),r=size*(.52+age*(4+noise(i+4)*5));
      if(v>=1)continue;
      const h=y+age*(4+noise(i+7)*7-16*age);
      if(h<.03)continue;
      const s=(1-v)*size;
      const x=p.x+Math.sin(a)*r,z=p.z+Math.cos(a)*r;
      if(i%3)put(light,i%2?0xffdb69:0xff731a,x,h,z,.08*s,.085*s,.53*s,a,1.7*v-.78);
      else put(soil,i%2?0x525262:0x1f2027,x,h,z,.19*s,.26*s,.36*s,a,9*v,i+5*v);
    }
  }
  // The mine splits outwards under pressure, then folds back into the shaft.
  // No continuous warning ring: this is debris, not a second fault attack.
  function caveIn(p:Point,age:number){
    const blast=age-breakerDeath.rupture,fall=age-breakerDeath.collapse;
    const cool=clamp01((breakerDeath.clear-age)/.86);
    for(let i=0;i<11;i++){
      const a=i*tau/11+.24*noise(i);
      let x=p.x+Math.sin(a)*2,z=p.z+Math.cos(a)*2;
      for(let j=0;j<5;j++){
        const seed=i*5+j,dir=a+(noise(seed+2)-.5)*1.32;
        const length=.75+noise(seed)*.61;
        const u=clamp01((age-.52-j*.28-noise(i+7)*.54)/.26);
        const dx=length*Math.sin(dir),dz=length*Math.cos(dir);
        const w=u*cool*(.12+.15*clamp01(1-Math.abs(blast)*2));
        put(soil,0x392232,x+.5*dx,.05,z+.5*dz,w*1.84,.11*w,.79*length,dir);
        put(light,blast<0?0xff701c:0xffb13c,x+.5*dx,.108,z+.5*dz,w,.41*w,.7*length,dir);
        x+=dx;z+=dz;
      }
    }
    if(blast<0)return;
    for(let i=0;i<38;i++){
      const a=tau*i/38,k=noise(i+5),d=3+noise(i)*2.55;
      const u=clamp01((blast-.21*k)/(.97+.43*k)),v=clamp01((u-.45)/.55);
      const r=d*(1-.62*v*v),h=Math.sin(Math.PI*u)*(.42+.77*k);
      const x=p.x+r*Math.sin(a),z=p.z+r*Math.cos(a);
      put(soil,i%2?0x523d51:0x77484b,x,h*.27,z,h*.72,h*1.22,h*.84,a,-.51+v*2);
      put(light,i%3?0xff5916:0xffca63,x,h*.56,z,h*.29,h,h*.39,a,-.54+v*2);
      const wind=clamp01((blast-.22*noise(i+7))/1.2);
      const b=1.55+wind*5.3,w=(.75+k)*Math.sin(wind*Math.PI);
      put(mist,i%3?0xd7b194:0x584454,p.x+b*Math.sin(a),wind*1.82,p.z+b*Math.cos(a),w,w*.84,w,a);
    }
    if(fall<0)return;
    for(let i=0;i<56;i++){
      const a=i*2.4,u=clamp01((fall-.34*noise(i))/(.58+.39*noise(i+2)));
      const r=1.4+noise(i+3)*3.5+u*.84,size=.092*Math.sin(u*Math.PI);
      const y=u*(3+noise(i+5)*4);
      put(light,i%2?0xff9026:0xffd461,p.x+Math.sin(a)*r,y,p.z+Math.cos(a)*r,size,size*2.8,size,a,.25);
    }
  }
  function wreck(p:Point,t:number,age:number,reduced:boolean){
    begin(p);
    const a=body.rotation.y;
    const at=(x:number,z:number)=>({x:p.x+x*Math.cos(a)+z*Math.sin(a),z:p.z+z*Math.cos(a)-x*Math.sin(a)});
    const final=variant===3,death=final?breakerDeath:cue;
    const sink=clamp01((age-death.rupture)/.44),fade=clamp01((death.clear-age)/(final ? 0.68 : 0.36));
    crater(p,3.38*scale,sink*fade);
    if(!reduced){
      if(final){
        // A valve goes first. Escaping steam gives a visible response
        // to the killing blow even when the bit points away from us.
        rupture(at(0,-.14*scale),3.46*scale,age,.93);
        caveIn(p,age);
      }
      // First a pressure jet through each stack, then the engine fails.
      for(const k of [-1,1]){
        const v=clamp01((age-(k<0?0:.09))/(final?death.rupture:.66));
        const h=Math.sin(v*Math.PI)*(final?1.26+.25*Math.sin(age*19+k):1);
        const p=at(k*1.55*scale,(final?-2.06:-1.74)*scale);
        const y=(final?3.53:3.08)*scale;
        if(final&&age<death.rupture){
          for(let i=0;i<10;i++){
            const u=(age*1.54+noise(i))%1,r=Math.sin(u*Math.PI)*(.38+noise(i+2)*.28)*Math.min(1,h*2);
            put(mist,i%3?0xb2b4c3:0xfaf2da,p.x+k*u*.8,y+u*3.2,p.z-u*.84,r,r*1.4,r,u*3);
          }
        }
        put(light,0xff5312,p.x,y+.81*h,p.z,.48*h,1.89*h,.56*h,0,.12*k,.17*k);
        put(light,0xffeb82,p.x,y-.04*scale+.48*h,p.z,.34*h,1.4*h,.44*h,0,-.13*k,.07*k);
        for(let i=0;i<6;i++){
          const u=(age*2.6+noise(i))%1,f=h*(1-u);
          put(light,0xffd577,p.x+k*u*(.44+noise(i)),(final?y:3.46)+u*2.4,p.z+u*(noise(i+1)-.5)*2,.066*f,.3*f,.075*f,0,.2,-k*.42);
        }
      }
      rupture(at(0,final?3.22*scale:3.22),1.94,age-death.shear,final?1.54:1.08);
      rupture(at(0,-1.58*scale),3.16*scale,age-death.rupture,final?2.66:1.72);
      if(final)rupture(at(0,.86),2.63,age-death.rupture-.17,2.15);
      const wave=clamp01((age-death.rupture)/(final ? 0.52 : 0.33));
      if(wave>0&&wave<1){
        for(let i=0;i<34;i++){
          const a=i*tau/34,r=1.8+(final?6.9:3.12)*Math.sqrt(wave),f=1-wave;
          put(light,i%2?0xff791c:0xffce59,p.x+r*Math.sin(a),.66*f,p.z+r*Math.cos(a),r*.16,.17*f,.28*f,a);
        }
      }
      for(const k of [-1,1]){
        const when=final?(k<0?breakerDeath.left:breakerDeath.right):(k<0 ? 0.08 : 0.78);
        rupture(at(k*2.68,-.42),1.69,age-when,final?1.41:.91);
      }
      snow(p,(age-death.collapse)/(final ? 0.98 : 0.57));
      spray(p,(age-death.collapse)*60,final?1.35:.86);
    }
    if(age>death.rupture)for(let i=0;i<19;i++){
      const a=i*2.4,r=1.5+noise(i)*1.48,d=.12*fade;
      const h=reduced ? 0.14 : fade*(.2+.18*Math.sin(age*21+i));
      put(light,i%3?0xfa5613:0xffbb3a,p.x+Math.sin(a)*r,.22,p.z+Math.cos(a)*r,d,h,d*1.8,a);
    }
    trail(t,reduced);
    flush();
  }
  function flush(){
    for(const b of batches){
      b.visible=b.count>0;
      b.instanceMatrix.needsUpdate=true;
      if(b.instanceColor)b.instanceColor.needsUpdate=true;
    }
  }
  return {fight,entry,wreck};
}
const up=new THREE.Vector3(0,1,0);
