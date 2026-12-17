import * as THREE from 'three';
import type { Member } from './coop';
import type { Point,Tank } from './simulation';
import { NET } from './net/config';
import { SHOP,patient,canDispatch } from './workshop';
import { SUPPORT } from './squad-support';
import { powerDuration } from './roles';

const steel=0x143149,joint=0x365a72,white=0xf2fffa,mint=0x33ff9d,amber=0xffcc52;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const ease=(v:number)=>{const u=clamp(v);return u*u*(3-2*u);};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);

function clearance(p:Point,crew:Tank[]){
  let nearest=3;
  for(const q of crew)if(q.hp>0&&!q.netInactive)nearest=Math.min(nearest,distance(p,q));
  return ease((2.7-nearest)/1.7)*1.85;
}

// Two shared batches cover the whole squad, including simultaneous rescue
// flights, stations and spare plates. No meshes are created on activation.
export class WorkshopView{
  private body=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),NET.players*72);
  private lamps=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),NET.players*90);
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  private forward=new THREE.Vector3(0,0,1);
  private delta=new THREE.Vector3();
  private clock=0;
  constructor(scene:THREE.Scene){
    this.body.name='workshop-hulls';this.lamps.name='workshop-lights';
    this.body.frustumCulled=this.lamps.frustumCulled=false;
    scene.add(this.body,this.lamps);this.reset();
  }
  reset(){this.body.visible=this.lamps.visible=false;}
  private draw(color:number,lit:boolean){
    const batch=lit?this.lamps:this.body;
    this.pose.updateMatrix();
    batch.setMatrixAt(batch.count,this.pose.matrix);
    batch.setColorAt(batch.count++,this.tint.setHex(color));
  }
  private box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,lit=false){
    this.pose.position.set(x,y,z);this.pose.rotation.set(0,yaw,0);this.pose.scale.set(w,h,d);
    this.draw(c,lit);
  }
  private bar(c:number,x:number,y:number,z:number,bx:number,by:number,bz:number,size:number,lit=false){
    this.delta.set(bx-x,by-y,bz-z);
    const len=this.delta.length();
    if(len<.001)return;
    this.pose.position.set((x+bx)/2,(y+by)/2,(z+bz)/2);
    this.pose.scale.set(size,size,len);
    this.pose.quaternion.setFromUnitVectors(this.forward,this.delta.normalize());
    this.draw(c,lit);
  }
  private beam(x:number,h:number,z:number,to:Point,c:number){
    this.bar(c,x,h,z,to.x,.68,to.z,.065,true);
    const u=(this.clock*1.85+.35)%1;
    this.box(white,x+(to.x-x)*u,h+(.68-h)*u,z+(to.z-z)*u,.16,.16,.16,0,true);
    for(let i=0;i<3;i++){
      const age=(this.clock*2+i/3)%1,a=i*2.4+this.clock;
      this.box(c,to.x+Math.cos(a)*.56*age,.75+Math.sin(age*Math.PI)*.44,
        to.z+Math.sin(a)*.56*age,.085,.18,.085,a,true);
    }
  }
  // The station doubles as a quadcopter. Its four landing feet fold beneath
  // the engines and the rotor arms extend as the payload takes off.
  private carrier(x:number,y:number,z:number,open:number,flight:number,parts:number){
    this.box(steel,x,y,z,1.21,.56,1.08,.71);
    this.box(0x198468,x,y+.29,z,1.04,.18,.98,.71);
    for(const a of [.71,.71+Math.PI/2])this.box(white,x,y+.41,z,.82,.08,.24,a,true);
    for(let i=0;i<4;i++){
      const a=i*Math.PI*.5,c=Math.cos(a),s=Math.sin(a);
      const span=.49+.45*open+.27*flight;
      const px=x+span*c,pz=z+span*s;
      const hip=y-.07,foot=hip-.085-.61*open;
      this.bar(joint,x,y,z,px,hip,pz,.18);
      this.bar(steel,px,hip,pz,px+c*open*.23,foot,pz+s*open*.23,.13);
      this.box(steel,px,hip,pz,.44,.36,.44,.71);
      this.box(mint,px,hip+.2,pz,.33,.055,.33,.71,true);
      if(open>.04)this.box(joint,px+c*open*.23,foot,pz+s*open*.23,.44,.12,.44,.71);
      if(flight>.05)this.box(white,px,hip+.28,pz,.13,.05,.96*flight,this.clock*18*(i%2?1:-1),true);
    }
    for(let i=-1;i<=1;i++)this.box(parts>3*(i+1)?mint:joint,
      x+.4+i*.225,y+.06,z+.47-i*.19,.2,.16,.08,.71,true);
  }
  // Chassis-mounted arms hinge up on activation and lower after launch.
  private rig(t:Tank,p:Point,open:number){
    const a=t.bodyAngle,c=Math.cos(a),s=Math.sin(a);
    for(const side of [-1,1]){
      const x=p.x+side*.84*c-.43*s,z=p.z-side*.84*s-.43*c;
      const ex=x+side*c*(.18+.52*open)-.33*s,ez=z-side*s*(.18+.52*open)-.33*c;
      const h=1.05+.69*open;
      this.box(steel,x,.8,z,.46,.56,.8,a);
      this.bar(joint,x,.91,z,ex,h,ez,.25);
      this.bar(amber,x,.99,z,ex,h+.09,ez,.09,true);
      this.box(steel,ex,h,ez,.55,.42,.72,a);
      this.box(amber,ex,h+.24,ez,.38,.1,.48,a,true);
      this.box(white,ex,h+.29,ez,.22,.08,.31,a,true);
    }
  }
  update(crew:Tank[],clock:number,still:boolean,point:(t:Tank)=>Point,now:number,local?:number,members:readonly Member[]=[]){
    this.clock=still?0:clock;
    this.body.count=this.lamps.count=0;
    for(const t of crew){
      if(t.netInactive||t.hp<=0)continue;
      const p=point(t),k=t.kit;
      const reserve=members.find(m=>m.id===t.id)?.reserve;
      if(reserve&&reserve.until>now&&t.role!=='guardian'){
        for(const side of [-1,1]){
          const a=t.bodyAngle,x=p.x+side*Math.cos(a)*.97,z=p.z-side*Math.sin(a)*.97;
          this.box(steel,x,.54,z,.22,.61,1.57,a);
          this.box(amber,x,.89,z,.19,.09,1.43*reserve.hp/SUPPORT.reserve,a,true);
        }
      }
      if(!k||t.role!=='engineer')continue;
      const f=k.field,pack=k.delivery,lift=k.airlift,left=t.netPower??0;
      if(left>0){
        const open=still?1:ease(Math.min((powerDuration(t)-left)/.38,left/.34,lift?1-(now-lift.start)/.35:1));
        if(!lift||!still&&open>.01)this.rig(t,p,open);
      }
      if(f&&f.until>now){
        // Slide the service module aside when a tank occupies the centre.
        const offset=clearance(f,crew);
        const x=f.x-.76*offset,z=f.z+.65*offset;
        const open=still?1:ease(Math.min((now-k.last)/.38,(f.until-now)/.32));
        const h=.87+(1-open)*1.55;
        this.carrier(x,h,z,open,1-open,f.parts??0);
        for(const q of crew)if(q.hp>0&&!q.netInactive&&q.hp<q.maxHp&&distance(f,q)<f.r)
          this.beam(x,h,z,point(q),mint);
        if(t.id===local&&canDispatch(t,now)&&now-k.last>=SHOP.arm){
          const q=patient(crew,f);
          if(q){
            const goal=point(q),y=1.93+.09*Math.sin(this.clock*4);
            for(const side of [-1,1]){
              const a=side*1.54,b=side*1.17;
              for(const arm of [-1,1])this.bar(mint,goal.x+.75*a,y+.32*arm,goal.z-.66*a,
                goal.x+.75*b,y,goal.z-.66*b,.12,true);
            }
          }
        }
      }
      if(pack){
        const q=crew.find(v=>v.id===pack.to);
        if(q){
          const target=point(q),u=clamp((now-pack.start)/(pack.until-pack.start)),v=still?1:ease(u);
          const offset=clearance(pack,crew)*(1-v);
          const x=pack.x+(target.x-pack.x)*v-.76*offset,z=pack.z+(target.z-pack.z)*v+.65*offset;
          const h=1.08+v*.97+Math.sin(v*Math.PI)*2.55;
          this.carrier(x,h,z,still?0:1-clamp(u*4),1,1);
          this.beam(x,h,z,target,mint);
        }
      }
      if(lift&&!lift.landed){
        const q=crew.find(v=>v.id===lift.to);
        if(!q)continue;
        const goal=point(q),u=clamp((now-lift.start)/(lift.until-lift.start)),v=still?1:ease(u/.82);
        for(const side of [-1,1]){
          const x=lift.x+(goal.x-lift.x)*v+side*1.05,z=lift.z+(goal.z-lift.z)*v-side*.89;
          const h=1.96+1.75*Math.sin(v*Math.PI);
          this.box(steel,x,h,z,.9,.47,.84,.71);
          for(const a of [.71,.71+Math.PI/2])this.box(amber,x,h+.29,z,.82,.1,.24,a,true);
          for(const dir of [-1,1]){
            const px=x+.52*dir,pz=z-.44*dir;
            this.box(joint,px,h,z-.44*dir,.4,.29,.42,.71);
            this.box(white,px,h+.19,pz,.15,.075,.92,this.clock*17*dir,true);
          }
          this.beam(x,h,z,goal,amber);
        }
      }
    }
    for(const batch of [this.body,this.lamps]){
      batch.visible=batch.count>0;
      if(batch.visible){batch.instanceMatrix.needsUpdate=true;batch.instanceColor!.needsUpdate=true;}
    }
  }
}
