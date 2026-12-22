import { storefront } from './night-quarter';
import { quarterHeight } from './district-height';
import type { ArenaId } from './arenas';
import type { Obstacle } from './config';
import { circle, corners, type Miniature } from './miniature';

const snow=0xe7f5fc,steel=0x304258,black=0x1b2b3c,rust=0xae4934,amber=0xf5a239;
export function pine(m:Miniature,x:number,z:number,y:number,h:number,tone=0x225849){
  m.block(0x753f27,x,y+h*.21,z,h*.11,h*.42,h*.11);
  for(let i=0;i<3;i++){
    const r=h*(.28-i*.048),b=y+h*(.22+i*.2);
    m.loft('y',x,0,z,tone,[[b,circle(r,7)],[b+h*.38,circle(.05,7)]]);
    m.loft('y',x,0,z,snow,[[b+h*.11,circle(r*.86,7)],[b+h*.42,circle(.035,7)]]);
  }
}
function logs(m:Miniature,x:number,z:number,y:number,w:number,d:number){
  const n=Math.max(2,Math.floor(d/.68)),r=d/n*.46;
  for(let row=0;row<Math.min(n,3);row++)for(let j=0;j<n-row;j++){
    const a=z-d/2+d/n*(j+.5+row*.5),b=y+r+row*r*1.6;
    m.drum(0x854529,x,b,a,r,w,'x',8);
    for(const side of [-1,1]){
      m.drum(0xf2bc73,x+side*w/2,b,a,r*.84,.04,'x',8);
      m.drum(0xa3673e,x+side*(w/2+.03),b,a,r*.44,.04,'x',8);
      m.drum(0xe7ab5f,x+side*(w/2+.06),b,a,r*.29,.04,'x',8);
    }
    m.block(snow,x,b+r*.86,a,w*.9,.09,r*.66);
  }
}
function container(m:Miniature,x:number,z:number,y:number,w:number,d:number,color:number){
  m.block(steel,x,y+.53,z,w,1.06,d,.06);
  m.block(color,x,y+.6,z,w+.02,.91,d+.02,.06);
  for(let i=-w/2+.25;i<w/2;i+=.45){
    m.block(color,x+i,y+.58,z,.09,1,d+.08);
    m.block(color,x+i,y+1.07,z,.13,.06,d-.12);
  }
  for(const s of [-1,1]){
    for(const end of [-1,1]){
      m.block(steel,x+end*(w/2+.03),y+.59,z+s*d*.21,.055,.87,d*.38);
      m.block(0xd0d5d4,x+end*(w/2+.07),y+.6,z+s*d*.18,.04,.74,.065);
      m.block(amber,x+end*(w/2+.1),y+.53,z+s*d*.16,.04,.085,.25);
    }
    m.block(snow,x-w*.29,y+.83,z+s*(d/2+.05),.63,.24,.075);
    m.block(steel,x-w*.29,y+.82,z+s*(d/2+.09),.5,.06,.02);
  }
  m.block(snow,x-w*.06,y+1.12,z-d*.06,w*.8,.065,d*.55,.16);
}
// Lit facets are baked into the same buffer as the other district lamps.
export function amethyst(m:Miniature,x:number,y:number,z:number,r:number,h:number,lean:number){
  const ring=circle(r,6),tone=[0xad4bf2,0x7a35cb,0xc071ff,0xf2b8ff,0xac59ff,0x893cef];
  for(let j=0;j<6;j++){
    const [a,b]=ring[j],[u,v]=ring[(j+1)%6];
    const dx=x+lean*.72,t=y+h*.72;
    m.face(tone[j],[x+a,y,z+b],[dx+a,t,z+b],[dx+u,t,z+v],[x+u,y,z+v]);
    m.face(j%3?0xe6adff:0xffddff,[dx+a,t,z+b],[x+lean,y+h,z],[dx+u,t,z+v]);
  }
}

/** Low profiles on the play surface keep nearby drivers visible. */
export function cover(m:Miniature,l:Miniature,id:ArenaId,o:Obstacle){
  const {x,z,w,d}=o;
  if(id===1)return storefront(m,l,o,quarterHeight(x,z));
  m.block(steel,x,.115,z,w,.23,d,.13);
  switch(id){
    case 0:
      m.loft('y',x,0,z,0x458cac,[[.2,corners(w,d,.28)],[.85,corners(w*.91,d*.95,.48),0x6ab7cf],
        [1.32,corners(w*.8,d*.82,.5),0xa1deec],[1.41,corners(w*.76,d*.78,.46),snow]]);
      m.block(snow,x-w*.22,1.46,z,w*.28,.17,d*.62,.18);
      break;
    case 2:{
      const along=w>d,span=Math.max(w,d),n=Math.floor(span/1.8),r=Math.min(w,d)*.43;
      const axis=along?'x':'z';
      m.drum(rust,x,1.18,z,.125,span*.96,axis);
      for(let j=0;j<n;j++){
        const u=span*((j+.5)/n-.5),a=x+(along?u:0),b=z+(along?0:u);
        m.drum(0xb7532f,a,.8,b,r,1.21,'y',12);
        m.drum(0xffcb85,a,.94,b,r*1.015,.32,'y',12);
        for(const y of [.36,1.34])m.drum(steel,a,y,b,r*1.045,.1,'y',12);
        m.drum(snow,a,1.43,b,r,.11,'y',12);
        m.drum(steel,a,1.51,b,r*.32,.16);
        m.drum(amber,a,1.62,b,r*.25,.08);
        m.drum(steel,a+.41,1.58,b,.065,.25);
        m.drum(rust,a+.41,1.72,b,.155,.05);
        for(const side of [-1,1]){
          const dx=along?0:side,dz=along?side:0;
          m.block(steel,a+dx*r,.83,b+dz*r,along ? 0.32 : 0.11,.66,along ? 0.11 : 0.32);
          l.block(0xffca6c,a+dx*(r+.06),.87,b+dz*(r+.06),along ? 0.13 : 0.03,.36,along ? 0.03 : 0.13);
        }
      }
      break;
    }
    case 3:{
      m.block(black,x,.18,z,w+.08,.38,d+.08,.13);
      m.block(0x66383a,x,.69,z,w,1,d);
      l.block(0xff7629,x,.73,z,w+.03,.33,d+.04);
      for(const s of [-1,1]){
        for(let j=-w/2+.26;j<w/2;j+=.63)m.block(steel,x+j,.69,z+s*d/2,.22,1.2,.11);
        for(let j=-d/2+.26;j<d/2;j+=.63)m.block(steel,x+s*w/2,.69,z+j,.11,1.2,.22);
      }
      m.block(steel,x,1.22,z,w,.3,d,.14);
      for(const k of [-1,0,1]){
        if(w>d)m.drum(k?rust:black,x,1.42,z+k*.43,.18,w*.93,'x',8);
        else m.drum(k?rust:black,x+k*.43,1.42,z,.18,d*.93,'z',8);
      }
      for(const side of [-1,1]){
        if(w>d)m.block(black,x+side*w*.29,1.54,z,.21,.24,d*.85);
        else m.block(black,x,1.54,z+side*d*.29,w*.85,.24,.21);
      }
      break;
    }
    case 4:
      m.block(0x25496b,x,.68,z,w,1.31,d,.28);
      m.block(0x228498,x,1.09,z,w+.02,.34,d+.02,.28);
      for(const k of [-1,1]){
        const dx=w>d?k*(w/2-.47):0,dz=w>d?0:k*(d/2-.47);
        m.block(black,x+dx,.71,z+dz,dx ? 0.22 : w+.08,1.16,dz ? 0.22 : d+.08);
        l.block(0xffab44,x+dx,1.13,z+dz,dx ? 0.24 : w+.09,.19,dz ? 0.24 : d+.09);
      }
      l.block(0x70ffea,x,.83,z,w+.034,.2,d+.035,.29);
      m.block(snow,x,1.35,z,w,.44,d,.35,.1);
      m.badge(0x3f98a7,x,1.58,z,.39,1.21);m.badge(0x3f98a7,x,1.59,z,1.21,.39);
      break;
    case 5:
      container(m,x,z,.15,w,d,[0xbf4f37,0x228583,0xe29b33,0x50659d][o.id%4]);break;
    case 6:
      if(w>d){
        logs(m,x,z,.2,w,d);
        for(const side of [-1,1])for(const k of [-1,1]){
          m.block(steel,x+side*w*.34,.84,z+k*(d/2-.1),.17,1.36,.22);
          m.block(snow,x+side*w*.34,1.54,z+k*(d/2-.1),.21,.08,.28);
        }
      }else{
        m.loft('y',x,0,z,0x465563,[[.18,corners(w,d,.23)],[.81,corners(w*.9,d*.95,.38)],
          [.93,corners(w*.88,d*.92,.41),snow]]);
        for(const s of [-1,1]){
          pine(m,x,z+d*s*.23,.8,s<0?1.8:2.28);
          m.block(steel,x+s*(w*.5-.08),.54,z,.22,.88,1);
          for(const k of [-1,1])m.block(0xffbd55,x+s*w*.5,.56,z+k*.22,.13,.41,.17);
        }
      }
      break;
    case 7:
      m.loft('y',x,0,z,0x403550,[[.02,corners(w,d,.23)],[.45,corners(w,d,.32)],
        [.56,corners(w*.96,d*.96,.39),0x836a95],[.64,corners(w*.94,d*.95,.32),0x332839],
        [1.19,corners(w*.91,d*.89,.44),0x645279],[1.34,corners(w*.78,d*.73,.43),0xa999bc],
        [1.4,corners(w*.7,d*.69,.34),0xd0caef]]);
      for(let i=-1;i<=1;i++)amethyst(l,x+w*i*.21,1.32,z+d*i*.16,.29,i===0?1:.62,.19*i);
      break;
    case 8:
      m.block(0x4d637a,x,.69,z,w,1.09,d,.23);
      m.block(0xd9e4ea,x,1.21,z,w,.36,d,.27,.11);
      for(const s of [-1,1]){
        m.block(rust,x+w*.31*s,.83,z,.39,1.21,d+.03);
        l.block(0x56f7ff,x+s*w*.5,.87,z,.09,.15,d*.8);
      }
      m.badge(steel,x,1.406,z,w*.34,d*.54);
  }
}

export function harbourShip(m:Miniature,l:Miniature,x:number,z:number){
  m.loft('y',x,0,z,0x162f46,[[-.9,corners(14,4,1.4)],[.61,corners(16,5.3,1.8)],[.95,corners(16,5.3,1.8),0xd34c31],[1.04,corners(15.7,5.1,1.7),0xc0cddb]]);
  m.block(0xd6e5ec,x-2,2,z,4,2.4,4,.3);
  m.block(0xc14732,x-2,3.54,z,3.8,.73,3.7);
  m.block(snow,x-2,4,z,4,.25,4);
  m.block(black,x-2,5.5,z,.24,3.25,.25);
  m.block(snow,x-2,6.6,z,2,.19,.16);
  l.block(0xff654b,x-2,7.19,z,.32,.38,.32);
  for(const side of [-1,1]){
    for(let i=-3;i<=-1;i++)l.block(0xffdf8f,x+i,3.57,z+side*1.86,.68,.39,.1);
    for(let i=-4;i<=4;i++)m.drum(steel,x+i*1.46,.09,z+side*2.58,.19,.08,'z');
    l.block(side<0?0xff6746:0x5affca,x+6,1.19,z+side*2.31,.24,.25,.26);
  }
  for(let i=0;i<3;i++)m.block(0x526d7f,x+1+i*2,1.28,z,1.7,.5,3.2);
  for(const d of [-1,1])m.drum(black,x-5,2.27,z+d*.68,.48,2.5);
}

export function crane(m:Miniature,l:Miniature,x:number,z:number){
  for(const d of [-1,1]){
    m.block(amber,x+1.7*d,2,z,.49,5.7,.72);
    m.block(steel,x+1.7*d,-.05,z,1.3,1,1.6);
  }
  m.block(amber,x+1,5,z,10.6,.65,1);
  m.block(steel,x-3,5.71,z,2.1,.84,1.24);
  m.block(0xd87629,x,6.1,z,.46,2,.69);
  m.block(steel,x,7.19,z,.48,.22,.52);
  m.block(steel,x+1.27,4.17,z,1.47,1.35,1.45,.1);
  l.block(0xffcf7a,x+1.27,4.27,z,1.51,.65,1.48,.13);
  for(const side of [-1,1]){
    m.block(steel,x+1.27,4.27,z+side*.75,.09,.69,.08);
    for(const end of [-1,1]){
      const u=x+(end<0?-3.99:5.9);
      m.loft('y',0,0,0,steel,[[5.3,corners(.095,.09,0).map(([a,b])=>[a+u,b+z+side*.32])],
        [7,corners(.095,.09,0).map(([a,b])=>[a+x,b+z+side*.32])]]);
    }
  }
  for(const d of [-1,1])m.block(steel,x+4.4+d*.91,3.9,z,.081,2,.09);
  container(m,x+4.4,z,1.85,3.4,1.45,0xb84730);
}

export function rocket(tower:Miniature,l:Miniature,m:Miniature,x:number,z:number){
  tower.drum(steel,x,-.32,z,3.84,1.12,'y',12);
  m.loft('y',x,0,z,snow,[[.24,circle(1.02,12)],[2,circle(1.43,12),steel],[9,circle(1.43,12)],
    [9.58,circle(1.4,12),rust],[11.3,circle(.2,12),0xf75337]]);
  m.drum(steel,x,6.8,z,1.44,.55,'y',12);
  for(const s of [-1,1]){
    m.drum(0xcad3dc,x+s*1.85,2.76,z,.63,5.1);
    m.drum(0xd75832,x+s*1.85,4.7,z,.64,.51);
    m.drum(steel,x+s*1.85,.54,z,.73,.75);
  }
  for(const d of [-1,1])tower.block(steel,x-3.8,4.4,z+d*.7,.35,9.3,.35);
  for(let i=0;i<6;i++)tower.block(rust,x-2.67,1+i*1.54,z,2.72,.38,1.86);
  l.block(0xff5436,x-3.8,9.2,z,.3,.28,.3);
}
export function timber(m:Miniature,x:number,z:number){logs(m,x,z,-.75,5,3.9);}
