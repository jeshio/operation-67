import * as THREE from 'three';
import { coverFade } from './cover-fade';
import { circle, miniature } from './miniature';
import type { Yard } from './intercept';
import { SECTOR, SECTORS, secondSite, sectorPhase, sectorPoint, sectorRadius, stationCover, type SectorState } from './sector';

type Decal=(text:string,w:number,d:number,color:string)=>THREE.Mesh;
const navy=0x20394c, snowcap=0xedf6fc;

function district(id:Yard,decal:Decal){
  const root=new THREE.Group(),{name,paint,snow,road,sites}=SECTORS[id];
  const floor=miniature('sector-floor-'+id,m=>{
    m.block(snow,0,-.22,0,65,.4,47);
    if(id===1){
      m.block(0x399aaa,0,-.013,0,9,.01,46);
      for(const row of [-13,0,13]){
        m.block(road,0,0,row,19,.025,7.8);
        for(let x=-8;x<=8;x++)m.block(0x829eaa,x,.015,row,.88,.01,7.1);
      }
    }else{
      m.block(road,0,-.01,0,63,.02,6.6);
      m.block(road,0,-.009,0,7,.02,46);
      for(let x=-29;x<=29;x+=4)m.block(snowcap,x,.008,0,1.9,.012,.14);
    }
    for(const s of [-1,1]){
      m.block(navy,s*32,.06,0,.32,.21,46);
      m.block(navy,0,.06,s*23,64,.21,.32);
      for(let x=-29;x<32;x+=4)m.block(paint,x,.18,s*23,1.7,.05,.33);
    }
    for(const p of sites){
      m.block(road,p.x,.016,p.z,9,.02,7.4,.62);
      for(const s of [-1,1])for(let n=-2;n<=2;n++)m.block(paint,p.x+n*1.6,.03,p.z+s*3.4,1.1,.012,.14);
    }
  });
  floor.castShadow=false;root.add(floor);
  for(const p of sites){
    const tag=decal(p.name.toUpperCase(),5.8,.85,'#eefaff');
    tag.position.set(p.x,.047,p.z+2.6);root.add(tag);
  }
  const title=decal(name.toUpperCase(),10,1.15,'#2d4d62');
  title.position.set(0,.026,id===1||id===3?-19:19);root.add(title);
  const buildings=miniature('sector-scenery-'+id,m=>{
    for(const {kind,x,z,w,d} of stationCover(id)){
      if(kind==='crate')continue;
      m.block(navy,x,.18,z,w,.36,d,.13);
      if(id===1){
        // Snow-capped bridge abutments and navigation lamps.
        m.block(0x657a86,x,.93,z,w,1.52,d,.26,.12);
        m.block(snowcap,x,1.79,z,w,.21,d,.31);
        for(const s of [-1,1]){
          const tx=x+s*(w*.5-.4),tz=z+s*(d*.5-.4);
          m.drum(navy,tx,2.1,tz,.26,.65);
          m.drum(paint,tx,2.51,tz,.23,.25);
        }
      }else if(id===2){
        const h=d>6?3.15:2.1;
        m.block(0x505878,x,h/2,z,w,h,d,.14);
        m.block(snowcap,x,h+.09,z,w+.14,.22,d+.14,.2);
        m.block(navy,x-.6,h+.41,z,1.1,.5,1.2);
        for(const s of [-1,1])for(let y=.8;y<h;y+=1.1){
          for(let i=1;i<w;i+=1.3)m.block(i>2?paint:0xffe6a3,x-w*.5+i,y,z+s*d*.5,.53,.53,.05);
          for(let i=1;i<d;i+=1.3)m.block(i>3?0xffe6a3:paint,x+s*w*.5,y,z-d*.5+i,.05,.53,.53);
        }
      }else if(id===3){
        const r=Math.min(w,d)*.46;
        m.block(0x4e5e6f,x,.51,z,w,1,d,.3);
        m.drum(snowcap,x,1.58,z,r,1.91,'y',14);
        for(const y of [1.32,2.36])m.drum(navy,x,y,z,r+.04,.25,'y',14);
        m.drum(paint,x,2.6,z,r*.78,.19);
        m.drum(navy,x,2.73,z,r*.58,.15);
        m.drum(0x98b8ca,x,2.83,z,r*.38,.12);
      }else{
        m.block(x*z>0?0xc64e35:0x1b6486,x,1,z,w,2,d,.1);
        for(const s of [-1,1]){
          for(let i=.55;i<w;i+=.91)m.block(navy,x-w*.5+i,1,z+s*d*.5,.09,1.86,.08);
          for(let i=.55;i<d;i+=.91)m.block(navy,x+s*w*.5,1,z-d*.5+i,.08,1.86,.09);
        }
        m.block(snowcap,x,2.05,z,w,.14,d,.16);
        m.block(paint,x,2.13,z,w,.04,.47);
      }
    }
    for(const s of [-1,1])for(const x of [-24,-9,9,24]){
      const z=25*s;
      m.block(navy,x,1.5,z,1,3,1,.18);
      m.block(paint,x,3,z,1.1,.3,1.1,.18);
      if(id===3&&Math.abs(x)===9){
        // Launch vehicles stand outside the playable boundary.
        m.drum(navy,x,.55,z,2.4,1.1,'y',12);
        m.loft('y',x,0,z,snowcap,[[1,circle(.97,12)],[6,circle(.97,12)],[7,circle(.77,12)],[8.6,circle(.12,12),0xff7442]]);
        for(const y of [2.4,5.6])m.drum(navy,x,y,z,1,.34,'y',12);
        for(const side of [-1,1]){
          m.drum(0xe46236,x+side*1.12,2.69,z,.43,3.8);
          m.drum(snowcap,x+side*1.12,4.87,z,.32,.55);
        }
      }else if(id===1){
        m.block(0x35677c,x,2.22,z,1.7,.45,1.7,.24);
        m.drum(snowcap,x,3.26,z,.74,.34);
        m.drum(0x26bcb4,x,3.98,z,.48,1.12);
        m.drum(navy,x,4.61,z,.7,.25);
      }else if(id===4){
        m.block(0xee882e,x,5,z,.72,4,.72);
        m.block(0xee882e,x+2,7,z,7,.68,.67);
        m.block(navy,x+4.9,5.6,z,.13,2.8,.13);
      }
    }
  });
  root.add(coverFade(buildings));
  return root;
}

function halo(width:number,color:number){
  const ring=new THREE.Mesh(new THREE.RingGeometry(1-width,1,64),
    new THREE.MeshBasicMaterial({color,toneMapped:false,transparent:true,opacity:.98,depthWrite:false,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;
  return ring;
}
const teal=0x34ffe1,red=0xff4c35,amber=0xffbe38;
function beacon(){
  const root=new THREE.Group(),edge=halo(.085,teal),fill=halo(1,teal),wave=halo(.025,teal);
  const border=halo(.154,0x0d293e);
  border.scale.setScalar(1.035);border.material.opacity=.88;
  fill.material.opacity=.27;edge.position.y=.008;wave.position.y=.012;
  const light=new THREE.Mesh(new THREE.CylinderGeometry(1,1,.28,48,1,true),
    new THREE.MeshBasicMaterial({color:teal,transparent:true,opacity:.16,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
  light.position.y=.14;
  for(const [i,mesh] of [fill,border,edge,wave,light].entries()){mesh.renderOrder=i;root.add(mesh);}
  return {root,update(x:number,z:number,r:number,color:number,t:number){
    root.position.set(x,.07,z);root.scale.setScalar(r);
    for(const item of [edge,fill,wave,light])item.material.color.setHex(color);
    wave.scale.setScalar(1+t*.35);wave.material.opacity=.84*(1-t);
  }};
}

export class SectorView{
  readonly root=new THREE.Group();
  private maps=new Map<Yard,THREE.Group>();
  private crown=miniature('sector-crown',m=>{
    const gold=0xffc33e;
    m.drum(0x643327,0,0,0,.79,.38,'y',12);
    m.drum(gold,0,.04,0,.83,.26,'y',12);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,x=Math.cos(a),z=Math.sin(a);
      m.face(gold,[.7*x-.35*z,0,.7*z+.35*x],[x,.89,z],[.7*x+.35*z,0,.7*z-.35*x]);
      m.drum(0xfff1a4,x,.9,z,.15,.25);
      m.drum(0xe92c17,x*.8,.08,z*.8,.127,.19);
    }
  },new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false}));
  private arrows=miniature('sector-chevron',m=>{
    for(const x of [0,.6])for(const s of [-1,1])
      m.face(0xfffbdd,[x,0,0],[x-.6,0,s*.67],[x-.3,0,s*.67],[x+.34,0,0]);
  },new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false}));
  private primary=beacon();
  private secondary=beacon();
  private labels:THREE.Mesh[];
  private previews=[halo(.084,amber),halo(.084,amber)];
  private charge=halo(.1,0xfffa94);
  private relay=halo(.13,amber);
  private relayBase=halo(1,0x412b18);
  private bolt=miniature('sector-bolt',m=>{
    m.face(0xffc138,[.31,0,-1.23],[-.83,0,.2],[.4,0,.1]);
    m.face(0xffc138,[-.33,0,1.23],[.83,0,-.2],[-.4,0,-.1]);
  },new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  constructor(private decal:Decal){
    this.labels=['А','Б'].map(text=>decal(text,5.6,1.4,'#061d35'));
    this.root.add(...this.labels);
    this.relayBase.position.y=.063;this.relayBase.scale.setScalar(SECTOR.relay.radius+.08);
    this.relayBase.material.opacity=.73;
    this.root.add(this.crown,this.arrows,this.relayBase,this.primary.root,this.secondary.root,...this.previews,this.relay,this.charge,this.bolt);
    this.relay.position.y=.082;this.relay.scale.setScalar(SECTOR.relay.radius);
    this.charge.position.y=.095;this.charge.scale.setScalar(SECTOR.relay.radius+.24);
    this.bolt.position.y=.08;
  }
  update(m:SectorState,now:number,local:number,contested:boolean,playing:boolean,reduced:boolean){
    if(m.map!==0&&!this.maps.has(m.map)){
      const world=district(m.map,this.decal);this.maps.set(m.map,world);this.root.add(world);
    }
    for(const [id,world] of this.maps)world.visible=id===m.map;
    const final=m.finalAt!==null;
    const color=(id:number|null,blocked:boolean)=>blocked?red:id===null?final?amber:0x79eaff
      :id===local||m.teams&&m.teams.sides[local]===m.teams.sides[id]?teal:0xff7349;
    const second=secondSite(m);
    for(const label of this.labels)label.visible=playing&&!!second;
    if(second){
      const first=SECTORS[m.map].sites[m.site];
      this.labels[0].position.set(first.x,.102,first.z-1.96);
      this.labels[1].position.set(second.x,.102,second.z-1.96);
    }
    const pulse=reduced ? 0.25 : now*(final?1.32:.78)%1;
    this.primary.root.visible=playing;
    this.arrows.visible=playing&&!final&&sectorPhase(m.round)==='moving';
    this.crown.visible=playing&&final;
    if(this.crown.visible){
      this.crown.position.set(.3-sectorRadius(m,now),4.4+(reduced?0:Math.sin(now*3)*.12),0);
      this.crown.rotation.y=reduced?0:now*.64;
    }
    if(playing){
      const p=sectorPoint(m,now);
      if(this.arrows.visible){
        const direction=Math.cos((now-m.switchAt)*Math.PI/4)>0?1:-1;
        this.arrows.position.set(p.x+direction*2,.132,p.z);
        this.arrows.rotation.y=direction===1?0:Math.PI;
      }
      this.primary.update(p.x,p.z,sectorRadius(m,now),color(m.holder,contested),pulse);
    }
    this.secondary.root.visible=playing&&!!second;
    if(playing&&second)this.secondary.update(second.x,second.z,SECTOR.radius,color(m.secondHolder,m.secondContested),pulse);
    const relay=playing&&!final&&m.relayReady<=now;
    this.relayBase.visible=this.bolt.visible=relay;
    // Reuse the idle relay ring as a golden rim, keeping the control colour inside.
    this.relay.visible=relay||this.crown.visible;
    this.relay.scale.setScalar(final?sectorRadius(m,now)+.48+.16*pulse:SECTOR.relay.radius);
    this.charge.visible=relay&&m.relayProgress>0;
    this.charge.geometry.setDrawRange(0,6*Math.floor(64*m.relayProgress/SECTOR.relay.hold));
    this.relay.material.opacity=final?1-.44*pulse:.93-pulse*.35;
    for(const [i,ring] of this.previews.entries()){
      ring.visible=playing&&!final&&m.switchAt-now<=SECTOR.previewTime&&
        (!i||sectorPhase(m.round+1)==='double');
      if(!ring.visible)continue;
      const point=SECTORS[m.map].sites[i?3-m.site-m.nextSite:m.nextSite];
      ring.position.set(point.x,.076,point.z);ring.scale.setScalar(SECTOR.radius+.38*pulse);ring.material.opacity=1-.32*pulse;
    }
  }
}
