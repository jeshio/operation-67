import * as THREE from 'three';
import { ENEMY_META } from './config';
import { enemyModelScale } from './tank-shape';
import { buildTankModel } from './tank-model';
import { miniature } from './miniature';
import { StreetMeshes } from './street-models';
import { bearing, distance, progressAt } from './arsenal-shape';
import { bay, beltX, hinge, interceptPad, progress } from './factory-shape';
import { attacks, BASTION, crusherPull, exitPoint, hatchTime, hatchX, hatchZ, ports, type Hatch, cartStops, capturable, coil, cylinders, pressMissed, face, socketX, flameEnd, furnace, MILL, steelRun, trolley } from './foundry-shape';
import { clamp01, offset } from './melee-shape';
import type { Point, Simulation } from './simulation';

const iron=0x435261,steel=0x90a3b3,dark=0x142030,gold=0xffba27,red=0xff401a,green=0x1fffc4,white=0xffefc9;
const sides=[-1,1];

// Draw only the pixels behind solid scenery. During a close pass the
// driver's position and barrel direction must survive the tall deck.
const highlight=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.9,
  depthFunc:THREE.GreaterDepth,depthWrite:false,toneMapped:false});
export class FoundryView extends StreetMeshes{
  private reserve=new Map<Hatch['kind'],THREE.Group>();
  private locator=miniature('mill/driver',m=>{
    m.drum(0x065869,0,0,0,.86,.09);
    m.drum(0x69fff7,0,.08,0,.63,.07);
    m.block(0x69fff7,0,.06,.85,.34,.13,1.13);
  },highlight);
  constructor(){
    super();
    this.locator.castShadow=this.locator.receiveShadow=false;
    this.locator.renderOrder=26;
    this.root.add(this.locator);
  }
  private stripe(p:Point,q:Point,color:number,w:number,y=.16,dim=false){
    this.put(dim?'holo':'lit',color,(p.x+q.x)/2,y,(p.z+q.z)/2,w,.05,distance(p,q),bearing(p,q));
  }
  private circle(p:Point,r:number,c:number,u:number){
    this.put('ring',c,p.x,.19,p.z,r,1,r);
    for(let i=0;i<12*u;i++){
      const angle=i*Math.PI/6,q=offset(p,angle,r*.84);
      this.put('lit',white,q.x,.21,q.z,r*.31,.04,.11,angle);
    }
  }
  // The red ring marks contact damage. The wider blue intake remains
  // dangerous from windup until the jaws stop or the magnet is broken.
  private intake(s:Simulation,boss:Point&{bodyAngle:number},clock:number){
    const {radius,halfAngle}=crusherPull,blue=0x6bdeff;
    const at=(j:number,d:number)=>offset(boss,boss.bodyAngle+j*halfAngle/6,d);
    for(const side of sides)this.stripe(at(6*side,8.8),at(6*side,radius),blue,.115,.18);
    for(let i=-6;i<6;i++)this.stripe(at(i,radius),at(i+1,radius),blue,.115,.18);
    for(const row of [-4,0,4])for(const k of [0,1]){
      const p=at(row,15.96-(clock%52)/15-3.5*k);
      if(!s.lineOfSight(boss,p))continue;
      for(const d of sides)this.stripe(p,offset(p,boss.bodyAngle+row*halfAngle/6+d*.68,.8),blue,.165,.23);
    }
  }
  private launch(boss:Point&{bodyAngle:number},h:Hatch,t:number){
    const {port,kind}=h,{side,row}=ports[port],z=row*hatchZ;
    const u=clamp01(1-(h.at-t)/hatchTime);
    const out=exitPoint(boss,port),angle=boss.bodyAngle+side*Math.PI/2;
    const glow=kind==='bastion'?0x61f5ff:gold;
    this.put('box',iron,out.x,.075,out.z,2.38,.13,3.5,angle);
    for(const k of sides){
      const rail=offset(out,angle+Math.PI/2,k*1.12);
      this.put('lit',glow,rail.x,.17,rail.z,.14,.09,3.5*u,angle);
      const lamp=face(boss,7.52*side,z+k*1.52);
      this.put('lit',glow,lamp.x,1.62,lamp.z,.2,2.41,.22,angle);
    }
    let model=this.reserve.get(kind);
    if(!model){
      model=new THREE.Group();
      const paint=new THREE.MeshStandardMaterial({color:ENEMY_META[kind].color});
      const {body,turret}=buildTankModel(kind,false,paint,0,false);
      model.add(body,turret);model.scale.setScalar(enemyModelScale(kind));
      this.root.add(model);this.reserve.set(kind,model);
    }
    const pos=face(boss,side*(hatchX-2.9*(1-u)),z);
    model.visible=true;model.rotation.y=angle;model.position.set(pos.x,.14,pos.z);
  }
  update(s:Simulation,reduced:boolean){
    this.begin();this.root.visible=true;
    const op=s.expedition!.operation!,a=op.foundry!,t=op.tick,g=op.production!.cycle;
    const boss=s.enemies.find(e=>e.kind==='factory');
    const clock=reduced?0:t;
    for(const model of this.reserve.values())model.visible=false;
    if(boss&&a.hatch)this.launch(boss,a.hatch,t);
    if(boss)for(const guard of s.enemies){
      if(guard.kind!=='bastion'||!guard.attackHit)continue;
      const k=enemyModelScale('bastion'),angle=guard.angle;
      const front=offset(guard,angle,BASTION.z*k);
      this.put('lit',0x79ffff,front.x,2.98,front.z,BASTION.width*k,.11,.39,angle);
      if(!reduced)for(const side of sides){
        const p=offset(front,angle+Math.PI/2,side*BASTION.width*k*.46);
        this.stripe(p,offset(p,angle,-1.85),0x42ddff,.13,.34);
      }
    }
    this.locator.visible=s.player.hp>0;
    this.locator.position.set(s.player.x,1.63,s.player.z);
    this.locator.rotation.y=s.player.angle;
    const broken=a.free?progressAt(t,a.free,83):0;
    if(boss&&!reduced)for(const [index,part] of a.mounts.entries()){
      const age=t-part.at-MILL.fit;
      if(!part.hp||age<0||age>=42)continue;
      const at=face(boss,socketX[index],index<2?3.82:4.1);
      const u=age/42;
      this.put('ring',gold,at.x,5.58,at.z,1.36+u*1.95,1,1.36+u*1.95);
      for(let j=0;j<16;j++){
        const angle=j*Math.PI/8,p=offset(at,angle,1.1+u*(2+Math.sin(j*7)));
        const y=5.8+Math.sin(u*Math.PI)*(1.6+.67*Math.cos(j*5))-u;
        this.put('lit',j%2?white:gold,p.x,y,p.z,.13,.12,(1-u)*.87,angle,u*2-1.2);
      }
    }
    if(boss&&s.player.role==='artillery'){
      const vent=offset(boss,boss.bodyAngle,-.8);
      this.put('ring',gold,vent.x,5.68,vent.z,1.73,1,1.73);
    }
    if(boss&&a.free&&broken<1&&!reduced){
      for(let i=0;i<36;i++){
        const age=(broken*3+i*.31)%1,k=i%2?1:-1;
        this.put('lit',i%3?gold:white,boss.x+k*(6.3+age*4),.5+Math.sin(age*Math.PI)*2.3,
          boss.z+Math.sin(i*3.74)*5,.09,.42,.12,0,i,age*6);
      }
    }
    if(boss&&a.panic){
      for(const x of [-5,-3,3,5]){
        const at=offset(offset(boss,boss.bodyAngle,-2.4),boss.bodyAngle+Math.PI/2,x);
        for(let i=0;i<4;i++){
          const u=((clock+i*12+x*3+60)%48)/48;
          this.put('stone',i%2?hotColor(clock+i):gold,at.x+.32*Math.cos(i+u*3),4.45+u*2.72,at.z,.8*(1-u),1.35*(1-u),.73*(1-u),i);
        }
      }
    }
    for(const z of [...cartStops,MILL.rail-3.4,MILL.rail+3.4]){
      for(let i=-13;i<=13;i++){
        const y=z>5&&Math.abs(i)<6?broken*.54*Math.sin(i*2):0;
        this.put('box',iron,i*2,.05+y,z,.34,.1,2.1,0,0,y);
      }
      for(const k of sides){
        if(z<5)this.put('box',steel,0,.08,z+k*.75,55,.08,.12);
        else for(let j=-4;j<=4;j++)this.put('box',steel,j*6,.1+(Math.abs(j)<3?broken*.5:0),z+k*.75,6,.11,.16,0,0,Math.abs(j)<3?broken*.16*Math.sin(j*3):0);
      }
    }
    for(const o of s.obstacles)if(o.id>=360&&o.id<380){
      this.put('box',o.id>=368?iron:0x884728,o.x,.74,o.z,o.w,1.48,o.d);
      for(const k of sides)this.put('box',steel,o.x+k*o.w*.39,.81,o.z,.17,1.64,o.d+.06);
      this.put('box',dark,o.x,1.5,o.z,o.w*.61,.08,o.d*.72);
      const latch=o.kind==='cover'?steel:o.hp<68?red:gold;
      for(let j=-2;j<=2;j++)this.put('box',latch,o.x+j*o.w*.11,1.55,o.z,.16,.05,o.d*.55,.32);
      for(const k of sides){
        this.put('box',dark,o.x,.81,o.z+k*o.d*.5,o.w*.64,.4,.09);
        for(const j of sides)this.put('lit',latch,o.x+j*o.w*.26,.81,o.z+k*(o.d*.5+.06),.19,.23,.065);
      }
    }
    for(const k of sides){
      const x=k*8;
      this.put('box',dark,x,.061,1.75,2,.08,11.5);
      for(let i=-9;i<=9;i++)this.put('box',iron,x,.102,i*.58+1.75,1.78,.07,.46);
      for(let j=0;j<6;j++){
        const z=-3+j*1.8+(clock%40)/40*.72;
        this.put('box',a.free?iron:gold,x,.15,z,1,.04,.12);
      }
    }
    if(g?.kind==='batch')for(const l of g.lines){
      if(l.result!=='pending')continue;
      const q=bay(g,l),at=hinge(g,l),u=progress(l,t);
      const pad=interceptPad(l),can=capturable(a,l,t)&&!(l.lane===1&&op.works!.switched);
      if(can){
        this.circle(pad,1.35,green,(l.held??0)/MILL.hold);
        for(const j of sides)this.put('lit',green,pad.x+j*.25,.24,pad.z,.19,.06,.79,-j*.65);
      }
      if(t<l.start){
        if(l.lane!>=2)this.put('box',l.upgrade?gold:orange,beltX(l),.52,
          6.6-10.6*(l.start-t)/(l.start-g.start),1.2,.94,1.3);
        continue;
      }
      const k=g.heavy?2.35:1;
      if(l.upgrade){
        this.put('ring',gold,q.x,.19,q.z,1.65,1,1.65);
        for(const d of sides)this.put('lit',0x73eeff,q.x+d*1.42,1+u,q.z,.15,1+u*2,.15);
      }
      this.put('box',dark,q.x,.37,q.z,1.87*k,.65,1.86*k);
      for(const side of sides)this.put('box',iron,q.x+side*.78*k,.73,q.z,.39*k,.59,2*k);
      this.put('box',l.upgrade?gold:0xc64826,q.x,1,q.z,1.37*k,u*.96*k,1.42*k);
      if(u>.4){
        this.put('pad',steel,q.x,1.35*k,q.z,.56*k,.53*k,.56*k);
        if(l.upgrade==='plate')this.put('box',iron,q.x,1.95,q.z,1.6,.43,.64);
        else if(l.upgrade==='repair')for(const j of sides)this.put('lit',green,q.x,1.82,q.z,j===1?1.2:.24,.24,j===1 ? 0.24 : 1.2);
        else for(const j of sides)this.put('box',l.upgrade==='magnet'?red:dark,q.x+j*.28,1.66*k,q.z-.54,.25,.28,1.42*k);
      }
      this.put('pad',iron,at.x,.69,at.z,.65,1.38,.65);
      this.put('ring',l.hits?red:gold,at.x,1.43,at.z,.74,1,.74);
      this.put('pad',l.hits?red:gold,at.x,1.4,at.z,.35,.16,.35);
    }
    for(const b of a.allies){
      if(b.kind==='cover'){
        this.put('box',iron,b.x,.87,b.z,3.7,1.74,.85);
        this.put('lit',green,b.x,1.76,b.z,3.69,.08,.69);continue;
      }
      this.put('pad',dark,b.x,.38,b.z,.89,.76,.89);
      this.put('ring',green,b.x,.8,b.z,.86,1,.86);
      if(b.kind==='clinic'){
        this.put('ring',green,b.x,.15,b.z,5,1,5);
        for(const k of sides)this.put('lit',green,b.x,1.1,b.z,k===1?1.16:.36,.5,k===1 ? 0.36 : 1.16);
      }else{
        this.put('box',0x008682,b.x,1,b.z,1.05,.72,1.3,b.angle);
        if(b.kind==='tank')for(const k of sides){
          const track=offset(b,b.angle+Math.PI/2,k*.74);
          this.put('box',iron,track.x,.48,track.z,.47,.79,2,b.angle);
        }
        this.stripe(b,offset(b,b.angle,1.75),steel,.26,1.28);
        if(boss&&b.shot&&t-b.shot<6)this.stripe(b,boss,green,.1,1.25);
      }
    }
    const mouth=boss&&furnace(boss);
    if(mouth&&a.pull>t){
      this.put('pad',dark,coil.x,.48,coil.z,.89,.96,.89);
      for(let i=0;i<4;i++)this.put('ring',i%2?gold:0x59f4ff,coil.x,.97+i*.22,coil.z,.73,1,.73);
      this.put('pad',iron,coil.x,1.29,coil.z,.49,.75,.49);
      this.put('ring',0x59f4ff,coil.x,.21,coil.z,1.11,1,1.11);
      this.stripe(coil,mouth,0x59f4ff,.12,1.47,true);
    }
    for(const q of a.scrap){
      const y=q.carrier?1.9:.4+(a.pull>t ? 0.13*Math.sin(clock*.36) : 0);
      this.put('box',dark,q.x,y,q.z,1.28,.69,1.41,q.id);
      this.put('stone',iron,q.x,y+.37,q.z,.62,.42,.56,q.id);
      this.put('ring',a.pull>t?red:gold,q.x,y+.79,q.z,.54,1,.54);
      if(mouth&&a.pull>t){
        this.stripe(q,mouth,0x62ccff,.09,.52);
        for(let j=0;j<4;j++)this.put('lit',gold,q.x+Math.sin(j*12+clock)*.9,.36+(clock+j*7)%20*.045,q.z+j*.22,.09,.08,.28);
      }
    }
    if(mouth&&(a.hot>t||a.pull>t||a.panic)){
      this.put('ring',white,mouth.x,2.46,mouth.z,1.33,1,1.33);
      this.put('ring',a.pull>t?0x39ceff:hotColor(clock),mouth.x,2.42,mouth.z,.93,1,.93);
    }
    for(const h of a.zones){
      const active=t>=h.fire,u=progressAt(t,h.start,h.fire-h.start),c=active?red:gold,r=attacks[h.kind][2];
      if(h.kind==='cart'){
        this.stripe({x:-28,z:h.z},{x:28,z:h.z},red,3.12,.15,true);
        for(let j=-6;j<=6;j++)for(const k of sides)this.put('lit',white,j*4,.2,h.z+k*.27,.97,.04,.16,k*Math.sign(h.angle)*.62);
        const v=trolley(h,t);
        if(active)for(const k of sides){
          const trail=offset(v,-Math.sign(h.angle)*Math.PI/2,Math.min(7,(t-h.fire)*.97));
          this.stripe({...v,z:v.z+k*.81},{...trail,z:v.z+k*.81},gold,.15,.43);
        }
        this.put('box',dark,v.x,.7,h.z,4,1.14,2.32);
        this.put('box',orange,v.x,1.54,h.z,3.76,1.2,2.21);
        this.put('box',iron,v.x,2.14,h.z,3.21,.21,1.91);
        this.put('lit',gold,v.x,2.26,h.z,2.84,.08,1.57);
        for(const side of sides){
          const front=v.x+Math.sign(h.angle)*2;
          this.put('lit',white,front,1.58,h.z+side*.73,.15,.26,.37);
          for(const k of sides)this.put('box',steel,v.x+1.17*k,.49,h.z+side*1.16,.57,.66,.2);
          if(active&&!reduced)for(let j=0;j<4;j++){
            const f=(clock/9+.25*j)%1;
            this.put('lit',gold,v.x-Math.sign(h.angle)*(2+1.56*f),.23+.46*Math.sin(Math.PI*f),
              h.z+side*(.78+.55*f),.5*(1-f),.07,.08,side*.32);
          }
        }
        for(const k of sides)this.put('lit',red,v.x+k*1.7,2.17,h.z,.28,.12,2.1);
      }else if(h.kind==='steel'||h.kind==='gate'){
        const gate=h.kind==='gate';
        this.put('holo',red,h.x,.2,h.z,gate?7.4:4,.12,gate?1.1:steelRun);
        if(gate){
          const y=active ? 0.97 : 2.9+(1-u)*2.4;
          this.put('box',iron,h.x,y,h.z,7.4,1.9,1.1);
          for(let i=-4;i<=4;i++)this.put('lit',gold,h.x+.76*i,y+.97,h.z,.38,.07,1,.37);
        }else for(let j=-6;j<=6;j++){
          this.put('lit',active?hotColor(clock+j):gold,h.x,.21,h.z+j,active?3.95:.27,.08,.96);
          if(active)this.put('stone',orange,h.x+1.45*Math.sin(j*7),.24+(clock+j*2)%20*.024,h.z+j,.2,.21,.27,clock*.13);
        }
      }else if(h.kind==='torch'){
        const end=flameEnd(h);
        this.stripe(h,end,red,r*2,.22,true);this.stripe(h,end,c,.17);
        if(active)for(let i=1;i<=12;i++){
          const q=offset(h,h.angle,i*.67);
          this.put('stone',hotColor(clock+i),q.x,.68,q.z,.75,.48+Math.abs(Math.sin(i+clock*.21)),.82,i);
        }
      }else if(h.kind==='ram'){
        const p=offset(h.origin,h.angle,5);
        this.stripe(p,h,red,15,.17,true);
        for(const k of sides)this.stripe(offset(p,h.angle+Math.PI/2,k*7.5),offset(h,h.angle+Math.PI/2,k*7.5),gold,.22);
      }else{
        if(h.kind!=='press'||!active||t<h.fire+14)this.circle(h,r,red,u);
        if(h.kind==='press'){
          const open=pressMissed(h,t);
          const release=progressAt(t,h.fire+14,18);
          if(!open&&release>=1)continue;
          const y=.67+4.2*(active?(open?0:release**2):1-u**10);
          const under=distance(s.focus??s.player,h)<r+.6;
          if(open)for(const p of cylinders(h)){
            this.put('pad',gold,p.x,1,p.z,.62,1.9,.62);
            this.put('ring',white,p.x,1.98,p.z,.57,1,.57);
            this.put('pad',red,p.x,2,p.z,.44,.09,.44);
          }
          // Keep the centre clear until the piston actually drops.
          this.put('ring',c,h.x,y+.41,h.z,r*.78,1,r*.78);
          for(const k of sides)for(const j of sides){
            const x=h.x+k*r*.57,z=h.z+j*r*.57;
            this.put('box',iron,x,y,z,.4,.85,.4);
            this.put('lit',gold,x,y+.48,z,.49,.11,.49);
          }
          if(active||u>.86){
            if(under){
              this.put('ghostPad',0x58687f,h.x,y,h.z,r*.83,.78,r*.83);
            }else{
              this.put('pad',iron,h.x,y,h.z,r*.83,.78,r*.83);
              this.put('pad',dark,h.x,y+.43,h.z,r*.6,.25,r*.6);
              this.put('pad',gold,h.x,y+1,h.z,.74,1.3,.74);
            }
            for(let i=0;i<16;i++){
              const angle=i*Math.PI/8,p=offset(h,angle,r*.83);
              this.put('box',i%2?dark:gold,p.x,y,p.z,.83,.39,.12,angle,0,.28);
            }
          }
        }else if(h.kind==='rocket'||h.kind==='slag'){
          const x=h.origin.x+(h.x-h.origin.x)*u,z=h.origin.z+(h.z-h.origin.z)*u;
          this.put('stone',hotColor(clock),x,2.32*(1-u)+22*u*(1-u)+.38,z,.57,.71,.57,clock*.14);
        }else if(h.kind==='crusher'){
          if(boss&&a.broken<=t)this.intake(s,boss,clock);
        }else for(let j=0;j<12;j++){
          const q=offset(h,j*Math.PI/6,r*(clock%35)/35);
          this.put('dome',white,q.x,.26,q.z,.67,.76,.67);
        }
      }
    }
    this.end();
  }
}
const orange=0xd45416;
const hotColor=(t:number)=>Math.sin(t*.25)>0?0xff6b16:0xffad22;
