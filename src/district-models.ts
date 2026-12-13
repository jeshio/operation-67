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
    m.drum(0xf2bc73,x+w/2,b,a,r*.84,.04,'x',8);
    m.drum(0xa3673e,x+w/2+.03,b,a,r*.4,.04,'x',8);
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
    m.block(steel,x+w/2+.03,y+.59,z+s*d*.21,.055,.87,d*.38);
    m.block(0xd0d5d4,x+w/2+.07,y+.6,z+s*d*.18,.04,.74,.065);
  }
  m.block(snow,x-w*.06,y+1.12,z-d*.06,w*.8,.065,d*.55,.16);
}
export function crystal(m:Miniature,x:number,z:number,y:number,r:number,h:number,color:number){
  m.loft('y',x,0,z,color,[[y,circle(r,5)],[y+h*.66,circle(r*.86,5)],[y+h,circle(.02,5),0xdac6ff]]);
}

/** Low profiles on the play surface keep nearby drivers visible. */
export function cover(m:Miniature,l:Miniature,id:ArenaId,o:Obstacle){
  const {x,z,w,d}=o;
  m.block(steel,x,.115,z,w,.23,d,.13);
  switch(id){
    case 0:
      m.loft('y',x,0,z,0x458cac,[[.2,corners(w,d,.28)],[.85,corners(w*.91,d*.95,.48),0x6ab7cf],
        [1.32,corners(w*.8,d*.82,.5),0xa1deec],[1.41,corners(w*.76,d*.78,.46),snow]]);
      m.block(snow,x-w*.22,1.46,z,w*.28,.17,d*.62,.18);
      break;
    case 1:{
      const neon=o.id%2?0x4ceafa:0xff819b;
      m.block(o.id%2?0x395878:0x68486e,x,.79,z,w,1.46,d,.17);
      m.block(black,x,1.43,z,w+.04,.28,d+.04);
      for(const s of [-1,1]){
        l.block(neon,x,1.36,z+s*d*.51,w*.88,.09,.04);
        for(let i=-w/2+.52;i<w/2-.28;i+=.88)l.block(0xffcc88,x+i,.81,z+s*d*.504,.48,.5,.06);
        for(let i=-d/2+.48;i<d/2-.3;i+=.86)l.block(neon,x+s*w*.505,.81,z+i,.055,.5,.49);
      }
      m.block(0xa3bad6,x,1.58,z,w-.1,.1,d-.1,.12);
      m.block(steel,x-.45,1.73,z,.89,.24,1.31);
      m.drum(black,x-.45,1.88,z,.34,.08);
      break;
    }
    case 2:{
      const n=Math.floor(Math.max(w,d)/1.8),r=Math.min(w,d)*.43;
      for(let j=0;j<n;j++){
        const a=x+(w>d?w*((j+.5)/n-.5):0),b=z+(w>d?0:d*((j+.5)/n-.5));
        m.drum(0xbb683c,a,.78,b,r,1.24);m.drum(0xffc880,a,.94,b,r*1.015,.25);
        m.drum(snow,a,1.43,b,r,.09);m.drum(steel,a,1.51,b,r*.29,.14);
      }
      break;
    }
    case 3:{
      m.block(0x66383a,x,.69,z,w,1,d);
      l.block(0xff7629,x,.73,z,w+.03,.33,d+.04);
      for(const s of [-1,1]){
        for(let j=-w/2+.26;j<w/2;j+=.63)m.block(steel,x+j,.69,z+s*d/2,.22,1.2,.11);
        for(let j=-d/2+.26;j<d/2;j+=.63)m.block(steel,x+s*w/2,.69,z+j,.11,1.2,.22);
      }
      m.block(steel,x,1.22,z,w, .3,d,.14);
      for(let i=-.5;i<.6;i+=.5)m.block(rust,x,1.42,z+i*d*.56,w*.92,.17,.28);
      break;
    }
    case 4:
      m.block(0x227e90,x,.71,z,w,1.15,d,.28);
      l.block(0x70ffea,x,.83,z,w+.034,.2,d+.035,.29);
      m.block(snow,x,1.35,z,w,.44,d,.35,.1);
      m.badge(0x3f98a7,x,1.58,z,.39,1.21);m.badge(0x3f98a7,x,1.59,z,1.21,.39);
      break;
    case 5:
      container(m,x,z,.15,w,d,[0xbf4f37,0x228583,0xe29b33,0x50659d][o.id%4]);break;
    case 6:
      if(w>d)logs(m,x,z,.2,w,d);
      else {
        m.block(0x426658,x,.48,z,w,.75,d,.4);
        for(const s of [-1,1])pine(m,x,z+d*s*.23,.47,2.1);
      }
      break;
    case 7:
      m.loft('y',x,0,z,0x534559,[[.15,corners(w,d,.23)],[1.15,corners(w*.94,d*.9,.5)],[1.4,corners(w*.7,d*.72,.41),0x93799b]]);
      for(let i=-1;i<=1;i++)crystal(l,x+w*i*.21,z+i*.17,1.22,.34,i===0?1:.64,0xad66fb);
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
  for(let i=-3;i<=-1;i++)l.block(0xffdf8f,x+i,3.57,z+1.86,.68,.39,.1);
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
  l.block(0xff6042,x,7.16,z,.26,.26,.26);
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
