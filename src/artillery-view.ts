import { districtSurface } from './district-height';
import { seekersOf } from './hurricane-shape';
import * as THREE from 'three';
import { artilleryImpacts, artilleryPosition, playerFlightTime, type ArtilleryFlight } from './artillery';
import { HuntView } from './hunt-view';
import { Miniature, circle } from './miniature';
import { BALANCE } from './config';
import { NET } from './net/config';
import type { EclipseShots } from './eclipse-shots';
import type { Hazard, Point, Simulation } from './simulation';

const samples=12, maxFlights=BALANCE.hazards*4+NET.players+2;
const puff=new THREE.IcosahedronGeometry(1,1);
const white=new THREE.Color(0xe4e0d5), grey=new THREE.Color(0x47535d);
const ember=new THREE.Color(0xff1837),ink=new THREE.Color(0x1f011b);
const shellColor=new THREE.Color(0xffc662), rocketColor=new THREE.Color(0xff7940);
const hot=new THREE.Color(0xff591e),flare=new THREE.Color(0xfffcca),trail=new THREE.Color(0xffa11d);
const up=new THREE.Vector3(0,0,1);

function missileBody(){
  const m=new Miniature();
  m.drum(0xffedd4,0,0,-.08,.185,1.14,'z');
  m.drum(0x3b4850,0,0,-.55,.198,.29,'z');
  m.drum(0xffad19,0,0,.28,.19,.14,'z');
  m.loft('z',0,0,0,0xff3912,[[.48,circle(.187,8)],[.89,circle(.02,8)]]);
  for(const s of [-1,1]){
    m.block(0xff5326,s*.21,0,-.46,.36,.055,.29);
    m.block(0xff5326,0,s*.21,-.46,.055,.36,.29);
  }
  return new THREE.InstancedMesh(m.geometry(),new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}),maxFlights);
}
export class ArtilleryView {
  readonly root=new THREE.Group();
  private hunt?:HuntView;
  private missiles=missileBody();
  private smoke=new THREE.InstancedMesh(puff,new THREE.MeshBasicMaterial({transparent:true,opacity:.43,depthWrite:false,toneMapped:false}),maxFlights*samples+NET.players);
  private rounds=new THREE.InstancedMesh(puff,new THREE.MeshBasicMaterial({toneMapped:false}),maxFlights+NET.players*samples);
  private flames=new THREE.InstancedMesh(puff,new THREE.MeshBasicMaterial({color:0xffe6a3,toneMapped:false}),maxFlights);
  private phase=new Map<number,{delay:number;drawnFor:number}>();
  private scratch=new THREE.Object3D();
  private along=new THREE.Vector3();
  private shade=new THREE.Color();

  constructor(){
    for(const group of [this.smoke,this.rounds,this.flames,this.missiles]){
      group.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.frustumCulled=false;
      this.root.add(group);
    }
    this.smoke.renderOrder=2;
    this.reset();
  }

  reset(){
    if(this.hunt)this.hunt.root.visible=false;
    this.phase.clear();
    this.smoke.count=this.rounds.count=this.flames.count=this.missiles.count=0;
  }

  private remaining(id:number,delay:number,dt:number){
    let phase=this.phase.get(id);
    if(!phase||phase.delay!==delay){
      phase={delay,drawnFor:0};
      this.phase.set(id,phase);
    }else phase.drawnFor=Math.min(.05,phase.drawnFor+dt);
    return Math.max(0,delay-phase.drawnFor);
  }

  update(hazards:Hazard[],dt:number,reducedMotion:boolean,eclipse?:EclipseShots,world?:Pick<Simulation,'elapsed'|'pvp'|'player'|'allies'|'expedition'>&Partial<Pick<Simulation,'districtField'>>){
    const surface=districtSurface(world?.expedition?.arena,world?.districtField);
    const position=(flight:ArtilleryFlight,target:Point,t:number)=>{
      const p=artilleryPosition(flight,target,t);
      if(surface)p.y+=surface(p.x,p.z);
      return p;
    };
    let missiles=0,smokes=0, rounds=0, flames=0;
    const present=new Set<number>();
    for(const hazard of hazards){
      const flight=hazard.artillery;
      if(!flight||hazard.delay<-.25)continue;
      present.add(hazard.id);
      const rocket=flight.style==='rocket', impacted=hazard.delay<=0;
      const progress=impacted?1:Math.min(.997,1-this.remaining(hazard.id,hazard.delay,dt)/flight.duration);
      const fade=THREE.MathUtils.clamp(1+hazard.delay/.25,0,1);
      const trailCount=reducedMotion?6:samples;
      for(const target of artilleryImpacts(hazard)){
        const tip=position(flight,target,progress);
        const behind=position(flight,target,progress-.021);
        this.along.set(tip.x-behind.x,tip.y-behind.y,tip.z-behind.z);
        if(this.along.lengthSq()<1e-8)this.along.set(target.x-tip.x,.7,target.z-tip.z);
        this.scratch.quaternion.setFromUnitVectors(up,this.along.normalize());
        const cursed=eclipse&&!rocket&&hazard.kind==='circle';
        if(!impacted&&!(cursed&&eclipse.orb(tip,hazard.id))){
          this.scratch.position.set(tip.x,tip.y,tip.z);
          if(rocket&&(world?.expedition?.operation?.thunder||world?.expedition?.operation?.hurricane||hazard.pole)){
            this.scratch.scale.setScalar(flight.payload==='cluster'?1.68:flight.payload==='bomblet' ? 0.58 : 1);
            this.scratch.updateMatrix();
            this.missiles.setMatrixAt(missiles++,this.scratch.matrix);
          }else{
            this.scratch.scale.set(rocket ? 0.19 : 0.14,rocket ? 0.19 : 0.14,rocket ? 0.58 : 0.32);
            this.scratch.updateMatrix();
            this.rounds.setMatrixAt(rounds,this.scratch.matrix);
            this.rounds.setColorAt(rounds++,rocket?rocketColor:shellColor);
          }
          if(rocket){
            this.scratch.position.addScaledVector(this.along,-.64);
            this.scratch.scale.set(.12,.12,.43);
            this.scratch.updateMatrix();
            this.flames.setMatrixAt(flames++,this.scratch.matrix);
          }
        }
        for(let i=1;i<=trailCount;i++){
          const age=i/trailCount, past=progress-age*(rocket ? 0.53 : 0.36);
          if(past<0)break;
          const at=position(flight,target,past), wiggle=hazard.id*2.17+i*1.93;
          const radius=cursed ? 0.35-age*.19 : flight.payload==='bomblet' ? 0.1+.14*age : (rocket ? 0.23 : 0.14)+age*(rocket ? 0.53 : 0.33);
          this.scratch.position.set(at.x+Math.sin(wiggle)*radius*.31,at.y+age*.25,at.z+Math.cos(wiggle)*radius*.31);
          this.scratch.rotation.set(wiggle,age,wiggle*.31);
          this.scratch.scale.setScalar(radius*fade*(1-age*.16));
          this.scratch.updateMatrix();
          this.smoke.setMatrixAt(smokes,this.scratch.matrix);
          this.smoke.setColorAt(smokes++,cursed?this.shade.copy(ember).lerp(ink,Math.min(1,age*1.6))
            :this.shade.copy(white).lerp(grey,age*.82));
        }
      }
    }
    const op=world?.expedition?.operation;
    const guided=seekersOf(op);
    if(op&&guided?.length){
      if(!this.hunt){this.hunt=new HuntView();this.root.add(this.hunt.root);}
      this.hunt.update(guided,op.tick,reducedMotion,surface);
    }else if(this.hunt)this.hunt.root.visible=false;
    // Crew IDs are negative. Each tank can have only one shell in flight.
    // Use the frozen origin even if the driver has moved since launch.
    let active=0;
    if(world)for(const t of world.allies??[world.player]){
      if(active>=NET.players)break;
      const a=t.cast;
      if(!a||a.echo||t.hp<=0||a.until<=world.elapsed)continue;
      active++;
      present.add(t.id);
      const flight:ArtilleryFlight={from:a.from,duration:a.duration??playerFlightTime(world.pvp),style:'shell'};
      const progress=THREE.MathUtils.clamp(1-this.remaining(t.id,a.until-world.elapsed,dt)/flight.duration,0,.997);
      const tip=position(flight,a,progress),ahead=position(flight,a,progress+.002);
      this.along.set(ahead.x-tip.x,ahead.y-tip.y,ahead.z-tip.z).normalize();
      this.scratch.quaternion.setFromUnitVectors(up,this.along);
      this.scratch.position.set(tip.x,tip.y,tip.z);
      this.scratch.scale.set(.28,.28,.54);
      this.scratch.updateMatrix();
      this.rounds.setMatrixAt(rounds,this.scratch.matrix);
      this.rounds.setColorAt(rounds++,hot);
      this.scratch.position.addScaledVector(this.along,-.29);
      this.scratch.scale.set(.19,.19,.54);
      this.scratch.updateMatrix();
      this.flames.setMatrixAt(flames++,this.scratch.matrix);

      this.scratch.position.set(tip.x,.075+(surface?.(tip.x,tip.z)??0),tip.z);
      this.scratch.quaternion.identity();
      this.scratch.scale.set(.33,.018,.33);
      this.scratch.updateMatrix();
      this.smoke.setMatrixAt(smokes,this.scratch.matrix);
      this.smoke.setColorAt(smokes++,grey);

      // Join samples along the actual curve so the wake bends over the apex.
      const n=reducedMotion?5:samples;
      let end=tip;
      for(let i=1;i<=n;i++){
        const age=i/n,past=Math.max(0,progress-age*(reducedMotion ? .19 : .46));
        const start=position(flight,a,past);
        this.along.set(end.x-start.x,end.y-start.y,end.z-start.z);
        const length=this.along.length();
        if(length<1e-6)break;
        this.scratch.quaternion.setFromUnitVectors(up,this.along.normalize());
        this.scratch.position.set((end.x+start.x)/2,(end.y+start.y)/2,(end.z+start.z)/2);
        const radius=.32-.23*age;
        this.scratch.scale.set(radius,radius,length*.72);
        this.scratch.updateMatrix();
        this.smoke.setMatrixAt(smokes,this.scratch.matrix);
        this.smoke.setColorAt(smokes++,this.shade.copy(trail).lerp(hot,age));
        this.scratch.scale.set(radius*.47,radius*.47,length*.66);
        this.scratch.updateMatrix();
        this.rounds.setMatrixAt(rounds,this.scratch.matrix);
        this.rounds.setColorAt(rounds++,this.shade.copy(flare).lerp(trail,age));
        if(past===0)break;
        end=start;
      }
    }
    for(const id of this.phase.keys())if(!present.has(id))this.phase.delete(id);
    this.smoke.count=smokes;
    this.rounds.count=rounds;
    this.flames.count=flames;
    this.missiles.count=missiles;
    for(const group of [this.smoke,this.rounds,this.flames,this.missiles]){
      if(group.count)group.instanceMatrix.needsUpdate=true;
      if(group.instanceColor)group.instanceColor.needsUpdate=true;
    }
  }
}
