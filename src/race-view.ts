import * as THREE from 'three';
import type { Yard } from './intercept';
import { batchRigid } from './render-batches';
import { RailEffects } from './rail-effects';
import { RACE, RACE_COLORS, gateOpen, raceGatePoint, raceSwitch, railPoint, railYaw, type RaceState } from './race';
import { buildRaceScenery, raceBox, raceCylinder, racePaint, type RaceDecal } from './race-scenery';
import { buildHolidayScenery } from './holiday-scenery';
import { RACE_DISTRICT_BOUNDS } from './race-map';
import type { Simulation } from './simulation';

const steel=racePaint(0x283941,.5), grey=racePaint(0x556978,.35), trim=racePaint(0x81949d,.55);
const silver=racePaint(0xadc2ca,.65,.49), snow=racePaint(0xdce9ee), wheels=racePaint(0x242e34,.38);
const wood=racePaint(0x6a594a), ballast=[0x675f56,0x4c5c6e,0x4e7589,0x525059].map(color=>racePaint(color)), amber=racePaint(0xe2a752,.25);
const oxblood=racePaint(0x8c433c,.25), navy=racePaint(0x33536c,.25), white=racePaint(0xe5e8e1);
const lights=RACE_COLORS.map(color=>new THREE.MeshBasicMaterial({color,toneMapped:false}));
const red=new THREE.MeshBasicMaterial({color:0xff5e43,toneMapped:false});
const green=new THREE.MeshBasicMaterial({color:0x9cffca,toneMapped:false});
const lamp=new THREE.MeshBasicMaterial({color:0xffdb94,toneMapped:false});
const neutral=new THREE.MeshBasicMaterial({color:0xb8eddd,toneMapped:false});
const ring=new THREE.RingGeometry(.96,1,64);

function box(w:number,h:number,d:number,material:THREE.Material,x=0,y=0,z=0){
  const mesh=new THREE.Mesh(raceBox,material);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.receiveShadow=true;return mesh;
}
function circle(radius:number,material:THREE.Material){
  const mesh=new THREE.Mesh(ring,material);mesh.rotation.x=-Math.PI/2;mesh.scale.setScalar(radius);return mesh;
}

interface Gate {
  signal: THREE.Mesh;
  animate: (value: number)=>void;
  opening: number;
}

export class RaceView {
  readonly root=new THREE.Group();
  private carts=RACE.lanes.map((_,slot)=>this.makeCart(slot));
  private cartGroups=this.carts.map(cart=>cart.group);
  private gates=RACE.stops.map((_,index)=>RACE.lanes.map((_,slot)=>this.makeGate(index,slot)));
  private switches=RACE.stops.map((_,index)=>{
    const point=raceSwitch(index), marker=new THREE.Group();
    const outline=circle(RACE.switchRadius,neutral);
    const studs=Array.from({length:12},(_,i)=>{
      const angle=Math.PI*i/6;
      return box(.24,.063,.24,neutral,Math.cos(angle)*RACE.switchRadius,.085,Math.sin(angle)*RACE.switchRadius);
    });
    marker.position.set(point.x,.18,point.z);marker.add(outline,...studs);this.root.add(marker);
    return {outline,studs};
  });
  private clamp=box(1,.083,.083,red);
  private platforms=RACE.lanes.map(()=>this.makePlatform());

  private track=new THREE.Group();
  private map?:Yard;
  private effects=new RailEffects();
  constructor(private decal:RaceDecal){
    this.root.add(this.track,this.effects.root,this.clamp,...this.platforms);
    this.root.visible=false;
  }

  private selectRoute(map:Yard){
    if(this.map===map)return;
    // Keep rolling stock and gate animations. Drop the old instance buffers and unique surface textures.
    const materials=new Set<THREE.MeshBasicMaterial|THREE.MeshStandardMaterial>();
    this.track.traverse(node=>{
      if(node instanceof THREE.InstancedMesh)node.dispose();
      else if(node instanceof THREE.Mesh)node.geometry.dispose();
      if(node instanceof THREE.Mesh&&node.material.map)materials.add(node.material);
    });
    for(const material of materials){material.map?.dispose();material.dispose();}
    this.track.clear();
    this.map=map;
    buildRaceScenery(this.track,this.decal,map);
    this.buildRails(map);
    buildHolidayScenery(this.track,'race',map);
  }

  private buildRails(map:Yard){
    const scratch=new THREE.Object3D();
    const collect=(list:THREE.Matrix4[],x:number,y:number,z:number,w:number,h:number,d:number,yaw:number)=>{
      scratch.position.set(x,y,z);scratch.scale.set(w,h,d);scratch.rotation.y=yaw;scratch.updateMatrix();list.push(scratch.matrix.clone());
    };
    const mount=(mat:THREE.Material,matrices:THREE.Matrix4[])=>{
      const group=new THREE.InstancedMesh(raceBox,mat,matrices.length);
      matrices.forEach((matrix,index)=>group.setMatrixAt(index,matrix));
      group.computeBoundingSphere();group.receiveShadow=true;this.track.add(group);
    };
    for(let start=RACE.start-11;start<RACE.finish;start+=44){
      const beds:THREE.Matrix4[]=[], ties:THREE.Matrix4[]=[], rail:THREE.Matrix4[]=[], joins:THREE.Matrix4[]=[];
      const end=Math.min(start+44,RACE.finish+1);
      for(let slot=0;slot<RACE.lanes.length;slot++){
        const cuts=[start];
        for(let x=start+2.25;x<end;x+=2.25)cuts.push(x);
        cuts.push(end);
        cuts.slice(1).forEach((x,index)=>{
          const from=railPoint(slot,cuts[index],map),to=railPoint(slot,x,map),dx=x-from.x,dz=to.z-from.z;
          const length=Math.hypot(dx,dz), yaw=-Math.atan2(dz,dx), cx=(from.x+x)/2, cz=(from.z+to.z)/2;
          collect(beds,cx,.017,cz,length+.025,.042,3.55,yaw);
          for(const side of [-1,1]){
            collect(rail,cx,.128,cz+side*.74,length+.032,.076,.085,yaw);
            collect(joins,cx,.078,cz+side*.74,length+.031,.044,.19,yaw);
          }
        });
        for(let x=Math.ceil(start/.85)*.85;x<end;x+=.85){
          const p=railPoint(slot,x,map),yaw=railYaw(slot,x,map);
          collect(ties,x,.064,p.z,.25,.082,2.52,yaw);
        }
      }
      const district=RACE_DISTRICT_BOUNDS.findIndex(x=>x>(start+end)/2)-1;
      mount(ballast[district]??ballast[0],beds);mount(wood,ties);mount(silver,rail);mount(grey,joins);
    }
  }

  private makeGate(index:number,slot:number):Gate{
    const point=raceGatePoint(index,slot), root=new THREE.Group();
    root.position.set(point.x,0,point.z);root.rotation.y=railYaw(slot,point.x);
    this.root.add(root);
    const offset=(RACE.gate.opening+RACE.gate.post)/2;
    const frame=index===0?amber:index===1?navy:index===2?grey:oxblood;
    const height=[3.05,4.52,4.13,4.95][index];
    for(const side of slot===0?[-1]:slot===3?[1]:[-1,1]){
      root.add(box(1.75,.48,RACE.gate.post,grey,0,.24,side*offset),box(.82,height,.64,frame,0,height/2,side*offset));
      root.add(box(.94,.16,.67,snow,0,height+.05,side*offset),box(.4,.8,.5,steel,-.49,1.75,side*offset));
    }
    const signal=box(.13,.25,.51,red,-.71,2.09,-offset+.32);root.add(signal);
    const signalWell=box(.13,.25,.51,red,-.71,2.09,offset-.32);root.add(signalWell);
    if(index>0){
      root.add(box(1.05,.46,offset*2+.64,frame,0,height-.15),box(1.17,.085,offset*2+.67,snow,0,height+.09));
      for(const side of [-1,1])root.add(box(.3,.06,1.28,lamp,-.2,height-.39,side*1.7));
    }
    const shutter=new THREE.Group();root.add(shutter);
    const width=RACE.gate.opening;
    let move:(value:number)=>void;
    if(index===0){
      shutter.position.set(0,.84,-width/2);
      shutter.add(box(.34,.32,width,amber,0,0,width/2),box(.12,.43,.75,steel,0,0,.32));
      for(let edge=.47;edge<width-.2;edge+=.69)shutter.add(box(.351,.26,.23,white,0,0,edge));
      move=value=>{shutter.rotation.x=-Math.PI*.48*value;};
    }else if(index===1){
      const travel=3.12;
      shutter.add(box(.55,travel,width,navy,0,travel/2));
      for(let y=.26;y<travel;y+=.42)shutter.add(box(.571,.107,width- .18,trim,0,y));
      shutter.add(box(.59,.22,width,amber,0,.13));
      move=value=>{
        shutter.position.y=value*travel;
        shutter.scale.y=1-value*.79;
      };
    }else if(index===2){
      for(const y of [.42,1.55,2.16])shutter.add(box(.38,.16,width,steel,0,y));
      for(const z of [-1.95,-.975,0,.975,1.95]){
        const strut=box(.27,2.1,.14,grey,0,1.31,z);strut.rotation.x=z>0?-.44:.44;shutter.add(strut);
      }
      shutter.add(box(.42,.18,width,amber,0,.45));
      move=value=>{shutter.position.y=value*2.48;};
    }else{
      const doors=[-1,1].map(side=>{
        const leaf=new THREE.Group();
        leaf.add(box(.56,3.65,width/2,oxblood,0,1.83),box(.59,.21,width/2,steel,0,.29),box(.59,.19,width/2,grey,0,3.47));
        for(const z of [-.71,0,.71])leaf.add(box(.594,2.54,.12,grey,0,1.79,z));
        leaf.add(box(.60,.17,.89,amber,0,1.65,side*.4));
        shutter.add(leaf);return leaf;
      });
      move=value=>{doors.forEach((leaf,i)=>{
        leaf.position.z=(i===0?-1:1)*(width*.25+value*width*.51);
        leaf.scale.z=1-value*.5;
      });};
    }
    batchRigid(root);
    batchRigid(shutter);
    for(const child of shutter.children)if(child instanceof THREE.Group)batchRigid(child);
    return {signal,opening:0,animate:value=>{move(value);signalWell.material=signal.material;}};
  }

  private makeCart(slot:number){
    const group=new THREE.Group(), indicator=circle(RACE.pushRadius,lights[slot]);
    indicator.position.y=.18;
    group.add(box(RACE.cart.length,.21,1.78,steel,0,.47),box(2.94,.76,RACE.cart.width,grey,0,.91));
    group.add(box(2.48,.21,1.55,trim,0,1.37),box(2.21,.13,1.29,snow,-.07,1.51));
    group.add(box(.22,.38,1.8,lights[slot],.92,1.22),box(.062,.21,1.18,amber,1.54,.67));
    for(const z of [-.61,.61]){
      group.add(box(.066,.24,.31,lamp,1.56,1.05,z),box(.067,.17,.26,red,-1.5,.84,z));
      for(const x of [-.82,.82]){
        const wheel=new THREE.Mesh(raceCylinder,wheels);wheel.rotation.x=Math.PI/2;wheel.scale.set(.32,.23,.32);wheel.position.set(x,.32,z*1.32);group.add(wheel);
        const hub=new THREE.Mesh(raceCylinder,trim);hub.rotation.x=Math.PI/2;hub.scale.set(.15,.024,.15);hub.position.set(x,.32,z*1.53);group.add(hub);
      }
    }
    for(const x of [-.91,-.44,.05,.53])for(const side of [-1,1])group.add(box(.10,.51,.035,steel,x,.9,side*.95));
    batchRigid(group);group.add(indicator);this.root.add(group);return {group,indicator};
  }

  private makePlatform(){
    const group=new THREE.Group();
    group.add(box(4.5,.37,2.45,steel,0,.45),box(3.84,.93,2.16,navy,0,1.1),box(.23,.72,1.82,amber,1.94,.99));
    for(const z of [-.84,.84])group.add(box(.066,.22,.33,lamp,1.98,.97,z));
    return group;
  }

  render(race:RaceState,elapsed:number,hazards:Simulation['hazards'],enemies:Simulation['enemies'],dt:number,reducedMotion:boolean,localId:number){
    this.root.visible=true;
    this.selectRoute(race.map);
    this.carts.forEach(({group,indicator},slot)=>{
      group.visible=race.carts[slot].active;
      if(!group.visible)return;
      indicator.visible=race.lanes[localId]===slot;
      const target=race.carts[slot].x;
      const x=Math.abs(group.position.x-target)>.45||reducedMotion?target:THREE.MathUtils.damp(group.position.x,target,21,dt);
      const p=railPoint(slot,x,race.map);
      group.position.set(p.x,0,p.z);group.rotation.y=railYaw(slot,x,race.map);
    });
    this.effects.update(race,elapsed,hazards,reducedMotion,localId,this.cartGroups);
    this.gates.forEach((gates,index)=>{
      const stop=race.stops[index], selector=this.switches[index];
      const material=stop.contested&&stop.bossId!==null?red:stop.priority!==null?lights[stop.priority]:neutral;
      const charge=stop.openAt!==null?1:stop.hold/RACE.holdTime;
      selector.outline.material=material;selector.studs.forEach((stud,i)=>{stud.material=(i+1)/selector.studs.length<=charge?material:steel;});
      gates.forEach((gate,slot)=>{
        const permitted=!race.carts[slot].active||gateOpen(stop,slot,elapsed);
        gate.signal.material=permitted?green:red;
        const next=Number(permitted);
        gate.opening=reducedMotion?next:THREE.MathUtils.damp(gate.opening,next,13,dt);
        gate.animate(gate.opening);
      });
    });
    const clamp=race.stops[1].clamp;
    const clampBoss=enemies.find(enemy=>enemy.id===race.stops[1].bossId);
    this.clamp.visible=!!(clamp&&clampBoss&&clamp.until>elapsed);
    if(clamp&&clampBoss){
      const point=railPoint(clamp.slot,race.carts[clamp.slot].x,race.map), dx=point.x-clampBoss.x,dz=point.z-clampBoss.z;
      this.clamp.position.set((clampBoss.x+point.x)/2,1.03,(clampBoss.z+point.z)/2);
      this.clamp.scale.x=Math.hypot(dx,dz);
      this.clamp.rotation.y=-Math.atan2(dz,dx);
    }
    const runs=hazards.filter(h=>h.source===race.stops[2].bossId&&h.kind==='line'&&h.delay<=0&&!h.artillery);
    this.platforms.forEach((mesh,i)=>{
      const run=runs[i];mesh.visible=!!run;
      if(run)mesh.position.set(run.x+run.length*(1-Math.max(0,run.life)/.24),0,run.z);
    });
  }
}
