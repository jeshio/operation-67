import { Spaceport } from './spaceport';
import { galleries, Quarry } from './quarry';
import { IceStation, outpost } from './ice-station';
import { Steelworks, furnaces } from './steelworks';
import { Harbour, wharf } from './harbour';
import { OilView, pressure } from './oil-field';
import { MillValley, millBuildings } from './mill-valley';
import { districtSurface } from './district-height';
import { breachMask, quarterAlert } from './quarter-alert';
import { QuarterView, quarterBlocks } from './night-quarter';
import * as THREE from 'three';
import { coverFade } from './cover-fade';
import { eastPillar } from './mine-shape';
import { incident } from './living-world';
import { seconds } from './eclipse';
import type { Simulation } from './simulation';
import { launchField, arenaObstacles, arrivalAt, fieldFor, type Field, type ArenaId } from './arenas';
import { launchSequence, stroke } from './launch-sequence';
import { beamClock } from './walker-shape';
import { gateLift, localAngle, mechanism } from './siege-shape';
import { SiegeView } from './siege-view';
import { ORBIT, orbitAge } from './orbit';
import { OrbitView } from './orbit-view';
import { launchFort } from './launch-fort';
import { gantry, serviceHall } from './launch-yard';
import { plinthId, TABLE } from './launch-table';
import { ground } from './district-ground';
import { crossingLandscape } from './crossing-landscape';
import { BridgeEffects } from './bridge-effects';
import { crossingTerrain } from './crossing-terrain';
import { brokenFields, river } from './crossing-height';
import type { Obstacle } from './config';
import { cover, crane, harbourShip, pine, rocket, timber } from './district-models';
import { circle, corners, Miniature } from './miniature';

const sky=[0x88afc0,0x263e62,0x947d79,0xbc745d,0x45949d,0x457dab,0x7d9271,0x604e78,0x2d3d72];
const sun=[0xffedd3,0xabc8ff,0xffdbab,0xffbd8a,0xd3fffc,0xc0e2ff,0xffe2b3,0xe4caff,0xabc4ff];
const black=0x1b2b3c,steel=0x304457,snow=0xe6f4f9,amber=0xffac41,rust=0xae4934;
const matte=new THREE.MeshStandardMaterial({roughness:.88,vertexColors:true});
const lit=new THREE.MeshBasicMaterial({toneMapped:false,vertexColors:true});
const unlit=new THREE.MeshBasicMaterial({color:0x101324});
const cloud=new THREE.IcosahedronGeometry(1,0);

// Keep the seeded paint and model sequence identical on a cold start and on
// arrival. Each step owns its resources until the district goes live.
class DistrictBuild {
  private seed:number;
  readonly surfaces:ReturnType<typeof ground>[]=[];
  readonly walls:Obstacle[];
  readonly random=()=>((this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296);

  constructor(readonly id:ArenaId,readonly field:Field,obstacles:readonly Obstacle[],readonly blackout=false,readonly eastPass=false){
    this.seed=1267+id;
    const standing=new Set(obstacles.filter(o=>o.kind==='cover').map(o=>o.id));
    this.walls=field===launchField?obstacles.filter(o=>o.kind==='cover'&&o.id<plinthId):
      arenaObstacles(id).filter(o=>o.kind==='cover'&&standing.has(o.id));
    if(eastPass)for(const o of this.walls)if(o.id===706)Object.assign(o,eastPillar);
  }
  paint(){
    this.surfaces.push(ground(this.id,!this.surfaces.length,this.blackout,this.random,this.walls,this.field));
  }
  dispose(){
    for(const mesh of this.surfaces){mesh.material.map?.dispose();mesh.material.dispose();}
  }
}

/** Only predict a fresh campaign district. Boss layouts and surviving cover
 * in the current district must come from the host's actual wave state. */
export class DistrictPreview {
  private build?:DistrictBuild;
  private world?:NorthWorld;
  private uploaded=0;

  step(wave:number,renderer:THREE.WebGLRenderer){
    const stop=arrivalAt(wave+1);
    if(this.build&&this.build.id!==stop?.arena)this.clear();
    if(!stop||this.world)return;
    const id=stop.arena;
    const build=this.build??=new DistrictBuild(id,fieldFor(id,stop.first),arenaObstacles(id));
    if(build.surfaces.length<2)build.paint();
    else if(this.uploaded<2)renderer.initTexture(build.surfaces[this.uploaded++].material.map!);
    else this.world=new NorthWorld(build);
  }
  take(id:ArenaId,field:Field,obstacles:readonly Obstacle[],blackout:boolean,eastPass:boolean,launchPad:boolean,alteredCover:boolean){
    const build=this.build;
    if(build&&id===build.id&&field===build.field&&!blackout&&!eastPass&&!launchPad&&!alteredCover&&
       build.walls.every(w=>obstacles.some(o=>o.id===w.id&&o.kind==='cover'))){
      const world=this.world??new NorthWorld(build);
      this.build=this.world=undefined;
      this.uploaded=0;
      return world;
    }
    this.clear();
    return new NorthWorld(new DistrictBuild(id,field,obstacles,blackout,eastPass),launchPad,alteredCover);
  }
  clear(){
    if(!this.build)return;
    if(this.world)this.world.dispose();
    else this.build.dispose();
    this.build=this.world=undefined;
    this.uploaded=0;
  }
}

// Each district owns two painted surfaces, a combined solid model and a
// separate light circuit. Changing districts releases all arena-specific buffers.
export class NorthWorld {
  root=new THREE.Group();
  readonly sun:THREE.Color;
  readonly background:THREE.Color;
  readonly id:ArenaId;
  readonly field:Field;
  readonly blackout:boolean;
  readonly eastPass:boolean;
  get floor(){return this.build.surfaces[1];}
  private solids:THREE.Mesh[]=[];
  private bridges?:BridgeEffects;
  private quarter?:QuarterView;
  private cityWindows?:ReturnType<typeof quarterBlocks>;
  private shops:{id:number;first:number;last:number;start:number;end:number}[]=[];
  private shopLights?:Float32Array;
  private breached=0;
  private flash?:THREE.PointLight;
  private landscape?:ReturnType<typeof crossingLandscape>;
  private vents:THREE.Vector3[]=[];
  private mist?:THREE.InstancedMesh<typeof cloud,THREE.MeshBasicMaterial>;
  private radars:THREE.Group[]=[];
  private flares:THREE.Mesh[]=[];
  private oil?:OilView;
  private spaceport?:Spaceport;
  private quarry?:Quarry;
  private station?:IceStation;
  private steelworks?:Steelworks;
  private harbour?:Harbour;
  private valley?:MillValley;
  private rods?:THREE.InstancedMesh;
  private jacks:THREE.Mesh[]=[];
  private rockets:THREE.Mesh[]=[];
  private circuits:{id:number;start:number;end:number}[]=[];
  private lights!:THREE.Mesh;
  private windows!:Float32Array;
  private powerState='';
  private structures!:THREE.Mesh;
  private walls!:Float32Array;
  private leaning=false;
  private snow?:THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>;
  private obj=new THREE.Object3D();
  private fort?:ReturnType<typeof launchFort>;
  private siege?:SiegeView;
  private orbit?:OrbitView;
  constructor(private build:DistrictBuild,readonly launchPad=false,readonly alteredCover=false){
    const {id,field,blackout,eastPass,random,walls}=build;
    this.id=id;this.field=field;this.blackout=blackout;this.eastPass=eastPass;
    this.sun=new THREE.Color(sun[id]);this.background=new THREE.Color(sky[id]);
    while(build.surfaces.length<2)build.paint();
    this.root.add(...build.surfaces);
    const m=new Miniature(),l=new Miniature();
    const {halfWidth:w,halfDepth:h,sides,water}=field;
    const glow=[0xffba57,0xff728e,0xffac32,0xff6b23,0x54fcd4,0xffba57,0xffda73,0xd9a1ff,0x66e8ff][id];
    for(const o of walls){
      const start=l.vertices,first=m.vertices;
      cover(m,l,id,o);
      if(id===1&&o.id>=104&&o.id<=107)this.shops.push({id:o.id,first,last:m.vertices,start,end:l.vertices});
      this.circuits.push({id:o.id,start,end:l.vertices});
    }
    const wallVertices=m.vertices;
    // Reveal the slab edge and the banks of each break in the ice or quay.
    const edge=(x:number,z:number,u:number,v:number,bank=false)=>{
      const dx=u-x,dz=v-z;
      if(!bank||id!==0)m.face(id===0?0x84bfd3:steel,[x,0,z],[u,0,v],[u,-.9,v],[x,-.9,z]);
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(bank?2.8:4.3)));
      for(let j=0;j<n;j++){
        const a=x+dx*(j+.5)/n,b=z+dz*(j+.5)/n;
        m.block(steel,a,.11,b,.29,.4,.29);
        l.block(glow,a,.36,b,.21,.17,.21);
      }
    };
    for(const s of sides){
      if(id===0&&s.z===s.v&&Math.abs(s.z)===h){
        // Keep both river mouths open, including the row of boundary lights.
        const offset=Math.sign(s.u-s.x)*river.w/2;
        edge(s.x,s.z,river.x-offset,s.z);
        edge(river.x+offset,s.z,s.u,s.v);
      }else if(id===5&&s.z===s.v){
        // Follow the lip of each slip, leaving the mouth open to the sea.
        const sign=Math.sign(s.u-s.x);
        let start=s.x;
        for(const b of water.filter(b=>b.z*s.z>0).sort((a,b)=>sign*(a.x-b.x))){
          edge(start,s.z,b.x-sign*b.w/2,s.z);
          start=b.x+sign*b.w/2;
        }
        edge(start,s.z,s.u,s.v);
      }else edge(s.x,s.z,s.u,s.v);
    }
    if(id===0)crossingTerrain(m,walls,brokenFields.indexOf(field));
    // Keep a short strand of festive lights along each approach to the map.
    if(!blackout&&id!==8)for(const d of [-1,1]){
      const x=id===0?10:d*6,z=d*(h+1);
      const bulbs=[0xffcf6d,0x89e8ff,0xff8069,0x85fac2];
      for(const k of [-1,1])m.block(steel,x+k*5,1,z,.16,3.8,.16);
      for(let j=0;j<=20;j++){
        const a=x-5+j*.5,b=2.84-.68*Math.sin(j*Math.PI/20);
        m.block(steel,a,b,z,.54,.11,.08);
        if(j%2)l.block(bulbs[(j>>1)%4],a,b-.15,z,.22,.28,.22);
      }
    }
    for(const b of water){
      const x=b.x-b.w/2,u=b.x+b.w/2,z=b.z-b.d/2,v=b.z+b.d/2;
      if(z>-h)edge(u,z,x,z,true);
      if(v<h)edge(x,v,u,v,true);
      if(id===5){edge(x,z,x,v,true);edge(u,v,u,z,true);}
    }
    const house=(x:number,z:number,height:number)=>{
      const a=4.8,b=3.9;
      m.block([0x3e5874,0x965866,0x2e6677,0x50516a][Math.floor(random()*4)],x,height/2-.9,z,a,height,b,.18);
      m.block(snow,x,height-.87,z,a+.24,.26,b+.24,.12);
      m.block(steel,x+1,height-.41,z-.54,.86,.74,1.04);
      for(let j=.1;j<height-1.42;j+=1.36)for(let k=-1;k<=1;k++){
        if(random()>.24)l.block(0xffcc88,x+k*1.35,j,z+b/2,.83,.68,.05);
        if(random()>.23)l.block(0x87ddff,x+a/2,j,z+k*1.12,.05,.68,.63);
      }
    };
    const chimney=(x:number,z:number,height:number)=>{
      m.drum(steel,x,height/2-.9,z,.75,height);
      for(let j=0;j<3;j++)m.drum(rust,x,height-1.4-j*1.42,z,.8,.69);
      l.drum(0xff6929,x,height-.88,z,.61,.12);
      this.vents.push(new THREE.Vector3(x,height-.8,z));
    };
    const dome=(x:number,z:number)=>{
      m.drum(0x248395,x,.72,z,3.2,3.18,'y',12);
      l.drum(0x52fff1,x,1.83,z,3.25,.25,'y',12);
      m.loft('y',x,0,z,snow,[[2.2,circle(3.21,12)],[3.6,circle(2.92,12)],[4.71,circle(2,12)],[5.3,circle(.72,12)]]);
      m.block(steel,x+3.3,2.5,z,.21,6.8,.21);l.block(0xff7d4d,x+3.3,6,z,.43,.38,.43);
    };
    if(id===7)galleries(m,l);
    if(id===4)outpost(m,l,w);
    if(id===4&&!blackout){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(550*3),3));
      this.snow=new THREE.Points(g,new THREE.PointsMaterial({color:0xffffff,size:.11,transparent:true,opacity:.8,depthWrite:false}));
      this.snow.frustumCulled=false;
      this.root.add(this.snow);
    }
    if(field===launchField){
      this.fort=launchFort();this.root.add(this.fort.root);
      for(const s of [-1,1]){
        this.vents.push(new THREE.Vector3(s*6,3.8,-s*5.8));
        serviceHall(m,l,s*(w+4),-s*7);
        for(const sign of [-1,1])gantry(m,l,s*7.4,sign*(h+2.2),sign>0?5:11);
      }
    }
    if(id===3){
      furnaces(m,l,w,h);
      for(const d of [-1,1])this.vents.push(new THREE.Vector3(-w-10,13.2,d*8));
    }
    if(id===5)wharf(m,l);
    if(id===6){
      millBuildings(m,l);
      this.vents.push(new THREE.Vector3(-9.69,10.68,-29.7),new THREE.Vector3(-34.56,10.1,.3));
    }
    if(id===1)this.cityWindows=quarterBlocks(m,l,random);
    else for(const d of [-1,1]){
      if(id===0){
        for(let i=0;i<32;i++){
          const x=random()*5-8.5,z=d*(16+random()*15);
          m.drum(0xa9dfe9,x,-.92,z,.27+random(),.49,'y',6);
        }
        for(let i=0;i<11;i++){
          const x=i*5-24;
          if(x< -10||x>0)pine(m,x, d*(h+2+random()*6),-.93,3+random()*3.4);
        }
        house(11*d,-d*(h+5),4.6);
      }else if(id===2){
        for(let i=-1;i<=1;i++){
          const x=i*12+4*d,z=d*(h+4);
          m.drum(0xbd633b,x,1.06,z,2.39,3.86);
          m.drum(0xffbc69,x,2.2,z,2.42,.51);
          m.drum(snow,x,3,z,2.44,.2);
          m.drum(rust,x,1,z-2*d,.34,13,'x');
          // Pumpjack, counterweight and suspended polished rod.
          m.block(steel,x+4,1.14,z,.59,4.1,1);
          const jack=new Miniature();
          jack.block(amber,.4,0,0,5.6,.65,.56);
          jack.block(rust,3,-.58,0,.68,1.7,.74);
          // The rod slides vertically through a fixed wellhead.
          m.drum(steel,x+7,.04,z,.42,1.84);
          m.drum(amber,x+7,.91,z,.5,.22);
          m.drum(steel,x+4,3.48,z,.29,1.4,'z');
          m.drum(steel,x,3.26,z,.63,.42);
          m.drum(amber,x,3.51,z,.69,.1);
          for(const y of [-.23,2.76])m.drum(steel,x,y,z,2.45,.14);
          jack.drum(steel,-2,-.5,0,.97,.86,'z');
          const arm=new THREE.Mesh(jack.geometry(),matte);
          arm.position.set(x+4,3.48,z);
          this.jacks.push(arm);this.solids.push(arm);this.root.add(arm);
        }
        if(!this.rods){
          const part=new Miniature();
          part.drum(0xb5c2cd,0,.5,0,.093,1);
          this.rods=new THREE.InstancedMesh(part.geometry(),matte,6);
          this.rods.frustumCulled=false;
          this.solids.push(this.rods);this.root.add(this.rods);
        }
        chimney(-d*(w+4),-6*d,9.1);
        if(!blackout){
          const flame=new Miniature();
          flame.loft('y',0,0,0,0xff6424,[[0,circle(.61,7)],[.9,circle(.94,7),0xffb52b],[2.5,circle(.09,7)]]);
          flame.loft('y',.65,0,.32,0xffe083,[[0,circle(.36,6)],[1.7,circle(.06,6)]]);
          const mesh=new THREE.Mesh(flame.geometry(),lit);
          mesh.position.set(-d*(w+4),8.28,-6*d);
          this.solids.push(mesh);this.root.add(mesh);this.flares.push(mesh);
        }
      }else if(id===3){
        const x=d*12,z=-d*(h+4.3);
        for(const s of [-1,1])chimney(x+s*2.9,z,12+s*1.6);
        for(let i=0;i<3;i++)m.drum(i===1?rust:steel,d*(w+2+i*.9),.61,d*2,.47,28,'z');
        chimney(-d*(w+4),d*6,7);
      }else if(id===4){
        const k=alteredCover?Math.SQRT2:1;
        dome(-d*15*k,d*19*k);dome(-d*24*k,-d*6*k);
        const x=d*5*k,z=d*24*k;
        m.drum(steel,x,1.31,z,.78,4.52);
        m.drum(0x288094,x,.08,z,2.1,1.9);
        l.drum(0x55ffde,x,.8,z,2.13,.14);
        const head=new Miniature(),pivot=new THREE.Group();
        head.loft('y',0,0,0,snow,[[-.63,circle(.54,16)],[0,circle(1.86,16)],
          [.69,circle(2.4,16),steel],[.73,circle(2.32,16),0xbecfdb],[.12,circle(1.7,16)],[-.3,circle(.36,16)]]);
        head.drum(steel,0,.73,0,.12,2.25);head.drum(rust,0,1.83,0,.34,.47);
        const mesh=new THREE.Mesh(head.geometry(),matte);
        mesh.rotation.z=.92;
        pivot.position.set(x,3.8,z);pivot.add(mesh);this.root.add(pivot);
        this.radars.push(pivot);this.solids.push(mesh);
        for(let i=0;i<16;i++){
          const a=Math.PI*i/16,x=Math.cos(a)*d*26*k,z=Math.sin(a)*d*26*k;
          m.drum(0x98cace,x,-.9,z,2.39,random()*2.2,'y',6);
        }
      }else if(id===5){
        crane(m,l,-d*14,d*19);crane(m,l,d*14,d*19);
        if(d<0)harbourShip(m,l,3,-23);
      }else if(id===6){
        for(let i=0;i<30;i++){
          const a=(i+random())*Math.PI/30,x=d*Math.cos(a)*(w+4+5*random()),z=d*Math.sin(a)*(h+5+6*random());
          if(z< -19&&x> -13&&x<18||z>19&&Math.abs(x)<14||x< -25&&z> -16&&z<7||x>25&&Math.abs(z)<4)continue;
          pine(m,x,z,-.91,4+random()*5.8,i%2?0x18564b:0x2f6657);
        }
        timber(m,d*10,21.6);
        timber(m,d*17,-19.5);
      }else if(id===8){
        const x=d*(field===launchField?22:d>0?24:17),z=-d*(h+6);
        const body=new Miniature();
        rocket(m,l,body,x,z);
        const ship=new THREE.Mesh(body.geometry(),matte);
        this.rockets.push(ship);this.solids.push(ship);this.root.add(ship);
        this.vents.push(new THREE.Vector3(x+2,1,z));
        for(let i=0;i<9;i++){
          const px=-16+4*i;
          m.block(steel,px,.54,d*(h+1),.24,2.6,.24);
          l.block(i%2?0xff7954:glow,px,1.92,d*(h+1),.36,.27,.39);
        }
        if(field===launchField)dome(-d*16,-d*(h+7));
        else if(d<0)dome(-d*6,-d*(h+7));
        else for(const s of [-1,1])gantry(m,l,s*TABLE.gantryX,-h-3,8);
      }
    }
    for(const [part,material] of [[m,matte],[l,blackout?unlit:lit]] as const){
      const mesh=coverFade(new THREE.Mesh(part.geometry(id===1?undefined:districtSurface(id,field)),material));
      mesh.castShadow=mesh.receiveShadow=part===m;
      if(part===m){
        this.structures=mesh;
        this.walls=new Float32Array(mesh.geometry.attributes.position.array.slice(0,wallVertices*3));
      }else{
        this.lights=mesh;
        if(id===1)this.shopLights=new Float32Array(mesh.geometry.attributes.position.array.slice(0,(this.shops.at(-1)?.end??0)*3));
        this.windows=new Float32Array(mesh.geometry.attributes.color.array);
      }
      this.solids.push(mesh);this.root.add(mesh);
    }
    if(this.vents.length){
      const material=new THREE.MeshBasicMaterial({color:id===8?0xd4faff:0x493e49,transparent:true,opacity:.32,depthWrite:false});
      this.mist=new THREE.InstancedMesh(cloud,material,this.vents.length*5);
      this.mist.frustumCulled=false;this.root.add(this.mist);
    }
  }
  // Hide just the destroyed shop ranges in the combined meshes, without
  // regenerating the floor textures and panorama during a missile impact.
  private passages(mask:number){
    if(mask===this.breached)return;
    const hide=(mesh:THREE.Mesh,original:Float32Array,start:number,end:number,hidden:boolean)=>{
      const p=mesh.geometry.attributes.position;
      for(let i=start;i<end;i++)p.setY(i,hidden?-4:original[3*i+1]);
      p.needsUpdate=true;
    };
    for(const shop of this.shops){
      const bit=1<<(shop.id-104);
      if(!((mask^this.breached)&bit))continue;
      hide(this.structures,this.walls,shop.first,shop.last,!!(mask&bit));
      hide(this.lights,this.shopLights!,shop.start,shop.end,!!(mask&bit));
    }
    this.breached=mask;
  }
  update(time:number,still:boolean,sim:Simulation,chase:boolean){
    const operation=sim.expedition?.operation;
    if(this.id===0&&sim.wave===5&&!this.bridges&&(operation?.bridges||operation?.melee?.kind==='drill'&&operation.melee.bore.mode==='bridge')){
      this.bridges=new BridgeEffects();
      this.root.add(this.bridges.mesh);
    }
    this.bridges?.update(operation,still);
    const valley=this.id===0&&chase&&!sim.expedition?.eclipse;
    if(valley&&!this.landscape){
      this.landscape=crossingLandscape();
      this.root.add(this.landscape);
    }
    if(this.landscape)this.landscape.visible=valley;
    const t=(still||this.blackout)?0:time;
    if(this.fort){
      const op=sim.expedition!.operation!,v=op.siege;
      const age=orbitAge(op),pair=v?.omega?.pair;
      if(this.orbit)this.orbit.root.visible=age>=0;
      if(age>=0){
        if(!this.orbit){this.orbit=new OrbitView();this.root.add(this.orbit.root);}
        this.orbit.update(age,v?.omega?.crew??sim.targetPlayers().length,pair?v!.walk!.origin:sim.enemies[0],
          sim.focus??sim.player,still,pair?{pair,enemies:sim.enemies,tick:op.tick}:undefined);
      }
      const pose=launchSequence(67,sim.elapsed-sim.expedition!.started,op.base!.down,0,still);
      if(v){
        if(!this.siege){this.siege=new SiegeView(this.fort.armor);this.root.add(this.siege.root);}
        this.siege.root.visible=age<0;
        if(age<0)this.siege.update(sim,op,still);
        const drive=mechanism(v,op.tick);
        pose.barrier=0;
        pose.turn=(drive.yaw-Math.PI/4)/(Math.PI*2);
        pose.lift=drive.lift;
        pose.gate=v.bay?gateLift(v.bay,op.tick):0;
        const w=v.walk;
        if(w){
          const high=w.move==='high',laser=high||w.move==='low';
          const age=op.tick-w.since;
          const deploy=stroke(age,0,29)-stroke(age,high?130:141,27);
          if(laser){
            const target=beamClock(w,op.tick).yaw;
            pose.turn+=localAngle(target-v.yaw)*deploy/(Math.PI*2);
          }
          pose.lift=high?deploy:0;
        }
      }else if(this.siege)this.siege.root.visible=false;
      const sink=pair?stroke(age,ORBIT.ready+1,53):0;
      this.fort.root.visible=sink<1;
      this.fort.root.position.y=-13*sink;
      if(sink<1)this.fort.update(pose,sim.focus??sim.player,v,op.tick);
    }
    const night=sim.expedition?.eclipse,l=sim.life,action=!night&&!sim.expedition?.operation?.polar&&!sim.expedition?.operation?.mine&&!sim.expedition?.operation?.base&&l&&sim.breakTime<=0?incident(l):undefined;
    const active=action&&action.phase>=0?action:undefined;
    const power=active?.kind!=='outage'&&active?.kind!=='radar'&&!this.blackout;
    const alert=quarterAlert(operation);
    if(this.id===1){
      this.passages(operation?.thunder?breachMask(sim.obstacles):0);
      const visible=chase&&!night;
      if(visible&&!this.quarter){
        this.quarter=new QuarterView();
        this.root.add(this.quarter.root);
      }
      this.quarter?.update(time,visible,still,power,alert.alarm,alert.dark,(operation?.tick??0)/60);
      this.floor.material.color.setScalar((power?1:.56)*(1-.48*alert.dark));
      if(operation?.thunder&&!still){
        if(!this.flash){
          this.flash=new THREE.PointLight(0xff9b50,0,15,2);
          this.root.add(this.flash);
        }
        // Derive from the launch tick so batched salvos share one light.
        const g=operation.ranged;
        const last=operation.thunder.guided.at(-1)?.start??g?.fire;
        const age=last===undefined?-1:operation.tick-last;
        this.flash.intensity=g&&age>=0&&age<15?168*(1-age/15)**2:0;
        if(g)this.flash.position.set(g.origin.x,3.6,g.origin.z);
      }else if(this.flash)this.flash.intensity=0;
    }
    const state=power?'on'+alert.groups+'/'+(l?.damaged.join(',')??''):'off';
    if(state!==this.powerState){
      this.powerState=state;
      this.lights.material=power?lit:unlit;
      coverFade(this.lights);
      if(power){
        const c=this.lights.geometry.attributes.color;
        c.array.set(this.windows);
        for(const row of this.cityWindows??[])if(row.group<alert.groups)
          for(let j=row.start;j<row.end;j++)c.setXYZ(j,.008,.014,.026);
        for(const circuit of this.circuits)if(l?.damaged.includes(circuit.id)||alert.groups===6)
          for(let j=circuit.start;j<circuit.end;j++)c.setXYZ(j,.008,.014,.026);
        c.needsUpdate=true;
      }
    }
    const lean=!!night&&!still&&seconds(night)>=360;
    if(lean||this.leaning){
      const pos=this.structures.geometry.attributes.position as THREE.BufferAttribute;
      const shift=lean ? .14*Math.sin(time*1.65) : 0;
      for(let j=0;j<this.walls.length;j+=3)
        pos.setX(j/3,this.walls[j]+this.walls[j+1]*shift);
      pos.clearUpdateRanges();pos.addUpdateRange(0,this.walls.length);pos.needsUpdate=true;
      this.leaning=lean;
    }
    for(const r of this.radars)if(power&&active?.kind!=='pulse')r.rotation.y=t*.62+r.position.x;
    if(this.id===8&&this.field!==launchField){
      const visible=chase&&!night;
      if(visible&&!this.spaceport){
        this.spaceport=new Spaceport();
        this.root.add(this.spaceport.root);
      }
      if(this.spaceport){
        this.spaceport.root.visible=visible;
        if(visible)this.spaceport.update(t,operation);
      }
    }
    if(this.id===7){
      const visible=chase&&!night;
      if(visible&&!this.quarry){
        this.quarry=new Quarry();
        this.root.add(this.quarry.root);
      }
      if(this.quarry){
        this.quarry.root.visible=visible;
        if(visible)this.quarry.update(t,operation);
      }
    }
    if(this.id===4){
      const visible=chase&&!night;
      if(visible&&!this.station){
        this.station=new IceStation(this.field.halfWidth);
        this.root.add(this.station.root);
      }
      if(this.station){
        this.station.root.visible=visible;
        if(visible)this.station.update(t,operation);
      }
    }
    if(this.id===3){
      const visible=chase&&!night;
      if(visible&&!this.steelworks){
        this.steelworks=new Steelworks(this.field.halfDepth);
        this.root.add(this.steelworks.root);
      }
      if(this.steelworks){
        this.steelworks.root.visible=visible;
        if(visible)this.steelworks.update(t,operation);
      }
    }
    if(this.id===5){
      const visible=chase&&!night;
      if(visible&&!this.harbour){
        this.harbour=new Harbour();
        this.root.add(this.harbour.root);
      }
      if(this.harbour){
        this.harbour.root.visible=visible;
        if(visible)this.harbour.update(t,operation);
      }
    }
    if(this.id===6){
      const visible=chase&&!night;
      if(visible&&!this.valley){
        this.valley=new MillValley();
        this.root.add(this.valley.root);
      }
      if(this.valley){
        this.valley.root.visible=visible;
        if(visible)this.valley.update(t,operation);
      }
    }
    if(this.rods){
      const visible=chase&&!night;
      if(visible&&!this.oil){
        this.oil=new OilView();
        this.root.add(this.oil.root);
      }
      const {load,drive}=pressure(operation);
      if(this.oil){
        this.oil.root.visible=visible;
        if(visible)this.oil.update(t,drive,load);
      }
      for(const [i,jack] of this.jacks.entries()){
        if(active?.kind!=='pump'||still)jack.rotation.z=.23*drive*Math.sin(t*1.8+jack.position.x);
        const a=jack.rotation.z,rod=this.obj;
        rod.position.set(jack.position.x+3,.9,jack.position.z);
        rod.scale.set(1,2.58+3*Math.sin(a)-.65*Math.cos(a),1);
        rod.rotation.set(0,0,0);rod.updateMatrix();
        this.rods.setMatrixAt(i,rod.matrix);
      }
      this.rods.instanceMatrix.needsUpdate=true;
      for(const f of this.flares){
        f.scale.y=drive*(active?.kind==='flare'?2:1+load*1.3)*(.94+.2*Math.sin(t*10+f.position.x)+.13*Math.sin(t*6));
        f.rotation.z=-.2-.12*Math.sin(t*5);
      }
    }
    for(const ship of this.rockets){
      const launch=active?.kind==='launch'?active.phase:0;
      ship.position.y=still?0:Math.min(50,launch*launch*2.7);
      ship.visible=launch<4;
    }
    if(this.snow){
      const p=this.snow.geometry.attributes.position;
      const gust=(active?.kind==='blizzard'?19:7)*t+2*Math.sin(t*1.7);
      for(let i=0;i<p.count;i++){
        p.setXYZ(i,(i*31.57+gust)%58-29,10-(i*3.23+t*3.4)%10,(i*18.72+2*t)%54-27);
      }
      p.needsUpdate=true;
    }
    if(!this.mist)return;
    const obj=this.obj;
    for(let i=0;i<this.mist.count;i++){
      const v=this.vents[Math.floor(i/5)],t=(i*.2+(still?0:time*.26))%1;
      obj.position.set(v.x+t*t*3.7,v.y+t*6,v.z+t*.7);
      obj.rotation.set(i+t,i*4,t*3);
      obj.scale.setScalar((.64+t*2)*Math.min(1,5*(1-t)));
      obj.updateMatrix();this.mist.setMatrixAt(i,obj.matrix);
    }
    this.mist.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    this.root.removeFromParent();
    this.bridges?.dispose();
    this.fort?.dispose();
    this.siege?.dispose();
    this.orbit?.dispose();
    this.build.dispose();
    this.spaceport?.dispose();
    this.quarry?.dispose();
    this.station?.dispose();
    this.steelworks?.dispose();
    this.harbour?.dispose();
    this.valley?.dispose();
    this.oil?.dispose();this.rods?.dispose();
    this.quarter?.dispose();this.flash?.dispose();
    this.landscape?.geometry.dispose();this.landscape?.material.dispose();
    for(const mesh of this.solids)mesh.geometry.dispose();
    this.snow?.geometry.dispose();this.snow?.material.dispose();
    this.mist?.dispose();this.mist?.material.dispose();
  }
}
