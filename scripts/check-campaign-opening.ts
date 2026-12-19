// A continuous input-only run, including combat, pickups and all selection windows.
// No jumps, healing overrides, frame skips, test equipment or artificial damage.
import assert from 'node:assert/strict';
import { PANEL_TIME } from '../src/world-layout';
import { pack, unpack } from '../src/net/codec';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { boiler, canSwitch, feed, generator, hot, panel, spans, trialCart } from '../src/works-shape';
import { lightCooldown, panelsAvailable, stationPanels, snow } from '../src/polar-shape';
import { markedGap } from '../src/squall-shape';
import { localPoint } from '../src/ranged-shape';
import { canIntercept } from '../src/hurricane-shape';
import { isStroke, local, surge, wing, viseSpec } from '../src/vise-shape';
import { autopilot } from '../src/autopilot';
import { boreSpec, FAULT, blade, firstPassEnd, offset, returnAt, sawBase, swingAt, tunnel, wingStart } from '../src/melee-shape';
import { fixtures } from '../src/arsenal-shape';
import { FACTORY, exposed, hinge } from '../src/factory-shape';
import { mission } from '../src/campaign';
import { inLane, pulseLeft, partition, anchors, drops, relays, unlocked, pinnedLoad, MINE } from '../src/mine-shape';
import { CoopSimulation } from '../src/coop';
import type { Role, Pilot } from '../src/roles';
import { emptyInput, type Input, type Point } from '../src/simulation';
import { offerAfter, talentWave } from '../src/tactics';

const teams:Role[][]=[['assault'],['engineer','guardian'],['scout','artillery','assault'],
  ['assault','engineer','guardian','scout']];
const roster=process.argv.find(a=>a.startsWith('--roles='))?.slice(8).split(',') as Role[]|undefined;
const recruits=process.argv.includes('--recruits');
const lineup=roster??teams[Number(process.argv[2]??1)-1];
assert.ok(lineup.length>0&&lineup.length<=4&&lineup.every(r=>teams.flat().includes(r)));
const team:Pilot[]=recruits?lineup.map(()=>'recruit'):lineup;
let s=new CoopSimulation(6702,6702,0);
let members=team.map((r,i)=>{
  const m=s.addMember(-1-i,r,i);s.assignRole(m,r);return m;
});
s.start(false);
const input=new Map<number,Input>(),seen=new Set<string>(),lessons=new Map<string,number>();
const encounters=[],talents=[],tactics=[],production=[];
import { nearestSystem, systems, unlockedBase } from '../src/launch-shape';
const launch=process.argv.includes('--launch');
const mine=launch||process.argv.includes('--mine');
const districts=mine&&process.argv.includes('--districts');
const lure=mine&&process.argv.includes('--lure');
const cut=new Set<number>(),spent=new Set<number>(),blocked=new Set<number>();
let falls=0,fractures=0,spent60=0,spentAt=0;
const polar=process.argv.includes('--polar');
const end=recruits?5:launch?67:mine?60:polar?50:process.argv.includes('--works')?40:30;
const lights=new Set<number>();
let redirected=false,training=false,stormTicks=0,orbitalHits=0,delayed=false;
const district=new Map<number,unknown>();
const use=process.argv.includes('--use'),skip=process.argv.includes('--skip');
const transfers:number[]=[],controls=new Set<number>();
let jam=false,heat=false,disabled=false,caught=0;
const players=team.map((role,i)=>({id:-1-i,name:role,role,skin:i,present:true,connected:true,foreground:true}));
function handover(){
  const host=new HostSimulation(),epoch=transfers.length+1;
  host.sim=s;host.tick=s.tick;host.context={matchId:mine?'mine':polar?'station':'works',round:1,hostEpoch:epoch};
  const context={...host.context,players,battleMode:'coop' as const};
  const checkpoint=unpack(pack(host.checkpoint()));
  assert.ok(validSnapshot(unpack(pack(host.snapshot())),context),'snapshot '+s.wave);
  assert.ok(validCheckpoint(checkpoint,context),'checkpoint '+s.wave);
  const next=new HostSimulation();
  next.load({...context,host:-1,hostEpoch:epoch+1,nonce:'switch',checkpoint});
  assert.deepEqual(next.sim.expedition!.operation,s.expedition!.operation);
  transfers.push(s.wave);s=next.sim;members=players.map(p=>s.members.get(p.id)!);
}
let wave=0,first=-1,shown=false,duration=0,defeated=0;
while(s.phase==='playing'&&s.wave<=end){
  const row=mission(s.wave),op=s.expedition!.operation!;
  if(wave!==s.wave){
    assert.equal(s.wave,wave+1);
    wave=s.wave;first=-1;shown=false;duration=0;defeated=0;
    assert.equal(s.expedition!.arena,row.arena);
    assert.deepEqual(s.wavePlan.bosses,row.boss?[row.boss]:[]);
    if([12,21].includes(wave))assert.equal(row.objective,'clear');
  }
  if(s.elapsed-s.expedition!.started>300)throw Error('Stalled on wave '+wave);
  if(op.base&&!transfers.includes(wave)&&op.tick>=100)handover();
  if(op.mine){
    const w=op.mine;
    if(w.lines.includes(-1))cut.add(wave);
    if(w.loads.some(v=>v<0))spent.add(wave);
    if(wave===60){
      spent60=w.loads.filter(n=>n<0).length;
      if(spent60===2&&!spentAt)spentAt=op.tick;
    }
    if(s.obstacles.some(o=>o.id===750||o.id===751))blocked.add(wave);
    const tick=wave===55?111:wave===60?146:wave===54?170:96;
    const ready=lure&&wave===60?w.loads.some(t=>t===op.tick+1):op.tick>=tick;
    if(!launch&&!transfers.includes(wave)&&ready)handover();
  }
  if(op.polar&&(!mine||districts)){
    const w=op.polar;
    if(w.until.some(t=>t>360))lights.add(wave);
    if(snow(wave,op)>0&&!s.breakTime)stormTicks++;
    training ||= !!w.training?.returned;
    redirected ||= !!w.used;
    delayed ||= w.stoppedUntil>op.tick;
    if(skip){
      assert.ok(!w.ready&&!training&&!redirected&&!lights.size,'panel '+wave+' / '+op.tick);
      assert.ok(!s.life?.holds.some(h=>h.time>=PANEL_TIME-1/60-1e-8),'manual gate at '+wave);
    }
    if((use||skip)&&!transfers.includes(wave)&&op.tick>=(wave===45?145:wave===50?305:wave===48?200:104))handover();
  }
  if(op.works&&(!polar&&!mine||districts)){
    const w=op.works;
    jam ||= w.jamUntil>op.tick;heat ||= hot(op);disabled ||= w.hits===2;caught|=w.caught;
    if(w.switched)controls.add(wave);
    if(skip){
      assert.equal(controls.size,0);
      // The periodic lift event may open a gate on its own. Check the
      // crew's physical hold time instead of counting opened gates.
      assert.ok(!s.life?.holds.some(h=>h.time>=PANEL_TIME-1/60-1e-8),'manual gate at '+wave);
    }
    if((use||skip)&&!transfers.includes(wave)&&op.tick>=
        (wave===34?170:wave===35?185:wave===40?185:70))handover();
  }
  if(!s.breakTime){
    duration=op.tick;
    for(const e of s.enemies){
      if(!lessons.has(e.kind))lessons.set(e.kind,wave);
      if(e.kind===row.boss&&first<0)first=op.tick;
    }
    if(first>=0&&!defeated&&!s.enemies.some(e=>e.kind===row.boss))defeated=op.tick;
    const c=op.production?.cycle;
    if(op.attack&&op.tick>=op.attack.fire||op.melee&&op.tick>=op.melee.fire||op.ranged&&op.tick>=op.ranged.fire||
       c?.kind==='batch'&&c.lines.some(l=>op.tick>=l.start+(l.frames??FACTORY.build)||l.result==='stopped'))shown=true;
  }else if(duration>=0){
    assert.equal(!!members[0].offer,!recruits&&talentWave(wave));
    if(members[0].offer)talents.push(wave);
    if(offerAfter(wave))tactics.push(wave);
    if(op.works)district.set(wave,{time:Math.round(duration/60),spans:op.works.spans,switched:op.works.switched,caught:op.works.caught});
    if(row.boss){
      if(shown)seen.add(row.boss);
      if(op.production){
        const {built,stopped,returned,closed}=op.production;
        production.push({wave,launched:built.length,stopped,returned,closed});
      }
      encounters.push([wave,row.boss,shown,Math.round(((defeated||duration)-first)/6)/10,op.production?.built.length]);
    }
    if(wave===67)break;
    duration=-1;
  }
  if(s.tick%6===0||!input.size){
    for(const m of members){
      const i=s.inPlayer(m,()=>{
        const p=s.player;
        if(!s.breakTime){
          const cmd=autopilot(s);
          if(team.length===1&&p.role==='guardian'){
            // Close on artillery before releasing Fortress. A stationary tank
            // under several rocket markers needs a way out of the salvo.
            if(s.canReleaseFortress&&s.powerTime<5&&cmd.fire)cmd.power=true;
            if(cmd.fire&&Math.hypot(cmd.aim.x-p.x,cmd.aim.z-p.z)>9){
              const q=s.canDrive(p,cmd.aim,.67)?cmd.aim:s.findPath(p,cmd.aim)[0];
              if(q){cmd.x=q.x-p.x;cmd.z=q.z-p.z;}
            }
          }
          if(p.role==='artillery'&&Math.hypot(cmd.aim.x-p.x,cmd.aim.z-p.z)>16&&cmd.fire){
            cmd.x=cmd.aim.x-p.x;cmd.z=cmd.aim.z-p.z;
          }
          const op=s.expedition!.operation!;
          let urgent=false,millDash=false;
          const m=op.melee;
          if(m?.kind==='saw'&&op.tick>=m.lock&&op.tick<m.end){
            // Follow the painted lane, including the second pass. Reassess
            // every six ticks as the industrial saw steers through the cut.
            // A dash lasts 12 ticks. Save it for contact with the moving
            // disc, since the launch itself may be far from this driver.
            const marks=[];
            for(let t=Math.max(m.fire,op.tick);t<=m.end;t+=2){
              if(t>firstPassEnd(m)&&t<returnAt(m))continue;
              const point=blade(m,swingAt(m,t),t>=returnAt(m));
              const base=sawBase(m,swingAt(m,t),t>=returnAt(m));
              marks.push({point,base,t});
              if(t-op.tick<=9&&Math.hypot(point.x-p.x,point.z-p.z)<1.8)millDash=true;
            }
            let best=-Infinity;
            for(let j=-1;j<16;j++){
              const a=j*Math.PI/8;
              const q=j<0?p:offset(p,a,2.8);
              if(j>=0&&(!s.canDrive(p,q,.64)||!s.walkable(q.x,q.z,.64)))continue;
              // Check the walk to cover, too. A safe endpoint can lie on
              // the other side of the moving chassis.
              const clearance=Math.min(...marks.map(({point,base,t})=>{
                const u=m.mill.home?Math.min(1,(t-op.tick)*.08/2.8):1;
                const x=p.x+(q.x-p.x)*u,z=p.z+(q.z-p.z)*u;
                const edge=Math.hypot(point.x-x,point.z-z);
                return m.mill.home?Math.min(edge,Math.hypot(base.x-x,base.z-z)-.75):edge;
              }));
              const score=Math.min(2.6,clearance)+(j<0?.26:0);
              if(score<=best)continue;
              best=score;cmd.x=q.x-p.x;cmd.z=q.z-p.z;urgent=clearance<2.6||j>=0;
            }
          }else if(team.length===1&&op.works?.lastSaw&&(!m||op.tick<m.lock||op.tick>=m.end)){
            // Back out of reach during recovery, then draw the aim sideways
            // before committing to a dodge when the new lane locks.
            const saw=s.enemies.find(e=>e.kind==='saw');
            if(saw&&Math.hypot(p.x-saw.x,p.z-saw.z)<8){
              const away=Math.atan2(p.x-saw.x,p.z-saw.z)+(m&&op.tick<m.lock?Math.PI/2:0);
              for(const angle of [0,.79,-.79,1.57,-1.57]){
                const q=offset(p,away+angle,2.8);
                if(!s.walkable(q.x,q.z,.64)||!s.canDrive(p,q,.64))continue;
                cmd.x=q.x-p.x;cmd.z=q.z-p.z;break;
              }
            }
          }else if(m?.kind==='drill'&&m.bore&&op.tick>=m.lock&&op.tick<m.end){
            // Choose a clear side of the marked track, not just a two-metre
            // sidestep into the nearest corner. Also clear the surfacing ring.
            const spec=boreSpec(m.bore.variant);
            const angle=m.angle,sin=Math.sin(angle),cos=Math.cos(angle);
            const clearance=(q:Point)=>{
              const x=q.x-m.origin.x,z=q.z-m.origin.z;
              const along=x*sin+z*cos,side=Math.abs(x*cos-z*sin);
              let gap=Infinity;
              if(tunnel(m.bore!.mode)&&op.tick<m.fire)gap=Math.hypot(x,z)-spec.blast;
              if(m.bore!.mode==='fault'){
                const radius=Math.hypot(x,z);
                gap=Math.min(gap,Math.max(radius-FAULT.outer,FAULT.inner-radius));
                if(op.tick>=m.fire)gap=Math.min(gap,radius-spec.radius);
              }
              if(m.length&&op.tick<wingStart(m)){
                const beyond=Math.max(0,-along,along-m.length);
                gap=Math.min(gap,Math.hypot(side,beyond)-spec.radius,
                  Math.hypot(side,Math.max(0,along-m.length-spec.tip))-spec.bit);
              }
              if(m.wings.length)gap=Math.min(gap,Math.hypot(along-m.length,Math.max(0,side-spec.wing))-spec.width);
              return gap;
            };
            let best=clearance(p);
            if(best<1.5)for(let j=0;j<16;j++){
              const a=angle+j*Math.PI/8;
              for(const span of [5,3,1.5]){
                const q=offset(p,a,span);
                if(!s.walkable(q.x,q.z,.64)||!s.canDrive(p,q,.64))continue;
                const score=clearance(q);
                if(score>best){best=score;cmd.x=q.x-p.x;cmd.z=q.z-p.z;urgent=true;}
                break;
              }
            }
          }else if(m&&op.tick>=m.lock&&op.tick<m.end){
            const a=m.angle+Math.PI/2;
            const x=Math.sin(a),z=Math.cos(a);
            const sign=(p.x-m.origin.x)*x+(p.z-m.origin.z)*z<0?-1:1;
            for(const side of [sign,-sign]){
              const q={x:p.x+side*x*2,z:p.z+side*z*2};
              if(s.canDrive(p,q,.64)&&s.walkable(q.x,q.z,.64)){
                cmd.x=x*side;cmd.z=z*side;urgent=true;break;
              }
            }
          }
          const salvo=op.ranged;
          // The street battery teaches direct interception. Track a low rocket
          // with the regular gun, prioritising the one chasing this driver.
          if(op.thunder&&p.role!=='artillery'){
            const targets=op.thunder.guided.filter(q=>canIntercept(q,op.tick)&&s.lineOfSight(p,q));
            const threat=targets.find(q=>q.target===p.id)??targets[0];
            if(threat){cmd.aim={x:threat.x,z:threat.z};cmd.fire=true;}
          }
          // Take the exposed rack shot during the harbour reload. Keep
          // targeting the centre while firing at the overheated hull.
          if(salvo?.kind==='hail'&&salvo.battery&&op.tick>=salvo.end&&salvo.battery.pattern!=='panic'&&
            cmd.fire&&cmd.aim.x===salvo.origin.x&&cmd.aim.z===salvo.origin.z){
            const {origin,angle}=salvo;
            const side=(p.x-origin.x)*Math.cos(angle)-(p.z-origin.z)*Math.sin(angle)<0?-1:1;
            const rack=localPoint(origin,angle,side*2.1,3.9);
            if(s.lineOfSight(p,rack))cmd.aim=rack;
          }
          let pressDash=false;
          if(isStroke(salvo)&&salvo.press.action==='repel'&&op.tick>=salvo.end&&s.lineOfSight(p,salvo.origin)){
            // Use the opening to stay on the engine instead of retreating
            // into the next volley, especially when driving alone.
            const {origin,angle}=salvo,at=local(origin,angle,p);
            const rear=localPoint(origin,angle,Math.sign(at.x)*3.8,-3.4);
            if(s.canDrive(p,rear,.64)){cmd.x=rear.x-p.x;cmd.z=rear.z-p.z;}
            cmd.aim=origin;cmd.fire=true;
          }
          if(isStroke(salvo)&&op.tick<salvo.end){
            const {origin,angle,press,fire}=salvo;
            const at=local(origin,angle,p);
            if(at.z>0&&(press.action==='repel'&&salvo.split&&Math.abs(at.x)<4||
              press.variant===3&&press.action==='discharge'&&Math.abs(at.x)<at.z*.6)){
              // Hold the centre lane and fire through the open shield.
              const q=localPoint(origin,angle,0,at.z);
              if(s.canDrive(p,q,.64)){
                const hold=Math.abs(at.x)<.3;
                cmd.x=hold?0:q.x-p.x;cmd.z=hold?0:q.z-p.z;urgent=true;
              }
              if(s.lineOfSight(p,origin)){cmd.aim=origin;cmd.fire=true;}
            }else if(press.action==='repel'){
              // Knock out the near red pin, then fire past the remaining half.
              const side=at.x<0?-1:1,arm=op.vise!.arms[side<0?0:1];
              const front=surge(salvo,side,op.tick),spec=viseSpec(1);
              const panel=wing(salvo,side,op.tick);
              if(arm.hp&&panel.active&&at.z>panel.z&&Math.abs(at.x)<front.outer){
                const pin=localPoint(origin,angle,panel.x+side*1.7*spec.scale,panel.z);
                if(s.lineOfSight(p,pin)){cmd.aim=pin;cmd.fire=true;}
              }
              if(at.z>0&&(!arm.hp||Math.abs(at.x)>front.outer+.4)){
                const flank=localPoint(origin,angle,side*(spec.wing+1.2),-.8);
                if(s.canDrive(p,flank,.64)){cmd.x=flank.x-p.x;cmd.z=flank.z-p.z;}
                if(s.lineOfSight(p,origin)){cmd.aim=origin;cmd.fire=true;}
              }
              if(arm.hp&&at.z>=front.z-.64&&at.z<=12&&Math.abs(at.x)<front.outer+.6&&front.age>=-60){
                const q=localPoint(origin,angle,side*(front.outer+.9),at.z);
                if(s.canDrive(p,q,.64)){
                  cmd.x=q.x-p.x;cmd.z=q.z-p.z;urgent=true;
                }
                pressDash=front.age>=-10&&Math.abs(at.x)<front.outer;
              }
            }else if(press.action==='clamp'){
              // Target the exposed clutch and reverse out of the marked jaws.
              if(s.lineOfSight(p,origin)){cmd.aim=origin;cmd.fire=true;}
              if(Math.abs(at.z-press.reach)<3.4&&Math.abs(at.x)<4.9){
                const q=offset(p,angle+(at.z<press.reach?Math.PI:0),2);
                if(s.canDrive(p,q,.64)){cmd.x=q.x-p.x;cmd.z=q.z-p.z;urgent=true;}
                pressDash=fire-op.tick<=10;
              }
            }else if(at.z>0&&s.lineOfSight(p,origin)){
              // Leave the painted sector via the nearest clear flank.
              const sign=at.x<0?-1:1;
              for(const side of [sign,-sign]){
                const q=offset(p,angle+side*Math.PI/2,1.75);
                if(!s.walkable(q.x,q.z,.64)||!s.canDrive(p,q,.64))continue;
                cmd.x=q.x-p.x;cmd.z=q.z-p.z;
                urgent=fire-op.tick<=35;
                pressDash=fire-op.tick<=13&&Math.abs(at.x)<(press.action==='press'?5.2:at.z*.8);
                break;
              }
            }
          }
          if(salvo?.kind==='squall'&&salvo.mode==='corridor'&&salvo.target===p.id&&op.tick>=salvo.fire-10&&op.tick<salvo.end){
            // Follow the same brackets the driver sees instead of steering across both streams.
            const gap=localPoint(salvo.origin,salvo.angle,markedGap(salvo,op.tick),salvo.range);
            if(s.canDrive(p,gap,.64)){
              cmd.x=gap.x-p.x;cmd.z=gap.z-p.z;urgent=true;
            }
          }else if(salvo&&'mode' in salvo&&op.tick>=salvo.fire-12&&op.tick<(wave===24&&team.length===1?salvo.end:salvo.fire+18)&&s.lineOfSight(p,salvo.origin)){
            // The dock gunner follows a lone driver throughout the burst.
            // Squads spread out after the initial sidestep.
            const a=Math.atan2(p.x-salvo.origin.x,p.z-salvo.origin.z);
            let best=0;
            for(const side of [-1,1]){
              const angle=a+side*Math.PI/2;
              for(const span of [6,3,1.5]){
                const q=offset(p,angle,span);
                if(!s.walkable(q.x,q.z,.64)||!s.canDrive(p,q,.64))continue;
                if(span>best){best=span;cmd.x=q.x-p.x;cmd.z=q.z-p.z;}
                break;
              }
            }
          }
          if(!urgent&&p.hp<p.maxHp*.84){
            const d=(q:{x:number;z:number})=>Math.hypot(q.x-p.x,q.z-p.z);
            const heal=s.pickups.filter(q=>q.kind==='heal'&&d(q)<13&&s.canDrive(p,q,.64)).sort((a,b)=>d(a)-d(b))[0];
            if(heal){cmd.x=heal.x-p.x;cmd.z=heal.z-p.z;}
          }
          const c=op.production?.cycle;
          const carrier=op.arsenal&&s.enemies.find(q=>q.kind==='factory');
          if(carrier){
            const visible=fixtures(op,carrier).filter(q=>q.kind!=='part'&&s.lineOfSight(p,q.p));
            const target=visible.find(q=>q.kind==='rope'&&!('y' in q.p))??visible.find(q=>q.kind==='tank')??visible[0];
            if(target){cmd.aim={x:target.p.x,z:target.p.z};cmd.fire=true;}
          }else if(c?.kind==='batch'){
            const line=c.lines.find(l=>exposed(l,op.tick)&&s.lineOfSight(p,hinge(c,l)));
            if(line){cmd.aim=hinge(c,line);cmd.fire=true;}
          }
          // Use ordinary controls to leave incoming lanes and marked circles.
          let dash=m?.kind==='saw'?millDash:pressDash||urgent&&!!m&&m.fire-op.tick<=9;
          if(!urgent){
            const avoid=(x:number,z:number,time:number)=>{
              const norm=Math.hypot(x,z)||1;
              const angles=wave===45||wave===24&&team.length>1||team.length===1&&(p.role==='guardian'||p.role==='artillery')?[0,Math.PI,.78,-.78,1.57,-1.57]:[0,Math.PI];
              for(const angle of angles){
                const a=angle===Math.PI?-1:Math.cos(angle),b=angle===Math.PI?0:Math.sin(angle);
                const dx=(a*x-b*z)/norm,dz=(a*z+b*x)/norm,q={x:p.x+dx*1.8,z:p.z+dz*1.8};
                if(!s.walkable(q.x,q.z,.64)||!s.canDrive(p,q,.64))continue;
                cmd.x=dx;cmd.z=dz;dash=time<.2;return true;
              }
              return false;
            };
            const lift=op.arsenal?.load;
            if(lift&&!lift.cut){
              const time=((lift.mode==='throw'?lift.end:lift.fire)-op.tick)/60;
              const dx=p.x-lift.target.x,dz=p.z-lift.target.z;
              if((lift.mode==='throw'||lift.mode==='press')&&time>0&&time<.72&&Math.hypot(dx,dz)<4.2)
                urgent=avoid(dx||1,dz,time);
              if(lift.mode==='ram'&&time<.9)urgent=avoid(Math.cos(lift.angle),-Math.sin(lift.angle),time);
              if(lift.mode==='swing'&&time<.52)urgent=avoid(p.x-lift.origin.x,p.z-lift.origin.z,time);
            }
            if(!urgent)for(const h of s.hazards){
              if(h.hit||h.delay>.64)continue;
              const dx=p.x-h.x,dz=p.z-h.z,a=h.angle;
              if(h.kind==='circle'&&Math.hypot(dx,dz)<h.radius+.75)urgent=avoid(dx||1,dz,h.delay);
              if(h.kind==='line'&&Math.abs(dx*Math.cos(a)-dz*Math.sin(a))<h.radius+.9)
                urgent=avoid(Math.cos(a),-Math.sin(a),h.delay);
              if(urgent)break;
            }
            if(!urgent)for(const b of s.bullets){
              if(b.owner!=='enemy')continue;
              const dx=p.x-b.x,dz=p.z-b.z,d=(dx*b.vx+dz*b.vz)/(b.vx*b.vx+b.vz*b.vz);
              if(d<=0||d>=.36||Math.hypot(dx-b.vx*d,dz-b.vz*d)>=1.03)continue;
              // Cross the rotating stream against its arrows. For the
              // sustained dock and station bursts, take the shorter exit.
              const side=salvo?.kind==='squall'&&salvo.mode==='spin'&&b.weapon==='squall'?salvo.side:
                (wave===24||wave===45)&&dx*b.vz>dz*b.vx?-1:1;
              if(avoid(-b.vz*side,b.vx*side,d))break;
            }
          }
          return {...cmd,dash,skill:cmd.fire,skillAim:'auto' as const};
        }
        const cmd=emptyInput();
        const d=(q:{x:number;z:number})=>Math.hypot(q.x-p.x,q.z-p.z);
        const prize=s.pickups.filter(q=>q.kind==='heal'&&p.hp<p.maxHp||q.kind==='module'&&!s.moduleBlock(q,p))
          .sort((a,b)=>d(a)-d(b))[0];
        if(prize){
          const q=s.canDrive(p,prize,.66)?prize:s.findPath(p,prize)[0];
          if(q){cmd.x=q.x-p.x;cmd.z=q.z-p.z;}
        }
        return cmd;
      });
      if(op.base&&!s.breakTime&&wave===65&&use&&!op.base.closed){
        const p=m.tank,j=nearestSystem(op,p,true);
        if(j>=0){
          const o=systems[j],q=o.panel;
          if(unlockedBase(op,j)){
            i.aim={x:o.x,z:o.z};i.fire=true;i.x=i.z=0;
          }else if(Math.hypot(p.x-q.x,p.z-q.z)<1.35)i.x=i.z=0;
          else{
            const dest=s.canDrive(p,q,.66)?q:s.findPath(p,q)[0];
            if(dest){i.x=dest.x-p.x;i.z=dest.z-p.z;}
          }
        }
      }
      if(op.fort&&op.attack&&op.tick>=op.attack.lock&&op.tick<op.attack.end){
        const a=op.attack,p=m.tank,d=Math.hypot(p.x,p.z),sign=Math.sign(a.sweep)||1;
        const angle=a.kind==='ring'?a.angle:Math.atan2(p.x,p.z)+sign*.42;
        const r=Math.min(8,Math.max(6,d)),x=Math.sin(angle)*r,z=Math.cos(angle)*r;
        if(s.canDrive(p,{x,z},.64)){i.x=x-p.x;i.z=z-p.z;}
      }
      if(op.mine&&!s.breakTime){
        const p=m.tank,w=op.mine;
        if(wave===55)for(const j of [0,1]){
          const left=pulseLeft(op,j),wall=partition(j);
          if(left===undefined||left<=0)continue;
          if(!skip&&m===members[0]&&s.lineOfSight(p,relays[j])){
            i.aim=relays[j];i.fire=true;i.power=false;i.skill=false;
          }
          if(left<42&&inLane(s,p,wall)){
            const side=p.x<wall.x?-1:1;
            for(const sign of [side,-side]){
              const q={x:wall.x+sign*(wall.w/2+1),z:p.z};
              if(s.canDrive(p,q,.64)){i.x=sign;i.z=0;i.dash=left<=12;break;}
            }
          }
        }
        const saving=lure&&wave===60;
        if(saving&&unlocked(wave,op)){
          // Keep automatic fire and area attacks away from the spare latch.
          i.skill=false;i.power=false;
        }
        if(saving||skip&&(wave===53||wave===54||wave===55||wave===59||wave===60)){
          const dx=i.aim.x-p.x,dz=i.aim.z-p.z,d=Math.hypot(dx,dz)||1;
          for(const q of wave<59?relays:anchors){
            const x=q.x-p.x,z=q.z-p.z;
            if(x*dx+z*dz>0&&Math.abs(x*dz-z*dx)/d<1.65){
              i.fire=false;i.power=false;i.skill=false;
            }
          }
        }
        if(saving&&w.loads.every(t=>!t)&&(!op.melee||op.tick<op.melee.lock||op.tick>=op.melee.end)){
          const dest=m===members[0]?drops[0]:anchors[0];
          const q=s.canDrive(p,dest,.64)?dest:s.findPath(p,dest)[0]??dest;
          i.x=q.x-p.x;i.z=q.z-p.z;
        }
        if(saving&&op.melee?.kind==='drill'&&w.loads.every(t=>!t)){
          const a=op.melee;
          // A locked fault stays put between eruption and the ring. Drop
          // the rocks during that window, or wait for a jam after a ram.
          const j=pinnedLoad(op);
          if(j>=0&&m.id!==a.target){
            const pin=anchors[j],dest={x:pin.x,z:pin.z+(j?-2:2)};
            const q=s.canDrive(p,dest,.64)?dest:s.findPath(p,dest)[0]??dest;
            i.x=q.x-p.x;i.z=q.z-p.z;i.aim=pin;
            i.fire=(a.bore?.mode==='fault'||op.tick>=a.end)&&s.lineOfSight(p,pin);i.skill=false;i.power=false;i.dash=false;
          }
        }
        if(use&&m===members[0]){
          const index=w.lines.findIndex(t=>t>0&&op.tick>=t+MINE.warning);
          if(wave===55&&!cut.has(55)&&op.tick<310){
            const goal=relays[0],path=s.findPath(p,goal);
            const q=s.canDrive(p,goal,.64)?goal:path[0]??goal;
            i.fire=false;i.power=false;i.skill=false;
            i.x=q.x-p.x;i.z=q.z-p.z;
            if(s.lineOfSight(p,goal)&&Math.hypot(p.x-goal.x,p.z-goal.z)<5){
              i.x=0;i.z=0;
            }
          }
          const cargo=unlocked(wave,op)?w.loads.findIndex((v,j)=>!v&&(j===0||wave===60)&&s.lineOfSight(p,anchors[j])):-1;
          const goal=index>=0?relays[index]:cargo>=0?anchors[cargo]:undefined;
          if(goal&&s.lineOfSight(p,goal)){
            i.aim=goal;i.fire=true;i.power=false;i.skill=false;
          }
        }
      }
      if(op.polar&&(!mine||districts)&&!s.breakTime){
        const p=m.tank,w=op.polar,switches=stationPanels(wave);
        const dist=(q:{x:number;z:number})=>Math.hypot(q.x-p.x,q.z-p.z);
        const drive=(dest:{x:number;z:number})=>{
          const q=s.canDrive(p,dest,.64)?dest:s.findPath(p,dest)[0]??dest;
          i.x=q.x-p.x;i.z=q.z-p.z;i.dash=false;
        };
        if(skip){
          if(wave===43&&dist({x:0,z:5.25})<4.5)drive({x:0,z:5.25});
          switches.forEach((q,j)=>{
            if(w.hold[j]&&dist(q)<1.65){
              const dx=p.x-q.x,dz=p.z-q.z;
              const path={x:q.x+dx*2.8,z:q.z+dz*2.8};
              drive(s.canDrive(p,path,.64)&&dist(path)>1?path:{x:0,z:q.z});
              i.power=false;i.dash=w.hold[j]>=10;
            }
          });
        }
        if(use&&m===members[0]&&panelsAvailable(wave,op)){
          const nearest=wave===50?switches[0]:[...switches].sort((a,b)=>dist(a)-dist(b))[0];
          if(wave===45&&!lightCooldown(op)&&(!lights.has(wave)||dist(nearest)<9)
            ||wave===48&&!w.ready||wave===50&&!w.ready&&!w.used){
            drive(nearest);
            if(wave===50){
              // Wait for the orbital signal before shooting through its antenna.
              i.fire=i.power=i.skill=false;
              if(dist(nearest)<1.25)i.x=i.z=0;
            }
          }
          if(wave===50&&w.ready&&!w.used&&op.pole?.order?.action==='orbit'&&s.enemies.length===1){
            i.fire=i.power=i.skill=false;
          }
        }
      }
      if(op.works&&(!polar&&!mine||districts)&&!s.breakTime){
        const p=m.tank,w=op.works;
        const drive=(dest:{x:number;z:number})=>{
          const q=s.canDrive(p,dest,.64)?dest:s.findPath(p,dest)[0]??dest;
          i.x=q.x-p.x;i.z=q.z-p.z;i.dash=false;
        };
        if(skip&&w.held>=16)drive({x:panel.x,z:panel.z-3});
        // In the no-trap run, draw the saw towards the central belts between
        // attacks. A full sweep at either support can otherwise drop a beam.
        if(skip&&wave===35&&!op.issued&&Math.abs(p.x)>2.5&&(!op.melee||op.tick>=op.melee.end)){
          drive({x:0,z:0});
        }
        if(use&&m===members[0]){
          if(canSwitch(wave,op)||wave===40&&op.tick<100)drive(panel);
          if(wave===35&&op.tick<600&&w.spans[0]===0&&(!op.melee||op.tick<op.melee.lock)){
            drive(spans[0]);i.fire=false;i.skill=false;i.power=false;
          }
          if(wave===35&&w.spans[0]>0){
            drive({x:9,z:-1});i.fire=false;i.skill=false;i.power=false;
          }
          if(wave===39){
            const q=trialCart(wave,op,0)??trialCart(wave,op,1);
            // A different exit from demolition can leave the driver behind a
            // partition. Regain sight of the conveyor before firing.
            if(q&&!s.lineOfSight(p,q))drive(panel);
            else if(q){i.aim=q;i.fire=true;}
          }
          if(wave===40){
            if(hot(op)){i.aim=boiler;i.fire=true;}
            else if(feed(op,-1)){
              // Let the diverted load reach the boiler before firing again.
              i.fire=false;i.skill=false;i.power=false;
            }else if(feed(op,1)){i.aim=generator;i.fire=true;}
          }
        }
      }
      input.set(m.id,i);
    }
  }
  if(process.argv.includes('--trace')&&s.tick%12===0){
    const e=s.enemies.find(e=>e.kind===row.boss);
    if(e)console.log(wave,op.tick,op.phase,op.changingUntil,e.state,Math.round(e.hp),...[e,...members.map(m=>m.tank)].flatMap(p=>[p.x.toFixed(2),p.z.toFixed(2)]),op.melee?.target,...op.mine?.loads??[],...wave===35?[op.melee?.kind==='saw'?op.melee.mill.mode:'-',...op.works!.spans]:[]);
  }
  s.updateAll(1/60,input);
  const events=s.drainEvents();
  if(process.argv.includes('--damage'))for(const e of events)if(e.type==='hit'&&e.target===-1)console.log(wave,op.tick,e.weapon,Math.round(e.damage??0),members[0].tank.hp.toFixed(1),members[0].powerTime.toFixed(1));
  falls+=events.filter(e=>e.type==='hit'&&e.weapon==='rockfall').length;
  fractures+=events.filter(e=>e.weapon==='seam-break').length;
  orbitalHits+=events.filter(e=>e.type==='hit'&&e.weapon==='orbital').length;
}
console.log(JSON.stringify({team,wave,transfers,down:s.expedition?.operation?.base?.down,mine:{cut:[...cut],spent:[...spent],blocked:[...blocked],falls,fractures,spent60,spentAt},station:{lights:[...lights],redirected,training,delayed,stormTicks,orbitalHits},controls:[...controls],jam,heat,disabled,caught,phase:s.phase,elapsed:Math.round(s.elapsed),district:[...district],encounters,production,talents,tactics,
  lessons:Object.fromEntries(lessons),seen:[...seen],crew:members.map(m=>[m.tank.role,m.tank.kit?.spec,m.tank.kit?.mods,m.tank.modules?.length])}));
if(recruits){
  assert.equal(s.wave,6);
  assert.deepEqual(encounters.map(row=>row[1]),['saw','drill']);
  assert(members.every(m=>m.tank.recruit&&!m.powerTime&&!m.charge&&!m.tank.kit));
  handover();
  process.exit(0);
}
assert.equal(s.wave,launch?67:end+1);
if(launch){
  assert.ok(s.expedition!.won);
  assert.deepEqual(transfers,[61,62,63,64,65,66,67]);
}else if(mine){
  const start=districts?31:51;
  assert.deepEqual(transfers,Array.from({length:61-start},(_,i)=>i+start));
  if(lure)assert.equal(falls,1,'one collapse hit after migration');
  if(use&&team.length<=2)assert.ok(cut.has(55)&&spent.has(59));
  if(use&&team.length===2)assert.ok(spent60===2&&spentAt>0);
  if(skip&&team.length===2)assert.ok(!cut.size&&!spent.size&&!falls);
}
else if(use||skip)assert.deepEqual(transfers,polar?[41,42,43,44,45,46,47,48,49,50]:[31,32,33,34,35,36,37,38,39,40]);
if(use&&!polar&&!mine&&team.length===1){
  assert.deepEqual([...controls],[33,38,40]);
  assert.ok(jam&&heat&&disabled&&caught===3);
}
if(skip&&team.length===2)assert.ok(!jam&&!heat&&controls.size===0);
if(polar&&use&&team.length===1)assert.ok(delayed&&training&&redirected&&orbitalHits>=1);
if(polar)assert.ok(stormTicks>0);
assert.equal(encounters.length,launch?19:mine?18:polar?16:end===40?14:12);
assert.deepEqual(production.map(p=>p.wave),end>=40?[15,30,40]:[15,30]);
if(launch||team.length<=2)assert.equal(seen.size,launch?7:6);
assert.deepEqual(['shooter','flanker','sniper','mortar','medic'].map(k=>lessons.get(k)),[2,4,6,8,11]);
assert.deepEqual(talents,[5,10,15,20,25,30,35,40,45,50,55,60,65].filter(n=>n<=end));
assert.deepEqual(tactics,[1,4,7,10,13,16,19,22,25,28,31,34,37,40,43,46,49,52,55,58,61,64].filter(n=>n<=end));
for(const m of members){
  assert.ok(m.tank.kit?.spec!==undefined);
  assert.ok(m.tank.kit.mods[15]!==undefined&&m.tank.kit.mods[30]!==undefined);
}
