import { FIELDS } from './arenas';
import type { Obstacle } from './config';
import type { Miniature, XY } from './miniature';

// The gaps in the existing water mask define the three level crossings.
const {water,halfWidth,halfDepth}=FIELDS[0];
export const river=water[0];
export const deckHalfWidth=river.w/2+1.6;
export const decks=water.slice(1).map((b,i)=>{
  const start=water[i].z+water[i].d/2,end=b.z-b.d/2;
  return {z:(start+end)/2,halfDepth:(end-start)/2};
});
export const riverDrop=.52;

// Only the suspension samples this short ramp. The turret, tracks and
// camera all retain their original reference plane.
export function bridgeSlope(x:number,z:number){
  const dx=x-river.x,t=Math.abs(Math.abs(dx)-deckHalfWidth)/1.1;
  if(t>=1)return 0;
  for(const deck of decks){
    if(Math.abs(z-deck.z)<deck.halfDepth)return -Math.sign(dx)*.035*(1-t*t)**2;
  }
  return 0;
}

const frost=0xeaf8ff;
function drift(m:Miniature,x:number,z:number,rx:number,rz:number,base:number,height:number){
  // A broad windward slope and a short, broken lip on the sheltered side.
  const ring:XY[]=[[-1,-.12],[-.68,-.82],[.2,-1],[.89,-.59],[1,.27],[.44,.91],[-.54,.8]];
  const layer=(scale:number,offset:number):XY[]=>ring.map(([u,v])=>[rx*(scale*u+offset),rz*scale*v]);
  m.loft('y',x,base,z,frost,[[0,layer(1,0)],[height*.5,layer(.75,-.09),0x91bed8],
    [height*.87,layer(.36,-.22),0xcce4f4],[height,layer(.08,-.28),frost]],false);
}

function banks(m:Miniature){
  for(const side of [-1,1]){
    const x=river.x+side*river.w/2;
    for(const b of water){
      const n=Math.round(b.d/.7);
      // Connect irregular sections into a single ledge. Wind the two banks
      // in opposite directions so both ice faces point towards the water.
      const section=(i:number)=>{
        const z=b.z+side*b.d*(.5-i/n);
        const reach=.34+.16*Math.sin(4*z+side),lip=.06+.06*Math.cos(3*z);
        const at=(offset:number,y:number):[number,number,number]=>[x-side*offset,y,z];
        return [at(reach*.85,-1-riverDrop),at(reach,-.72),at(reach+.11,-.26),
          at(reach+.08,lip-.13),at(reach-.04,lip),at(0,0)];
      };
      const tints=[0x2a6d8f,0x469abe,0x8ecee4,0xc5eafa,frost];
      let a=section(0);
      for(let j=1;j<=n;j++){
        const p=section(j);
        for(let k=0;k<tints.length;k++)m.face(tints[k],a[k],a[k+1],p[k+1],p[k]);
        a=p;
      }
    }
    for(const dir of [-1,1]){
      for(let j=0;j<6;j++){
        const z=dir*(halfDepth+2.3+j*2.3);
        const center=river.x+side*(6.25+j*.19);
        drift(m,center,z,1.9+.6*Math.cos(j*2),2.2,-.94,1.1+.36*Math.sin(j+side));
      }
    }
  }
  for(const b of water){
    for(let j=0;j<Math.round(b.d*1.6);j++){
      const x=b.x+Math.sin(4*j+b.z)*2.35,z=b.z+.32*b.d*Math.cos(j*2.2);
      const r=.14+.24*(j%3);
      m.drum(0xbce9f1,x,-.92-riverDrop,z,r,.29,'y',6);
    }
  }
}

function bridges(m:Miniature){
  const x=river.x;
  for(const deck of decks)for(const side of [-1,1]){
    const z=deck.z+side*(deck.halfDepth-.01);
    m.block(0x6a4836,x,.28,z,9.3,.19,.22);
    m.block(0x664738,x,-.16,z,9.65,.31,.24);
    for(const j of [-1,0,1]){
      m.block(0x89502b,x+j*4.4,.11,z,.29,1.26,.3);
      m.block(frost,x+j*4.4,.76,z,.32,.08,.33,.035);
    }
    for(const dir of [-1,1]){
      const u=x+dir*2.35;
      m.block(0x623d30,u,-.81,z,.36,1.42,.42);
      m.block(0x304457,u,-.47,z,.4,.15,.46);
      drift(m,x+dir*4.06,z-side*.14,.69,.32,-.04,.24);
    }
  }
}

/** Fold the terrain into the district's existing static model. */
export function crossingTerrain(m:Miniature,walls:readonly Obstacle[]){
  banks(m);
  bridges(m);
  for(const wall of walls){
    const {x,z,w,d}=wall;
    const s=wall.id%2?1:-1;
    drift(m,x-w*.18,z+s*(d/2-.05),w*.39,.56,-.04,.58);
    drift(m,x+w*.34,z+s*d*.46,w*.21,.34,-.04,.33);
    drift(m,x+w/2-.04,z-s*d*.19,.39,d*.38,-.04,.42);
    drift(m,x-w*.29,z-s*d*.48,w*.31,.43,-.04,.38);
  }
  for(const side of [-1,1]){
    for(let i=-2;i<=2;i++){
      const h=1.96+.68*Math.cos(i*2+side);
      drift(m,side*(halfWidth+5),i*8,4.9,6.4,-.94,h);
      drift(m,side*(halfWidth+2.4),i*8+2,2.2,3.3,-.94,h*.65);
    }
    for(const x of [-23,-16,6,17,24]){
      drift(m,x,side*(halfDepth+7),5.4,5.8,-.94,2.2+.85*Math.cos(x+side));
    }
  }
}
