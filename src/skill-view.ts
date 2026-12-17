import { landing,swapWindow,SWAP } from './scout';
import { previewRun } from './assault';
import type { Simulation,Point,Enemy } from './simulation';
import type { StreetMeshes } from './street-models';
import type { AimArea } from './zone-view';
import { playerFlightTime } from './artillery';
import { limitTarget,skillRadius,primaryRadius } from './skills';
import { PAIRS } from './pairings';
import { shieldRadius } from './roles';
import { canChain,COMBO_RANGE } from './combo';

const colors={guardian:0x58ddff,engineer:0x46ffaf,scout:0xd19aff,assault:0xff963a,artillery:0x826bff};

// A short trail between participants, using the existing instanced light pool.
function paintCombo(b:StreetMeshes,s:Simulation,still:boolean){
  const me=s.player,k=me.kit,now=s.elapsed;
  if(!k||!s.allies||me.hp<=0||s.breakTime||s.opening)return;
  const link=k.link;
  const hit=link&&now-link.at<.72;
  if(!hit&&now<k.next)return;
  for(const ally of s.allies){
    if(ally.id===me.id||ally.hp<=0||ally.netInactive||!ally.kit)continue;
    if(hit){
      if(link.caster!==me.id?ally.id!==link.caster:
        ally.kit.link?.caster!==me.id||ally.kit.link.at!==link.at)continue;
    }else if(!canChain(me,ally,now)||now-ally.kit.last>.7)continue;
    const dx=ally.x-me.x,dz=ally.z-me.z,length=Math.hypot(dx,dz);
    if(length<2.6||length>COMBO_RANGE+2)continue;
    const yaw=Math.atan2(dx,dz),step=(length-2.2)/7;
    const phase=still?.5:(now-(hit?link.at:ally.kit.last))/.7;
    for(let i=0;i<7;i++){
      const u=(i+.5)/7,f=(1.1+step*(i+.5))/length;
      const bright=Math.abs((hit?u:1-u)-phase)<.16;
      const width=bright?.19:.09;
      b.put('lit',bright?0xfff9db:hit?0x70ffda:0xffbc41,me.x+dx*f,.48,me.z+dz*f,width,.08,step*.68,yaw);
    }
  }
}
// The cursor and translucent preview must agree, including the range clamp.
export function aimArea(s:Simulation,aim:Point,preview:boolean):AimArea{
  const t=s.player,role=t.role,center=limitTarget(t,aim);
  if(role==='guardian'&&t.kit?.mods[50]===0)return {center,r:skillRadius(t,s.wave),color:colors.guardian,
    wallAngle:Math.atan2(center.x-t.x,center.z-t.z)};
  if(role&&t.kit&&(role!=='artillery'||preview))return {center,r:skillRadius(t,s.wave),color:colors[role]};
  return {center,r:primaryRadius(t),color:t.kit?.storm?.wide?0x9cf6ff:0xffdc68};
}

function cursor(b:StreetMeshes,p:Point,r:number,color:number){
  for(const side of [-1,1])for(const arm of [-1,1]){
    const x=side*(r-.16),z=arm*.18;
    b.put('lit',color,p.x+x*.76+z*.65,.24,p.z-x*.65+z*.76,.16,.09,.56,.71+side*arm*.75);
  }
  for(const a of [.71,.71+Math.PI/2])b.put('lit',0xffffff,p.x,.24,p.z,.12,.08,1.05,a);
}

export function paintSkills(b:StreetMeshes,s:Simulation,still:boolean,aim?:AimArea){
  const time=still?0:s.elapsed;
  paintCombo(b,s,still);
  // Only the driver sees the available route. The last arrow is the actual
  // stopping point, which may be short of the explosion or a solid obstacle.
  const end=previewRun(s);
  if(end){
    const p=s.player,dx=end.x-p.x,dz=end.z-p.z;
    const yaw=Math.atan2(dx,dz),steps=Math.max(1,Math.floor(Math.hypot(dx,dz)/1.23));
    for(let i=1;i<=steps;i++){
      const lit=still?i===steps:i===1+Math.floor(time*6)%steps;
      for(const side of [-1,1]){
        const x=p.x+dx*i/steps+.23*side*Math.cos(yaw);
        const z=p.z+dz*i/steps-.23*side*Math.sin(yaw);
        b.put('lit',0x8d3613,x,.18,z,.29,.07,.84,yaw-side*.91);
        b.put('lit',lit?0xfffee3:0xffbf39,x,.245,z,.17,.069,.68,yaw-side*.91);
      }
    }
  }
  function circle(p:Point,r:number,c:number,h=.16){b.put('ring',c,p.x,h,p.z,r,1,r);}
  if(aim&&!s.breakTime&&aim.wallAngle===undefined)cursor(b,aim.center,aim.r,aim.color);
  for(const e of s.enemies)if((e.chilled??0)>s.elapsed){
    for(const side of [-1,1])b.put('lit',0x71ffff,e.x+side*.9,.55,e.z-side*.82,.27,1.12,.28,.71,0,-side*.29);
  }
  const players=s.allies??[s.player];
  const mirrors=s.expedition?.eclipse&&s.enemies.filter(e=>e.shade?.type==='echo');
  for(const t of mirrors?.length?[...players,...mirrors]:players){
    if(t.hp<=0)continue;
    const echo=(t as Enemy).shade;
    if(!echo&&(t.chilled??0)>s.elapsed)circle(t,1.3,0x83f8ff);
    if(!echo&&s.expedition?.eclipse?.marked?.id===t.id)circle(t,1.52,0xff2063,.23);
    const a=t.cast;
    if(a){
      const left=Math.max(0,a.until-s.elapsed)/(a.echo ? .2 : playerFlightTime(s.pvp));
      if(!echo&&t.id<0&&t.role==='artillery'&&t.kit&&!s.pvp){
        // Four paired dashes close in on the landing point. Hostile warnings stay red.
        for(let j=0;j<4;j++){
          const angle=.71+j*Math.PI/2,dx=Math.sin(angle),dz=Math.cos(angle);
          b.put('lit',0x8863ff,a.x+a.r*dx,.18,a.z+a.r*dz,.9,.09,.18,angle);
          const marker=still?.5:Math.min(1,left);
          b.put('lit',0xffdc69,a.x+a.r*dx*marker,.23,a.z+a.r*dz*marker,.24,.14,.44,angle);
        }
      }else{
        circle(a,a.r,0xff5544);circle(a,Math.max(.15,left*a.r),0xffec94,.21);
      }
    }
    const k=t.kit,role=t.role;
    if(!k||!role)continue;
    const color=echo?0xff2055:role==='artillery'&&k.spec===1?0x79ffff:colors[role];
    if(echo){
      if(echo.primeUntil){
        const left=Math.max(0,echo.primeUntil-s.elapsed);
        circle(t,1.5+left,0xffcb73,.24);
        for(let i=0;i<6;i++){
          const a=time*2+i*Math.PI/3;
          b.put('lit',i%2?color:0xffe6a3,t.x+Math.sin(a)*1.6,1.8-left*.6,t.z+Math.cos(a)*1.6,.15,1.2,.15);
        }
      }
      if(echo.power&&role==='guardian')circle(t,shieldRadius(t),color);
      if(k.combo>1&&s.elapsed-k.last<4)circle(t,1.32,0xff9647);
    }
    for(const link of k.bonds??[]){
      if(link.until<=s.elapsed)continue;
      // Support pairs are already visible on the allies receiving their effects.
      const index=link.index;
      if(index===0||index===2||index===4)continue;
      const c=PAIRS[index][4],center=index===8||index===9?link:t;
      for(const side of [-1,1]){
        const lift=(time*1.6+(side>0?.5:0))%1;
        b.put('lit',c,center.x+side*1.07,.45+lift*1.4,center.z-side*.91,.13,.33,.13,.71,0,-side*.24);
      }
    }
    if(k.echo){
      if(echo)circle(k.echo,k.echo.r,0xffd075);
      else for(let i=-1;i<=1;i++)b.put('lit',0xffd075,k.echo.x+i*.55,1.8+Math.sin(time*6+i)*.4,k.echo.z,.17,.66,.17);
    }
    if(k.phantom&&echo){
      const p=k.phantom;
      if(echo)circle(p,p.r,color);
      for(const dx of [-.7,0,.7])b.put('lit',color,p.x+dx,dx ? .48 : 1,p.z,.46,.54,1.72);
    }
    if(echo&&echo.power&&s.wave>20&&k.spec!==undefined){
      const n=s.wave>60?6:3;
      for(let i=0;i<n;i++){
        const a=i*Math.PI*2/n+time*2;
        b.put('lit',i%2?color:0xffdf83,t.x+1.6*Math.sin(a),1.25+.35*Math.cos(a*2),t.z+1.6*Math.cos(a),.45,.16,.18,a);
      }
    }
    const f=k.field;
    if(!f||f.until<=s.elapsed)continue;
    if(echo&&role==='assault')continue; // Actual incoming rockets own the warning circles.
    const age=s.elapsed-k.last,left=f.until-s.elapsed;
    if(echo)circle(f,f.r,color);
    if(role==='assault'){
      // Each arc keeps its launch point while the driver moves. Later salvos
      // start at their own origin, including after the first hit unlocks a rush.
      const start=f.launch??t,dx=f.x-start.x,dz=f.z-start.z;
      const u=still?.55:Math.max(.06,Math.min(1,1-(k.pulse-s.elapsed)/(age<.34?.34:.31)));
      const yaw=Math.atan2(dx,dz),range=Math.hypot(dx,dz);
      const height=Math.min(3.6,1.25+range*.18);
      for(let lane=-1;lane<=1;lane++){
        for(let j=0;j<8;j++){
          const v=u-j*.039;
          if(v<0)break;
          const arc=4*v*(1-v),spread=lane*(.72*(1-v)+arc*1.37);
          const x=start.x+dx*v+Math.cos(yaw)*spread,z=start.z+dz*v-Math.sin(yaw)*spread;
          const lift=1.65*(1-v)+.28*v+arc*height;
          const pitch=Math.atan2(1.37-4*height*(1-2*v),Math.max(2,range));
          const width=.31-j*.035;
          b.put('lit',j===0?0xffffda:j<3?0xffcc51:0xff7229,x,lift,z,width,width,.42+range*.019,yaw,pitch);
        }
      }
      continue;
    }
    if(role==='scout'){
      if(!echo){
        // A pair of opposing traces only while exchanging places. No permanent tether.
        const swap=f.swap;
        if(swap&&!still&&s.elapsed-swap.at<.48){
          const yaw=Math.atan2(swap.x-f.x,swap.z-f.z),u=(s.elapsed-swap.at)/.48;
          for(const sign of [-1,1])for(let i=0;i<12;i++){
            const v=u-i*.039;
            if(v<0)break;
            const step=sign===1?v:1-v,arc=Math.sin(step*Math.PI),offset=arc*sign*1.18;
            const thick=(1-i*.075)*.36*(1-u*u);
            b.put('lit',i===0?0xffffff:sign===1?0x79f7ff:0xb377ff,
              f.x+(swap.x-f.x)*step+Math.cos(yaw)*offset,.73+arc*(sign===1?.85:.17),
              f.z+(swap.z-f.z)*step-Math.sin(yaw)*offset,thick,thick,.84-i*.045,yaw);
          }
        }
        // Two short luminous chevrons identify the driver's own return point.
        if(t.id===s.localId&&swapWindow(t,s.elapsed)&&age>=SWAP.delay&&typeof landing(s,t)!=='string'){
          for(const sign of [-1,1])for(const arm of [-1,1]){
            const shift=sign*(.53+.09*Math.sin(time*5));
            b.put('lit',sign>0?0xf3e8ff:0x77f6ff,f.x+shift*.76,2.03+.16*arm,f.z-shift*.65,.48,.11,.13,.71,0,sign*arm*.72);
          }
        }
        continue;
      }
      // Enemy echoes retain their red projections.
      const y=.55+.07*Math.sin(time*4);
      for(const side of [-1,1])b.put('holo',color,f.x+side*.76,y,f.z,.32,.6,1.98);
      b.put('holo',color,f.x,y+.12,f.z,1.25,.5,1.82);
      b.put('holo',color,f.x,y+.68,f.z,1.06,.56,1.14);
      b.put('holo',color,f.x,y+.72,f.z+1,.18,.2,1.32);
      b.put('lit',echo?0xffbc8c:0xeddaff,f.x,y+.38+.5*Math.sin(time*5),f.z+.95,1.6,.06,.09);
      continue;
    }
    if(role==='guardian'){
      if(!echo)continue; // WallView handles the active wall and placement preview.
      const lift=still?1:Math.max(.05,Math.min(1,age*5,left*4));
      b.put('dome',color,f.x,.12,f.z,f.r,2.4*lift,f.r);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,x=f.x+Math.sin(a)*f.r,z=f.z+Math.cos(a)*f.r;
        b.put('lit',color,x,.12+lift*.48,z,.08,lift*.96,.08);
        b.put('lit',color,x,.12+lift,z,f.r*.32,.09,.09,a);
      }
      continue;
    }
    if(role==='engineer'){
      if(!echo)continue; // WorkshopView owns friendly repair stations and dispatches.
      if(!still)circle(f,f.r*(.1+.9*(age%1.3)/1.3),0x92ffce,.19);
      const x=f.x+Math.sin(time*1.8)*1.6,z=f.z+Math.cos(time*1.8)*1.6,h=1.86+.15*Math.sin(time*4);
      b.put('box',0x15344a,x,h,z,.94,.52,.86);
      for(const side of [-1,1])b.put('lit',color,x+side*.58,h,z,.16,.13,.69);
      for(const a of [0,Math.PI/2])b.put('lit',0xcaffdc,x,h+.3,z,.2,.08,.72,a);
      continue;
    }
    if(!echo)continue; // Friendly storms have their own animated cloud and ground shadow.
    const beat=still?0:Math.floor(age/.32);
    for(let i=0;i<2;i++){
      const angle=beat*2.39+i*Math.PI,r=f.r*(i ? .64 : .42);
      const x=f.x+Math.sin(angle)*r,z=f.z+Math.cos(angle)*r;
      const h=still?1:1-.32*((age%.32)/.32);
      for(let j=0;j<3;j++){
        const sign=j%2?1:-1;
        const y=.2+(.5+j)*h;
        b.put('lit',echo?color:0x5441c7,x,y,z,.27,h*1.2,.27,angle,0,sign*.46);
        b.put('lit',0xf3fcff,x+.09,y+.09,z+.09,.12,h*1.18,.12,angle,0,sign*.46);
      }
    }
  }
}
