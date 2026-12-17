import * as THREE from 'three';
import { NET } from './net/config';
import { powerDuration } from './roles';
import { rallying,sprinting,stages } from './assault';
import type { Point,Tank } from './simulation';

const steel=0x193247,orange=0xff681b,gold=0xffb424,white=0xfff4b4,ceramic=0x526178;
function ease(v:number){
  const u=Math.max(0,Math.min(1,v));
  return u*u*(3-2*u);
}

// A pair of hinged vanes on the hull, independent of turret aim.
// Both the engine glow and the three heat lamps use the host's current level.
export class AssaultView{
  private body=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),NET.players*32);
  private light=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),NET.players*92);
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  private x=0;private z=0;private yaw=0;private sin=0;private cos=1;
  private time=0;
  constructor(scene:THREE.Scene){
    this.body.name='assault-vanes';this.light.name='assault-glow';
    this.body.frustumCulled=this.light.frustumCulled=false;
    scene.add(this.body,this.light);this.reset();
  }
  reset(){this.body.visible=this.light.visible=false;}
  private face(p:Point,a:number){
    this.x=p.x;this.z=p.z;this.yaw=a;this.sin=Math.sin(a);this.cos=Math.cos(a);
  }
  private box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,lit=false,pitch=0,roll=0){
    const b=lit?this.light:this.body;
    this.pose.position.set(this.x+this.cos*x+this.sin*z,y,this.z-this.sin*x+this.cos*z);
    this.pose.rotation.set(pitch,this.yaw,roll,'YXZ');
    this.pose.scale.set(w,h,d);this.pose.updateMatrix();
    b.setMatrixAt(b.count,this.pose.matrix);b.setColorAt(b.count++,this.tint.setHex(c));
  }
  private reactor(t:Tank,p:Point,open:number,boost:boolean){
    const heat=stages(t);
    this.face(p,t.bodyAngle);
    for(const side of [-1,1]){
      const span=side*(.79+.59*open),high=.81+.3*open;
      this.box(steel,side*.87,.71,-.35,.41+.64*open,.37,1.22);
      this.box(ceramic,span,high,-.38,.61,.58,1.48,false,-.13*open);
      this.box(steel,span,high+.03,-1.13,.69,.57,.4);
      this.box(orange,span,high+.03,-1.34,.55,.42,.12,true);
      this.box(white,span,high+.03,-1.41,.34,.24,.08,true);
      // Each illuminated fin corresponds to a full second of Overdrive.
      for(let j=0;j<3;j++){
        const z=.01-j*.44,y=high+.33+(2-j)*.09*open;
        const lit=heat>j||boost;
        this.box(steel,span,y,z,.78,.23,.4,false,.45*open,-side*.24*open);
        this.box(lit?gold:0x894440,span,y+.13,z+.03,.64,.075,.26,true,.45*open,-side*.24*open);
        if(lit)this.box(white,span,y+.179,z+.06,.39,.05,.12,true,.45*open,-side*.24*open);
      }
      const length=(boost?2.65:.49+.16*heat)*(.91+.09*Math.cos(this.time*21+side));
      for(let j=0;j<5;j++){
        const w=(.46-.079*j)*open;
        this.box(j===0?white:j<3?gold:orange,span,high-j*.06,-1.47-length*(j+.5)/5,w,w*.75,length*.23,true,-.12);
      }
      if(boost)for(let j=0;j<4;j++){
        const u=(this.time*2.7+j*.25)%1;
        this.box(j%2?gold:white,span+side*u*.4,.85-u*.5,-1.43-3.4*u,.08,.07,.56*(1-u),true);
      }
    }
  }
  private trail(p:Point,from:Point,age:number){
    const d=Math.hypot(p.x-from.x,p.z-from.z);
    if(d<.1)return;
    this.face(p,Math.atan2(p.x-from.x,p.z-from.z));
    const fade=1-ease((age-.12)/.36);
    for(const side of [-1,1])for(let j=0;j<10;j++){
      const u=(j+.5)/10;
      const width=fade*(1-u*.7);
      this.box(j<3?white:j<6?gold:orange,side*.93,.23,-d*u,.31*width,.09,d*.094,true);
      this.box(orange,side*1.14,.41+(1-u)*.32,-d*u,.14*width,.07,d*.072,true);
    }
  }
  update(crew:Tank[],clock:number,still:boolean,point:(t:Tank)=>Point,now:number){
    this.time=still?0:clock;
    this.body.count=this.light.count=0;
    for(const t of crew){
      if(t.hp<=0||t.netInactive||!t.kit)continue;
      const assault=t.role==='assault',left=t.netPower??0,boost=sprinting(t,now);
      const run=t.kit.run;
      if(!assault&&!rallying(t,now))continue;
      const p=point(t);
      if(assault&&(left>0||boost)){
        const open=still?1:ease(Math.min(left>0?powerDuration(t)-left:1,Math.max(left,(t.kit.sprintUntil??0)-now))*3.2);
        this.reactor(t,p,open,boost);
      }
      if(assault&&run&&now-run.at<.48&&!still)this.trail(p,run,now-run.at);
      if(!boost&&rallying(t,now)){
        this.face(p,t.bodyAngle);
        for(const side of [-1,1])for(let j=0;j<3;j++){
          const u=still?.5:(this.time*2.8+j/3)%1;
          this.box(j===1?white:gold,side*.72,.5,-1.05-u-j*.25,.17,.085,(1-u*.72)*.63,true);
        }
      }
    }
    for(const b of [this.body,this.light]){
      b.visible=b.count>0;
      if(b.visible){b.instanceMatrix.needsUpdate=true;b.instanceColor!.needsUpdate=true;}
    }
  }
}
