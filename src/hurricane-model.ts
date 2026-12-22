import * as THREE from 'three';
import { CONFIG } from './config';
import { barrage, cell, HURRICANE as H, closeDefence, hunt, ignition, lastLaunch, misfire, overheated, mortarCell, pivot, roundIndex, rackPitch, rackYaw } from './hurricane-shape';
import { clamp01 } from './melee-shape';
import { circle, miniature } from './miniature';
import type { Operation } from './operation';
import type { Enemy, Point, Portal } from './simulation';

const olive=0x65753e,light=0xa4ad60,edge=0xc9ca92,iron=0x303e47,ink=0x141d28,
  steel=0x8799a5,red=0xff4114,amber=0xffbc17,hot=0xff7125,white=0xfff6be;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const ease=(u:number)=>{const v=clamp01(u);return v*v*(3-2*v);};

function launcher(side:number){
  const swivel=new THREE.Group(),pack=new THREE.Group(),p=pivot(side);
  swivel.position.set(p.x,p.y,p.z);swivel.add(pack);
  pack.name=side<0?'port-bank':'starboard-bank';
  pack.add(miniature('hurricane/rack',m=>{
    m.block(iron,0,0,-.26,2.54,1.92,3.55,.16,.09);
    m.block(olive,0,0,-.11,2.57,1.97,2.98,.18,.09);
    for(const z of [-1.61,.53,1.38]){
      m.block(ink,0,0,z,2.63,2.04,.28,.14);
      m.block(z>1?amber:light,0,0,z+.04,2.67,2.08,.105,.15);
    }
    for(const k of [-1,1]){
      m.drum(ink,k*1.31,0,0,.43,.17,'x');
      m.drum(steel,k*1.42,0,0,.26,.12,'x');
      m.block(steel,k*.98,1,-.53,.13,.09,1.39);
    }
    for(let j=-2;j<=2;j++)m.badge(amber,j*.37,1.001,-.48,.18,1.03);
    for(let i=0;i<12;i++){
      const {x,y}=cell(i);
      m.drum(steel,x,y,1.84,.304,.66,'z',10);
      m.drum(ink,x,y,2.19,.255,.09,'z',10);
      m.drum(ink,x,y,-2.1,.26,.25,'z');
    }
  }));
  const rounds=Array.from({length:12},(_,i)=>{
    const tip=miniature('hurricane/tip',m=>{
      m.loft('z',0,0,0,amber,[[0,circle(.18,8)],[.16,circle(.15,8)],[.32,circle(.04,8),red]]);
    },lit);
    const {x,y}=cell(i);tip.position.set(x,y,2.24);pack.add(tip);return tip;
  });
  const feed=miniature('hurricane/feed',m=>{
    for(let i=-2;i<=2;i++)m.block(i%2?white:hot,i*.39,1.07,-.37,.25,.07,1.68);
    for(const k of [-1,1])m.block(red,k*1.33,0,-.56,.085,.46,1.65);
  },lit);pack.add(feed);
  const flash=miniature('hurricane/jet',m=>{
    m.loft('z',0,0,0,white,[[0,circle(.29,7)],[.49,circle(.36,7)],[1.66,circle(.025,7),hot]]);
  },lit);
  pack.add(flash);
  const heat=miniature('hurricane/heat',m=>{
    for(const k of [-1,1]){
      m.block(red,k*1.32,.34,0,.075,1.12,3.5);
      for(let j=0;j<5;j++)m.block(amber,k*1.37,.36,j*.66-1.32,.065,.79,.26);
    }
    for(let j=0;j<4;j++){
      m.block(red,0,1.053,-1.46+j*.84,2.43,.09,.48);
      m.block(hot,0,1.11,-1.46+j*.84,2.12,.065,.27);
    }
  },lit);
  heat.name='hurricane-heat';heat.visible=false;pack.add(heat);
  const jam=miniature('hurricane/jam',m=>{
    for(const k of [-1,1])m.block(red,k*.49,1.07,-.5,.58,.12,.68);
  },lit);pack.add(jam);
  const shutter=miniature('hurricane/shutter',m=>{
    m.block(ink,0,.1,.08,2.78,.19,4.93,.14);
    for(let j=-2;j<=2;j++){
      m.block(steel,0,.21,j*.96,2.72,.13,.83,.085);
      m.block(iron,0,.29,j*.96,2.51,.068,.61,.048);
      for(const k of [-1,1])m.block(red,k*1.11,.34,j*.96,.16,.05,.53);
    }
    m.block(iron,0,-.86,2.62,2.76,2.28,.21,.19,.055);
    for(const k of [-1,1])m.block(red,0,-.86+k*.48,2.75,2.31,.23,.08);
  });
  shutter.name='armoured-shutter';shutter.visible=false;pack.add(shutter);
  return {side,swivel,pack,rounds,feed,flash,jam,heat,shutter};
}
export function buildHurricane(){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-hurricane';
  const hull=miniature('hurricane/hull',m=>{
    m.block(ink,0,.73,0,5.95,1.25,9.35,.63,.11);
    m.block(olive,0,1.34,.1,6.44,.78,9.32,.52,.18);
    m.block(iron,0,1.71,-.79,5.88,.49,4.2,.42,.12);
    for(const k of [-1,1]){
      const x=k*2.85;
      m.block(ink,x,.68,0,1.31,1.29,9.8,.32,.12);
      for(let j=-4;j<=4;j++){
        const start=m.vertices;
        m.drum(ink,k*3.45,.62,1.04*j,.48,.09,'x');
        m.drum(olive,k*3.5,.62,1.04*j,.36,.12,'x');
        m.drum(iron,k*3.57,.62,1.04*j,.16,.07,'x');
        m.wheel(start,1.04*j,.62,.48,2.85);
      }
      m.block(light,x,1.55,-.12,1.03,.17,8.2,.13);
      m.block(olive,x,1.69,2.81,1.14,.4,2.55,.17,.07);
      m.block(ink,x,1.73,-3.58,1.08,.46,1.43,.12);
      for(let i=0;i<5;i++)m.block(steel,x,1.99,-4.09+i*.24,.87,.07,.11);
      m.block(ink,k*1.29,1.92,3.58,1.97,1.07,1.95,.28,.09);
      m.block(0x1e707e,k*1.29,2.13,4.44,1.53,.54,.31,.08);
      m.block(light,k*1.29,2.53,3.64,2.01,.23,1.9,.21,.07);
      m.badge(olive,k*1.29,2.655,3.61,1.56,1.23);
      m.block(white,x,1.36,4.68,.78,.29,.19);
      m.drum(iron,k*1.97,2.06,-4.01,.28,1.27);
      m.drum(ink,k*1.97,2.67,-4.01,.21,.09);
      m.drum(steel,k*1.71,1.97,-.78,1.12,.44);
      for(let j=0;j<4;j++)m.block(j%2?amber:ink,k*(.51+j*.74),.85,4.74,.73,.4,.15);
    }
    for(let i=0;i<6;i++){
      const {x,z}=mortarCell(i);
      m.drum(steel,x,1.91,z,.31,.14);m.drum(ink,x,1.99,z,.24,.06);
    }
    for(let j=-3;j<=3;j++)m.block(iron,j*.42,1.79,-3.94,.27,.14,.98);
    m.drum(iron,0,2.5,2.11,.33,1.97);
    m.drum(amber,0,3.14,2.11,.36,.22);
  });
  body.add(hull);
  const pitch=2*Math.PI*2.85/32;
  const tracks=[-1,1].map(side=>{
    const links=miniature('hurricane/links/'+side,m=>{
      for(let j=-7;j<=7;j++){
        m.block(iron,0,1.33,pitch*j,1.3,.16,.35,.04);
        m.block(steel,side*.64,.64,pitch*j,.095,.88,.23);
      }
    });
    links.position.x=side*2.85;hull.add(links);
    const port=mortarCell(side<0?2:5);
    const tube=miniature('hurricane/silo',m=>{
      m.drum(iron,0,0,0,.56,.24);
      m.drum(red,0,.13,0,.49,.09);m.drum(ink,0,.19,0,.41,.06);
    });
    const cap=miniature('hurricane/hatch',m=>{
      m.drum(steel,0,0,.51,.55,.15);m.drum(iron,0,.1,.51,.42,.07);
      m.block(amber,0,.15,.51,.57,.05,.18);
    });
    tube.position.set(port.x,2,port.z);cap.position.set(0,.29,-.51);
    tube.add(cap);hull.add(tube);return {links,side,cap};
  });
  const radar=miniature('hurricane/radar',m=>{
    m.drum(steel,0,0,0,.37,.31);
    m.block(iron,0,.35,0,2.38,.87,.28,.12,.055);
    m.block(0x28c9df,0,.36,.154,2.19,.62,.07);
    for(let i=-3;i<=3;i++)m.block(edge,i*.31,.36,.21,.048,.71,.07);
    m.block(amber,0,.79,0,2.31,.085,.33);
    for(const k of [-1,1])m.drum(red,k*1.12,.88,0,.09,.17);
  });
  radar.position.set(0,3.36,2.11);body.add(radar);
  const sensor=miniature('hurricane/lock',m=>{
    m.block(0xff2026,0,.36,.246,2.14,.54,.06);
    m.block(white,0,.36,.29,.22,.49,.05);
  },lit);
  sensor.visible=false;radar.add(sensor);
  const legs=[-1,1].flatMap(side=>[-1,1].map(end=>{
    const foot=miniature('hurricane/jack',m=>{
      m.block(iron,0,.17,0,1.09,.29,1.04,.16,.06);
      m.drum(steel,0,.81,0,.19,1.08);
      m.drum(amber,0,1.36,0,.32,.6);
      m.drum(ink,0,1.58,0,.33,.12);
    });
    const arm=miniature('hurricane/arm',m=>m.block(iron,0,1.42,0,1.82,.34,.5,.09));
    body.add(foot,arm);return {side,end,foot,arm};
  }));
  const banks=[launcher(-1),launcher(1)];
  for(const q of banks)body.add(q.swivel);
  function supports(lift:number){
    for(const {side,end,foot,arm} of legs){
      foot.position.set(side*(2.9+lift*1.27),.73*(1-lift),end*3.4);
      arm.position.set(side*(2.19+lift*1.2),0,end*3.4);
    }
  }
  function enter(p:Portal,t:number,angle:number,reduced:boolean){
    const u=1-p.remaining/CONFIG.waves.warning;
    body.rotation.y=angle;body.visible=reduced||u>.06;
    hull.position.y=reduced?0:Math.sin(u*22)*.053;
    const travel=reduced?0:-3.1*(1-ease(u/.88));
    body.position.set(Math.sin(angle)*travel,0,Math.cos(angle)*travel);
    body.scale.setScalar(1);
    supports(0);
    radar.rotation.y=reduced?0:t*.074;
    for(const q of banks){q.pack.rotation.x=-.13;q.flash.visible=q.feed.visible=q.jam.visible=q.heat.visible=false;}
  }
  function update(e:Enemy,op:Operation,reduced:boolean){
    const t=op.tick,h=op.hurricane!,g=barrage(op),b=g?.battery;
    const rising=g?ease((t-g.start)/(g.fire-g.start-3)):0;
    const dropping=g?ease((t-g.end)/29):0;
    const lift=rising*(1-dropping);
    const transition=op.changingUntil?Math.sin(Math.PI*clamp01((op.changingUntil-t)/72)):0;
    body.visible=true;body.scale.setScalar(1);body.position.set(0,0,0);
    const hunting=g&&b&&hunt(b);
    const final=b?.pattern==='lastHunt';
    const folding=g&&final?1-ease((t-g.start)/29):0;
    const brace=hunting?(final?1:ease((t-g.start)/31))*(1-ease((t-g.fire)/24)):lift;
    const shield=hunting?ease((t-g.start)/24)*(1-ease((t-g.end)/18)):0;
    supports(brace);
    hull.position.y=-.13*brace-(reduced?0:e.recoil*.045);
    hull.rotation.z=reduced?0:-h.turn*1.25;
    hull.rotation.x=reduced?0:h.speed*.017;
    for(const {links,side,cap} of tracks){
      const travel=h.travel-side*2.85*e.bodyAngle;
      links.position.z=reduced?0:travel-Math.round(travel/pitch)*pitch;
      const open=hunting?ease((t-g.fire+44)/30)*(1-ease((t-Math.min(g.end,g.fire+lastLaunch(b)+16))/22)):
        g&&b&&closeDefence(b)?ease((t-g.fire+16)/13)*(1-ease((t-g.fire-6)/14)):0;
      cap.rotation.x=-1.93*open;
    }
    const down=h.parts[1].hp?0:ease((t+H.radarRepair-h.parts[1].until)/19)*ease((h.parts[1].until-t)/20);
    radar.rotation.y=reduced?0:h.radar;
    radar.rotation.x=-.23-.94*down;
    radar.position.y=3.36-.71*down;
    sensor.visible=!!hunting&&t<g.end&&!!h.parts[1].hp;
    for(const q of banks){
      const part=h.parts[1+q.side],broken=!part.hp;
      const firing=b&&!hunt(b)&&(b.pattern!=='cluster'||q.side===b.first);
      const delayed=b&&(b.pattern==='track'||b.pattern==='front')&&q.side!==b.first;
      const pitch=g&&b&&firing?lift*(delayed?ease((t-g.fire+3)/ignition(b,6)):1):final?folding:transition*.67;
      q.shutter.visible=shield>0;
      q.shutter.scale.set(1,1,shield);
      q.shutter.position.set(0,.99,-2.36*(1-shield));
      q.swivel.rotation.y=b?rackYaw(b,q.side)*pitch:q.side*transition*.45;
      q.pack.rotation.x=-.13-(rackPitch-.13)*pitch;
      const sag=broken?ease((t+H.rackRepair-part.until)/15)*ease((part.until-t)/15):0;
      q.pack.rotation.z=q.side*.24*sag;
      q.pack.position.y=-.42*sag-.16*brace*shield;
      q.heat.visible=overheated(op);
      q.feed.visible=!!g&&t>=g.end&&!q.heat.visible;
      q.flash.visible=false;q.jam.visible=broken;
      for(const [n,round] of q.rounds.entries()){
        const i=b?roundIndex(b,q.side,n):0;
        const used=g&&i<g.battery.count;
        const age=used?t-g.fire-ignition(g.battery,i):-1;
        const vent=used&&misfire(g.battery,i,broken);
        if(age===0&&(!broken||vent))q.pack.rotation.z=0;
        round.visible=!broken&&(age<0&&!final||!!g&&t>=g.end+Math.floor((g.recover-g.end)*(n+1)/14));
        if((!broken||vent)&&!reduced&&age>=0&&age<4){
          q.flash.position.copy(round.position);q.flash.scale.setScalar(1-age*.18);q.flash.visible=true;
        }
      }
    }
  }
  const fragments=Array.from({length:7},(_,i)=>{
    const shard=miniature('hurricane/cookoff',m=>{
      m.drum(steel,0,0,0,.16,1.46);m.drum(red,0,.69,0,.17,.19);
      m.loft('y',0,0,0,hot,[[-.73,circle(.15,7)],[-1.93,circle(.025,7)]]);
    },lit);shard.visible=false;body.add(shard);return shard;
  });
  const blastCore=miniature('hurricane/rupture',m=>{
    m.drum(white,0,0,0,1.22,2);
    for(let i=0;i<10;i++){
      const r=i*2.4;
      m.loft('y',Math.cos(r)*1.05,0,Math.sin(r)*1.05,i%2?hot:amber,[
        [-.65,circle(.34,7)],[.29,circle(.91,7),red],[.83,circle(.74,7),hot],
        [1.12+i%3*.41,circle(.52,7),amber],[1.34+i%3*.54,circle(.18,7),white]]);
    }
  },lit);
  blastCore.visible=false;body.add(blastCore);
  const shock=new THREE.Mesh(new THREE.RingGeometry(.93,1,44),
    new THREE.MeshBasicMaterial({color:white,transparent:true,depthWrite:false,toneMapped:false}));
  shock.rotation.x=-Math.PI/2;shock.visible=false;body.add(shock);
  function retire(_e:Point,age:number,reduced:boolean){
    const blast=ease((age-H.rupture)/1.37);
    body.visible=true;body.position.set(0,0,0);body.scale.setScalar(1);
    supports(1-ease(age/.85));
    hull.rotation.z=reduced?0:.14*ease(age/.7);hull.position.y=-.37*ease(age/.74)-1.9*blast;
    radar.rotation.x=-.3-1.19*ease(age/.73);radar.position.y=3.36-2.8*ease(age/2.63);
    for(const q of banks){
      const u=clamp01((age-(q.side<0?1.02:1.93))/1.55);
      q.flash.visible=q.feed.visible=q.jam.visible=q.heat.visible=false;
      q.swivel.position.x=q.side*(1.71+(reduced?0:u*3));
      q.swivel.position.y=2.36+(reduced?0:Math.sin(u*Math.PI)*2.98)-2.73*u;
      q.swivel.rotation.z=q.side*(reduced?0:u*2.73);
      q.swivel.visible=u<1;
    }
    for(const [i,shard] of fragments.entries()){
      const u=(age-.51-i*.213)/1.06;
      shard.visible=!reduced&&u>0&&u<1;
      if(!shard.visible)continue;
      const a=i*2.4;
      shard.position.set(Math.sin(a)*(1.46+u*u*7),3+u*13,Math.cos(a)*u*u*7);
      shard.rotation.z=-Math.sin(a)*u;shard.rotation.x=Math.cos(a)*u;
    }
    const shockAge=clamp01((age-H.rupture)/.89);
    shock.visible=!reduced&&shockAge>0&&shockAge<1;
    shock.position.y=.31;shock.material.opacity=.79*(1-shockAge);
    shock.scale.setScalar((1+shockAge*10)/Math.max(.1,1-blast));
    blastCore.visible=shockAge>0&&shockAge<1;
    blastCore.position.y=1.34+shockAge*1.72;
    blastCore.scale.setScalar((reduced ? 0.82 : 2.57)*Math.sin(Math.sqrt(shockAge)*Math.PI));
    body.scale.setScalar(1-blast);
  }
  return {body,turret,gun,powerGuns,vents:undefined,enter,update,retire};
}

// Corrugated panels and lifting rails distinguish steel cargo from the small wooden crates.
export function portContainer(o:{id:number;w:number;d:number}){
  const tint=[0x397189,0xb54d2f,0xc58527][o.id%3];
  const box=miniature('hurricane/freight/'+tint,m=>{
    m.block(iron,0,.96,0,5.9,1.87,1.94,.08,.055);
    m.block(tint,0,1,0,5.72,1.85,1.98,.05);
    for(let i=-7;i<=7;i++)m.block(tint,i*.355,1,0,.19,1.98,2.07,.025);
    for(const k of [-1,1]){
      m.block(steel,0,1.97,.97*k,5.97,.13,.14);
      m.block(iron,k*2.86,1,0,.19,2.08,2.07,.035);
      // Matching locks and straps on the standing and airborne container.
      m.block(steel,k*2.34,1,0,.15,2.04,2.1);
      m.block(amber,k*2.34,1.55,0,.18,.33,2.12);
      for(const s of [-1,1]){
        m.block(amber,k*2.87,2.06,s*.85,.22,.11,.36);
        m.block(tint,k*2.97,1,s*.47,.06,1.72,.87);
        m.block(steel,k*3.01,1,s*.44,.05,1.77,.09);
        m.block(amber,k*3.05,.91,s*.37,.08,.14,.38);
      }
    }
  });
  box.scale.set(Math.max(o.w,o.d)/6,1,Math.min(o.w,o.d)/2);
  box.rotation.y=o.w>o.d?0:Math.PI/2;
  return box;
}
