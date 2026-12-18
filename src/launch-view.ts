import { BASE, disabled, shortcut, systems, unlockedBase } from './launch-shape';
import type { Simulation, Point } from './simulation';
import { StreetMeshes } from './street-models';

const ink=0x1e2134,iron=0x485472,steel=0xabb7cc,amber=0xffb42c,mint=0x65ffbf;
const colors=[0x4ce3ff,0xffc321,0xfa8b55],tau=Math.PI*2;
export class LaunchView extends StreetMeshes {
  private icon(i:number,x:number,y:number,z:number,c:number){
    if(i===0){
      this.put('ring',c,x,y,z,.52,1,.52);
      this.put('lit',c,x+.21,y+.04,z-.21,.12,.08,.72,-.78);
    }else if(i===1){
      for(const side of [-1,1])this.put('lit',c,x,y,z+side*.26,.18,.09,.72,-.6);
      this.put('lit',c,x,y,z,.49,.1,.15);
    }else{
      this.put('ring',c,x,y,z,.37,1,.37);
      for(let j=0;j<8;j++)this.put('lit',c,x+.43*Math.sin(j*tau/8),y,z+.43*Math.cos(j*tau/8),.16,.1,.27,j*tau/8);
    }
  }
  private panel(p:Point,held:number,c:number){
    this.put('ring',ink,p.x,.1,p.z,BASE.radius+.08,1,BASE.radius+.08);
    this.put('ring',c,p.x,.12,p.z,BASE.radius,1,BASE.radius);
    for(let j=0;j<held/4;j++){
      const a=j*tau/24;
      this.put('lit',mint,p.x+1.33*Math.sin(a),.14,p.z+1.33*Math.cos(a),.32,.08,.21,a);
    }
  }
  update(s:Simulation,still:boolean){
    this.begin();this.root.visible=true;
    const op=s.expedition!.operation!,b=op.base!,wave=s.wave;
    const t=still?0:op.tick/60;
    // Distant silhouette carries the damage forward through the last guard wave.
    this.put('pad',ink,0,.61,-21,4.6,1.22,4.6);
    this.put('pad',iron,0,2.44,-21,3.1,3.74,3.1);
    this.put('pad',amber,0,4.36,-21,2.74,.23,2.74);
    for(let i=0;i<3;i++){
      const x=(i-1)*2.6,down=disabled(op,i);
      this.put('box',iron,x,1.86,-19,2.35,3.77,2.2);
      this.put('lit',down?ink:colors[i],x,3.85,-19,2.06,.15,1.78);
      if(down)this.put('box',ink,x,4,-19,2.35,.36,.72,.75);
      else if(i===0)this.put('pad',steel,x,5,-19,1.16,.23,1.16,t,-.78);
      else if(i===1)for(const d of [-1,1])this.put('box',steel,d*.49,5,-19,.58,2.3,.64);
      else for(let j=0;j<4;j++)this.put('box',ink,x,4,-19.7+j*.46,1.8,.25,.26);
    }
    if(wave===61||wave===62){
      this.put('box',ink,0,.09,7.44,5.62,.15,1.73);
      colors.forEach((c,i)=>this.icon(i,(i-1)*1.78,.21,7.44,c));
    }
    if(wave===63&&!b.opened){
      this.panel(shortcut,b.demo,amber);
      for(let i=-1;i<=1;i++)this.put('lit',amber,-3.5+i*.4,.2,3,.14,.1,.78);
      for(let i=-3;i<=3;i++)this.put('box',i%2?ink:amber,-6,.7,3+i*.52,1,1.4,.51);
    }
    systems.forEach(({x,z,panel},i)=>{
      const q=op.objects[i],c=colors[i],open=unlockedBase(op,i)||wave===63&&!!b.opened&&!i;
      this.put('pad',ink,x,.16,z,1.58,.32,1.58);
      if(!q.hp){
        for(let j=0;j<6;j++)this.put('box',j%2?ink:iron,x+Math.sin(j),.4,z+Math.cos(j),.53,.55,1.16,j,.44);
        for(const side of [-1,1])this.put('lit',mint,x,.93,z,.22,.09,1.63,side*.8);
        return;
      }
      if(wave>=62&&!b.closed&&wave<66){
        this.put('lit',c,(x+panel.x)/2,.08,(z+panel.z)/2,.145,.06,3.8,Math.atan2(x-panel.x,z-panel.z));
        this.icon(i,panel.x,.18,panel.z,c);
        if(wave>=64)this.panel(panel,q.held,open?mint:c);
      }
      this.put('pad',open?amber:iron,x,.93,z,.8,1.21,.8);
      for(const side of [-1,1]){
        const dx=side*(open?1.36:.54);
        this.put('box',iron,x+dx,.94,z,1,1.38,2.08);
        this.put('lit',open?mint:c,x+dx,1.66,z,.9,.12,.19);
      }
      if(i===0){
        this.put('box',steel,x,2,z,.27,1.3,.27);
        this.put('pad',steel,x,2.56,z,1.19,.21,1.19,t*.75,-.85);
        this.put('pad',c,x,2.62,z,.94,.24,.94,t*.75,-.85);
      }else if(i===1){
        for(const side of [-1,1])for(let j=0;j<5;j++)this.put('pad',j%2?c:steel,x+side*.52,1.82+j*.24,z,.4,.23,.4);
      }else for(let j=-1;j<=1;j++){
        this.put('box',steel,x,2,z+j*.68,2.33,.35,.7,0,-.35);
        this.put('lit',c,x,2.21,z+j*.68,1.9,.09,.15);
      }
      if(wave===65&&!b.closed){
        this.put('ring',open?mint:ink,x,.12,z,1.87,1,1.87);
        for(let j=0;j<b.hits;j++)this.put('lit',j<q.hp?amber:ink,x+(j-(b.hits-1)/2)*2.5/b.hits,3.27,z,2.22/b.hits,.21,.16);
        if(open)for(let j=0;j<32*(q.activeUntil-op.tick)/BASE.open;j++){
          const a=j*tau/32;
          this.put('lit',mint,x+1.65*Math.sin(a),.16,z+1.65*Math.cos(a),.25,.09,.14,a);
        }
      }
    });
    this.end();
  }
}
