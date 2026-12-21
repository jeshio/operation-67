import { armorMultiplier } from './assault';
import { ROLES,type Role } from './roles';
import { rolePaths } from './ui-icons';

export type Lesson='passive'|'skill'|'power';
export const tau=Math.PI*2,hot='#ffb659',mint='#70ffc4',ice='#7ae9ff',enemy='#ff7368';
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
export const ease=(v:number)=>clamp(v)**2*(3-2*clamp(v));
const mix=(x:number,y:number,u:number)=>x+(y-x)*u;
type Paint=string|CanvasGradient;

// A small top-down simulation for the manual. Timing is illustrative and separate from combat.
export function drawing(canvas:HTMLCanvasElement,role:Role){
  const c=canvas.getContext('2d')!;
  const color=ROLES[role].color,sign=new Path2D(rolePaths[role]);
  const bg=c.createLinearGradient(0,0,90,224);
  bg.addColorStop(0,'#174663');bg.addColorStop(1,'#0a2237');
  c.scale(2,2);
  c.lineCap='round';c.lineJoin='round';
  function rect(x:number,y:number,w:number,h:number,fill:Paint,r=0){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
  }
  function line(x:number,y:number,a:number,b:number,tint:string,width=2){
    c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.lineWidth=width;c.strokeStyle=tint;c.stroke();
  }
  function circle(x:number,y:number,r:number,fill:Paint,stroke?:string,width=2){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=fill;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
  }
  function glow(x:number,y:number,r:number,tint:string){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,tint);g.addColorStop(1,tint.slice(0,7)+'00');circle(x,y,r,g);
  }
  function field(){
    rect(0,0,400,224,bg);
    for(let i=0;i<400;i+=25){
      line(i,0,i,224,'#acf2ff0c',1);
      if(i<224)line(0,i,400,i,'#acf2ff0c',1);
    }
    for(let i=0;i<130;i++)circle((i*113)%399,(i*i*97)%221,i%3*.6,'#caffff22');
    for(const [x,y] of [[-13,10],[14,-6],[374,167],[349,195],[6,178]]){
      rect(x,y+4,30,27,'#041724',5);rect(x,y,30,27,'#416983',5);
      rect(x+2,y+1,26,4,'#95bbc9',2);line(x+6,y+21,x+23,y+9,'#335873',3);
    }
  }
  function tank(x:number,y:number,tint:string=color,size=1,yaw=0,alpha=1,twin=false,extension=0){
    c.save();c.translate(x,y);c.rotate(yaw);c.scale(size,size);c.globalAlpha*=alpha;
    rect(-28,-19,56,45,'#0006',8);
    for(const side of [-1,1]){
      const j=side*17-6;
      rect(-28,j,55,12,'#051c30',4);
      for(let i=-24;i<=23;i+=6)rect(i,j+1,4,10,'#4c667b',1);
      rect(-25,j+4,47,4,tint,1);
    }
    rect(-23,-16,47,32,tint,5);rect(-23,-15,42,4,'#ffffff60',2);
    rect(-22,10,45,6,'#00193148',2);
    for(const side of [-1,1])rect(19,side*11-2,5,4,'#ffe7a1',1);
    for(const i of [-17,-13,-9])rect(i,-8,2,16,'#10293c88');
    if(role==='assault'&&tint===color){
      const front=26+6*extension,back=-26-4*extension;
      rect(front-3,-21,7,42,'#10283e',3);
      rect(front,-20,3,40,twin?'#57ffec':'#51afac',2);
      for(const s of [-1,1]){
        const track=s*(21+6*extension);
        rect(-26,track-3,53,7,'#10283e',2);
        for(let i=-1;i<=1;i++)rect(i*17-6,track-1,13,3,twin?'#ffb338':'#ba8546',1);
      }
      rect(back-4,-11,10,22,'#10283e',2);
      for(let i=-1;i<=1;i++)line(back-1,i*6+1,back+3,i*6-1,twin?'#ff3942':'#ca5148',3);
    }
    circle(0,0,15,'#052133');
    for(const d of twin?[-7,7]:[0]){
      rect(9,d-4,26,8,'#061a2a',2);rect(11,d-3,25,4,'#a4c0cc',2);
      rect(31,d-5,10,10,hot,2);rect(37,d-3,4,6,'#2e3b4b',1);
    }
    rect(-11,-12,23,24,'#031a32',6);
    if(tint===color){
      c.save();c.rotate(-yaw);c.scale(.8,.8);c.translate(-12,-12);
      c.strokeStyle=tint;c.lineWidth=3;c.stroke(sign);c.restore();
    }else circle(1,0,7,tint);
    c.restore();
  }
  function foe(x:number,y:number,scale=.77){tank(x,y,enemy,scale,Math.PI)}
  function health(x:number,y:number,amount:number,tint=mint){
    rect(x-23,y,46,7,'#031629',3);rect(x-21,y+2,42*clamp(amount),3,tint,1);
  }
  function blast(x:number,y:number,u:number,tint=hot,r=45){
    if(u<0||u>=1)return;
    c.save();c.globalAlpha*=1-u;
    glow(x,y,r,tint);circle(x,y,2+r*u,'#ffffff09',tint,3*(1-u)+.5);
    for(let i=0;i<11;i++){
      const dx=Math.cos(i*2.4),dy=Math.sin(i*2.4),v=(.7+i%3*.2)*r*u;
      line(x+v*dx,y+v*dy,x+(v+5)*dx,y+(v+5)*dy,'#fff3ce',2);
    }
    c.restore();
  }
  function fire(x:number,y:number,a:number,b:number,u:number,tint=hot,r=26){
    const f=clamp(u*1.55),px=mix(x,a,f),py=mix(y,b,f);
    if(f<1){
      glow(px,py,16,tint);
      line(mix(x,a,clamp(f-.19)),mix(y,b,clamp(f-.19)),px,py,tint,4);
      circle(px,py,2.6,'white');
    }
    blast(a,b,(u-.65)/.35,tint,r);
  }
  function heal(x:number,y:number,t:number){
    const u=t%1;
    c.save();c.globalAlpha*=Math.sin(u*Math.PI);
    const py=y-u*32;
    glow(x,py,15,mint);line(x-5,py,x+5,py,mint,3);line(x,py-5,x,py+5,mint,3);c.restore();
  }
  function drone(x:number,y:number){
    c.save();c.translate(x,y);
    for(const j of [-1,1])for(const k of [-1,1]){
      line(0,0,j*12,k*9,'#8ed4df',3);
      circle(j*12,k*9,6,'#123346','#9cebff',1.4);
      line(j*12-5,k*9,j*12+5,k*9,'#e2fbff',1);
    }
    rect(-8,-7,16,14,'#06253b',4);line(-4,0,4,0,mint,2);line(0,-4,0,4,mint,2);c.restore();
  }
  function bolt(x:number,y:number,a:number,b:number,t:number){
    line(x,y,a,b,'#66b6ff48',10);
    let px=x,py=y;
    for(let i=1;i<=7;i++){
      const d=i===7?0:Math.sin(i*4+Math.floor(t*30))*9;
      const xx=mix(x,a,i/7)+d,yy=mix(y,b,i/7)-d*.7;
      line(px,py,xx,yy,'#79c6ff',4);line(px,py,xx,yy,'white',1.6);px=xx;py=yy;
    }
  }
  return {c,color,field,rect,line,circle,glow,tank,foe,health,blast,fire,heal,drone,bolt};
}
function scene(canvas:HTMLCanvasElement,role:Role,lesson:Lesson){
  const {c,color,field,rect,line,circle,glow,tank,foe,health,blast,fire,heal,drone,bolt}=drawing(canvas,role);
  const passive=lesson==='passive',ultimate=lesson==='power';
  function guardian(t:number){
    if(ultimate){
      const x=181,y=108,warm=ease((t-.25)/.46),open=ease(t/.14)*(1-ease((t-.76)/.18));
      const heat=`rgb(255,${Math.round(184-110*warm)},76)`;
      tank(x,y);foe(340,75);foe(49,132,.68);
      if(open>0){
        for(let j=0;j<8;j++){
          c.save();c.translate(x,y);c.rotate(j*tau/8);c.translate(0,-90+open*60);
          c.globalAlpha=open;rect(-14,-7,28,16,'#11283d',3);
          rect(-12,-6,24,11,'#7195b0',2);rect(-9,-7,18,3,color,2);c.restore();
        }
        c.save();c.globalAlpha=open;
        rect(x-27,y-24,54,49,'#3b617d',9);rect(x-21,y-20,42,40,'#27475d',7);
        rect(x-6,y-20,12,22,'#8daab7',2);circle(x,y-18,7,'#142335');
        circle(x,y-18,4,t*18%2<1?enemy:'white');
        const g=c.createRadialGradient(x,y,15,x,y,81);
        g.addColorStop(0,'#9bebff11');g.addColorStop(1,`rgba(${80+175*warm},${196-135*warm},${255-215*warm},.56)`);
        circle(x,y,81,g,warm>.4?heat:ice,3);
        if(warm>.65){
          c.globalAlpha=open*ease((warm-.65)/.35);
          for(let j=0;j<7;j++){
            c.save();c.translate(x,y);c.rotate(j*tau/7);
            line(81,0,65,4,'#fff3c4');line(65,4,55,-2,'#ffd187');
            line(65,4,58,13,'#ffd187',1);line(55,-2,38,7,'#ffd187',1);c.restore();
          }
        }
        c.restore();
        const pulse=t*5%1;
        if(pulse<.5)fire(312,75,260,93,pulse*2,hot,16);
        else fire(260,93,321,75,pulse*2-1,ice,18);
      }
      blast(x,y,(t-.11)/.24,ice,111);blast(x,y,(t-.72)/.28,'#ff7844',183);
      return;
    }
    const y=103+Math.sin(t*tau)*12;
    tank(58,y+30,'#87ecbc',.68);tank(136,y);
    foe(335,72);foe(320,158);
    if(passive){
      for(let j=0;j<3;j++){
        const px=57+j*25;
        line(px,119,px+10,106,ice,3);line(px+10,106,px+20,119,ice,3);
      }
      fire(292,158,72,y+29,t*3%1,hot);health(58,y-5,.98-.23*t);
      glow(58,y+30,43,'#65caff55');
    }else{
      const span=63*(.24+.76*ease(t/.1));
      for(const w of [23,12,3]){
        c.beginPath();c.moveTo(188,y-span);c.quadraticCurveTo(225,y,188,y+span);
        c.lineWidth=w;c.strokeStyle=w===3?'#d9ffff':w===12?'#4de0ff80':'#22cfff2e';c.stroke();
      }
      for(let i=0;i<5;i++)line(195,y+(i-2)*span*.39,206,y+(i-2)*span*.39,'#defdff80',1);
      fire(305,72,203,y-17,t*4%1);fire(290,158,202,y+28,(t*4+.44)%1);
    }
  }
  function assault(t:number){
    const charging=!passive&&!ultimate;
    const x=passive?53+170*ease(t):ultimate?60+90*ease((t-.67)/.33):69;
    const target=323;
    if(ultimate){
      for(const offset of [-14,14])line(x-22,108+offset,8,108+offset,'#ffb45090',4);
    }
    tank(x,108,color,1,0,1,ultimate,ultimate?ease(t*8):0);
    foe(target,108,1.12);
    if(charging){
      foe(205,108,.65);
      const f=ease(t/.48);
      if(t<.5){
        glow(x+41,108,14+24*f,hot);circle(x+41,108,4+f*5,'#fff4cc');
        line(x,67,x+48,67,'#06192b',7);line(x,67,x+48*f,67,hot,4);
      }else{
        const end=mix(x+41,372,clamp((t-.5)*5));
        c.save();c.globalAlpha=1-ease((t-.69)/.13);
        line(x+41,108,end,108,'#ffa83688',16);line(x+41,108,end,108,'#fffae4',5);c.restore();
        blast(205,108,(t-.57)/.21);blast(302,108,(t-.64)/.32,hot,55);
        if(t>.64){
          rect(294,94,10,28,'#ff8a3a',3);
          rect(298+20*ease((t-.64)/.2),82-33*ease((t-.64)/.2),11,24,'#bdced8',3);
        }
      }
    }else{
      fire(x+40,ultimate?101:108,297,108,t*(ultimate?9:4)%1,hot,passive?16+t*24:29);
      if(ultimate)fire(x+40,115,297,119,(t*9+.5)%1);
      c.save();
      rect(0,175,400,49,'#071c2edb');
      c.textAlign='center';c.font='bold 16px system-ui';
      for(const [side,name,at,tint] of [['front','Лоб',66,'#6dfff1'],['left','Борт',200,'#ffbf63'],['rear','Корма',334,'#ff8177']] as const){
        const delta=Math.round((armorMultiplier(side,ultimate)-1)*100);
        const sign=delta<0?'−':delta>0?'+':'';
        c.fillStyle=tint;c.fillText(name+' '+sign+Math.abs(delta)+'%',at,211);
        if(side==='front')line(at-18,186,at+18,186,tint,4);
        else for(let i=-1;i<=1;i++){
          const a=at+i*13;
          if(side==='rear')line(a-2,189,a+2,183,tint,4);
          else line(a-3,186,a+3,186,tint,4);
        }
      }
      c.restore();
    }
    health(target,65,charging?(t>.64 ? 0.45 : 1):1-.82*t,enemy);
  }
  function engineer(t:number){
    const x=288,y=110;
    tank(passive||ultimate?81:212-131*ease(t*3),110);
    const u=ultimate?ease((t-.17)/.25):t;
    tank(x,y,'#79ceff',.9,-.22,ultimate ? 0.36+u*.64 : 1);
    const recall=!ultimate&&!passive&&t>.58;
    if(!passive&&!ultimate&&!recall){
      const w=85+Math.sin(t*22)*4;
      rect(x-38-w,y-62,w*2,124,'#4affbc18',20);
      for(const j of [-1,1])for(const k of [-1,1]){
        const a=x-38+j*w,b=y+k*62;
        line(a,b,a-16*j,b,mint,3);line(a,b,a,b-16*k,mint,3);
      }
      line(x-72,110,x-28,110,mint,3);
      rect(x-86,96,28,28,'#165a58',6);line(x-79,110,x-65,110,mint,5);line(x-72,103,x-72,117,mint,5);
    }else{
      for(let j=0;j<(ultimate?2:1);j++){
        const px=recall?mix(x-72,x-6,ease((t-.58)/.28)):mix(135,220,ease(t*4))+6*Math.cos(t*14);
        const py=(j?152:66)+6*Math.sin(t*15);
        line(px,py,x,y,'#8fffd460',7);line(px,py,x,y,mint);
        drone(px,py);
      }
    }
    if(ultimate&&t<.29){line(x-8,y-8,x+8,y+8,enemy,4);line(x+8,y-8,x-8,y+8,enemy,4)}
    health(x,y-36,ultimate ? 0.65*u : 0.25+.75*t);
    heal(x+36,y,t*4);heal(x-15,y+60,t*4+.55);
  }
  function scout(t:number){
    const x=332;
    foe(x,107);
    if(ultimate){
      tank(93,107,color,1,0,.4);
      for(const [j,y] of [49,107,166].entries()){
        const px=153+30*Math.sin(t*6+j);
        tank(px,y,color,.78,(107-y)*.005,.8);
        fire(px+29,y,x-16,107,(t*4+j*.35)%1,color,18);
      }
    }else if(passive){
      tank(72,69,color,.9,.15);tank(75,152,'#8eebbf',.85,-.17);
      fire(110,74,x-15,107,t*3%1,color);fire(107,147,x-15,107,(t*3+.6)%1,hot);
    }else{
      const u=ease((t-.49)/.13);
      line(66,107,211,107,'#b28aff66',4);
      tank(mix(66,210,u),107);tank(mix(210,66,u),107,color,.95,0,.45);
      fire(x-30,107,mix(226,85,u),107,t*4%1);
      if(t>.44)blast(210,107,(t-.44)*4,color,40);
    }
    if(t>.16){
      for(const j of [-1,1])for(const k of [-1,1]){
        const a=x+j*30,b=107+k*28;
        line(a,b,a-j*10,b,color,3);line(a,b,a,b-k*10,color,3);
      }
      health(x,68,1-.67*t,enemy);
    }
  }
  function artillery(t:number){
    tank(56,150,color,.88,-.29);
    const points=[[219,101],[323,81],[285,157]];
    if(ultimate&&t>=.5){
      const u=(t-.5)*2,x=264,y=120,n=Math.min(3,Math.floor(u*4.6)+1);
      foe(x,y,1.12);
      for(let i=0;i<n;i++){
        const a=u*4.6-i;
        fire(90,139,x,y,a,hot,27);
        if(a>.64)rect(x-25+i*18,y+31,14,6,hot,2);
      }
      for(let i=0;i<7;i++){
        const a=i*tau/7+u*4;
        circle(x+Math.cos(a)*27,34+Math.sin(a)*9,19,'#465e76');
      }
      glow(x,44,18+12*n,ice);
      if(u>.71){
        for(const dx of [-20,0,20])bolt(x+dx,37,x,y,u+dx);
        blast(x,y,(u-.71)/.29,hot,93);
      }
      return;
    }
    for(const [x,y] of points)foe(x,y,.67);
    if(ultimate){
      t*=2;
      const n=Math.min(3,Math.floor(t*5)+1);
      for(let i=0;i<n;i++){
        const [x,y]=points[i];
        line(x-14,y,x-14,y-26,hot,4);glow(x-14,y-26,15,ice);
        if(i===n-1)bolt(x-25,0,x-14,y-26,t);
        if(t>.63){
          if(i){const [a,b]=points[i-1];bolt(x-14,y-26,a-14,b-26,t);}
          blast(x,y,(t-.64)*3,ice);
        }
      }
    }else if(passive){
      const u=t*2%1,f=clamp(u*1.6),x=mix(91,219,f),y=mix(139,101,f)-Math.sin(Math.PI*f)*88;
      glow(x,y,17,hot);circle(x,y,5,'#ffe7b1');
      blast(219,101,(u-.62)/.38,hot,90);
    }else{
      const x=217+98*ease((t-.4)/.27);
      if(t*7%1<.65)bolt(x,40,x,107,t);
      glow(x,108,56,ice+'66');
      for(const [dx,dy,r] of [[-36,0,20],[-12,-8,26],[17,-10,21],[38,1,16],[0,5,24]]){
        circle(x+dx,40+dy+4,r,'#20324b');
        circle(x+dx,40+dy,r,'#506a84');
      }
      blast(x,107,t*5%1,ice,36+t*24);
    }
  }
  const paint={guardian,assault,engineer,scout,artillery}[role];
  return (t:number)=>{field();paint(t)};
}
export function runDemo(container:HTMLElement,role:Role,lesson:Lesson){
  const canvas=container.querySelector('canvas')!;
  return animateDemo(canvas,scene(canvas,role,lesson));
}

export function animateDemo(container:HTMLElement,draw:(phase:number)=>void){
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const duration=5200,frames=duration*30/1000;
  // With reduced motion, cycle through four stills including the impact.
  const stills=[.12,.38,.67,.86];
  let start:number|undefined,last=-1;
  function paint(elapsed:number){
    const phase=(elapsed%duration)/duration;
    const time=motion.matches?stills[Math.floor(phase*stills.length)]:Math.floor(phase*frames)/frames;
    if(time!==last){draw(time);last=time}
  }
  function tick(now:number){
    if(!container.isConnected||container.closest('[hidden]'))return;
    start??=now;
    paint(now-start);
    frame=requestAnimationFrame(tick);
  }
  paint(0);
  let frame=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(frame);
}
