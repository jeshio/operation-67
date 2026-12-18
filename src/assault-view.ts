import * as THREE from 'three';
import { NET } from './net/config';
import { powerDuration } from './roles';
import type { Member } from './coop';
import { cannonAngle,chargeLevel,overheatLeft,rallying,sprinting,stages,type HullSide,type Slug } from './assault';
import { rearThreat } from './assault-warning';
import type { Point,Simulation,Tank } from './simulation';

const steel=0x193247,orange=0xff681b,gold=0xffb424,white=0xfff4b4,ceramic=0x526178;
function ease(v:number){
  const u=Math.max(0,Math.min(1,v));
  return u*u*(3-2*u);
}

// A pair of hinged vanes on the hull, independent of turret aim.
// Both the engine glow and the three heat lamps use the host's current level.
export class AssaultView{
  private body=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),NET.players*56);
  private light=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),NET.players*144);
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  private x=0;private z=0;private yaw=0;private sin=0;private cos=1;
  private time=0;
  private hits=new Map<number,{at:number;side:HullSide}>();
  rearDanger=false;
  constructor(scene:THREE.Scene){
    this.body.name='assault-vanes';this.light.name='assault-glow';
    this.body.frustumCulled=this.light.frustumCulled=false;
    scene.add(this.body,this.light);this.reset();
  }
  reset(){this.body.visible=this.light.visible=this.rearDanger=false;this.hits.clear();}
  impact(id:number,side:HullSide,clock:number){this.hits.set(id,{side,at:clock});}
  private face(p:Point,a:number){
    this.x=p.x;this.z=p.z;this.yaw=a;this.sin=Math.sin(a);this.cos=Math.cos(a);
  }
  private box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,lit=false,pitch=0,roll=0,turn=0){
    const b=lit?this.light:this.body;
    this.pose.position.set(this.x+this.cos*x+this.sin*z,y,this.z-this.sin*x+this.cos*z);
    this.pose.rotation.set(pitch,this.yaw+turn,roll,'YXZ');
    this.pose.scale.set(w,h,d);this.pose.updateMatrix();
    b.setMatrixAt(b.count,this.pose.matrix);b.setColorAt(b.count++,this.tint.setHex(c));
  }
  private armor(t:Tank,p:Point,extension:number,engine:number,danger:boolean,clock:number,still:boolean){
    this.face(p,t.bodyAngle);
    const hit=this.hits.get(t.id),age=hit?clock-hit.at:1;
    const flash=hit&&age<.19?hit.side:undefined;
    const live=(t.netPower??0)>0;
    const nose=1.04+.36*extension,high=.98+.19*extension;
    const cyan=flash==='front'?0xe0ffff:live?0x51ffec:0x55b8b5;
    const half=.80+.38*extension;
    // The nose slides forward on two runners. Its light is continuous,
    // unlike the three separated segments along each track.
    this.box(steel,0,high-.16,nose,2*half,.37,.27+.14*extension);
    if(extension>0)this.box(steel,0,.86,1.03,1.86,.24,.62*extension);
    this.box(cyan,0,high+.032,nose+.05,2*half,.095,.13+.10*extension,true);
    for(const s of [-1,1]){
      if(extension>0){
        this.box(ceramic,s*.52,.77,1,.24,.22,.68);
        this.box(steel,s*(.9+.52*extension),high-.19,.81,.96*extension,.27,.23);
      }
      const corner=half+.11+.13*extension;
      const bevel=.34+.43*extension;
      this.box(steel,s*corner,high-.16,nose-.11-.12*extension,bevel,.37,.26,false,0,0,s*.72);
      this.box(cyan,s*corner,high+.032,nose-.04-.12*extension,bevel,.095,.13+.1*extension,true,0,0,s*.72);
      const struck=flash===(s>0?'left':'right');
      const span=s*(1+.7*engine+.11*extension),y=.91+.48*engine;
      this.box(steel,span,y-.14,.08,.21+.11*extension,.35,1.92);
      for(let j=-1;j<=1;j++){
        this.box(struck?0xfff2ad:live?0xffb338:0xb77b3d,span,y+.06,.08+j*.64,
          struck?0.32:.12+.1*extension,.1,.46,true);
      }
      if(struck&&!still)for(let j=-2;j<=2;j++)
        this.box(j%2?0xff7515:gold,span+s*(.2+age*(4-.4*j*j)),y+.17,.08+j*(.22+age*2),
          .67*(1-age/.19),.09,.09,true,0,0,-s*j*.31);
    }
    const pulse=danger?(still?1:.59+.41*Math.cos(clock*17)):0;
    const back=-1-.22*extension,y=1+.27*extension;
    this.box(steel,0,y-.12,back,1.03,.36,.35+.24*extension);
    for(let i=-1;i<=1;i++){
      const red=flash==='rear'?0xffc7a7:danger?0xff151d+Math.round(90*pulse)*0x101:live?0xff3942:0xb84943;
      this.box(red,.29*i,y+.086,back-.035,.147+.045*pulse,.1,.26+.23*extension+.18*pulse,true,0,0,.24);
    }
    if(danger)for(const s of [-1,1])for(let j=0;j<2;j++){
      const z=back-.57-j*.39-.12*pulse;
      this.box(0x5f1c26,s*.23,y+.09,z,.65,.1,.26,true,0,0,s*.52);
      this.box(j?0xff3438:0xff8b79,s*.23,y+.16,z,.57,.09,.12+.07*pulse,true,0,0,s*.52);
    }
    if(still||age>=.23||!hit)return;
    const u=age/.23;
    if(hit.side==='front')for(let i=-3;i<=3;i++){
      const spread=i*.36;
      this.box(i%2?0x8cfff5:0xfffabf,spread*(.36+u),high+.12+u*(1.5-.15*Math.abs(i))-u*u,
        nose+.2+u*(1.2+.25*Math.cos(i*4)),.082,.09,.58*(1-u),true,-.32,0,spread);
    }
    if(hit.side==='rear')for(let i=-3;i<=3;i++)
      this.box(i%2?0xffb831:0xff4834,i*(.095+.51*u),y+.12+.58*u,back-.29-u*(1.4+.47*Math.cos(i*4)),
        .13*(1-u),.14*(1-u),.68*(1-u),true,.34,0,-i*.23);
  }
  private reactor(t:Tank,p:Point,open:number,boost:boolean,side:number){
    const heat=stages(t);
    this.face(p,t.bodyAngle);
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
  // A second gun rises above the turret. It can track independently on touch.
  private cannon(p:Point,yaw:number,charge:number,open:number,recoil:number,still:boolean){
    this.face(p,yaw);
    const y=1.25+.67*open,z=.64*open-recoil;
    this.box(steel,0,y-.41,-.05,.63,.74,.63);
    this.box(0x364b61,0,y,z-.74,1.08,.64,1.42);
    this.box(0x203145,0,y+.34,z-.81,.81,.12,1.28);
    this.box(0x0c1525,0,y,z+.83,.47,.44,1.94);
    const tip=z+1.4+.52*open+.27*charge;
    this.box(ceramic,0,y,tip-.48,.37,.36,1.08);
    this.box(steel,0,y,tip,.78,.59,.71);
    this.box(0x080e1b,0,y,tip+.36,.58,.37,.045);
    this.box(charge>.8?white:orange,0,y,tip+.39,.44,.21,.03,true);
    for(const side of [-1,1]){
      this.box(0x8b9daf,side*.48,y+.07,z-.58,.24,.56,1.49);
      this.box(orange,side*.53,y+.36,z-.52,.11,.05,1.12,true);
      this.box(steel,side*.34,y,z+.47,.19,.34,1.27);
      this.box(gold,side*.34,y+.18,z+.47,.105,.041,1.09*open,true);
      for(let j=0;j<3;j++)this.box(0x9aaab8,side*.398,y,tip-.22+j*.2,.06,.34,.09);
    }
    for(let j=0;j<6;j++){
      const bright=charge*6>j;
      this.box(bright?j<4?gold:white:0x4a5460,0,y+.412,z-1.29+j*.192,.57,.065,.111,bright);
    }
    if(!still&&charge>.05)for(let j=0;j<9;j++){
      const phase=(this.time*2+j*.618)%1,angle=j*2.4+this.time*3,r=.12+.64*phase;
      this.box(j%3?gold:white,r*Math.sin(angle),y+r*Math.cos(angle),tip+.37+.45*phase,
        .06*charge,.07*charge,.07+.19*charge,true);
    }
  }
  private tracer(b:Slug,age:number,now:number,still:boolean){
    this.face(b,b.angle);
    const fade=b.stopped===undefined?1:1-ease((now-b.stopped)/.28);
    const end=b.distance,start=Math.max(0,Math.min(2.9,end),end-12);
    const width=(.14+.16*b.charge)*fade;
    if(end>start&&fade>0){
      const color=b.precision?0xbc76ff:orange;
      for(let j=0;j<8;j++){
        const len=(end-start)/8,z=start+(j+.5)*len,w=width*(j+1)/8;
        this.box(color,0,1.91,z,w,w,len+.012,true);
        this.box(white,0,1.91+w*.43,z,w*.55,w*.35,len+.012,true);
      }
      if(b.stopped===undefined)this.box(white,0,1.91,end,.32,.32,.76,true);
    }
    if(!still&&age<.14){
      const f=(1-age/.14)*(.65+.45*b.charge);
      this.box(white,0,1.91,2.87,.72*f,.72*f,1.88*f,true);
      for(const side of [-1,1])this.box(gold,side*.69*f,1.91,2.8,1.42*f,.29*f,.33*f,true);
    }
  }
  update(crew:Tank[],clock:number,still:boolean,point:(t:Tank)=>Point,now:number,members:readonly Member[]=[],world?:Simulation){
    this.time=still?0:clock;
    this.rearDanger=!!world&&rearThreat(world,crew);
    for(const [id,hit] of this.hits)if(clock-hit.at>=.23)this.hits.delete(id);
    this.body.count=this.light.count=0;
    for(const t of crew){
      if(t.hp<=0||t.netInactive||!t.kit)continue;
      const assault=t.role==='assault',left=t.netPower??0,boost=sprinting(t,now);
      if(!assault&&!rallying(t,now))continue;
      const p=point(t);
      if(assault){
        const k=t.kit,f=k.field,b=k.slug,age=b?now-b.at:0,hot=overheatLeft(t,now);
        const open=still?1:ease(Math.min(left>0?powerDuration(t)-left:1,Math.max(left,(k.sprintUntil??0)-now))*3.2);
        const extension=left<=0?0:still?1:ease(Math.min(powerDuration(t)-left,left)*3.2);
        this.armor(t,p,extension,left>0||boost?open:0,this.rearDanger&&t.id===world?.localId,clock,still);
        if(f)this.cannon(p,cannonAngle(p,f),chargeLevel(k.last,now),still?1:ease((now-k.last)/.26),0,still);
        else if(b&&age>=0&&age<.43)this.cannon(p,b.angle,b.charge,still?1:1-ease((age-.18)/.25),still?0:.53*(1-ease(age/.23)),still);
        if(b&&age>=0)this.tracer(b,age,now,still);
        for(const side of [-1,1]){
          if(left>0||boost)this.reactor(t,p,open,boost,side);
          if(hot){
            this.face(p,t.bodyAngle);
            const extended=left>0||boost;
            const span=side*(extended?.79+.59*open:.83);
            const high=extended?.81+.3*open:.8;
            const back=extended?-1.44:-1.04;
            this.box(steel,span,high,back,.55,.47,.32);
            this.box(0xff4816,span,high,back-.17,.45,.33,.07,true);
            this.box(orange,span,high+.25,back,.47,.06,.29,true);
            this.box(gold,span,high+.29,back,.36,.04,.21*Math.min(1,hot*2),true);
          }
        }
      }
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
