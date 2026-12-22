import type { BattleCamera } from './camera';
import * as THREE from 'three';
import { BASE, shortcut, systems, unlockedBase } from './launch-shape';
import { launchFort } from './launch-fort';
import { approachPose, stroke, testInterval, type LaunchPose } from './launch-sequence';
import { TABLE } from './launch-table';
import type { Simulation, Point } from './simulation';
import { StreetMeshes } from './street-models';

const ink=0x1e2134,iron=0x485472,steel=0xabb7cc,amber=0xffb42c,mint=0x65ffbf;
const colors=[0x4ce3ff,0xffc321,0xfa8b55],tau=Math.PI*2;
const beamShape=new THREE.CylinderGeometry(.42,2.87,1,24,1,true).rotateX(-Math.PI/2).translate(0,0,.5);
const beamLight=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending,
  vertexShader:`varying float strength;
    void main(){
      strength=uv.y;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`varying float strength;
    void main(){
      gl_FragColor=vec4(1.,.91,.56,.12+.25*strength+.44*pow(strength,10.));
    }`,
});
export class LaunchView extends StreetMeshes {
  private fort=launchFort(true);
  private beams=[new THREE.Mesh(beamShape,beamLight),new THREE.Mesh(beamShape,beamLight)];
  constructor(){
    super({},true);
    this.fort.root.position.z=TABLE.approach;
    this.root.add(this.fort.root,...this.beams);
  }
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
  // Read the switch while the tank covers the floor dial. On unlock the
  // same strip counts down, with a separate cell for each remaining hit.
  private gauge(eye:Point,p:Point,y:number,tint:number,value:number,total=0,hp=0){
    const {x,z}=p,yaw=Math.atan2(eye.x-x,eye.z-z);
    const strip=(dx:number,dy:number,w:number,h:number,c:number)=>{
      this.put('lit',c,x+dx*Math.cos(yaw)+.09*Math.sin(yaw),y+dy,
        z-dx*Math.sin(yaw)+.09*Math.cos(yaw),w,h,.06,yaw);
    };
    const dy=total?-.14:0;
    this.put('box',ink,x,y,z,2.58,total ? 0.54 : 0.32,.11,yaw);
    strip(0,dy,2.37,.13,iron);
    if(value>0){
      const w=2.37*value;
      this.put('lit',tint,x+(w-2.37)*.5*Math.cos(yaw)+.16*Math.sin(yaw),y+dy,
        z-(w-2.37)*.5*Math.sin(yaw)+.16*Math.cos(yaw),w,.13,.04,yaw);
    }
    for(let i=0;i<total;i++)strip((i+.5-total/2)*2.4/total,.09,2.12/total,.17,i<hp?amber:iron);
  }
  private lastWave=0;
  private lastDown=0;
  private falls=[-10,-10,-10];
  private cable(i:number,p:LaunchPose){
    const {x,z}=systems[i],end=(i-1)*5;
    const on=p.online&&!(p.down&1<<i);
    const c=colors[i],points=[[x,z],[x,-12],[end,-18],[end,TABLE.approach+9]];
    const pulse=p.wave===62?p.signalAge/2:(p.t*.39+i*.19)%1;
    const reach=p.wave===62&&!p.still?pulse:1;
    const total=Math.abs(z+12)+Math.hypot(x-end,6)+3;
    let passed=0;
    for(let j=1;j<points.length;j++){
      const [a,b]=points[j-1],[u,v]=points[j],dx=u-a,dz=v-b;
      const length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
      this.put('box',ink,(a+u)/2,.025,(b+v)/2,.48,.055,length+.14,yaw);
      const segment=(from:number,to:number,w:number,y:number,color:number)=>{
        const start=Math.max(0,from*total-passed),stop=Math.min(length,to*total-passed);
        if(start>=stop)return;
        const f=(start+stop)/(2*length);
        this.put('lit',color,a+dx*f,y,b+dz*f,w,.045,stop-start,yaw);
      };
      if(on){
        segment(0,reach,.17,.067,c);
        if(!p.still){
          segment(pulse-.19,pulse,.32,.094,c);
          segment(pulse-.065,pulse,.42,.126,0xfffdeb);
        }
      }
      passed+=length;
    }
  }
  private truck(x:number,y:number,z:number,scale:number){
    for(const side of [-1,1]){
      this.put('box',ink,x+side*.39*scale,y+.23*scale,z,.28*scale,.42*scale,1.69*scale);
      this.put('lit',0xfffed5,x+side*.29*scale,y+.37*scale,z+.88*scale,.21*scale,.14*scale,.09*scale);
    }
    this.put('box',amber,x,y+.41*scale,z,.82*scale,.43*scale,1.72*scale);
    this.put('box',iron,x,y+.71*scale,z+.36*scale,.78*scale,.38*scale,.77*scale);
    this.put('box',steel,x,y+.96*scale,z+.36*scale,.88*scale,.11*scale,.87*scale);
  }
  private steam(x:number,y:number,z:number,age:number,scale:number){
    if(age<0||age>2.2)return;
    for(let j=0;j<14;j++){
      const u=(age-(j%7)*.13)/1.42;
      if(u<0||u>1)continue;
      const r=scale*(.31+1.21*Math.sin(u*Math.PI));
      this.put('dome',0xe2faff,x+(j%2?1:-1)*u*scale*3,y+u*u*scale*3,
        z+Math.sin(j)*u*scale,r,r*1.25,r);
    }
  }
  private fracture(i:number,x:number,y:number,z:number,age:number){
    if(age<0||age>1.2)return;
    for(let j=0;j<16;j++){
      const u=age/(.71+.07*(j%8));
      if(u>=1)continue;
      const a=j*2.4,r=(1+(j%5)*.55)*u,k=.34*(1-u*u);
      this.put(i===1?'holo':'lit',j%3?colors[i]:0xffffd6,x+r*Math.sin(a),
        y*(1-u)+8*u*(1-u),z+r*Math.cos(a),k,k*.63,k*2,a,a+u*7);
    }
  }
  private wreck(i:number,x:number,z:number,p:LaunchPose){
    for(let j=0;j<6;j++)this.put('box',j%2?ink:iron,x+Math.sin(j),.4,z+Math.cos(j),.53,.55,1.16,j,.44);
    if(i===0){
      const a=p.fall*1.47;
      this.put('box',steel,x-.96*Math.sin(a),.64+.96*Math.cos(a),z,.26,1.92,.26,0,0,a);
      this.put('pad',iron,x-1.92*Math.sin(a),.64+1.92*Math.cos(a),z,1.19,.21,1.19,
        p.scan,.85*(1-p.fall));
    }else if(i===1){
      for(const side of [-1,1])for(let j=0;j<3;j++)
        this.put('pad',j%2?ink:steel,x+side*(.56+j*.18),.73+j*.16,z-.61,.39,.19,.39,0,0,-side*.83);
    }else{
      for(let j=-1;j<=1;j++)this.put('box',j?steel:ink,x+.52*p.jam,.83+.19*j,z+.56*j,
        2.22,.32,.66,.21*p.jam,0,.53*p.jam);
    }
    for(const side of [-1,1])this.put('lit',mint,x,1.58,z,.22,.09,1.63,side*.8);
  }
  private apron(p:LaunchPose){
    const z=TABLE.approach;
    this.put('pad',ink,0,-.5,z,13,1,13);
    for(const side of [-1,1]){
      this.truck(side*9.1,0,z+7.91,1.08);
      this.truck(side*11.5,0,z+3.6,.96);
      const beam=this.beams[side>0?1:0];
      beam.visible=p.wave===66;
      if(beam.visible){
        const x=side*TABLE.gantryX,d=17+2.4*Math.cos(p.t*1.31),sweep=side*(-8.5+6.7*Math.sin(p.t*.91));
        const yaw=Math.atan2(sweep,d),r=Math.hypot(sweep,d);
        beam.position.set(x,8.97,z+8);
        beam.rotation.set(Math.atan2(8.85,r),yaw,0,'YXZ');
        beam.scale.z=Math.hypot(8.85,r);
        this.put('pad',steel,x,8.22,z+8,.97,.44,.97);
        this.put('box',ink,x,8.95,z+8,1.41,1.15,1.38,yaw,beam.rotation.x);
        this.put('lit',0xfff6ba,x+.69*Math.sin(yaw),8.7,z+8+.69*Math.cos(yaw),1,.86,.17,yaw,beam.rotation.x);
        for(let j=0;j<3;j++)this.put('dome',0xffffc6,x+sweep,.12,z+8+d,3-j*.62,.12,4.3-j*.8,yaw);
      }
    }
    if(p.wave===63&&!p.still&&p.plates>0)this.steam(3.6,10,z+3.6,p.signalAge,1.52);
    if(p.wave===64&&!p.still)this.steam(3.4,6,z+3.4,p.t%(3*testInterval)-.61,1.16);
  }
  private demonstration(i:number,x:number,z:number,p:LaunchPose,tank:Point){
    if(p.wave!==64||p.test!==i)return;
    const c=colors[i];
    this.put('ring',c,x,.18,z,2.18,1,2.18);
    if(!i){
      const yaw=Math.atan2(tank.x-x,tank.z-z);
      for(let j=-3;j<=3;j++){
        const a=yaw+j*.074,d=p.still?4:2.4+3*(p.phase%1);
        this.put('holo',c,x+Math.sin(a)*d,.38,z+Math.cos(a)*d,d*.069,.41,.23,a);
      }
    }else if(i===1){
      const h=3.38*p.barrier;
      for(let j=-2;j<=2;j++){
        const a=j*.47;
        this.put('holo',0x72dfff,x+2.12*Math.sin(a),.26+h/2,z+2.12*Math.cos(a),.94,h,.12,a);
        this.put('lit',c,x+2.12*Math.sin(a),.26+h,z+2.12*Math.cos(a),.98,.09,.16,a);
      }
    }else if(p.chassis>.01)this.truck(x,.05,z+1.92*p.chassis,.91*p.chassis);
  }
  update(s:Simulation,still:boolean,camera?:BattleCamera){
    const eye=camera&&'fov' in camera?camera.position:undefined;
    this.begin();this.root.visible=true;
    const op=s.expedition!.operation!,b=op.base!,wave=s.wave;
    const p=approachPose(s,still),{t}=p,tank=s.focus??s.player;
    this.apron(p);
    if(this.lastWave!==wave||this.lastDown&&!b.down)this.falls.fill(-10);
    if(wave===65&&!still&&this.lastWave===wave){
      systems.forEach(({x,z},i)=>{
        if((b.down&~this.lastDown)&1<<i)this.falls[i]=t;
        if(!(b.down&1<<i))return;
        const age=t-this.falls[i];
        if(i===0)p.fall=stroke(age,.04,.67);
        if(i===2)p.jam=stroke(age,.03,.37);
        this.fracture(i,x,2,z,age);
        this.fracture(i,[-4,10,0][i],[15,4,2][i],TABLE.approach+[4,0,10][i],age);
      });
    }
    this.lastWave=wave;this.lastDown=b.down;
    this.fort.update(p,tank);
    if(wave===61||wave===62){
      this.put('box',ink,0,.09,7.44,5.62,.15,1.73);
      colors.forEach((c,i)=>this.icon(i,(i-1)*1.78,.21,7.44,c));
    }
    if(wave===63){
      if(!b.opened)this.panel(shortcut,b.demo,amber);
      for(let i=-1;i<=1;i++)this.put('lit',b.opened?mint:amber,-3.5+i*.4,.2,3,.14,.1,.78);
      for(const side of [-1,1])for(let j=0;j<4;j++){
        const h=1.4*(1-p.plates);
        this.put('box',j%2?ink:amber,-6,h/2,3+side*((j+.5)*.46+1.1*p.plates),1,h+.04,.45);
      }
      if(eye&&!b.opened)this.gauge(eye,{x:-6,z:3},1.83,mint,b.demo/BASE.hold);
      if(!still&&b.opened)this.steam(-6,.27,3,p.signalAge,.93);
    }
    systems.forEach(({x,z,panel},i)=>{
      this.cable(i,p);
      const q=op.objects[i],c=colors[i],open=unlockedBase(op,i)||wave===63&&!!b.opened&&!i;
      this.demonstration(i,x,z,p,tank);
      this.put('pad',ink,x,.16,z,1.58,.32,1.58);
      if(!q.hp)return this.wreck(i,x,z,p);
      if(wave>=62&&!b.closed&&wave<66){
        this.put('lit',c,(x+panel.x)/2,.08,(z+panel.z)/2,.145,.06,3.8,Math.atan2(x-panel.x,z-panel.z));
        this.icon(i,panel.x,.18,panel.z,c);
        if(wave>=64)this.panel(panel,q.held,open?mint:c);
      }
      this.put('pad',open?amber:iron,x,.93,z,.8,1.21,.8);
      for(const side of [-1,1]){
        const dx=side*(.54+.82*(wave===63&&!i?p.plates:open?1:wave===64&&i===2?p.gate:0));
        this.put('box',iron,x+dx,.94,z,1,1.38,2.08);
        this.put('lit',open?mint:c,x+dx,1.66,z,.9,.12,.19);
      }
      if(i===0){
        this.put('box',steel,x,2,z,.27,1.3,.27);
        const aim=still||!p.radar?0:p.test>=0?Math.atan2(tank.x-x,tank.z-z):p.scan;
        this.put('pad',steel,x,2.56,z,1.19,.21,1.19,aim,.85);
        this.put('pad',p.radar?c:iron,x,2.62,z,.94,.24,.94,aim,.85);
      }else if(i===1){
        for(const side of [-1,1])for(let j=0;j<5;j++)this.put('pad',j%2?c:steel,x+side*.52,1.82+j*.24,z,.4,.23,.4);
      }else for(let j=-1;j<=1;j++){
        this.put('box',steel,x,2,z+j*.68,2.33,.35,.7,0,-.35);
        this.put('lit',c,x,2.21,z+j*.68,1.9,.09,.15);
      }
      if(wave===65&&!b.closed){
        this.put('ring',open?mint:ink,x,.12,z,1.87,1,1.87);
        if(eye){
          const value=open?(q.activeUntil-op.tick)/BASE.open:q.held/BASE.hold;
          this.gauge(eye,q,i===0?3.86:i===1?3.34:2.87,open?mint:c,value,open?b.hits:0,q.hp);
          // Show the exact hittable face from any approach.
          if(open){
            const yaw=Math.atan2(eye.x-x,eye.z-z);
            for(const side of [-1,1]){
              const a=yaw+side*1.27;
              this.put('lit',mint,x+BASE.hit*Math.sin(a),1.03,z+BASE.hit*Math.cos(a),.14,1.53,.14,yaw);
            }
          }
        }else for(let j=0;j<b.hits;j++)this.put('lit',j<q.hp?amber:ink,x+(j-(b.hits-1)/2)*2.5/b.hits,3.27,z,2.22/b.hits,.21,.16);
        if(open)for(let j=0;j<32*(q.activeUntil-op.tick)/BASE.open;j++){
          const a=j*tau/32;
          this.put('lit',mint,x+1.65*Math.sin(a),.16,z+1.65*Math.cos(a),.25,.09,.14,a);
        }
      }
    });
    this.end();
  }
}
