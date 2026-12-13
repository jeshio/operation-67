import { darkness, INTRO, seconds, type Eclipse } from './eclipse';
import type { Point } from './simulation';
import type { StreetMeshes } from './street-models';
import type { StreetPlan } from './world-layout';

const soot=0x100d17,blood=0xa12434;
function apparition(b:StreetMeshes,x:number,z:number,h:number,t:number){
  b.put('stone',soot,x,h*.37,z,h*.23,h*.56,h*.15);
  b.put('stone',soot,x,h*.86,z,h*.16,h*.21,h*.14);
  for(const s of [-1,1]){
    b.put('box',soot,x+h*s*.19,h*.44,z,h*.094,h*.59,h*.1,0,0,s*.27);
    b.put('lit',0xeb4651,x+h*s*.055,h*.91,z+h*.11,h*.07,h*.025,.055,0,0,s*.13);
    b.put('box',soot,x+h*s*.1,h*1.04,z,h*.035,h*.25,h*.03,0,0,-s*.4+Math.sin(t)*.05);
  }
}

// The changes cling to existing scenery. Nothing here participates in targeting or collision.
export function hauntedStreets(b:StreetMeshes,night:Eclipse,plan:StreetPlan,focus:Point,still:boolean,small:boolean){
  const age=seconds(night),intro=INTRO+age,t=still?0:intro;
  if(age<0&&!still){
    for(let i=0;i<(small?28:64);i++){
      const y=(i*.39+t*.97)%6;
      b.put('lit',intro<4?0xf5edeb:0xff9a72,focus.x+Math.sin(i*42)*12,y,focus.z+Math.cos(i*13)*11,.046,.09,.04,i);
    }
    if(intro>3&&intro<9){
      const offset=(intro-6)*7;
      for(let j=0;j<7;j++)for(const s of [-1,1]){
        b.put('pad',soot,focus.x+offset-j*.61,.022,focus.z+j*s*1.33,2.44-j*.2,.04,1.35,.42*s);
        b.put('box',soot,focus.x-offset*.72+j,2+j*.24,focus.z+Math.sin(j)*4+s*.18,.12,.08,.42,0,s*Math.sin(t*18+j)*.58);
      }
    }
  }
  if(age<0)return;
  for(const [i,o] of plan.blocks.entries()){
    if(i*1.45>age)continue;
    const {x,z,w,d}=o;
    const front=z+d/2+.065,beat=Math.sin(t*(age>=600?4:1.55)+i);
    for(let j=-1;j<2;j++){
      const dx=x+j*Math.min(.55,w*.28);
      b.put('lit',age<120?0x9b273a:0xdf2938,dx,.83,front,.09,.34+beat*.095,.05,0,0,j*.38);
    }
    if(age<120)continue;
    const size=Math.min(1,(age-120)/36);
    for(let j=0;j<5;j++){
      const growth=size*(.35+.32*Math.sin(i+j*4)+.14*(1+beat));
      if(growth<=.02)continue;
      b.put('stone',j%3?soot:blood,x+w*.175*(j-2),1.42+growth*.24,z+d*.33,.22,growth,.22,i,0,.4*Math.sin(i+j));
    }
    if(age>=240){
      for(const sign of [-1,1]){
        const u=x+w*.33*sign;
        b.put('box',soot,u,1.68,z,.27,.15,d*.79,0,0,0);
        b.put('lit',0xd02d31,u,1.76,z,.095,.044,d*.71,0,0,0);
        b.put('stone',soot,u+sign*.17,1.93+beat*.16,z-d*.32,.24,.63,.24,0,.33,-sign*.45);
      }
    }
    if(age>=240&&i%3===0)apparition(b,x-w*.43,z+d*.4,1.72+beat*.35,t);
    if(age>=480&&i%2===1){
      const blink=still?1:1-.93*Math.max(0,beat)**38;
      b.put('stone',soot,x,1.84,z,1.02,.52,.76);
      b.put('lit',0xff3d20,x,2.18,z+.31,1.34,blink*.34,.28,0,-.7);
      b.put('lit',0xffad48,x,2.27,z+.42,.64,blink*.33,.18,0,-.7);
      b.put('box',soot,x+Math.sin(t+i)*.25,2.32,z+.49,.18,blink*.46,.2,0,-.7);
    }
  }
  const dim=darkness(night);
  if(age>=600&&dim&&dim.depth>.3)apparition(b,focus.x+Math.sin(.61*t)*6,focus.z-9,6.2*dim.depth,t);
}
