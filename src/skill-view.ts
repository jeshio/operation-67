import type { Simulation,Point,Enemy } from './simulation';
import type { StreetMeshes } from './street-models';
import { playerFlightTime } from './artillery';
import { limitTarget } from './skills';
import { hasTalent,shieldRadius } from './roles';

const colors={guardian:0x58ddff,engineer:0x46ffaf,scout:0xd19aff,assault:0xff963a,artillery:0xff7c92};
export function paintSkills(b:StreetMeshes,s:Simulation,still:boolean,aim?:Point){
  const time=still?0:s.elapsed;
  function circle(p:Point,r:number,c:number,h=.16){b.put('ring',c,p.x,h,p.z,r,1,r);}
  if(aim&&!s.breakTime){
    const p=limitTarget(s.player,aim);
    const role=s.player.role;
    if(role&&role!=='artillery')circle(p,1.35,colors[role]);
    else circle(p,hasTalent(s.player,'eye')?3.25:2.6,0xffdc68);
    for(const a of [0,Math.PI/2])b.put('lit',0xffffff,p.x,.24,p.z,.12,.08,1.3,a);
  }
  for(const e of s.enemies)if((e.chilled??0)>s.elapsed)circle(e,1.12,0x71ffff);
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
      circle(a,a.r,0xff5544);circle(a,Math.max(.15,left*a.r),0xffec94,.21);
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
    if(k.echo)circle(k.echo,k.echo.r,0xffd075);
    if(k.phantom){
      const p=k.phantom;
      circle(p,p.r,echo?color:0x9667ff);
      for(const dx of [-.7,0,.7])b.put('lit',color,p.x+dx,dx ? .48 : 1,p.z,.46,.54,1.72);
    }
    if((echo?.power??t.netPower??0)>0&&s.wave>20&&k.spec!==undefined){
      const n=s.wave>60?6:3;
      for(let i=0;i<n;i++){
        const a=i*Math.PI*2/n+time*2;
        b.put('lit',i%2?color:0xffdf83,t.x+1.6*Math.sin(a),1.25+.35*Math.cos(a*2),t.z+1.6*Math.cos(a),.45,.16,.18,a);
      }
    }
    const f=k.field;
    if(!f||f.until<=s.elapsed)continue;
    if(echo&&role==='assault')continue; // Actual incoming rockets own the warning circles.
    circle(f,f.r,color);
    if(role==='assault'){
      for(let j=0;j<5;j++){
        const u=Math.max(0,1-(k.pulse-s.elapsed)/.34-j*.05);
        b.put('lit',j?color:0xffffff,t.x+(f.x-t.x)*u,1+Math.sin(u*Math.PI)*4,t.z+(f.z-t.z)*u,.23,.26,.23);
      }
      continue;
    }
    if(role==='scout'){
      for(const dx of [-.68,.68])b.put('lit',color,f.x+dx,.54,f.z,.22,.52,1.9);
      b.put('lit',color,f.x,1.08,f.z,1.05,.48,1);
      b.put('lit',echo?0xffbc8c:0xffffff,f.x,1.16,f.z+1,.16,.15,1.35);
    }
    const n=role==='engineer'?2:16;
    for(let i=0;i<n;i++){
      const angle=i*2*Math.PI/n+time*(role==='engineer'?1.8:.35);
      const r=f.r*(role==='engineer' ? .56 : 1),x=f.x+Math.sin(angle)*r,z=f.z+Math.cos(angle)*r;
      const h=1.6+.32*Math.sin(time*5+i);
      if(role==='engineer'){
        b.put('box',0x284552,x,h,z,.85,.58,.76);
        for(const a of [0,Math.PI/2])b.put('lit',color,x,h+.34,z,.15,.1,.76,a);
      }else if(role==='guardian'){
        b.put('lit',color,x,.78,z,.09,1.45,.09);
        b.put('lit',color,x,1.5,z,r*.32,.12,.12,angle);
      }else b.put('lit',color,x,h*.55,z,.12,role==='artillery'?h:.28,.14,angle,.24);
    }
  }
}
