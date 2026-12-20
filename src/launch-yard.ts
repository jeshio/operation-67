import { type TextureContext } from './texture-canvas';
import type { Miniature } from './miniature';
import { TABLE } from './launch-table';

const ink=0x18273e,steel=0x3b516c,trim=0xcad9df,rust=0xab3c29,gold=0xf4a639,cyan=0x71f5ff;
const tau=2*Math.PI;
type Ctx=TextureContext;

// Both sides of the same service track, with the cables outside the rails.
export function serviceTrack(c:Ctx,z:number,d:number){
  const stripe=(x:number,width:number,col:string)=>{c.fillStyle=col;c.fillRect(x-width/2,z-d/2,width,d);};
  stripe(0,6.6,'#334358');
  c.fillStyle='#202f46';
  for(let i=z-d/2;i<z+d/2;i+=.68)c.fillRect(-1.81,i,3.62,.36);
  for(const s of [-1,1]){
    stripe(s*1.35,.32,'#162032');stripe(s*1.35,.16,'#b3c3cf');
    stripe(s*2.55,.76,'#1c2c43');
    stripe(s*2.38,.15,'#ed9e46');stripe(s*2.71,.15,'#70ccdf');
    stripe(s*3.39,.11,'#fdf3c8');
  }
}

export function paintTable(c:Ctx,w:number,h:number){
  c.fillStyle='#7f96ac';c.fillRect(-w,-h,w*2,h*2);
  for(let i=-w;i<w;i+=4)for(let j=-h;j<h;j+=4){
    c.fillStyle=(i+j)%8?'#9eafbc':'#96aabc';
    c.fillRect(i+.04,j+.04,3.92,3.92);
    c.fillStyle='#778da1';
    for(const d of [.24,3.66])c.fillRect(i+d,j+.2,.12,.14);
  }
  function ring(x:number,z:number,wide:number,col:string){
    c.beginPath();c.ellipse(0,0,x,z,0,0,tau);c.strokeStyle=col;c.lineWidth=wide;c.stroke();
  }
  function band(d:number,width:number,col:string){ring(d,d,width,col);}
  for(const a of [0,Math.PI*.5]){
    c.save();c.rotate(a);
    c.fillStyle='#506581';c.fillRect(-4.4,-w,8.8,2*w);
    for(const s of [-1,1]){
      c.fillStyle='#f0e4c6';c.fillRect(s*4,-w,.15,2*w);
      for(let i=-w;i<w;i+=2)c.fillRect(2.4*s,i,.1,.8);
    }
    c.restore();
  }
  const {outerX:x,outerZ:z,inner:r}=TABLE;
  ring(x,z,4.2,'#556c86');
  for(const s of [-1,1])ring(x+s*1.93,z+s*1.93,.13,'#ceedf4');
  c.setLineDash([1.35,1.35]);ring(x,z,.12,'#f3cf7b');c.setLineDash([]);
  serviceTrack(c,0,h*2);
  band(r,5.7,'#3b4c67');
  band(r+2.64,.13,'#cce7ef');band(r-2.46,.2,'#efaa46');
  c.setLineDash([.9,.66]);band(r+1.54,.13,'#9dbecc');c.setLineDash([]);
  band(11.63,.83,'#262e3d');
  c.setLineDash([.49,.65]);band(11.63,.73,'#e6a83d');c.setLineDash([]);
  for(let i=0;i<8;i++){
    c.save();c.rotate(i*tau/8);
    c.fillStyle='#81dce6';c.fillRect(-1.15,-15.86,2.3,.21);
    if(i%2===1){
      c.fillStyle='#30445c';c.fillRect(-2.1,-14.88,4.2,1.95);
      c.fillStyle='#e6f7f8';c.font='bold 1.34px monospace';c.textAlign='center';
      c.fillText('0'+(i+1)/2,0,-13.5);
    }
    c.restore();
  }
  for(const side of [-1,1]){
    c.save();c.translate(23*side,-11*side);c.rotate(side*Math.PI/2);
    c.fillStyle='#637b92';c.fillRect(-5,-3.6,10,7.2);
    c.fillStyle='#c0d1db';c.font='bold 5px Arial';c.textAlign='center';c.fillText('67',0,1.73);
    for(const s of [-1,1])c.fillRect(-4,2.8*s,8,.13);
    c.restore();
  }
}

export function gantry(m:Miniature,l:Miniature,x:number,z:number,height:number){
  m.block(ink,x,.15,z,3.84,1.9,3.84,.32);
  for(const s of [-1,1])for(const q of [-1,1]){
    m.block(steel,x+1.29*s,height/2,z+1.25*q,.41,height,.41);
    l.drum(0xff4527,x+1.29*s,height+.25,z+1.25*q,.15,.31);
  }
  for(let j=0;j<height/2-1;j++){
    const y=1.3+j*2;
    m.block(j%2?trim:rust,x,y,z,3.23,.46,3.21,.09);
    for(const s of [-1,1]){
      const d=j%2?1:-1;
      m.face(trim,[x-1.24*d,y,z+s*1.31],[x-1*d,y,z+s*1.31],[x+1.24*d,y+2,z+s*1.31],[x+1*d,y+2,z+s*1.31]);
      m.face(trim,[x+s*1.3,y,z+1.24*d],[x+s*1.3,y,z+1*d],[x+s*1.3,y+2,z-1.24*d],[x+s*1.3,y+2,z-1*d]);
    }
    m.drum(gold,x,y+1,z,.32,2.1);
  }
  m.block(steel,x,height-.31,z,3.6,.63,3.54,.16);
  m.block(trim,x,height-1.23,z,3.21,1.3,3.18,.12);
  l.block(cyan,x,height-1.16,z,3.28,.32,3.24);
  const sign=Math.sign(x);
  m.block(ink,x-2*sign,height-2,z,5,.59,1.14);
  m.block(gold,x-2*sign,height-1.68,z,5,.25,1.2);
  for(let i=0;i<4;i++)l.block(0xffdb91,x-(3+i*.39)*sign,height-2.35,z,.22,.31,1.16);
}

export function serviceHall(m:Miniature,l:Miniature,x:number,z:number){
  m.block(ink,x,1.47,z,6.33,4.8,11,.3);
  m.block(steel,x,3.94,z,6.87,.65,11.46,.38,.12);
  for(let j=-4;j<=4;j++){
    m.block(trim,x,4.31,z+j,6.2,.21,.74);
    l.block(cyan,x,3.25,z+j,6.38,.38,.67);
  }
  for(const s of [-1,1])m.block(rust,x,1.42,z+s*4.4,6.52,4.52,.43);
  m.block(ink,x,.98,z,6.44,3,6.88);
  for(let j=0;j<5;j++)m.block(steel,x,.34+j*.46,z,6.51,.39,6.4);
}
