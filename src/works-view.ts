import { districtSurface } from './district-height';
import { StreetMeshes } from './street-models';
import type { Point, Simulation } from './simulation';
import { beltDirection, boiler, canSwitch, feed, generator, hot, panel, shipment, spans, trialCart, WORKS } from './works-shape';

const dark=0x18273a,steel=0x546e81,amber=0xffbd25,red=0xff4123,green=0x53ffcd,white=0xfff9d6;
const half=Math.PI/2;
export class WorksView extends StreetMeshes {
  private cargo({x,z}:Point,color:number){
    this.put('box',dark,x,.27,z,1.58,.35,1.46);
    for(const d of [-1,1]){
      this.put('box',amber,x,.48,z+d*.62,1.46,.21,.14);
      this.put('box',steel,x+d*.61,.54,z,.19,.44,1.23);
    }
    this.put('pad',steel,x,.6,z,.53,.49,.53);
    this.put('pad',color,x,.86,z,.41,.08,.41);
    this.put('pad',dark,x,.91,z,.2,.07,.2);
    this.put('ring',color,x,.97,z,.56,1,.56);
  }
  private gate(i:number,armed:boolean,due:number,t:number,reduced:boolean){
    const {x,z,gateX:gx,gateZ:gz,w,d}=spans[i];
    const long=i===2?w:d,yaw=i===2?0:half;
    if(due===-1){
      for(const a of [-1,1]){
        const u=gx+a*w*.46,v=gz+a*d*.46;
        this.put('box',dark,u,.082,v,.69,.16,.52,yaw);
        this.put('box',steel,u,.16,v,.18,.19,.5,yaw+a*.32);
        this.put('lit',green,u,.27,v,.49,.06,.14,yaw);
      }
      return;
    }
    const {halfLength,halfWidth}=WORKS;
    const c=i===2?green:red;
    const u=due?Math.max(0,1-(due-t)/WORKS.fall):0;
    // The gate stays solid until the host removes the partition at impact.
    this.put('box',dark,gx,.6,gz,w,1.2,d);
    for(let j=-3;j<=3;j++){
      const v=j*long/7;
      this.put('box',j%2?steel:0x415268,gx+(i===2?v:0),.69,gz+(i===2?0:v),long/7-.04,1.17,.77,yaw);
    }
    for(const a of [-1,1]){
      const v=a*(long/2-.18);
      const px=gx+(i===2?v:0),pz=gz+(i===2?0:v);
      this.put('box',dark,px,.72,pz,.38,1.44,.86,yaw);
      this.put('lit',due?c:armed?amber:steel,px,1.5,pz,.32,.12,.67,yaw);
    }
    this.put('box',dark,gx,1.27,gz,long,.18,.81,yaw);
    for(let j=-3;j<=3;j++){
      const v=j*long/8;
      this.put('lit',due?(Math.abs(j)<=3.6*u?white:c):armed?amber:0x96a8b6,
        gx+(i===2?v:0),1.31,gz+(i===2?0:v),long*.064,.13,.88,yaw+.33);
    }
    if(!armed)return;
    if(!due){
      this.put('pad',dark,x,.68,z,.42,1.36,.42);
      for(const y of [.35,.96,1.4])this.put('pad',amber,x,y,z,.48,.21,.48);
      for(const a of [-1,1]){
        this.put('lit',white,x,1.55,z,.91,.07,.16,a*.78);
        this.put('box',steel,x+a*.19,3,z,.085,3.06,.085);
        this.put('lit',amber,x+a*.19,1.86,z,.14,.38,.14);
      }
      this.put('ring',amber,x,.14,z,1.04,1,1.04);
    }else{
      // Carry the timing onto the vertical face. From behind the turret
      // the partition itself hides the middle of the striped floor.
      for(const a of [-1,1]){
        const px=gx+(i===2?0:.42*a),pz=gz+(i===2 ? 0.42*a : 0);
        this.put('lit',c,px,.68,pz,long*.91,.17,.06,yaw);
        this.put('lit',white,px,.91,pz,long*.91*u,.085,.06,yaw);
        this.put('lit',c,x,.21,z+a*halfWidth,2*halfLength,.04,.16);
        this.put('lit',c,x+a*halfLength,.21,z,.14,.04,1.7);
        this.put('lit',white,x+a*halfLength*(1-u),.22,z,.14,.03,1.56);
        if(!reduced)for(let j=0;j<4;j++){
          const f=(u*4+j*.25)%1;
          this.put('lit',j%2?amber:white,x+a*f*.8,1.54+f-2.34*f*f,z+.35*Math.cos(j*7),.07,.19,.07,0,0,a*f);
        }
      }
      this.put('holo',c,x,.17,z,2*halfLength,.035,2*halfWidth);
    }
    // The beam is already in place before a disc cuts the support.
    const y=4.75-4.38*u*u;
    for(const a of [-1,1]){
      this.put('box',dark,x,y,z+a*.53,2*halfLength,.41,.18);
      this.put('lit',due?c:amber,x,y+.05,z+a*.63,2*halfLength,.1,.05);
      for(const k of [-1,1])this.put('box',amber,x+3.85*k,y,z+a*.53,.43,.49,.31);
    }
    for(let j=-4;j<=4;j++)this.put('box',steel,x+j*.9,y,z,.19,.33,1.38,j%2 ? .71 : -.71);
  }
  update(s:Simulation,reduced:boolean){
    const op=s.expedition!.operation!,w=op.works!,t=op.tick;
    this.begin(districtSurface(3,s.districtField));this.root.visible=true;
    for(const side of [-1,1]){
      const x=side*1.65;
      this.put('box',0x253b50,x,.028,1.75,1.91,.052,11.5);
      for(const j of [-1,1])this.put('box',steel,x+j*.93,.069,1.75,.117,.074,11.5);
      for(let j=0;j<21;j++)this.put('box',0x405972,x,.068,-3.7+j*.54,1.65,.019,.41);
      for(const edge of [-1,1]){
        for(const end of [-4,7.5])this.put('box',dark,x+edge*.86,.14,end,.22,.26,.45);
        for(let j=0;j<12;j++){
          const z=-3.52+j*.96,dir=beltDirection(s.wave,op,x,z);
          const pulse=reduced?0:((12+j-dir*(t%90)/7.5)%4);
          this.put('lit',!dir?0xd06638:pulse<1?(dir<0?green:amber):steel,x+edge*.92,.118,z,.1,.04,.48);
        }
      }
      for(let j=0;j<6;j++){
        // Keep the two halves pointing into the capture node. A stopped
        // drive has transverse bars instead of a misleading direction.
        const z=-3.21+j*1.87,dir=beltDirection(s.wave,op,x,z);
        if(!dir){
          this.put('lit',0xf4883d,x,.095,z,1.12,.025,.1);
          continue;
        }
        const step=reduced?0:dir*((t%40)/40-.5)*.9;
        for(const a of [-1,1])this.put('lit',dir<0?green:amber,x+a*.29,.095,z+step,.72,.025,.16,a*dir*.6);
      }
    }
    w.spans.forEach((n,i)=>this.gate(i,i===2?s.wave===34:s.wave===35,n,t,reduced));
    if(w.jamUntil>t){
      const saw=s.enemies.find(e=>e.kind==='saw');
      if(saw){
        const remaining=(w.jamUntil-t)/WORKS.jam;
        for(let j=0;j<16*remaining;j++){
          const a=j*Math.PI/8;
          this.put('lit',green,saw.x+2.2*Math.sin(a),.14,saw.z+2.2*Math.cos(a),.62,.08,.17,a);
        }
        if(!reduced)for(let j=0;j<5;j++){
          const u=(t/37+j*.2)%1;
          this.put('stone',0xcce2ed,saw.x+.55*Math.sin(j*2.7),1.8+u*1.36,saw.z+u*.7,.33*(1-u),.51*(1-u),.32*(1-u),u);
        }
      }
    }
    for(const i of [0,1]){
      const q=trialCart(s.wave,op,i);
      if(q)this.cargo(q,amber);
    }
    if(canSwitch(s.wave,op)||w.switched){
      const {x,z}=panel,c=w.switched?green:white;
      this.put('pad',dark,x,.1,z,WORKS.radius,.09,WORKS.radius);
      this.put('ring',c,x,.17,z,WORKS.radius,1,WORKS.radius);
      for(const side of [-1,1]){
        const px=x+side*WORKS.radius;
        this.put('box',dark,px,.31,z,.22,.53,.63);
        this.put('lit',c,px,.62,z,.23,.12,.6);
      }
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8;
        this.put('lit',j*WORKS.hold<w.held*16?green:steel,x+1.23*Math.sin(a),.18,z+1.23*Math.cos(a),.36,.04,.15,a);
      }
      for(const a of [-1,1]){
        if(s.wave===38)this.put('lit',c,x+a*.26,.19,z,.26,.04,1);
        else for(const j of [-1,1])this.put('lit',c,x+j*.3,.19,z+a*.3,.86,.04,.21,-j*.7);
      }
    }
    if(s.wave===40){
      const g=op.production!.cycle;
      if(g?.kind==='batch')for(const l of g.lines){
        const p=shipment(op,l);
        if(p)this.cargo(p,l.side===-1?green:amber);
      }
      if(feed(op,1)){
        const {x,z}=generator;
        this.put('box',dark,x,.53,z,1.46,1,1.5);
        for(let j=-2;j<=2;j++)this.put('box',steel,x+j*.28,1.05,z,.18,.17,1.44);
        for(let i=w.hits;i<2;i++)this.put('lit',amber,x-.38+i*.76,1.17,z,.56,.1,1.1);
        this.put('ring',amber,x,.17,z,1.04,1,1.04);
      }
      if(hot(op)){
        const {x,z}=boiler;
        this.put('pad',dark,x,1.06,z,1.16,2.12,1.16);
        this.put('pad',red,x,2.18,z,1,.16,1);
        this.put('pad',amber,x,2.28,z,.75,.08,.75);
        this.put('ring',white,x,2.36,z,.59,1,.59);
        this.put('ring',white,x,.18,z,1.23,1,1.23);
        const charge=(w.hotUntil-t)/WORKS.hot;
        for(let j=0;j<12*charge;j++){
          const a=j*Math.PI/6;
          this.put('lit',amber,x+1.17*Math.sin(a),1.34,z+1.17*Math.cos(a),.22,1.26,.09,a);
        }
        if(!reduced)for(let j=0;j<8;j++){
          const u=(t/32+j/8)%1;
          this.put('lit',j%2?amber:white,x+.73*Math.sin(j*7),2.42+1.65*u,z+.66*Math.cos(j*7),.076,.32*(1-u),.076,u);
        }
        for(const a of [-1,1])this.put('box',steel,x+1.2*a,1.51,z,.24,1.84,1.55,0,0,-a*.42);
      }
    }
    this.end();
  }
}
