import type { StreetMeshes } from './street-models';
import { incident, ZONE_RADIUS } from './living-world';

type Action=NonNullable<ReturnType<typeof incident>>;
const tau=Math.PI*2;
const steel=0x304457,ice=0xc6f5ff,amber=0xffac41;

// The ring is the exact affected surface. All moving scenery stays low or at its rim.
export function districtEvent(b:StreetMeshes,a:Action,still:boolean,small:boolean){
  const slow=a.effect==='slow',r=ZONE_RADIUS;
  const color=slow?0xffaf52:0x79f99d;
  const t=still?0:a.phase;
  for(const {x,z} of a.sites){
    b.put('ring',color,x,.094,z,r,1,r);
    if(a.phase<0){
      const size=r*(.3+.7*(-a.phase/4));
      b.put('ring',color,x,.091,z,size,1,size);
      for(let j=0;j<4;j++){
        const yaw=j*tau/4;
        b.put('lit',color,x+r*Math.sin(yaw),.25,z+r*Math.cos(yaw),.25,.42,.12,yaw);
      }
      continue;
    }
    const p=t%1;
    if(slow){
      for(const s of [-1,1])b.put('lit',color,x,.1,z+s*.24,1.3,.025,.21);
    }else{
      for(const sign of [-1,1])for(const offset of [-.42,.42])
        b.put('lit',color,x+offset,.103,z+sign*.44,.96,.027,.24,offset>0?-.55:.55);
    }
    switch(a.kind){
      case 'crack':
      case 'quake':
        b.put('pad',a.kind==='crack'?0x3784a8:0x72627a,x,.018,z,2.38,.05,2.38);
        for(let i=0;i<8;i++){
          const yaw=i*tau/8;
          b.put('box',0x1e3448,x+1.3*Math.sin(yaw),.06,z+1.3*Math.cos(yaw),.11,.03,1.82,yaw+.14);
          const size=a.kind==='quake' ? .26 : .13;
          b.put('stone',a.kind==='quake'?0x544756:ice,x+2*Math.sin(yaw),size*(1+.3*Math.sin(i+9*t)),z+2*Math.cos(yaw),.38,size,.31,yaw);
        }
        break;
      case 'slide':
      case 'tide':
        b.put('pad',a.kind==='slide'?0x70c9ed:0x3479a5,x,.015,z,2.43,.055,2.43);
        for(let i=0;i<3;i++){
          const wave=(i+p)*.79;
          b.put('ring',ice,x,.06,z,wave,1,wave);
        }break;
      case 'pulse':
      case 'aurora':
      case 'radar':
      case 'outage':
        for(let i=0;i<12;i++){
          const yaw=t*1.6+i*tau/12,h=(a.kind==='aurora'?1.1 : .58)*(.68+.5*Math.sin(i+4*t));
          const tint=a.kind==='aurora'?(i%2?0x74ffc9:0x95acff):a.kind==='outage'?0xff9548:0xa098ff;
          b.put('lit',tint,x+2.32*Math.sin(yaw),h/2,z+2.32*Math.cos(yaw),.18,h,.08,yaw);
        }
        if(a.kind==='radar')b.put('lit',ice,x+Math.sin(4*t),.13,z+Math.cos(4*t),.06,.02,2,4*t);
        else b.put('ring',ice,x,.16,z,.3+p*2,1,.3+p*2);
        break;
      case 'blizzard':
      case 'steam':
      case 'purge':
      case 'flare':
        for(let i=0;i<(small?9:16);i++){
          const k=(i*.373+t*1.5)%1,side=i%2?1:-1;
          if(a.kind==='blizzard')b.put('lit',ice,x+4*k-2,.2+i%4*.19,z+Math.sin(7*i)*1.85,.57,.055,.05,.22);
          else{
            const hot=a.kind==='flare',size=(hot?1-k:k)*.33+.06;
            b.put('stone',hot?(i%3?0xff751f:amber):ice,x+side*1.84+k*.7,k*1.44,z+Math.sin(i*3)*.65,size,size*1.8,size,i);
          }
        }break;
      case 'wind':
      case 'logs':
      case 'timber':
        for(const sign of [-1,1]){
          const u=((t*.61+sign*.21+1)%1)*2-1;
          if(a.kind==='wind')b.put('tree',0xe8f2f1,x+sign*1.91,.02,z-1,.69,.79,.69,0,Math.min(1.56,2*t));
          else b.put('pad',0x9e6034,x+sign*1.23,.24,z+u*1.62,.24,1.25,.24,0,t*4,Math.PI/2);
          for(let i=0;i<4;i++)b.put('box',0x439579,x+u*2,.21+i*.25,z+sign*(.7+i*.36),.21,.05,.13,t+i);
        }break;
      case 'carts':
      case 'belt':
      case 'dock':
      case 'crane':
        for(const sign of [-1,1]){
          const side=z+sign*1.38;
          for(const j of [-1,1])b.put('box',steel,x,.04,side+j*.27,3.54,.06,.085);
          for(let i=0;i<6;i++)b.put('box',0x8e7560,x+sign*(i+p-3)*.56,.055,side,.14,.08,.84);
          if(a.kind!=='belt'){
            const cx=x+sign*(t%2-1)*1.63;
            b.put('box',a.kind==='carts'?steel:0x327585,cx,.27,side,.92,.4,.69);
            b.put('box',amber,cx,.48,side,.67,.06,.58);
          }
        }break;
      case 'press':
      case 'pump':
      case 'lift':
      case 'tunnel':
        for(const sign of [-1,1]){
          const cy=a.kind==='pump'?0:.39*(1+Math.cos(t*4));
          b.put('box',steel,x+sign*2,.47,z,.36,.91,.64);
          b.put('box',amber,x+sign*1.74,.34+cy,z,.68,.26,1);
          b.put('box',steel,x+sign*1.74,.11,z,.74,.15,1.18);
        }break;
      case 'search':
      case 'launch':
      case 'strip':
      case 'traffic':
        for(const sign of [-1,1]){
          for(let i=0;i<6;i++)b.put('lit',i===Math.floor(p*6)?0xffffff:color,x+sign*1.6,.1,z+i*.57-1.42,.19,.09,.26);
          if(a.kind==='search'){
            const angle=sign*(.62+Math.sin(4*t)*.34);
            b.put('lit',0xffefb5,x+sign*1.63,1.21,z,.085,3,.12,0,0,angle);
          }
          if(a.kind==='launch')for(let i=0;i<5;i++){
            const rise=(p+i*.2)%1;
            b.put('stone',i%2?amber:ice,x+sign*1.9,rise*2.7,z+.61*Math.sin(i),.13,.37,.13);
          }
        }break;
    }
  }
}
