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
  private span(i:number,due:number,t:number){
    const {x,z,gateX:gx,gateZ:gz,w,d}=spans[i];
    if(due===-1){
      for(const a of [-1,1]){
        this.put('box',steel,gx+a*w*.48,.09,gz+a*d*.48,.62,.17,.53,a*.74);
        this.put('lit',green,gx+a*w*.46,.19,gz+a*d*.46,.37,.03,.16,a*.74);
      }
      return;
    }
    this.put('box',dark,gx,.68,gz,w,1.36,d);
    for(let j=-3;j<=3;j++){
      this.put('box',j%2?steel:0x8a9daa,gx+j*w/7,.76,gz+j*d/7,
        i===2?w/8:.76,1.42,i===2 ? 0.76 : d/8);
    }
    for(const y of [.34,1.34])this.put('box',amber,gx,y,gz,w+.08,.14,d+.08);
    if(!due){
      this.put('pad',dark,x,.68,z,.42,1.36,.42);
      for(const y of [.35,.96,1.4])this.put('pad',amber,x,y,z,.48,.21,.48);
      for(const a of [-1,1])this.put('lit',white,x,1.55,z,.91,.07,.16,a*.78);
      this.put('ring',amber,x,.14,z,1.04,1,1.04);
      return;
    }
    const u=1-(due-t)/WORKS.fall,c=i===2?green:red;
    this.put('holo',c,x,.17,z,8.4,.035,1.6);
    for(const a of [-1,1]){
      this.put('lit',c,x,.21,z+a*.8,8.4,.04,.16);
      this.put('lit',c,x+a*4.2,.21,z,.14,.04,1.7);
      this.put('lit',white,x+a*4.2*(1-u),.22,z,.14,.03,1.56);
    }
    // Only the flanges and braces cover the tanks while the girder descends.
    const y=4.75-4.38*u*u;
    for(const a of [-1,1])this.put('box',amber,x,y,z+a*.53,8.4,.39,.18);
    for(let j=-4;j<=4;j++)this.put('box',steel,x+j*.9,y,z,.19,.33,1.38,j%2 ? 0.71 : -.71);
  }
  update(s:Simulation,reduced:boolean){
    const op=s.expedition!.operation!,w=op.works!,t=op.tick;
    this.begin();this.root.visible=true;
    for(const side of [-1,1]){
      const x=side*1.65;
      this.put('box',0x253b50,x,.028,1.75,1.91,.052,11.5);
      for(const j of [-1,1])this.put('box',steel,x+j*.93,.069,1.75,.117,.074,11.5);
      for(let j=0;j<21;j++)this.put('box',0x405972,x,.068,-3.7+j*.54,1.65,.019,.41);
      for(let j=0;j<6;j++){
        let z=-3.21+j*1.87;
        const dir=beltDirection(s.wave,op,x,z);
        if(!dir)continue;
        if(!reduced)z+=dir*((t%40)/40-.5)*.9;
        for(const a of [-1,1])this.put('lit',dir<0?green:amber,x+a*.29,.095,z,.72,.025,.16,a*dir*.6);
      }
    }
    w.spans.forEach((n,i)=>{
      if(i===2&&s.wave<34){
        this.put('box',steel,0,.58,spans[i].z,spans[i].w,1.16,spans[i].d);
      }else if(i<2&&s.wave!==35&&n===0){
        const p=spans[i];
        this.put('box',steel,p.gateX,.58,p.gateZ,p.w,1.16,p.d);
      }else this.span(i,n,t);
    });
    for(const i of [0,1]){
      const q=trialCart(s.wave,op,i);
      if(q)this.cargo(q,amber);
    }
    if(canSwitch(s.wave,op)||w.switched){
      const {x,z}=panel,c=w.switched?green:white;
      this.put('pad',dark,x,.1,z,WORKS.radius,.09,WORKS.radius);
      this.put('ring',c,x,.17,z,WORKS.radius,1,WORKS.radius);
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
        for(const a of [-1,1])this.put('box',steel,x+1.2*a,1.51,z,.24,1.84,1.55,0,0,-a*.42);
      }
    }
    this.end();
  }
}
