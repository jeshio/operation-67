import type { Side } from './evolutions';
import { drawing,ease,hot,ice,mint,enemy,tau } from './role-demo';
import type { GrowthWave } from './role-growth';
import type { Role } from './roles';

// Side-by-side sketches use the same clock. At 60 each shows the branch and its "67" effect.
export function growthScene(canvas:HTMLCanvasElement,role:Role,stage:GrowthWave,side:Side){
  const {c,color,field,line,circle,rect,tank,foe,glow,fire,blast,bolt,health,heal,drone}=drawing(canvas,role);
  const right=side===1,ally='#92d7ff',y=62;
  let wave=stage;
  function slow(x:number,v:number,t:number){
    glow(x,v,45,'#76cbff80');
    for(let i=0;i<6;i++){
      const a=i*tau/6+t*.6,dx=Math.cos(a),dy=Math.sin(a);
      line(x+dx*18,v+dy*18,x+dx*29,v+dy*29,ice,2);
      for(const d of [-1,1])line(x+dx*23,v+dy*23,x+dx*18-dy*d*5,v+dy*18+dx*d*5,ice,2);
    }
  }
  function repair(x:number,v:number,t:number){
    heal(x+22,v,t*3);heal(x-22,v+7,t*3+.5);health(x,v+30,.3+.7*t);
  }
  function target(x:number,v:number){
    for(const j of [-1,1])for(const k of [-1,1]){
      line(x+26*j,v+23*k,x+15*j,v+23*k,hot,3);
      line(x+26*j,v+23*k,x+26*j,v+13*k,hot,3);
    }
  }
  function sweep(x:number,v:number,t:number,tint:string){
    c.save();c.globalAlpha=1-t;
    circle(x,v,20+110*t,tint+'22',tint,4);
    c.restore();
  }
  function guardian(t:number){
    const u=t*2%1;
    if(wave===20){
      tank(169,y);circle(169,y,49,'#7ae9ff36',color,3);
      const x=right?235+86*ease((u-.21)*3):320;
      for(const v of [35,89]){
        foe(x,v);
        if(right)blast(x-15,v,(u-.26)*3,hot,21);
        else fire(x-32,v,227,v,u,ice);
      }
      sweep(169,y,u,right?hot:ice);return;
    }
    const remote=wave===50&&!right,relay=wave===50&&right;
    const x=remote?263:189;
    const span=wave===10&&!right?21+36*ease(u*3):39;
    const push=wave===10&&right;
    const f=push?236+84*ease((u-.16)*2.5):wave===15&&!right?297-64*ease(t):314;
    tank(remote?67:113,y,color,.92);
    foe(f,y);
    if(remote)target(x,y);
    if(wave===15){
      if(right)repair(113,y,t);
      else slow(f,y,t);
    }
    if(relay&&t>.55){
      circle(113,y,40,'#70ffc432',mint,3);
      fire(f-32,y,155,y,t*4%1,mint);return;
    }
    for(const width of [18,7,2]){
      c.beginPath();c.moveTo(x,y-span);c.quadraticCurveTo(x+22,y,x,y+span);
      c.lineWidth=width;c.strokeStyle=width===18?'#4dcbff33':width===7?'#46b6ee':'#d6fcff';c.stroke();
    }
    if(wave===30){
      if(right){if(u<.65)bolt(x+12,y,f-20,y,t);blast(f,y,u,ice,38)}
      else for(const v of [33,62,91])fire(295,v,239,v,(u+v/120)%1,ice);
    }else if(push){
      c.save();c.globalAlpha=1-ease((u-.48)*3);
      for(const d of [0,13]){
        const p=f-58+d;
        line(p,y-17,p+10,y,ice,4);line(p,y+17,p+10,y,ice,4);
      }
      c.restore();
    }else if(wave!==15||right)fire(f-30,y,x+12,y,t*4%1);
  }
  function assault(t:number){
    const u=t*2%1;
    const twin=wave===20;
    tank(64,y,color,.92,0,1,twin);
    if(wave===10&&!right){
      foe(316,y);fire(101,y,295,y,(3*t+6*t*t)%1);health(316,28,1-.9*t,enemy);return;
    }
    if(twin){
      if(right){
        foe(318,y,1.2);foe(204,28,.56);target(318,y);
        fire(100,y-6,295,y,t*5%1);fire(100,y+6,295,y,t*5%1,hot);
      }else{
        foe(156,y);sweep(64,y,u,hot);blast(154,y,(u-.54)*3,hot,30);repair(64,y,t);
      }
      return;
    }
    const impact=wave===15||wave===50&&right;
    if(impact){
      foe(204,y);fire(101,y,190,y,Math.min(1,u*2));
      if(wave===15){
        for(const d of [-1,1]){
          const pull=right?0:ease((u-.32)*2.2);
          const x=321-77*pull,v=y+d*(33-10*pull);
          foe(x,v,.63);
          if(right&&u>.32)fire(204,y,x-10,v,(u-.32)*1.5);
          if(!right&&u>.32)line(x-18,v,213,y,'#ffbf7099',3);
        }
      }else blast(204,y,(u-.62)*2.7,hot,64);
      return;
    }
    const px=100+282*ease(u*1.2);
    for(const x of [171,252,333]){
      foe(x,y,.67);
      const hit=(px-x)/82;
      blast(x,y,hit,hot,25);
      if(wave===30&&right&&px>x)slow(x,y,t);
    }
    if(wave===30&&!right)repair(64,y,u);
    if(wave===50)for(let x=122;x<px;x+=40)blast(x,y,(px-x)/160,hot,42);
    line(Math.max(99,px-73),y,px,y,'#ff973d99',12);
    line(Math.max(99,px-73),y,px,y,'#ffe7ad',4);glow(px,y,20,hot);
  }
  function engineer(t:number){
    const u=t*2%1;
    if(wave===20||(wave===50||wave===10)&&right){
      tank(68,y);
      if(wave===10){
        glow(165,y,44,'#64ffc282');
        rect(150,y-15,30,30,'#194d4d',6);
        line(156,y,174,y,mint,4);line(165,y-9,165,y+9,mint,4);
      }
      const x=wave===10?206+26*Math.sin(t*tau):166+24*Math.sin(t*tau);
      drone(x,y+10*Math.cos(t*tau));
      if(wave===20&&!right){
        tank(309,y,ally,.89);repair(309,y,t);
        fire(x+16,y,282,y,t*3%1,mint);
      }else{
        const split=wave!==10;
        for(const v of split?[33,91]:[y]){
          foe(317,v,.75);
          if(split&&u<.6)bolt(x+10,y,302,v,t);
          else if(!split)fire(x+13,y,292,v,t*4%1);
        }
      }
      return;
    }
    const escort=wave===15&&!right,remote=wave===15&&right;
    const x=escort?109+141*ease(t):remote?255:179;
    const p=escort?x-49:79;
    tank(p,y);
    if(remote)target(x,y);
    glow(x,y,58,'#64ffc282');
    rect(x-17,y-16,34,32,'#194d4d',6);
    line(x-10,y,x+10,y,mint,5);line(x,y-10,x,y+10,mint,5);
    if(wave===30){
      foe(313,y);
      if(right)slow(313,y,t);else fire(279,y,x+19,y,t*4%1,mint);
    }else if(wave===50){
      const a=252+49*ease(u*4);
      tank(a,y,ally,.79);health(a,94,u,ice);
      for(const v of [50,64,78])line(a-53,v,a-24,v,ice,2);
    }else{
      if(!escort)tank(x+65,y,ally,.78);
      repair(escort?p:x+65,y,wave===10?Math.min(1,t*2):t);
      heal(x,43,t*3);
    }
  }
function scout(t:number){
    const u=t*2%1;
    const project=wave===30&&!right;
    const x=project?249:185;
    const hide=wave===50&&!right;
    const flash=wave===15&&!right&&u>.63;
    const lure=wave===50&&right;
    const f=lure?335-ease(t)*111:project?343:313;
    tank(74,y,color,.88,0,hide ? 0.36 : 1);
    foe(f,y);
    if(!flash)tank(x,y,color,.92,0,(.52+.12*Math.cos(t*tau*3))*(project?ease((u-.18)*5):1));
    if(wave===10&&right){
      health(x,94,1-t,color);
      fire(x+34,y,f-21,y,t*4%1,color);
    }else if(wave===15){
      if(right)fire(f-31,y,x+26,y,t*4%1,color);
      else if(flash)blast(x,y,(u-.63)*2.7,color,79);
    }else if(wave===30){
      if(right)repair(74,y,t);
      else{
        target(x,y);
        if(u<.33)fire(107,y,x-20,y,u*3,color,33);
        if(u>.4)fire(x+36,y,f-18,y,(u-.4)*1.65,color,19);
      }
    }else if(hide){
      for(let i=0;i<9;i++){
        const a=36+(i*23+60*t)%149;
        line(a,32+8*i,a+25,32+8*i,'#c7b2ff8c',2);
      }
    }else if(lure){
      for(const v of [26,98]){
        foe(f+32,v,.54);line(f+8,v,x+24,y,'#cab2ff8c',2);
      }
    }else if(wave===20&&right){
      fire(x+34,y,f-22,y,t*4%1,color);
      blast(x,y,u,color,68);
    }else{
      slow(f,y,t);
      if(wave===20)sweep(x,y,u,color);
    }
  }
  function artillery(t:number){
    const u=t*2%1,drift=ease(t)*95;
    const follow=wave===15&&!right,wind=wave===15&&right;
    const x=follow?191+drift:208;
    const out=wave===50&&right;
    tank(54,77,color,.79,0);
    if(wave===30&&!right){
      tank(x,80,ally,.78);repair(x,80,t);
    }else{
      foe(x,81,.74);
      if(wave===10&&!right)target(x,81);
    }
    if(wind||wave===30&&right||wave===20&&!right||out){
      const f=335-(wind?ease(t)*84:0);
      foe(f,56,.7);
      if(out)slow(f,56,t);
      else if(wind)line(f-19,56,x+14,80,'#ffb29b78',3);
      else if(u<.68)bolt(x,81,f,56,t);
    }
    if(wave===50)fire(86,77,out?318:x-18,out?55:81,u);
    if(u<.57)bolt(x,27,x,78,t);
    if(right&&(wave===10||wave===20)){
      sweep(x,77,u,ice);slow(x,81,t);
    }else if(wave===50&&!right)blast(x,81,(u-.75)*4,hot,57);
    else blast(x,81,u,ice,28);
    for(const [dx,dy,r] of [[-29,4,15],[-11,-1,19],[9,2,17],[29,6,13]]){
      circle(x+dx,23+dy,r,'#293d53');circle(x+dx,18+dy,r,'#637b95');
    }
  }
  const paint={guardian,engineer,scout,assault,artillery}[role];
  return (t:number)=>{
    field();
    if(stage===60)wave=t<.5?10:20;
    paint(stage===60?t*2%1:t);
  };
}
