import { MillEffects, splinters } from './mill-effects';
import { steamHitsShutter } from './factory-shape';
import { pressure } from './oil-field';
import { breachMask, quarterAlert, storefronts } from './quarter-alert';
import { sectorReach } from './aim-sector';
import { districtSurface, quarterHeight } from './district-height';
import { cleared, eastPillar } from './mine-shape';
import { millStacks, polarFreight, worksFreight } from './arenas';
import { paintSkills } from './skill-view';
import type { AimArea } from './zone-view';
import type { GameEvent, Point, Simulation } from './simulation';
import { incident } from './living-world';
import {overRiver} from './battle-contact';
import { streetPlan, PANEL_RADIUS, PANEL_TIME, type StreetPlan } from './world-layout';
import { StreetMeshes, barrierType, barrierHeight } from './street-models';
import { districtEvent } from './district-events';
import { hauntedStreets } from './haunted-streets';
import { INTRO, seconds } from './eclipse';
import { sectorWeather } from './sector';

const white=0xffffff,cyan=0x5dfff1,iron=0x263645,coal=0x23252e,ember=0xff793b;
const dist2=(a:Point,b:Point)=>(a.x-b.x)**2+(a.z-b.z)**2;
// Only cosmetic details are culled by distance. The camera can zoom out to the full district.
const close=(p:Point,q:Point)=>dist2(p,q)<66*66;
const tau=Math.PI*2;
type Impulse={e:GameEvent;t:number};
export class StreetView {
  private b=new StreetMeshes();
  private mill?:MillEffects;
  readonly root=this.b.root;
  private hits:Impulse[]=[];
  private repairs:Impulse[]=[];
  private key=-1;
  reset(){this.mill=undefined;this.hits.length=this.repairs.length=0;this.root.visible=false;this.key=-1;}
  handle(events:GameEvent[]){
    for(const e of events)if(e.type==='heal'&&e.owner==='enemy'){
      if(this.repairs.length===12)this.repairs.shift();
      this.repairs.push({e,t:0});
    }else if(e.type==='dash'||e.type==='scenery'||e.type==='power'||e.type==='explode'||e.type==='crate'||e.type==='phase'){
      if(this.hits.length===24)this.hits.shift();
      this.hits.push({e,t:0});
    }
  }
  update(s:Simulation,dt:number,focus:Point,still:boolean,small:boolean,aim?:AimArea){
    const l=s.life,b=this.b,night=s.expedition?.eclipse;
    this.root.visible=!!l&&s.phase!=='menu';
    if(!l||!this.root.visible)return;
    if(this.key!==l.key)this.repairs.length=0;
    for(let i=this.repairs.length-1;i>=0;i--)if((this.repairs[i].t+=dt)>.45)this.repairs.splice(i,1);
    if(still||this.key!==l.key)this.hits.length=0;
    this.key=l.key;
    for(let i=this.hits.length-1;i>=0;i--)if((this.hits[i].t+=dt)>1.65)this.hits.splice(i,1);
    const plan=streetPlan(l.key),t=still?0:l.age;
    const a=night||s.expedition?.operation?.polar||s.expedition?.operation?.mine||s.expedition?.operation?.base||s.breakTime>0?undefined:incident(l);
    const thunder=s.expedition?.operation?.thunder;
    const emergency=thunder&&quarterAlert(s.expedition?.operation).dark>0;
    const off=(a&&a.phase>=0&&(a.kind==='outage'||a.kind==='radar'))||
      (s.sector&&sectorWeather(s.sector,s.elapsed)==='blackout');
    b.begin(districtSurface(s.expedition?.arena,s.districtField));
    if(s.expedition?.arena===2&&!night)this.oilYard(s,t,still);
    const operation=s.expedition?.operation;
    if(s.expedition?.arena===6&&operation&&!night){
      if(s.wave===18||s.wave===20)(this.mill??=new MillEffects()).update(b,operation,still);
      else this.mill=undefined;
      if(s.wave>=18)for(const stack of millStacks){
        if(s.obstacles.some(o=>o.id===stack.id))continue;
        const hit=this.hits.find(h=>h.e.type==='crate'&&h.e.target===stack.id);
        if(hit)splinters(b,stack,hit.t,small,hit.e.weapon==='drill');
        for(const side of [-1,1]){
          const x=stack.x+side*stack.w*.39;
          b.put('pad',0xb38761,x,.028,stack.z,.46,.046,stack.d*.53);
          for(let j=-1;j<=1;j++)b.put('box',j?0xe0b06d:0x784633,x+.21*j,.084,stack.z+j*.64,.48,.13,.16,j*2.41);
        }
      }
    }else this.mill=undefined;
    if(thunder)this.evacuation(s,t,still);
    paintSkills(b,s,still,aim);
    if(!s.expedition?.operation?.base)this.barriers(s,plan,a?.kind==='crane',still);
    if(a)districtEvent(b,a,still,small);
    if(!s.expedition?.operation?.siege)for(const [i,p] of plan.props.entries()){
      if(!close(p,focus))continue;
      const {x,z,kind,yaw}=p;
      // Keep the same destructible prop slots but clear sightlines down
      // the live conveyors. A sheared marker leaves only its mounting foot.
      if(operation?.works&&(operation.foundry||kind==='tree'||kind==='shrub'||Math.abs(x)<3)){
        const low=operation.foundry||Math.abs(x)<3;
        b.put('box',iron,x,.075,z,.49,.15,.47,yaw);
        if(!l.fallen.includes(i)){
          if(!low)b.put('box',0xca782e,x,.32,z,.28,.4,.28,yaw);
          b.put('lit',off?iron:low?0x97a9b7:0xffda86,x,low ? .18 : .57,z,.31,.09,low ? .14 : .31,yaw);
        }
        continue;
      }
      if(l.fallen.includes(i)){
        const hit=this.hits.find(h=>h.e.owner==='prop'&&h.e.target===i);
        if(hit&&hit.t<.4)b.put(kind,white,x,0,z,1,1,1,yaw,hit.t*hit.t*9);
        else if(kind==='tree'||kind==='shrub'){
          b.put('pad',0x815b43,x,.14,z,.18,.28,.18);
          b.put('stone',0x38695a,x+.32,.1,z+.23,.44,.17,.27,yaw);
        }else{
          b.put('box',kind==='fence'?0x855536:iron,x,.08,z,1.14,.11,.14,yaw+.44);
          b.put('box',iron,x,.16,z,.13,.29,.12,yaw,0,.32);
        }
        continue;
      }
      const hit=this.hits.find(h=>h.t<.56&&dist2(h.e,p)<32);
      const shake=hit ? .15*(1-hit.t/.56)*Math.sin(22*hit.t) : 0;
      b.put(kind,white,x,0,z,1,1,1,yaw,shake);
      if(kind==='tree'&&hit&&hit.t<.55&&!still&&(plan.district===0&&hit.e.type==='explode'||
          this.mill&&(hit.e.owner==='drill'||hit.e.type==='crate'||hit.e.type==='explode'))){
        for(let j=0;j<(small?4:8);j++){
          const r=.6+hit.t*.7,a=j*2.4;
          b.put('stone',0xe6faff,x+r*Math.sin(a),1.55+j%3*.22-4*hit.t*hit.t,z+r*Math.cos(a),.12,.09,.12,a);
        }
      }
      if(kind!=='lamp'||off||night&&seconds(night)+INTRO>=Math.max(.4,3-Math.hypot(x,z)*.105))continue;
      const alarm=l.alarm>=0&&l.age-l.alarm<4;
      const color=emergency?0xff9253:alarm?0xff5135:0xffe6a3;
      if(!hit||hit.t>.36||still){
        b.put('lit',color,x+.51*Math.cos(yaw),2.34,z-.51*Math.sin(yaw),.54,.12,.34,yaw);
        if(alarm)b.put('lit',color,x,2.7,z,.25,.27,.25,t*5);
      }
    }
    for(const block of plan.blocks){
      if((plan.district===1||plan.district===2)&&s.expedition&&!s.obstacles.some(o=>o.id===block.id&&o.d===block.d))continue;
      if(thunder&&block.id>=104&&block.id<=107){
        const z=block.z-Math.sign(block.z)*(block.d/2+.09);
        for(const side of [-1,1]){
          const x=block.x+side*(block.w/2-.22);
          for(let i=0;i<3;i++)b.put('lit',0xffba4d,x,.42+i*.29,z,.19,.105,.07,0,0,side*.43);
        }
      }
      if((s.expedition?.arena===5||s.expedition?.arena===6)&&!s.obstacles.some(o=>o.id===block.id&&o.kind==='cover'))continue;
      if((s.expedition?.operation?.works&&s.wave>=35||s.expedition?.operation?.polar&&s.wave>=45)&&!s.obstacles.some(o=>o.id===block.id&&o.kind==='cover'))continue;
      if(s.expedition?.operation?.base&&block.id>=813&&block.id<=816)continue;
      if(!close(block,focus)||!l.damaged.includes(block.id)||s.expedition?.operation?.mine&&cleared(s.wave,block.id))continue;
      const {x,z,w,d}=s.expedition?.operation?.mine&&s.wave===60&&block.id===706?{...block,...eastPillar}:block;
      for(let j=0;j<4;j++){
        const side=j%2?1:-1;
        if(j<2)b.put('box',coal,x+side*w*.17,.78,z+side*(d/2+.03),.14,.79,.07,0,0,.45);
        b.put('stone',j%2?iron:0x62697c,x+w*.29*Math.sin(j*4),.12,z+side*(d/2+.24),.32,.22,.21,j);
      }
    }
    for(const q of l.traces){
      if(!close(q,focus)||overRiver(s,q))continue;
      const age=l.age-q.at;
      b.put('pad',q.wreck?coal:0x524147,q.x,.014,q.z,q.wreck ? .81 : 1.15,.048,.73,q.at);
      if(!q.wreck)continue;
      b.put('box',iron,q.x,.12,q.z,.91,.22,.67,q.at,0,.17);
      b.put('box',coal,q.x+.39,.14,q.z+.42,.64,.2,.26,q.at+1.6);
      if(age<7&&!still){
        const rise=age%1;
        b.put('lit',ember,q.x,.24,q.z,.36,.065,.095,q.at);
        b.put('stone',0x575766,q.x+.45*rise,.33+rise*1.5,q.z,.21,.23,.22,t);
      }
    }
    if(!still){
      this.reactions(focus,small);
      if(!night)this.surfaces(s,plan,focus,t,!!a);
    }
    for(const e of s.enemies){
      if(!close(e,focus))continue;
      if(e.kind==='factory'&&e.state==='recover'){
        for(const sign of [-1,1]){
          b.put('box',iron,e.x+sign*2,.65,e.z,.26,1.31,.28);
          b.put('lit',ember,e.x+sign*2,1.38,e.z,.31,.16,.32);
        }
      }
      if(e.kind==='railTitan'&&e.state==='execute'&&!still)for(let j=0;j<7;j++){
        const age=(t*2+j*.144)%1;
        b.put('stone',0xb7afac,e.x+Math.cos(j)*2,.1+age*.63,e.z+Math.sin(j)*2,.34,.41,.39,j);
      }
    }
    if(night)hauntedStreets(b,night,plan,focus,still,small);
    b.end();
  }
  private oilYard(s:Simulation,t:number,still:boolean){
    const b=this.b,op=s.expedition?.operation;
    // Echo the green cross on the assembly bay at the receiving end of
    // each weld. The Boiler already has its own persistent repair arc.
    for(const {e,t:age} of this.repairs){
      const from=s.enemies.find(q=>q.id===e.source&&q.kind==='medic');
      const to=s.enemies.find(q=>q.id===e.target);
      if(!from||!to||to.kind==='factory')continue;
      const dx=to.x-from.x,dz=to.z-from.z,a=Math.atan2(dx,dz),mint=0x5bffbf;
      b.put('lit',mint,from.x+dx*.5,1.09,from.z+dz*.5,.065,.065,Math.hypot(dx,dz),a);
      const u=still?1:age/.45;
      if(!still)b.put('lit',white,from.x+dx*u,1.09,from.z+dz*u,.15,.15,.45,a);
      const h=1.45+u*.33;
      b.put('lit',mint,to.x,h,to.z,.69,.15,.15);
      b.put('lit',mint,to.x,h,to.z,.15,.15,.69);
      b.put('lit',mint,to.x,h,to.z,.15,.69,.15);
    }
    if(!op?.boiler)return;
    const {load,jet}=pressure(op);
    if(!load)return;
    // Both trunk lines fill towards the yard. These lamps never extend
    // the damaging cone, whose outline is drawn by FactoryWarning.
    for(const side of [-1,1]){
      for(let i=0;i<10*load;i++){
        b.put('lit',jet?white:0xffab31,side*10,.052,side*(17.4-i*1.25),.91,.038,.15);
      }
      if(!still&&jet)for(let i=0;i<5;i++){
        const u=(t*1.9+i*.2)%1,w=.14+.32*u;
        b.put('stone',0xdef3ff,10*side+u*.32,.16+u*1.61,6.3*side,w,w*1.42,w,t+i);
      }
    }
  }
  private evacuation(s:Simulation,t:number,still:boolean){
    const b=this.b,alert=quarterAlert(s.expedition?.operation);
    if(alert.alarm){
      const lamp=still?1:.5+.5*Math.sin(4.4*t);
      for(const side of [-1,1]){
        b.put('lit',0xff381e,-6.6+side*2.24,10.48,-23.21,.34,.25+lamp*.42,.3);
        b.put('lit',0xff6238,-6.6+side*2.24,7.24,-23.21,.27,.29,.25);
      }
      b.put('lit',0xff4126,-6.6,15.7,-26,.46+lamp*.29,.54,.46+lamp*.29);
    }
    if(alert.dark>0){
      for(const p of s.allies??[s.player]){
        if(p.hp<=0||p.netInactive)continue;
        const a=p.bodyAngle,sx=Math.sin(a),sz=Math.cos(a);
        for(const side of [-1,1]){
          const x=p.x+side*.61*sz,z=p.z-side*.61*sx;
          b.put('lit',0xffefc2,x+sx*1.03,.58,z+sz*1.03,.24,.16,.16,a);
          const reach=sectorReach({x,z},a,s.obstacles,4.6);
          if(reach<1.36)continue;
          const d=1+(reach-1)*alert.dark/2;
          const pitch=-Math.atan2(quarterHeight(x+sx*reach,z+sz*reach)-quarterHeight(x+sx,z+sz),reach-1);
          b.put('beam',0xffe0a6,x+sx*d,.078,z+sz*d,1.88,1,(reach-1)*alert.dark,a,pitch);
        }
      }
    }
    const broken=breachMask(s.obstacles);
    for(const wall of storefronts){
      if(!(broken&(1<<(wall.id-104))))continue;
      const {x,z,w,d}=wall,side=Math.sign(z);
      // Jagged top, snow on the lintel and a low strip of rubble at its foot.
      b.put('box',0x423948,x,.54,z,w,1.12,d);
      for(let j=-3;j<=3;j++){
        const u=x+j*.55,h=.28+.22*Math.cos(j*1.6+x);
        b.put('box',0x885851,u,1.04+h/2,z,.53,h,d*.91);
        b.put('box',0xa6bdc8,u,1.05+h,z,.48,.07,d*.76);
        b.put('stone',j%2?iron:0x905548,u,.12,z-side*.87,.31,.18,.25,j);
      }
      b.put('box',coal,x,.74,z-side*.64,2.85,.24,.09,0,0,.13);
      for(const k of [-1,1])b.put('lit',0xffb451,x+k*1.75,.78,z-side*.65,.18,.13,.08);
    }
  }
  private barriers(s:Simulation,plan:StreetPlan,crane:boolean,still:boolean){
    const b=this.b,l=s.life!;
    const op=s.expedition?.operation,cycle=op?.production?.cycle;
    const load=op?.boiler?pressure(op).load:0;
    const polar=s.wave===45||s.wave===50;
    const extra=s.expedition?.operation&&(s.wave===18||s.wave===20?millStacks:s.wave===35?worksFreight:polar?polarFreight:undefined);
    for(const gate of extra?[...plan.gates,...extra]:plan.gates){
      if(s.expedition?.operation?.mine&&cleared(s.wave,gate.id))continue;
      const {x,z,w,d,id}=gate;
      const type=extra?.includes(gate)?s.wave===35||polar?'freight':'logs':barrierType(plan.district,id);
      const o=s.obstacles.find(v=>v.id===id);
      const vertical=d>w,yaw=vertical?Math.PI/2:0;
      if(!o){
        if(op?.foundry||op?.works&&id===313)continue;
        if(type==='logs'&&this.mill)continue;
        const lift=this.hits.find(h=>h.e.owner==='gate'&&h.e.target===id);
        if(lift&&lift.t<.67){
          const f=lift.t/.67;
          const height=crane?5*f*f:0;
          b.put(type,white,x,height,z,Math.max(w,d),1-f*f,Math.min(w,d),yaw);
          if(crane)for(const side of [-1,1])b.put('box',iron,x+side*w*.4,height+2.35,z+side*d*.4,.04,3.8,.04);
        }else if(!l.opened.includes(id)){
          // Throw fragments from across the full footprint of a collapsing
          // station shelter. The same pieces settle into the rubble below.
          const breach=polar&&extra?.includes(gate)?this.hits.find(h=>h.e.type==='crate'&&h.e.target===id):undefined;
          for(let j=0;j<5;j++){
            const angle=id+j*2.7;
            if(breach){
              const t=breach.t,y=1.18+t*(2+j*.57)-10*t*t;
              if(y>0){
                const dx=Math.sin(angle),dz=Math.cos(angle);
                b.put('box',j%2?0x23818e:iron,x+dx*w*(.25+.29*t),y,z+dz*d*(.25+.29*t),.64,.17,.34,angle,t*6,t*8);
                b.put('stone',0xdbf6ff,x+dx*(w*.3+2*t),y+.28,z+dz*(d*.3+2*t),.21,.27,.23,angle,t*8);
                continue;
              }
            }
            b.put('box',type==='brick'?0xb56047:type==='wood'||type==='logs'?0xa67546:iron,
              x+Math.sin(angle)*w*.42,.09,z+Math.cos(angle)*d*.42,.43,.14,.24,angle,0,.12);
          }
        }
        continue;
      }
      const fraction=o.hp/(s.wave===50&&extra?.includes(gate)?(o.id>=420?310:235):gate.hp);
      const h=fraction>.67?1:fraction>.34 ? .84 : .67;
      const cracked=polar&&extra?.includes(gate)&&fraction<=.67;
      const critical=cracked&&fraction<=.34;
      const stripe=critical?(still||Math.floor(l.age*4)%2?0xff2e17:0x9e1e16):0xffb120;
      b.put(type,fraction<.67?0xc6b7b4:white,x,0,z,Math.max(w,d),h,Math.min(w,d),yaw);
      const top=barrierHeight(type);
      if(type==='logs')this.mill?.warning(b,id,o,w,d,top*h);
      const length=Math.max(w,d),band=Math.min(.59,Math.min(w,d)*.58);
      b.put('box',0x1b262f,x,top*h+.088,z,length*.94,.092,band,yaw);
      const progress=(l.holds.find(q=>q.gate===id)?.time??0)/PANEL_TIME;
      const releasing=load>0&&cycle?.kind==='steam'&&steamHitsShutter(cycle,o);
      for(let j=0;j<5;j++){
        const span=length*(j-2)*.176;
        const color=progress>j/5?cyan:releasing?(load>j/5?0xfff2a2:0x844331):stripe;
        b.put('lit',color,x+(vertical?0:span),top*h+.143,z+(vertical?span:0),length*.1,.034,band*.94,yaw+.25);
      }
      if(releasing&&!still)for(const side of [-1,1]){
        const u=(l.age*2.7+side*.21+1)%1;
        b.put('stone',0xd3f5ff,x+side*w*.4+u*.18,top*h+u*load,z,.17,.21,.17,tau*u);
      }
      if(cracked){
        for(const side of [-1,1]){
          const edge=side*length*.24;
          for(let j=-1;j<=1;j++){
            const a=edge+j*.11,bend=j*.47;
            b.put('box',coal,x+(vertical?bend:a),top*h+.166,z+(vertical?a:bend),.092,.04,.62,yaw+(j ? .48 : -.54));
          }
        }
        if(!still)for(let j=0;j<(critical?5:2);j++){
          const age=(l.age*1.1+j*.31)%1,r=(.13+.22*age)*(critical?1.34:1);
          b.put('stone',0x526174,x+.47*Math.sin(id+j)+age*.8,top*h+.25+age*1.34,z+.59*Math.cos(id+j),r,r*1.24,r,age);
        }
      }
      if(fraction<1){
        for(let i=0;i<(fraction>.5?2:4);i++)b.put('stone',coal,x+Math.sin(i*3)*w*.19,top*h+.133,z+Math.cos(i*3)*d*.21,.19,.119,.19,i);
      }
      for(const p of plan.panels)if(p.gate===id){
        const hold=l.holds.find(h=>h.gate===id),f=hold?hold.time/PANEL_TIME:0;
        b.put('pad',iron,p.x,.033,p.z,.68,.069,.68);
        b.put('ring',cyan,p.x,.087,p.z,PANEL_RADIUS,1,PANEL_RADIUS);
        for(const sign of [-1,1]){
          const dx=vertical?Math.sign(x-p.x):0,dz=vertical?0:Math.sign(z-p.z);
          b.put('lit',cyan,p.x+sign*.17*dz,.106,p.z-sign*.17*dx,.48,.04,.12,yaw+sign*.68);
        }
        if(!hold)continue;
        const pulse=still?1:Math.min(1,hold.time*3);
        for(let k=0;k<4;k++){
          const u=pulse-k*.085;
          if(u>0)b.put('lit',cyan,p.x+(x-p.x)*u,.24+u*.67,p.z+(z-p.z)*u,.11,.11,.14,yaw);
        }
        for(let j=0;j<16;j++){
          const angle=tau*j/16;
          b.put('lit',j/16<f?white:0x167882,p.x+Math.sin(angle)*1.12,.14,p.z-Math.cos(angle)*1.12,.29,.09,.15,-angle);
        }
      }
    }
  }
  private surfaces(s:Simulation,plan:StreetPlan,focus:Point,time:number,active:boolean){
    // Ripples and spray are local, short-lived details. The water paint never alters collision.
    const b=this.b;
    if(active||![0,1,2,5,6].includes(plan.district))return;
    const drivers=s.allies??[s.player];
    for(const p of plan.sites){
      if(!close(p,focus))continue;
      b.put('pad',plan.district===0?0x92c9e2:0x547896,p.x,.012,p.z,1.34,.031,.74,.34);
      b.put('box',0xafdcf0,p.x-.21,.035,p.z,.8,.013,.047,.29);
      for(const tank of drivers){
        if(tank.hp<=0||dist2(tank,p)>2.7)continue;
        const radius=.79+time%1;
        b.put('ring',0x9bd3e1,p.x,.048,p.z,radius,1,radius*.61,.34);
        const hit=this.hits.find(h=>h.t<.51&&h.e.type==='dash'&&dist2(h.e,tank)<25);
        if(!hit)continue;
        for(let i=0;i<7;i++){
          const a=tank.bodyAngle+(i%2?1:-1)*1.3,d=.6+hit.t*3;
          b.put('stone',0xb7e6fb,tank.x+Math.sin(a)*d,.3+Math.sin(hit.t*6+i*.1)*.52,tank.z+Math.cos(a)*d,.09,.13,.09,i);
        }
      }
    }
  }
  private reactions(focus:Point,small:boolean){
    const b=this.b;
    for(const {e,t} of this.hits){
      if(!close(e,focus)||e.owner==='gate'||e.type==='dash')continue;
      if(e.weapon==='storm'||e.weapon==='lightning')continue;
      if(e.type==='power'&&t<.53)b.put('ring',0xffd782,e.x,.19,e.z,t*11,1,t*11);
      if((e.tier==='boss'||e.owner==='alarm'||e.type==='power')&&!small){
        for(let j=0;j<5;j++)for(const side of [-1,1])
          b.put('box',coal,e.x+3*t-j*.67+side*.17,1.1+t*3,e.z+t*3+j*.31,.44,.066,.19,-.3,0,side*Math.sin(t*18+j)*.66);
      }
      if(t>.72||e.type==='explode'&&e.tier!=='boss')continue;
      const sparks=e.weapon==='lamp'||e.owner==='facade';
      for(let j=0;j<(small?3:7);j++){
        const angle=j*2.4+e.z,v=.7+j*.57;
        const y=.38+t*(2+j*.42)-8*t*t;
        if(y<0)continue;
        b.put(sparks?'lit':'box',sparks?0xffc15a:j%2?0xa9876b:0xc2dae5,e.x+v*t*Math.cos(angle),y,e.z+v*t*Math.sin(angle),.19,.084,.085,angle,t*7,t*4);
      }
    }
  }
}
