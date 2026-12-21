import * as THREE from 'three';
import type { Role } from './roles';
import { KITS } from './career';
import { ENEMY_META, type EnemyKind } from './config';
import { Miniature, circle, corners, miniature, miniatureGeometry, miniatureMesh, type XY } from './miniature';
import { pitch } from './tank-animation';
import { HULL } from './tank-shape';
import { BASTION } from './foundry-shape';
import { dockTank } from './factory-shape';
import { ARTILLERY_GUN, GUN, MORTAR_GUN, SNIPER } from './weapons';

const ink=0x152536, rubber=0x1d2c3d,steel=0x44576b,edge=0x8194a2;
const white=0xfff8de,gold=0xffad21,ice=0x64ffef,red=0xff5739;
const sides=[-1,1];
const runningLights=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const shell=corners(HULL.width,HULL.length,.23);
const wheelRing=corners(HULL.trackLength,.68,.22);
export const ventWarm=new THREE.MeshBasicMaterial({color:0xffc15c,toneMapped:false});
export const ventHot=new THREE.MeshBasicMaterial({color:0xff492b,toneMapped:false});

function wheels(m:Miniature,paint:number,showroom:boolean,batched:boolean){
  for(const s of sides){
    const x=HULL.trackX*s,w=HULL.trackWidth/2;
    if(showroom){
      // Recessed backing plate behind the hubs, visible from directly astern.
      m.block(rubber,x+s*(w+.009),.36,0,.04,.45,1.81);
    }
    const band=(offset:number)=>wheelRing.map(([z,y]):[number,number,number]=>[x+offset,.36+y,z]);
    const a=band(-w),b=band(w);
    m.face(rubber,...a);
    let u=0;
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length,start=m.vertices;
      const next=u+Math.hypot(a[i][1]-a[j][1],a[i][2]-a[j][2])/pitch;
      m.face(rubber,b[i],b[j],a[j],a[i]);
      m.tagTread(start,-1,u,next);
      u=next;
    }
    m.face(rubber,...b.reverse());
    for(const z of [-.65,0,.65]){
      const at=x+s*(w+.006),start=m.vertices;
      if(showroom){
        // Only the outer face is exposed. A single tyre wall and layered discs
        // keep the stepped hub without four overlapping capped cylinders.
        const disc=(color:number,r:number,offset:number,n:number)=>{
          const rim=circle(r,n).map(([a,b]):[number,number,number]=>[at+s*offset,.36+b,z+a]);
          m.face(color,...s>0?rim.reverse():rim);
        };
        const outer=circle(.304,8);
        if(s<0)outer.reverse();
        const rimPaint=z===0?paint:edge;
        m.loft('x',at,.36,z,batched?rimPaint:steel,[[-s*.006,outer],[s*.035,outer]],false);
        if(batched){
          // The battle shader paints both the centre cap and eccentric bolt.
          m.tagTread(start,z===0?3:2,z);
          continue;
        }
        disc(z===0?paint:edge,.214,.041,8);
        disc(ink,.112,.046,6);
        disc(z===0?gold:white,.062,.052,6);
      }else{
        // Match the outer plane of the raised bolt on non-batched models.
        const face=at+(batched?s*.008:0);
        const rim=circle(batched ? 0.304 : 0.266,8).map(([a,b]):[number,number,number]=>[face,.36+b,z+a]);
        m.face(z===0?paint:edge,...s>0?rim.reverse():rim);
        if(batched){
          // Same rolling face as LOD 0, without the tyre sidewall.
          m.tagTread(start,z===0?3:2,z);
          continue;
        }
      }
      // A small eccentric bolt makes the rotation legible even on a circular hub.
      const bolt=at+s*(showroom ? 0.045 : 0.008);
      const marks=circle(.043,5).map(([a,b]):[number,number,number]=>[bolt,.52+b,z+a]);
      m.face(white,...s>0?marks.reverse():marks);
      m.tagTread(start,1,z);
    }
  }
}

// Small coloured inserts sit on an existing surface. Only their exposed
// face contributes to the silhouette, so avoid a second capped solid.
function insert(m:Miniature,color:number,x:number,y:number,z:number,ring:XY[],rear=false){
  const points=ring.map(([u,v]):[number,number,number]=>[x+u,y+v,z]);
  m.face(color,...(rear?points.reverse():points));
}

function chassis(m:Miniature,paint:number,kind:EnemyKind,hero:boolean,kit:number,showroom:boolean){
  const trim=kit?KITS[kit].color:gold;
  m.block(paint,0,.734,0,1.97,.29,1.86,.22,.076);
  m.block(ink,0,.935,-.04,1.12,.13,1.02,showroom ? 0.27 : 0);
  m.block(steel,0,.403,.87,1.14,.2,.26,showroom ? 0.09 : 0);
  if(showroom)for(const side of sides){
    const rim=circle(.102,6).reverse();
    m.loft('z',side*.52,.68,0,steel,[[-.92,rim],[-1.05,rim]],false);
    insert(m,ink,side*.52,.68,-1.053,circle(.075,6),true);
  }
  if(hero){
    for(const s of sides){
      const x=s*.743;
      m.block(ink,s*.532,.696,.945,.355,.234,.123,showroom ? 0.048 : 0);
      insert(m,0xc0fff6,s*.532,.717,1.042,corners(.247,.129,showroom ? 0.024 : 0));
      m.badge(trim,x,.89,.22,.16,1.04);
      if(showroom){
        m.block(steel,s*.814,.86,-.51,.27,.112,.55,.055);
        for(const z of [-.68,-.5,-.32])m.badge(ink,s*.814,.93,z,.21,.096);
        m.block(red,s*.72,.65,-.936,.222,.12,.068);
        m.block(gold,s*.44,.4,1.01,.14,.12,.046);
      }
      if(kit>=2)m.block(trim,x,.97,-.58,.27,.26,.47,.07,.045);
    }
    m.block(ink,0,.69,.938,.57,.205,.092,showroom ? 0.03 : 0);
    m.block(trim,0,.694,.991,.32,.082,.022);
    return;
  }
  // Opponents share a dark face band. Profiles and large roof symbols identify their roles.
  m.block(ink,0,.69,.937,1.11,.225,.1);
  for(const s of sides)insert(m,0xff9358,s*.329,.704,1.01,corners(.272,.091,0));
  if(dockTank(kind)){
    for(const s of sides){
      m.block(ink,s*.782,.908,0,.34,.12,1.82);
      for(let j=-2;j<=2;j++)m.block(j%2?paint:gold,s*.782,.978,j*.31,.29,.041,.156);
    }
  }
  if(kind==='flanker'){
    m.block(ink,0,.956,-.84,1.96,.21,.42,.09);
    m.block(gold,0,1.066,-.85,1.7,.04,.2);
  }
  if(kind==='saw'||kind==='drill'){
    const end=HULL.ramZ+HULL.ramLength/2;
    m.block(steel,0,.59,.98,HULL.ramWidth,.55,.44,.12);
    if(kind==='saw'){
      for(const x of [-.58,0,.58])m.loft('z',x,.58,0,gold,[
        [1.06,corners(.53,.58,0)],[1.33,corners(.52,.54,0)],[end,corners(.09,.24,0),white]]);
    }else{
      // Three broad stepped bands keep the tip legible at thumbnail size.
      m.loft('z',0,.66,0,gold,[[.83,circle(.66,8)],[1.18,circle(.58,8)],
        [1.27,circle(.44,8),ink],[1.55,circle(.39,8)],[1.63,circle(.29,8),ink],[end,circle(.055,8),white]]);
      for(const s of sides)m.block(paint,s*.72,.78,1.19,.34,.62,.75,.1,.092);
    }
  }
  if(kind==='factory'){
    m.block(paint,0,1.24,HULL.factoryZ,HULL.factoryWidth,.9,HULL.factoryLength,.13,.09);
    m.block(ink,0,1.656,-.56,1.55,.18,.99,.14);
    for(const x of [-.484,.484]){
      m.loft('y',x,0,-.7,steel,[[1.65,circle(.245,8)],[2.06,circle(.21,8)],
        [2.28,circle(.225,8),white],[2.5,circle(.286,8),red],[2.53,circle(.177,8),ink]]);
      m.block(gold,x,1.42,.155,.39,.189,.072);
    }
  }
  if(ENEMY_META[kind].tier==='boss'){
    for(const s of sides)m.block(ink,s*.805,1.015,-.06,.412,.322,1.65,.095,.052);
  }
}

// A die-cut racing number on the two cheeks, large enough to read in the hangar.
function number67(m:Miniature,side:number,color:number){
  const digits=['1011111','1110000'];
  const bars=[[0,.113,.132,.043],[.056,.058,.044,.114],[.056,-.058,.044,.114],
    [0,-.113,.132,.043],[-.056,-.058,.044,.114],[-.056,.058,.044,.114],[0,0,.13,.043]];
  for(let n=0;n<2;n++)for(const [i,[z,y,w,h]] of bars.entries()){
    if(digits[n][i]!=='1')continue;
    const points=corners(w,h,0).map(([u,v]):[number,number,number]=>[
      side*.694,.177+y+v,-.07-side*(z+u+(n-.5)*.198+(v+y)*.16+(n===1&&i>0?(v+y-.113)*.34:0))]);
    m.face(color,...points);
  }
}

function chevron(m:Miniature,y:number,z:number,c:number,size:number){
  for(const s of sides){
    const wing:XY[]=[[0,.29],[.43,-.055],[.43,-.29],[0,.015]];
    const points=wing.map(([u,v]):[number,number,number]=>[s*u*size,y,z+v*size]);
    m.face(c,...s===1?points:points.reverse());
  }
}
function playerTop(m:Miniature,paint:number,kit:number,detail:TankDetail,role?:Role){
  const showroom=detail===0;
  const trim=kit?KITS[kit].color:gold;
  m.loft('y',0,0,-.07,paint,[
    [-.067,corners(1.16,1.045,.22)],[.035,corners(1.38,1.245,.24)],
    [.31,corners(1.38,1.245,.24)],[.49,corners(1.09,.995,.19)]]);
  m.block(ink,0,.135,.55,.768,.36,.212,.09,showroom ? 0.055 : 0);
  m.badge(trim,-.361,.497,-.064,.141,.852);
  m.drum(ink,.043,.514,-.094,.377,.074,'y',showroom?12:8);
  if(role==='engineer'){
    m.block(0x20ae8b,.043,.564,-.094,.63,.064,.63,.12);
    m.block(white,.043,.602,-.094,.475,.024,.15);
    m.block(white,.043,.602,-.094,.15,.024,.475);
    for(const s of sides){
      m.drum(steel,s*.25,.41,-.69,.16,.53,'y',8);
      m.drum(ice,s*.25,.672,-.69,.135,.08,'y',8);
    }
  }else{
    chevron(m,.555,-.051,white,.68);
    if(role==='guardian')for(const s of sides){
      m.block(steel,s*.72,.28,.09,.26,.56,.95,.1,.05);
      m.block(paint,s*.72,.55,.09,.26,.1,.9,.09);
      m.block(ice,s*.72,.61,.09,.131,.034,.58,.04);
    }
    if(role==='scout'){
      m.drum(steel,-.38,.67,-.39,.075,.52,'y',8);
      m.block(ink,-.38,.94,-.39,.77,.23,.22,.07);
      m.block(0xc194ff,-.38,.94,-.274,.62,.107,.04);
      m.block(0xc194ff,-.38,1.056,-.39,.61,.02,.1);
    }
    if(role==='artillery')for(const s of sides){
      m.drum(ink,s*.53,.54,-.48,.21,.53);
      m.drum(0xff6376,s*.53,.86,-.48,.19,.12);
      m.drum(white,s*.53,.95,-.48,.084,.08);
    }
    if(role==='assault')for(const s of sides){
      m.block(ink,s*.535,.422,.04,.235,.21,.76,.065);
      m.block(gold,s*.535,.535,.04,.176,.048,.61,.044);
    }
  }
  if(detail<2)for(const s of sides)number67(m,s,paint===0xe0eeee||paint===0xf2c343?ink:white);
  if(showroom){
    for(const s of sides){
      m.block(trim,s*.692,.172,-.396,.026,.26,.091);
      m.block(ice,s*.51,.21,.553,.156,.085,.044);
    }
    m.badge(white,-.467,.497,-.07,.043,.743);
  }

  if(kit===3)for(const s of sides)m.block(trim,s*.655,.36,.024,.185,.32,.6,.07,showroom ? 0.065 : 0);
}

function antenna(m:Miniature,kit:number,showroom:boolean,base:number){
  const trim=kit?KITS[kit].color:gold;
  m.block(ink,.473,.771-base,-.406,.051,.837,.051);
  m.block(trim,.473,1.17-base,-.406,.151,.148,.151,showroom ? 0.052 : 0);
  if(kit){
    m.block(trim,.8,1.015-base,-.406,.629,.34,.069);
    m.block(white,.635,1.015-base,-.406,.103,.344,.084);
  }
}

function opponentTop(m:Miniature,kind:EnemyKind,paint:number){
  switch(kind){
    case 'dockWelder':
      m.block(paint,0,.21,.06,1.07,.46,.95,.12);
      for(const s of sides){
        m.drum(steel,s*.52,.36,-.5,.217,.91,'y',6);
        m.drum(ice,s*.52,.82,-.5,.17,.08,'y',6);
      }
      m.block(ink,0,.472,.07,.86,.09,.68);
      m.block(ice,0,.53,.07,.58,.06,.15);
      m.block(ice,0,.535,.07,.15,.065,.58);
      break;
    case 'dockBomb':
      m.drum(ink,0,.38,0,.76,.94,'x',10);
      for(const s of sides){
        m.drum(paint,s*.49,.38,0,.67,.16,'x',8);
        m.drum(gold,s*.59,.38,0,.37,.1,'x',8);
      }
      m.block(red,0,1.11,0,.83,.13,.61,.07);
      m.block(white,0,1.2,.033,.16,.06,.32);
      m.block(white,0,1.2,-.21,.16,.06,.105);
      break;
    case 'dockRam':
      m.block(ink,0,.16,0,1.25,.42,1.44,.17);
      m.block(paint,0,.423,0,1.12,.22,1.28,.19);
      chevron(m,.56,-.34,ink,1);chevron(m,.56,.02,ink,1);
      break;
    case 'dockRiveter':
      m.block(ink,0,.17,-.1,1.28,.5,1.21,.16);
      for(const s of sides){
        m.block(paint,s*.34,.39,-.12,.58,.24,1.23,.08);
        for(let i=0;i<3;i++)m.block(white,s*.34,.527,-.51+.26*i,.35,.04,.116);
        m.drum(gold,s*.69,.25,-.31,.29,.24,'x',6);
      }
      break;
    case 'light':
      m.drum(paint,0,.147,-.046,.675,.47);
      m.drum(ink,0,.411,-.046,.381,.097);
      m.drum(red,0,.49,-.046,.218,.14);
      break;
    case 'shooter':
    case 'squall':
      for(const s of sides){
        m.block(paint,s*.365,.187,0,.66,.57,1.31,.115,.092);
        m.block(kind==='squall'?gold:white,s*.365,.48,-.179,.191,.035,.78);
        if(kind==='squall'){
          m.block(ink,s*.78,.467,-.19,.25,.684,1.19,.071);
          m.block(paint,s*.78,.842,-.205,.34,.235,1.18,.075,.062);
        }
      }
      break;
    case 'flanker':
      m.loft('y',0,0,-.05,paint,[
        [-.06,[[-.745,-.68],[.745,-.68],[.36,.584],[-.36,.584]]],
        [.346,[[-.625,-.63],[.625,-.63],[.274,.49],[-.274,.49]]]]);
      chevron(m,.352,-.29,ink,1.1);chevron(m,.353,.054,white,.84);
      break;
    case 'sniper':
      m.block(paint,0,.166,-.163,.924,.5,1.408,.24,.1);
      m.drum(ink,0,.53,-.201,.223,.88,'z');
      m.drum(ice,0,.53,.247,.165,.04,'z');
      m.drum(white,0,.53,-.39,.229,.16,'z');
      break;
    case 'mortar':
      m.drum(ink,0,.059,-.02,.746,.276);
      for(const s of sides)m.block(paint,s*.534,.28,-.038,.386,.74,.92,.116,.085);
      break;
    case 'medic':
      m.block(paint,0,.182,-.056,1.36,.571,1.287,.165,.115);
      m.block(white,0,.494,-.056,.961,.086,.291);
      m.block(white,0,.501,-.056,.291,.082,.951);
      break;
    case 'saw':
      m.drum(steel,0,.142,-.114,.696,.417);
      m.drum(paint,0,.397,-.114,.52,.176);
      m.drum(ink,0,.544,-.114,.235,.16);
      break;
    case 'barrier':
      m.block(paint,0,.193,0,1.39,.563,1.151,.17,.072);
      m.block(ink,0,.494,0,.84,.095,.604,.131);
      m.block(ice,0,.551,0,.536,.04,.203);
      m.block(ink,0,.334,HULL.shieldZ,HULL.shieldWidth,1.19,HULL.shieldLength,.063);
      m.block(0x3cded8,0,.353,HULL.shieldZ+.077,2.284,.94,.129,.054);
      m.block(ice,0,.94,HULL.shieldZ,2.312,.076,.212);
      for(const x of [-.928,0,.928])m.block(steel,x,.323,HULL.shieldZ+.151,.11,1.053,.11);
      break;
    case 'drill':
      m.block(paint,0,.26,-.178,1.283,.683,1.234,.23,.157);
      m.block(ink,0,.602,-.185,.748,.17,.893,.12);
      for(const z of [-.354,0])chevron(m,.69,z,gold,.685);
      break;
    case 'hail':
      m.block(ink,0,.213,-.054,1.213,.53,.98,.15);
      for(const s of sides){
        const x=s*.502;
        m.block(paint,x,.686,-.026,.79,.867,1.617,.162,.09);
        m.block(ink,x,.667,.752,.71,.567,.115,.047);
        for(const u of [-.169,.169])m.drum(gold,x+u,.678,.825,.121,.052,'z',6);
        m.block(white,x,1.122,.205,.604,.037,.184);
      }
      break;
    case 'citadel':
      m.drum(ink,0,.24,0,.79,.53,'y',8);
      m.drum(paint,0,.59,0,.67,.26,'y',8);
      m.drum(gold,0,.75,0,.46,.09,'y',8);
      m.drum(0xff4382,0,.82,0,.32,.12,'y',8);
      for(const s of sides){
        m.block(paint,s*.65,.58,-.34,.27,1.08,.35,.06);
        m.block(gold,s*.65,1.14,-.34,.19,.09,.26);
        m.block(0xff4382,s*.54,.34,.58,.25,.17,.12);
      }
      break;
    case 'bastion':
      m.block(steel,0,.47,0,1.47,.74,1.32,.18);
      m.block(paint,0,.62,BASTION.z,BASTION.width,1.52,BASTION.depth,.16,.07);
      for(let i=-4;i<=4;i++)m.block(i%2?gold:ink,i*.31,1.41,BASTION.z,.27,.08,.37);
      for(const k of sides)m.block(ice,k*(BASTION.width/2-.13),.72,BASTION.z,.14,1.47,.44);
      break;
    case 'burner':
      for(const k of sides){
        m.drum(red,k*.46,.42,-.27,.36,1.28,'z');
        m.drum(gold,k*.46,.42,.47,.18,.23,'z');
        m.block(ink,k*.46,.78,-.17,.49,.13,.26);
      }
      break;
    case 'recycler':
      m.block(paint,0,.3,0,1.67,.69,1.43,.16);
      for(const k of sides)m.block(gold,k*.76,.45,.75,.24,.96,1.5,.08);
      for(let j=-2;j<=2;j++)m.drum(steel,j*.26,.49,.92,.44,.18,'x',6);
      break;
    case 'juggernaut':
      m.block(ink,0,.39,0,1.67,.82,1.52,.26,.1);
      m.block(paint,0,.82,0,1.44,.45,1.44,.2,.11);
      for(const k of sides){
        m.drum(steel,k*.54,.55,.98,.19,1.47,'z');
        m.drum(ink,k*.54,.55,1.61,.25,.41,'z');
        m.block(gold,k*.54,1,-.1,.18,.21,1.1);
      }
      break;
    case 'factory':
      m.block(steel,0,.132,.304,.939,.399,.725,.099);
      m.block(ice,0,.228,.662,.667,.119,.047);
      break;
  }
}

function nose(m:Miniature,kind:EnemyKind,hero:boolean,showroom:boolean,side?:number){
  if(!hero&&dockTank(kind)){
    if(kind==='dockBomb'){
      m.drum(gold,0,.18,.86,.19,.57,'z',6);
      m.block(red,0,.18,1.2,.27,.29,.18);
    }else if(kind==='dockRam'){
      for(const s of sides)m.drum(steel,s*.51,-.08,.72,.14,1.06,'z',6);
      m.block(ink,0,-.18,1.17,2.15,1.12,.34,.06);
      m.block(gold,0,.27,1.19,2.17,.21,.39);
      for(let i=-3;i<=3;i++)m.block(i%2?gold:steel,i*.295,-.22,1.38,.234,.69,.19);
    }else for(const s of sides){
      const torch=kind==='dockWelder',x=s*(torch ? 0.23 : 0.34);
      m.drum(steel,x,.15,.95,.15,1.35,'z',6);
      m.drum(torch?ice:gold,x,.15,1.59,.21,.26,'z',6);
      m.drum(ink,x,.15,1.73,.1,.04,'z',6);
    }
    return;
  }
  if(!hero&&kind==='sniper'){
    const end=SNIPER.tip;
    m.block(ink,0,GUN.y,.68,.57,.45,.96,.08,.07);
    m.drum(0xff72ce,0,GUN.y,1.88,.085,2.52,'z',8);
    for(const d of sides){
      m.block(steel,d*.17,GUN.y,2.03,.15,.25,2.1,.035);
      m.block(0x9f60cd,d*.17,GUN.y+.12,2.22,.13,.06,1.27);
      for(let i=0;i<3;i++)m.block(0xfaa7ff,d*.17,GUN.y+.16,1.31+i*.25,.15,.04,.12);
      m.block(ink,d*.203,GUN.y,end-.23,.22,.38,.46,.05,.04);
      m.block(0xf188ff,d*.203,GUN.y+.192,end-.17,.13,.024,.18);
    }
    return;
  }
  const pair=!hero&&(kind==='shooter'||kind==='squall');
  const tip=GUN.normalTip,n=showroom?8:6;
  for(const x of side!==undefined?[side*.318]:pair?[-.318,.318]:[0]){
    const size=kind==='mortar'?1.33:1;
    const ring=(r:number)=>circle(r*size,n);
    if(!showroom){
      m.loft('z',x,GUN.y,0,ink,[[.28,ring(.166)],[tip-.343,ring(.166),steel],
        [tip-.286,ring(.245)],[tip,ring(.245),hero?gold:ink],[tip,ring(.145),hero?gold:edge]],false);
      continue;
    }
    m.loft('z',x,GUN.y,0,ink,[
      [.26,ring(.21)],[.738,ring(.208),steel],[.849,ring(.148),ink],
      [tip-.352,ring(.148),steel],[tip-.284,ring(.242),ink],
      [tip-.067,ring(.242),hero?gold:ink],[tip,ring(.185),hero?gold:edge],
      [tip-.003,ring(.124),ink],
    ],false);
    insert(m,ice,x,GUN.y,tip,circle(.063,6));
  }
}
function power(m:Miniature){
  for(const s of sides){
    const x=s*GUN.spread;
    m.block(0x266b91,x,GUN.y,.833,.504,.494,1.505,.1,.078);
    m.block(ice,x,GUN.y,GUN.powerTip-.135,.568,.551,.27,.112,.059);
    m.block(ink,x,GUN.y,GUN.powerTip-.012,.299,.294,.026);
  }
}
function vents(m:Miniature){
  for(const side of sides)for(const z of [-.46,0,.46]){
    m.block(white,side*.874,.165,z,.203,.33,.239);
  }
}

export type TankDetail=0|1|2;

// At long range the coloured rims and the face band are more readable than bevels.
function distantTracks(m:Miniature,paint:number){
  m.tagTread(m.vertices,0,0);
  for(const side of sides){
    const x=side*HULL.trackX;
    m.block(rubber,x,.36,0,HULL.trackWidth,.68,HULL.trackLength);
    const at=x+side*(HULL.trackWidth/2+.006);
    for(const z of [-.65,0,.65]){
      const rim=circle(.245,6).map(([a,b]):[number,number,number]=>[at,.36+b,z+a]);
      m.face(z===0?paint:edge,...side>0?rim.reverse():rim);
    }
  }
}

function distantDeck(m:Miniature,color:number,hero:boolean,kit:number){
  m.block(color,0,.734,0,1.97,.29,1.86);
  const front=(x:number,w:number,y:number,z:number,tint:number)=>{
    m.face(tint,[x-w,y-.074,z],[x+w,y-.074,z],[x+w,y+.074,z],[x-w,y+.074,z]);
  };
  front(0,hero ? 0.285 : 0.555,.69,.99,ink);
  for(const side of sides){
    m.badge(hero?(kit?KITS[kit].color:gold):red,side*.743,.89,.22,.16,1.04);
    front(side*(hero ? 0.532 : 0.329),.124,.717,1.04,hero?ice:red);
  }
}

// Keep class signals (twin guns, repair cross, cylinders, ram, bomb) at thumbnail size.
function distantTop(m:Miniature,kind:EnemyKind,paint:number){
  if(kind==='flanker'){opponentTop(m,kind,paint);return;}
  if(kind==='dockBomb'){
    m.drum(paint,0,.38,0,.76,1.14,'x',8);
    m.block(red,0,1.11,0,.83,.13,.61);
    m.badge(white,0,1.19,0,.16,.41);
    return;
  }
  if(kind==='shooter'){
    for(const side of sides){
      m.block(paint,side*.365,.187,0,.66,.57,1.31);
      m.badge(white,side*.365,.48,-.179,.191,.78);
    }
    return;
  }
  const heavy=kind==='juggernaut'||kind==='bastion';
  if(kind==='light'||kind==='mortar')m.drum(paint,0,.16,0,.69,.48,'y',7);
  else m.block(paint,0,heavy ? 0.4 : 0.2,-.05,heavy?1.67:1.3,heavy ? 0.98 : 0.53,kind==='sniper'?1.41:1.2);
  switch(kind){
    case 'medic':case 'dockWelder':
      m.badge(white,0,.48,0,.97,.27);m.badge(white,0,.481,0,.27,.97);
      if(kind==='dockWelder')for(const s of sides)m.block(ice,s*.52,.36,-.5,.31,.92,.31);
      break;
    case 'bastion':
      m.block(paint,0,.62,BASTION.z,BASTION.width,1.52,BASTION.depth);
      for(let j=-2;j<=2;j++)m.badge(gold,j*.62,1.4,BASTION.z,.31,.38);
      break;
    case 'juggernaut':
      for(const side of sides)m.block(steel,side*.54,.55,.98,.37,.37,1.47);
      break;
    case 'sniper':m.block(ice,0,.53,0,.36,.42,.85);break;
    case 'light':m.drum(red,0,.45,0,.24,.22,'y',6);break;
    case 'recycler':m.block(steel,0,.49,.92,1.3,.88,.88);break;
    case 'dockRam':chevron(m,.56,-.34,ink,1);chevron(m,.56,.02,ink,1);break;
    default:
      for(const side of sides)m.block(kind==='burner'?red:paint,side*.49,.4,-.13,.34,.55,1.25);
  }
}

function distantGun(m:Miniature,kind:EnemyKind,hero:boolean){
  if(!hero&&dockTank(kind)){
    if(kind==='dockBomb')m.block(gold,0,.18,.92,.34,.34,.74);
    else if(kind==='dockRam'){
      m.block(ink,0,-.18,1.2375,2.15,1.12,.475);
      m.block(gold,0,.27,1.19,2.17,.21,.39);
    }else for(const side of sides)m.block(kind==='dockWelder'?ice:steel,side*.3,.15,1,.26,.26,1.5);
    return;
  }
  const sniper=!hero&&kind==='sniper',tip=sniper?SNIPER.tip:GUN.normalTip;
  const width=kind==='mortar' ? 0.43 : 0.32;
  for(const x of !hero&&(kind==='shooter'||kind==='squall')?[-.318,.318]:[0]){
    m.block(steel,x,GUN.y,tip/2,width,width,tip);
    m.block(hero?gold:sniper?0xff72ce:ink,x,GUN.y,tip-.13,width*1.3,width*1.3,.26);
  }
}

export function buildTankModel(kind:EnemyKind,hero:boolean,paint:THREE.MeshStandardMaterial,kit:number,showroom:boolean,role?:Role,splitTracks=false){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  const color=paint.color.getHex();
  let detail:TankDetail=showroom?0:1;
  const base=hero?'crew/'+color+'/'+kit:kind+'/'+color;
  // Magenta marks the paint channel for the shared track batch.
  const trackGeometry=(d:TankDetail)=>miniatureGeometry('tracks/'+d,m=>drawTracks(m,d,0xff00ff));
  function drawTracks(m:Miniature,d:TankDetail,tint=color){
    if(d===2)distantTracks(m,tint);
    else wheels(m,tint,d===0,splitTracks);
  }
  // Normal enemies have one damage tint over the whole chassis. Bake their
  // base paint into the deck instead of submitting a second shell per tank.
  const combined=splitTracks&&!hero;
  const shellShape=(m:Miniature,tint:number)=>m.loft('y',0,0,0,tint,
    [[.25,corners(1.13,1.68,.22)],[.58,shell],[.76,shell]]);
  const deckGeometry=(d:TankDetail)=>miniatureGeometry((splitTracks?'suspended/':'deck/')+base+'/'+d,m=>{
    if(combined){
      if(d===2)m.block(color,0,.505,0,HULL.width,.51,HULL.length);
      else shellShape(m,color);
    }
    if(!splitTracks){
      drawTracks(m,d);
      if(d===0)for(const s of sides)for(const end of sides)
        for(const y of [.29,.44])m.block(steel,s*HULL.trackX,y,end*1.082,.36,.065,.044);
    }
    if(d===2)distantDeck(m,color,hero,kit);
    else chassis(m,color,kind,hero,kit,d===0);
  });
  const topGeometry=(d:TankDetail)=>{
    let first=-1;
    const geometry=miniatureGeometry('top/'+base+'/'+(role??'')+'/'+(hero?d:Number(d===2))+(showroom?'/preview':''),m=>{
      if(!hero)return d===2?distantTop(m,kind,color):opponentTop(m,kind,color);
      playerTop(m,color,kit,d,role);
      if(!showroom){
        first=m.vertices;
        antenna(m,kit,d===0,0);
      }
    });
    // Bend the mast in the turret draw. The offsets belong to the cached
    // model, while each tank has its own pair of influences.
    if(first>=0){
      const p=geometry.getAttribute('position');
      const x=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
      const z=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
      for(let i=first;i<p.count;i++){
        const length=Math.max(0,p.getY(i)-.36);
        x.setX(i,-length);z.setZ(i,length);
      }
      geometry.morphTargetsRelative=true;
      geometry.morphAttributes.position=[x,z];
    }
    return geometry;
  };
  const twin=!hero&&kind==='shooter';
  const barrelGeometry=(d:TankDetail,side=-1)=>miniatureGeometry('nose/'+(hero?'crew':kind)+'/'+d+(twin?'/'+side:''),m=>{
    if(twin){nose(m,kind,false,d===0,side);return;}
    if(d===2)distantGun(m,kind,hero);
    else nose(m,kind,hero,d===0);
  });
  const hull=combined?undefined:miniature('shell',m=>shellShape(m,0xffffff),paint);
  const fullHull=hull?.geometry;
  if(hull)body.add(hull);
  const tracks=splitTracks?miniatureMesh(trackGeometry(detail)):undefined;
  if(tracks)tracks.userData.hubColor=paint.color;
  const deck=miniatureMesh(deckGeometry(detail));
  deck.userData.identity=hero;
  body.add(deck);
  const top=miniatureMesh(topGeometry(detail)),barrel=miniatureMesh(barrelGeometry(detail));
  turret.position.y=GUN.turretY;
  turret.add(top,gun,powerGuns);
  const flex=hero&&!showroom?top.morphTargetInfluences:undefined;
  const second=twin?miniatureMesh(barrelGeometry(detail,1)):undefined;
  if(second)gun.add(second);
  if(showroom&&hero){
    const mast=miniature('mast/'+kit,m=>antenna(m,kit,true,.36));
    mast.name='hangar-antenna';mast.position.y=.36;
    turret.add(mast);
    const lamps=miniature('showroom-lights',m=>{
      for(const side of sides){
        m.block(0xd0ffff,side*.532,.717,1.044,.22,.1,.012);
        m.block(0xff4931,side*.72,.65,-.973,.18,.082,.012);
      }
    },runningLights);
    lamps.castShadow=false;
    body.add(lamps);
  }
  gun.add(barrel);
  // Keep the hierarchy and mutable per-tank materials, including damage and module state.
  function setDetail(next:TankDetail){
    if(detail===next)return;
    if(hull&&fullHull)hull.geometry=next===2?miniatureGeometry('distant-shell',m=>m.block(0xffffff,0,.505,0,HULL.width,.51,HULL.length)):fullHull;
    deck.geometry=deckGeometry(next);
    top.geometry=topGeometry(next);
    barrel.geometry=barrelGeometry(next);
    if(second)second.geometry=barrelGeometry(next,1);
    if(tracks)tracks.geometry=trackGeometry(next);
    detail=next;
  }
  if(hero)powerGuns.add(miniature('power',power));
  powerGuns.visible=false;
  if(!hero&&kind==='flanker')body.scale.z=HULL.flankerStretch;
  const elevated=hero&&role==='artillery'?ARTILLERY_GUN:!hero&&kind==='mortar'?MORTAR_GUN:undefined;
  if(elevated){
    gun.rotation.x=elevated.pitch;
    gun.scale.set(elevated.thickness,elevated.thickness,elevated.length);
  }
  let lights:THREE.Mesh|undefined;
  if(!hero&&ENEMY_META[kind].tier==='boss'){
    lights=miniature('vents',vents,ventWarm);
    lights.scale.y=.64;
    lights.position.y=1.155;
    body.add(lights);
  }
  return {body,turret,gun,powerGuns,vents:lights,tracks,setDetail,flex,barrel,second};
}

// One shared, vertex-coloured assembly per silhouette. Its key is independent of player colour and modules.
export function specializationModel(role:Role,side:0|1,stage:1|2|3){
  return miniature('specialty/'+role+'/'+side+'/'+stage,m=>{
    const tint={assault:0xff6929,guardian:0x42caff,engineer:0x32edaa,scout:0xc585ff,artillery:side?0x86eeff:0xff608b}[role];
    const trim=stage>1?gold:tint;
    for(const s of sides){
      const x=s*.86;
      switch(role){
        case 'assault':
          if(!side){
            // A pair of stepped, glowing heat sinks.
            for(let i=0;i<3;i++){
              m.block(ink,x,.4+i*.1,.24-i*.39,.42,.55,.31,.06);
              m.block(i===2?white:tint,x,.69+i*.1,.24-i*.39,.31,.06,.22);
            }
          }else{
            m.block(steel,x,.46,-.13,.53,.73,1.14,.12);
            for(const z of [-.47,-.1,.27]){
              m.drum(ink,x,.84,z,.206,.12);
              m.drum(trim,x,.92,z,.136,.08);
            }
          }
          break;
        case 'guardian':
          m.loft('y',x,0,side ? .22 : 0,ink,[[.04,corners(.49,1.55,.14)],[.62,corners(.53,1.42,.15)],[.76,corners(.4,1.27,.1),trim]]);
          m.block(steel,x,.77,0,.26,.06,.83,.09);
          if(side)m.loft('z',x,.47,0,trim,[[.65,corners(.54,.65,.1)],[1.38,corners(.17,.34,.06)]]);
          else for(const z of [-.55,.55])m.drum(ice,x,.89,z,.14,.29,'y',6);
          break;
        case 'engineer':
          m.block(ink,x,.34,-.16,.54,.42,1.12,.1);
          if(!side){
            m.block(tint,x,.6,-.16,.57,.18,.77,.1);
            m.block(white,x,.718,-.16,.39,.066,.132);
            m.block(white,x,.72,-.16,.13,.066,.45);
          }else for(const z of [-.47,.24]){
            m.drum(steel,x,.61,z,.35,.27);
            m.drum(ink,x,.76,z,.27,.07);
            m.drum(ice,x,.82,z,.126,.09);
          }
          break;
        case 'scout':
          m.loft('z',x,.42,-.22,ink,[[-.91,corners(.12,.13,.025)],[-.3,corners(.59,.43,.09)],[.41,corners(.33,.31,.07)]]);
          if(!side)m.block(tint,x,.73,-.65,.135,.39,1.14,.05);
          else{
            m.drum(steel,x,.72,-.47,.19,.54);
            m.drum(tint,x,1,-.47,.29,.19,'y',6);
            m.drum(white,x,1.13,-.47,.14,.08);
          }
          break;
        case 'artillery':
          m.drum(ink,x,.35,-.18,.34,.47,'y',6);
          if(side){
            for(const z of [-.38,.06])m.loft('y',x,0,z,tint,[[.52,circle(.24,5)],[.91,circle(.22,5)],[1.42-z,circle(.035,5),white]]);
          }else{
            for(let i=0;i<4;i++)m.drum(i%2?trim:steel,x,.65+i*.18,-.18,.32-i*.032,.16);
            m.drum(white,x,1.34,-.18,.1,.38);
          }
      }
      if(stage>=2){
        m.block(gold,s*.57,.28,-.85,.53,.23,.49,.09);
        m.block(tint,s*.57,.42,-.85,.32,.07,.29);
      }
      if(stage===3){
        // Raised fins leave the centre crest and team paint visible.
        m.loft('y',s*1.08,0,-.8,ink,[[.23,corners(.32,.68,.09)],[.88,corners(.26,.64,.06)],[1.32,corners(.13,.41,.05),gold]]);
        m.block(white,s*1.08,1.36,-.8,.12,.08,.28);
      }
    }
  });
}
