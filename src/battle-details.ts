import { drains, wetRoad } from './district-height';
import * as THREE from 'three';
import type {Point,GameEvent,Simulation,Tank} from './simulation';
import type {Member} from './coop';
import type {DriveFrame} from './drive-motion';
import {Flybys,overRiver,impactMaterial} from './battle-contact';
import {protector} from './squad-support';
import {GUN} from './weapons';
import {DISTRICTS,PAD_RADIUS} from './arenas';
import {onDeck,riverDrop} from './crossing-terrain';
import type {Surface} from './crossing-height';
import {RESCUE} from './tactics';

const ice=0x96efff,white=0xe4fbff,gold=0xffbc57,green=0x71ffc3;
const flat=new THREE.MeshBasicMaterial({toneMapped:false});
const floorRing=new THREE.RingGeometry(.94,1,36).rotateX(-Math.PI/2);
const smoke=new THREE.MeshBasicMaterial({transparent:true,opacity:.39,depthWrite:false});
type Mark={e:GameEvent;at:number;life:number;kind:string;angle:number;guard?:number};
const clamp=(u:number)=>Math.max(0,Math.min(1,u));

// Fixed batches shared by the whole arena, including nested effects such as
// drifting snow. No meshes or timers are allocated per spark.
export class BattleDetails{
  private chips=new THREE.InstancedMesh(new THREE.BoxGeometry(),flat,280);
  private mist=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),smoke,72);
  private rings=new THREE.InstancedMesh(floorRing,flat,20);
  private cells=new THREE.InstancedMesh(new THREE.RingGeometry(.72,1,6),flat,24);
  private batches=[this.chips,this.mist,this.rings,this.cells];
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  private recent:Mark[]=[];
  private flybys=new Flybys();
  private lastSnow=-5;

  private speed=0;
  private brake=0;
  private pad?:number;
  private padAt=-5;
  private birds=-6;
  private volley=0;
  private lastShot=-1;
  private smokeAt=-1;
  private side=new Map<number,number>();
  private rounds=new Map<number,{at:number;side:number}>();
  private surface?:Surface;
  constructor(scene:THREE.Scene){
    for(const [i,b] of this.batches.entries()){
      b.name='battle-details-'+i;b.frustumCulled=false;b.visible=false;
      b.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(b);
    }
  }
  reset(){
    this.recent.length=0;this.side.clear();this.rounds.clear();this.flybys.reset();
    this.speed=this.brake=this.volley=0;
    this.lastSnow=this.birds=this.padAt=-6;this.lastShot=this.smokeAt=-1;this.pad=undefined;
    for(const b of this.batches)b.visible=false;
  }
  private add(mesh:THREE.InstancedMesh,color:number,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,pitch=0,roll=0){
    if(mesh.count>=mesh.instanceMatrix.count||w<=0||h<=0||d<=0)return;
    const p=this.pose;
    p.position.set(x,y,z);p.rotation.set(pitch,yaw,roll,'YXZ');p.scale.set(w,h,d);p.updateMatrix();
    mesh.setMatrixAt(mesh.count,p.matrix);mesh.setColorAt(mesh.count++,this.color.setHex(color));
  }
  private height(p:Point){return this.surface?.(p.x,p.z)??0;}
  private mark(e:GameEvent,at:number,life:number,kind:string,angle=0,guard?:number){
    if(this.recent.length>=48)this.recent.shift();
    this.recent.push({e,at,life,kind,angle,guard});
  }
  barrel(id:number){return this.side.get(id)??1;}
  muzzle(e:GameEvent,tip:Point,now:number){
    const side=this.barrel(e.source!);
    const yaw=Math.atan2(tip.x-e.x,tip.z-e.z);
    const end=GUN.normalTip-GUN.normalRecoil;
    const p={x:e.x+end*Math.sin(yaw)+side*.318*Math.cos(yaw),
      z:e.z+end*Math.cos(yaw)-side*.318*Math.sin(yaw),y:GUN.rootY+GUN.turretY+GUN.y};
    this.mark({...e,...p},now,.15,'ember',yaw);
    return p;
  }
  offset(id:number,mesh:THREE.Mesh,now:number){
    const shot=this.rounds.get(id);
    if(!shot)return;
    const u=clamp(1-(now-shot.at)/.13);
    mesh.translateX(shot.side*.318*u);mesh.translateZ(.355*u);mesh.position.y+=.38*u;
  }
  handle(e:GameEvent,s:Simulation,now:number,members:readonly Member[]){
    if(e.type==='shot'){
      if(e.source===s.localId){
        this.volley=now-this.lastShot<.48?this.volley+1:1;
        this.lastShot=now;
        if(this.volley>=3)this.smokeAt=now+.33;
      }
      if(e.weapon==='shooter'&&e.owner==='enemy'&&e.source!==undefined){
        const side=-(this.side.get(e.source)??1);
        this.side.set(e.source,side);
        for(const tip of e.muzzles??[])this.rounds.set(tip.bulletId,{at:now,side});
      }
    }
    if(e.type==='pickup'&&(e.actorId===s.localId||!s.network)&&(e.amount??1)>0)this.mark({...e,...e.impacts?.[0]},now,.55,'loot');
    if(e.type==='rescue'&&e.target!==undefined)this.mark({...e,target:e.target===0?s.localId:e.target},now,.95,'restart');
    if(e.type==='supplyLand')this.mark(e,now,.5,'cloth');
    if(e.type==='explode'){
      if(e.tier==='regular'&&e.target!==undefined&&e.target>1&&e.target%3===0)
        this.mark(e,now,.95,'turret',e.target*2.4);
      if(now-this.birds>6&&Math.hypot(s.player.x-e.x,s.player.z-e.z)<11)this.birds=now;
    }
    if(e.type==='hit'&&e.target!==undefined&&e.damage){
      const t=e.target===s.player.id||e.target===0?s.player:
        s.enemies.find(q=>q.id===e.target)??s.allies?.find(q=>q.id===e.target);
      if(!t)return;
      const hit=e.impacts?.[0],a=hit?Math.atan2(hit.x-t.x,hit.z-t.z):e.incomingYaw;
      const victim=members.find(m=>m.id===t.id);
      const guard=victim&&s.expedition?protector(members,victim):undefined;
      if(a!==undefined||guard)this.mark({...e,target:t.id},now,3,'scar',(a??t.bodyAngle)-t.bodyAngle,guard?.id);
    }
    const kind=impactMaterial(s,e);
    if(kind)this.mark(e,now,.45,kind);
    return kind;
  }
  splash(e:GameEvent,p:Point,now:number){this.mark({...e,...p},now,1.05,'splash');}
  shatter(e:GameEvent,now:number){this.mark(e,now,.96,'glass');}
  smolder(at:Point,now:number){this.mark({type:'explode',x:at.x,z:at.z},now,4.4,'ash');}
  private burst(m:Mark,age:number,s:Simulation,point:(t:Tank)=>Point){
    const {kind,e,angle}=m,u=age/m.life,x=e.x,z=e.z,y=this.height(e);
    if(kind==='ash'){
      if(!s.expedition?.operation?.thunder)return;
      for(let j=0;j<3;j++){
        const f=(age*.93+j/3)%1,r=(.18+f*.25)*(1-u)*Math.sin(f*Math.PI);
        this.add(this.mist,0x52566b,x+f*f*.62,y+.15+f*1.32,z+Math.sin(j+x)*.31,r,r*1.54,r);
      }
    }else if(kind==='glass'){
      if(!s.expedition?.operation?.thunder)return;
      const breach=e.weapon==='breach';
      for(let j=0;j<(breach?32:18);j++){
        const a=j*2.4,r=breach ? 0.62+u*2 : 2.2+u*1.04;
        const h=(j%3?1:1.72)+u*(1+j%5*.46)-5*u*u;
        if(h<=0)continue;
        const px=x+r*Math.sin(a),pz=z+r*Math.cos(a);
        if(j%3===0)this.add(this.mist,white,px,y+h,pz,.21,.26,.22,a);
        else this.add(this.chips,breach&&j%2?0x994d42:0xb6eaff,px,y+h,pz,.16,.11,breach ? 0.24 : 0.037,a,age*8,age*6);
      }
    }else if(kind==='splash'){
      const base=-.89-(s.expedition?.arena===0?riverDrop:0);
      for(let j=0;j<2;j++){
        const r=(u-j*.17)*1.75;
        if(r>0&&u<.86+j*.14)this.add(this.rings,j?ice:white,x,base+.018,z,r,1,r);
      }
      for(let j=0;j<16;j++){
        const f=clamp(u*(1+j%4*.19)),a=2.4*j,r=.1+f*(.7+j%5*.38),h=4*f*(1-f);
        this.add(this.chips,j%2?ice:white,x+r*Math.sin(a),base+h*(1.55+.38*(j%4)),z+r*Math.cos(a),
          .19*(1-f),(.15+.52*h)*(1-f),.18*(1-f),a,f*1.45);
      }
    }else if(kind==='turret'){
      const a=angle+u*6,dy=y+1.15*(1-u)+8*u*(1-u)+.28;
      const px=x+1.9*u*Math.sin(angle),pz=z+1.9*u*Math.cos(angle),r=clamp((1-u)*6);
      this.add(this.chips,0x66443c,px,dy,pz,1.15*r,.53*r,.94*r,a,u*3);
      this.add(this.chips,0x253340,px+.72*Math.sin(a)*Math.cos(u*3),dy-.72*Math.sin(u*3),pz+.72*Math.cos(a)*Math.cos(u*3),.24*r,.24*r,1.34*r,a,u*3);
    }else if(kind==='cloth'){
      for(let j=-2;j<=2;j++){
        const r=1-u;
        this.add(this.chips,0xe3dec7,x+1.5*u+j*.58*r,y+.15+r*r*(2.45-.17*j*j),z-.85*u,.65*r,.18*r,1.65*r,0,.4*u,-.24*j+.55*u);
      }
    }else if(kind==='scar'||kind==='restart'){
      const t=e.target===s.player.id?s.player:s.allies?.find(q=>q.id===e.target)??s.enemies.find(q=>q.id===e.target);
      if(!t||t.hp<=0||t.netInactive)return;
      const p=point(t),h=this.height(p),a=t.bodyAngle+angle;
      if(kind==='restart'){
        this.add(this.rings,green,p.x,h+.15+u,p.z,1.25+u,1,1.25+u);
        for(const sign of [-1,1])this.add(this.chips,white,p.x+Math.sin(t.bodyAngle+sign*.49)*1.2,h+.76,p.z+Math.cos(t.bodyAngle+sign*.49)*1.2,.29,.16,.12,t.bodyAngle);
        return;
      }
      if('kind' in t&&t.maxHp>250)return;
      const d=.99/Math.max(Math.abs(Math.sin(angle)),Math.abs(Math.cos(angle)));
      const px=p.x+d*Math.sin(a),pz=p.z+d*Math.cos(a);
      const r=.16*clamp((1-u)*4);
      this.add(this.chips,age<.14?gold:0x303437,px,h+.78,pz,r,r,.07,a,0,.45);
      if(m.guard!==undefined&&age<.36){
        const k=Math.sin(age/.36*Math.PI);
        for(const side of [-1,1])this.add(this.cells,ice,px+Math.sin(a)*.31+side*.25*Math.cos(a),h+1,pz+Math.cos(a)*.31-side*.25*Math.sin(a),.28*k,.28*k,1,a);
        const guard=s.allies?.find(q=>q.id===m.guard);
        if(guard){const g=point(guard);this.add(this.chips,ice,g.x,this.height(g)+1.68,g.z,.34*k,.24*k,.34*k);}
      }
    }else if(kind==='loot'){
      const t=s.player,p=point(t),a=t.bodyAngle;
      const c=e.pickupKind==='heal'?green:e.pickupKind==='rapid'?0xd09aff:gold;
      for(let i=0;i<6;i++){
        const f=clamp(u*1.5-i*.08),r=.16*Math.sin(Math.PI*f);
        const side=i%2?1:-1;
        const dx=p.x-.9*Math.sin(a)*(1-f)+side*.8*Math.cos(a)*(1-f*f);
        const dz=p.z-.9*Math.cos(a)*(1-f)-side*.8*Math.sin(a)*(1-f*f);
        this.add(this.chips,c,x+(dx-x)*f+Math.sin(i*4)*r*2,this.height(p)+.38+f*1.18,z+(dz-z)*f+Math.cos(i*4)*r*2,r,.23,r,a);
      }
    }else if(kind==='ember'){
      const r=.2*(1-u);
      this.add(this.chips,gold,x,y+(e.y??1),z,r,r,r,angle);
    }else{
      for(let j=0;j<7;j++){
        const a=j*2.4,dx=Math.sin(a)*u,dz=Math.cos(a)*u,px=x+dx,pz=z+dz;
        const h=y+.77+u*(2+j%3)-4*u*u;
        if(h<y)continue;
        if(kind==='snow')this.add(this.mist,white,px,h,pz,.28*(1-u),.3*(1-u),.25*(1-u));
        else this.add(this.chips,kind==='wood'?0xc28950:kind==='steel'?gold:0xb06449,px,h,pz,.065,.08,kind==='brick' ? 0.13 : 0.38,a,u*6);
      }
    }
  }
  private engine(s:Simulation,p:Point,t:Tank,drive:DriveFrame|undefined,now:number){
    const y=this.height(p),a=t.bodyAngle,b=t.angle;
    const speed=drive?.speed??0;
    if(this.speed-speed>.27&&this.speed>1.4)this.brake=now+.25;
    this.speed=speed;
    const snow=s.expedition?.arena===0;
    if(snow&&!onDeck(p.x,p.z))this.lastSnow=now;
    const pad=s.districtBonus(s.player);
    if(pad!==this.pad){this.pad=pad;this.padAt=now;}
    if(pad!==undefined&&now-this.padAt<.4){
      const q=DISTRICTS[pad],sign=p.x*q.x+p.z*q.z<0?-1:1;
      const x=q.x*sign,z=q.z*sign;
      const r=PAD_RADIUS*(.6+now-this.padAt);
      this.add(this.rings,ice,x,this.height({x,z})+.12,z,r,1,r);
    }
    for(const side of [-1,1]){
      const x=p.x+side*.72*Math.cos(a)-Math.sin(a),z=p.z-side*.72*Math.sin(a)-Math.cos(a);
      if(now<this.brake)this.add(this.chips,0xff3322,x,y+.69,z,.27,.135,.08,a);
      if(s.expedition?.arena===1&&speed>1&&wetRoad(x,z)){
        for(let i=0;i<5;i++){
          const f=(now*3+i/5)%1,d=f*Math.min(1.16,speed*.18);
          const px=x-d*Math.sin(a)+side*f*.45*Math.cos(a),pz=z-d*Math.cos(a)-side*f*.45*Math.sin(a);
          this.add(this.chips,0x9ad9fa,px,this.height({x:px,z:pz})+.08+.24*Math.sin(f*Math.PI),pz,.055,.048,.14*(1-f),a);
        }
      }
      if(pad===0&&speed>1){
        for(let i=0;i<4;i++){
          const d=.35+i*.37,px=x-d*Math.sin(a),pz=z-d*Math.cos(a);
          this.add(this.chips,ice,px,this.height({x:px,z:pz})+.09,pz,.16-i*.03,.045,.34,a);
        }
      }
      if(snow&&now>this.lastSnow&&now-this.lastSnow<.42&&speed>1)for(let i=0;i<4;i++){
        const f=(now*4+i/4)%1;
        this.add(this.chips,white,x-.9*f*Math.sin(a),y+.11+.22*Math.sin(f*Math.PI),z-.9*f*Math.cos(a),.09,.08,.14,a,f*4);
      }
      if(s.rapidTime>0)this.add(this.chips,0xd399ff,p.x+.42*Math.sin(b)+side*.35*Math.cos(b),y+1.49,p.z+.42*Math.cos(b)-side*.35*Math.sin(b),.09,.05,.31,b);
      if(t.recoil>.45)this.add(this.chips,0xffc059,p.x+side*.48*Math.cos(b)+.25*Math.sin(b),y+1.46,p.z-side*.48*Math.sin(b)+.25*Math.cos(b),.11*t.recoil,.04,.41,b);
    }
    if(this.smokeAt>0&&now>=this.smokeAt&&now<this.smokeAt+.54&&now-this.lastShot>=.33){
      const u=(now-this.smokeAt)/.54;
      for(let i=0;i<3;i++){
        const f=clamp(u*1.4-i*.18),r=.16*Math.sin(f*Math.PI);
        this.add(this.mist,0x9fadb6,p.x+Math.sin(b)*(1.76+.32*f)+.28*f,y+1.12+.62*f,p.z+Math.cos(b)*(1.76+.32*f),r,1.3*r,r);
      }
    }
  }
  private valley(s:Simulation,now:number){
    const glow=Math.pow(.5+.5*Math.cos(now*1.12),12);
    this.add(this.chips,0xffedaa,5.5,8,-35,.28+1.35*glow,.36+.85*glow,.18);
    for(let i=0;i<6;i++){
      const u=(now*.27+i/6)%1,r=.41*Math.sin(u*Math.PI);
      this.add(this.mist,0x889caf,39.8,4.35+u*3.4,1.2+u*u*2,r,r,r*1.32);
    }
    for(let i=0;i<6;i++){
      const x=-8.4+.92*i,z=3.62+.29*Math.cos(now*.46+i*3.7);
      if(overRiver(s,{x,z}))this.add(this.chips,0xb4e7f8,x,-.88-riverDrop,z,.48,.095,.33,now*.1+i*7);
    }
    const flight=(now-this.birds)/4.5;
    if(flight<1)for(let i=0;i<4;i++)for(const side of [-1,1]){
      const flap=Math.sin(now*14+i)*.68;
      this.add(this.chips,0x364960,-24+flight*28+i*1.48+side*.3,4+flight*6+i%3+flap*.3,-28+i*.64,.68*clamp((1-flight)*4),.095,.21,.1,0,side*flap);
    }
  }
  update(s:Simulation,now:number,active:boolean,drive:DriveFrame|undefined,members:readonly Member[],point:(t:Tank)=>Point,surface?:Surface){
    if(!active){this.reset();return;}
    this.surface=surface;
    for(const b of this.batches)b.count=0;
    for(const [id,v] of this.rounds)if(now-v.at>.13)this.rounds.delete(id);
    for(const id of this.side.keys())if(!s.enemies.some(e=>e.id===id))this.side.delete(id);
    const fly=this.flybys.sample(s);
    if(fly&&s.expedition?.arena===0&&!overRiver(s,fly))this.mark({type:'hit',x:fly.x,z:fly.z},now,.23,'snow');
    for(let i=this.recent.length-1;i>=0;i--){
      const m=this.recent[i];if(now-m.at>=m.life)this.recent.splice(i,1);
    }
    for(const m of this.recent)this.burst(m,now-m.at,s,point);
    if(s.player.hp>0&&!s.focus)this.engine(s,point(s.player),s.player,drive,now);
    for(const m of members){
      if(!m.rescueProgress||m.tank.hp>0)continue;
      const {x,z,bodyAngle:a}=m.tank,f=m.rescueProgress/RESCUE.seconds,y=this.height(m.tank)+.31;
      for(const sign of [-1,1]){
        this.add(this.mist,green,x+sign*.78*Math.cos(a),y+.23,z-sign*.78*Math.sin(a),.31,.37,1.12*clamp(f*3),a);
      }
      this.add(this.chips,0x418a89,x,y+.45,z,1.42,.53*clamp(f*3-1),1.74,a);
      this.add(this.chips,0x65c6b7,x,y+.89,z,1.12,.44*clamp(f*4-2),1.12,a);
      this.add(this.chips,green,x+.78*Math.sin(a),y+.9,z+.78*Math.cos(a),.24,.24,1.4*clamp(f*4-3),a);
    }
    if(s.expedition?.arena===0&&!s.expedition.eclipse)this.valley(s,now);
    if(s.expedition?.arena===1&&!s.expedition.eclipse){
      for(const p of drains){
        const pulse=Math.max(0,Math.sin(now*.85+p.x));
        if(!pulse)continue;
        for(let i=0;i<4;i++){
          const u=(now*.68+i/4)%1,r=(.11+u*.16)*pulse*Math.sin(u*Math.PI);
          this.add(this.mist,0xb9cbe3,p.x+.42*u*u,this.height(p)+.08+u*.87,p.z,r,r*1.42,r);
        }
      }
    }
    for(const mesh of this.batches){
      mesh.visible=mesh.count>0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    }
  }
}
