// --touch exercises the same one-tap skill targeting as a phone.
// --middle and --late use practice equipment at waves 31 and 61.
// --coordinated collects loot, follows the Guardian and alternates shields.
// --tempest enables both Artillery decisions. --shift or --discharge isolates one of them.
// --rush shares full heat when a dash is cooling.
import { stages } from '../src/assault';
// --control and --assaults start full campaigns unless a practice flag is set.
import { canRedeploy,canDispatch,patient,SHOP } from '../src/workshop';
import { canShift,energized,readyRods } from '../src/tempest';
import { landing,swapWindow } from '../src/scout';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { practiceLoadout } from '../src/qa-eclipse-scenario';
import { tankStats } from '../src/modules';
import { equip } from '../src/challenge';
import { paired } from '../src/evolutions';
import { CoopSimulation,type Member } from '../src/coop';
import { autopilot } from '../src/autopilot';
import { emptyInput, type Input,type Point } from '../src/simulation';
import { ROLES,type Role } from '../src/roles';
import { talentWindow } from '../src/tactics';
import { voting } from '../src/expedition';

const standard:Role[][]=[['assault'],['artillery'],['assault','assault','assault','assault'],
  ['assault','engineer','guardian','scout'],['artillery','engineer','guardian','scout']];
const args=process.argv.slice(2),late=args.includes('--late'),evade=args.includes('--evade');
const touch=args.includes('--touch'),control=args.includes('--control'),matrix=args.includes('--matrix'),night=args.includes('--eclipse');
const team=args.includes('--coordinated'),middle=args.includes('--middle');
const moveStorm=args.includes('--tempest')||args.includes('--shift');
const earlyDischarge=args.includes('--tempest')||args.includes('--discharge');
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
function approach(sim:CoopSimulation,t:Point,goal:Point){
  const p=sim.canDrive(t,goal,.65)?goal:sim.findPath(t,goal)[0];
  return p&&dist(p,t)>.25?{x:p.x-t.x,z:p.z-t.z}:{x:0,z:0};
}
function regroup(sim:CoopSimulation,m:Member){
  const t=m.tank;
  const goal=sim.pickups.filter(p=>p.module&&!sim.moduleBlock(p,t))
    .sort((a,b)=>dist(a,t)-dist(b,t))[0]??{x:0,z:2};
  return approach(sim,t,goal);
}
function upgrade(m:Member,wave:number):0|1{
  const t=m.tank;
  if(paired(wave))return Number(
    t.role==='guardian'&&(wave===15||wave===50)||
    t.role==='scout'&&wave!==50||t.role==='artillery'&&wave===30
  ) as 0|1;
  const value=(slot:0|1)=>{
    const pick=m.offer?.[slot];
    return (t.kit?.ranks[slot]??0)+(pick&&!t.kit?.learned.includes(pick)?5:0);
  };
  return value(1)>=value(0)?1:0;
}
const roster=Object.keys(ROLES) as Role[];
const combinations=(size:number,from=0):Role[][]=>size===0?[[]]:
  roster.slice(from).flatMap((role,i)=>combinations(size-1,from+i+1).map(tail=>[role,...tail]));
const groups=[...combinations(1),...combinations(2),...roster.map(role=>[role,role]),
  ...combinations(3),...combinations(4),...roster.map(role=>[role,role,role,role])];
// Keep the same teammates and seating order when comparing successive builds.
const stack=roster.find(role=>args.includes('--stack='+role));
if(!stack&&args.some(arg=>arg.startsWith('--stack=')))throw Error('Unknown role for --stack');
const partners:Role[]=['guardian','engineer','scout','artillery','assault'];
const squads:Role[][]=stack?[1,2,3,4].map(n=>[...partners.filter(r=>r!==stack).slice(0,4-n),...Array<Role>(n).fill(stack)]):
  args.includes('--assaults')?[['assault','assault','assault','assault']]:control?[['artillery','engineer','guardian','scout']]:matrix?groups:standard;
const numbers=args.filter(x=>!x.startsWith('--')).map(Number);
const seeds=numbers.length?numbers:[6702,149,581,871,42];
for(const seed of seeds)for(const roles of squads){
  if(args.includes('--solo')&&roles.length>1)continue;
  const sim=new CoopSimulation(seed);
  roles.forEach((role,i)=>sim.assignRole(sim.addMember(-1-i,role,i),role));
  sim.start(false);
  const host=args.includes('--checkpoints')?new HostSimulation():undefined;
  const context={matchId:'roles',round:1,hostEpoch:1,battleMode:night?'eclipse' as const:'coop' as const,
    players:roles.map((role,i)=>({id:-1-i,name:role,role,skin:i,present:true,connected:true,foreground:true}))};
  if(host){host.sim=sim;host.context=context;}
  if(late||middle){
    sim.wave=middle?30:60;
    sim.beginWave();
    for(const m of sim.members.values()){
      const t=m.tank;
      Object.assign(t,practiceLoadout(t.role!));
      if(middle)t.modules=t.modules?.slice(0,6);
      const side=(seed-m.id)%2===0?0:1;
      Object.assign(t.kit!,{spec:side,mods:{15:side,30:side,...(!middle&&{50:side})},learned:['drive','haste'],bonus:middle?10:20});
      t.hp=t.maxHp=tankStats(t).maxHp;
      m.charge=67;
    }
  }
  if(night){
    sim.beginEclipse(true);
    for(const p of context.players)equip(sim.members.get(p.id)!,p);
  }
  let peakEnemies=0,peakBullets=0,peakHazards=0;
  let swaps=0,deliveries=0,reserve=0,rescues=0;
  let shifts=0,rods=0,discharges=0,manual=0,full=0,triple=0,critical=0,shattered=0;
  let breakerShots=0,boosts=0,early=0,maxBoost=0;
  let downs=0,peak=0,wait=0,stuck=0;
  const inputs=new Map<number,Input>();
  while(sim.phase==='playing'&&sim.elapsed<(night?192:5400)){
    if(peak!==sim.wave){
      peak=sim.wave;stuck=sim.elapsed;
      if(args.includes('--trace'))console.error(seed,peak,Math.round(stuck),[...sim.members.values()].map(m=>Math.ceil(m.tank.hp)+'('+m.tank.modules?.length+')').join('/'));
    }
    // Large boss pairs can outlast the first three minutes with a lone survivor.
    if(sim.elapsed-stuck>600)break;
    if(sim.breakTime)wait++;
    const living=team?[...sim.members.values()].filter(q=>q.tank.hp>0):[];
    const leader=living.find(q=>q.tank.role==='guardian')??living[0];
    for(const m of sim.members.values()){
      const wave=sim.wave,slot:0|1=team?upgrade(m,wave):(seed+wave+Math.abs(m.id))%2===0?0:1;
      const t=m.tank;
      if(sim.breakTime){
        if(team&&sim.tick%6&&inputs.get(m.id)?.tactic?.wave===wave)continue;
        const tactic=talentWindow(wave,sim.breakTime)?{wave,slot,talent:true as const}:
          voting(wave,sim.breakTime)?{wave,slot:0 as const,route:true as const}:team?{wave,slot:0 as const}:undefined;
        inputs.set(m.id,{...emptyInput(),tactic,...(team&&regroup(sim,m))});
      }else if(t.hp>0){
        if(sim.tick%6!==0&&inputs.has(m.id))continue;
        const i=sim.inPlayer(m,()=>autopilot(sim));
        if(team&&leader){
          if(leader!==m&&dist(leader.tank,t)>1.35)Object.assign(i,approach(sim,t,leader.tank));
          else if(t.role==='artillery'&&dist(i.aim,t)>15)Object.assign(i,approach(sim,t,i.aim));
          const guard=living.find(q=>q.tank.role==='guardian'&&dist(q.tank,t)<4);
          const protectedNow=guard&&((guard.tank.kit?.field?.until??0)>sim.elapsed||guard.powerTime>0);
          if(!sim.enemies.length||protectedNow&&t.role!=='artillery')i.power=false;
          if(t.role==='engineer'&&!living.some(q=>q.tank.hp<q.tank.maxHp*.75)&&living.length===roles.length)i.power=false;
        }
        if(evade&&m.dashCooldown<=0&&m.powerTime<=0&&m.shield<=0){
          const danger=sim.hazards.find(h=>{
            if(h.delay<0||h.delay>.36)return false;
            const x=t.x-h.x,z=t.z-h.z;
            return h.kind==='circle'?Math.hypot(x,z)<h.radius+.6:
              Math.abs(x*Math.cos(h.angle)-z*Math.sin(h.angle))<h.radius+.8&&Math.hypot(x,z)<h.length+1;
          });
          if(danger){
            const angle=danger.kind==='circle'?Math.atan2(t.x-danger.x,t.z-danger.z):danger.angle+Math.PI/2;
            for(const sign of [1,-1]){
              const x=sign*Math.sin(angle),z=sign*Math.cos(angle);
              if(sim.canDrive(t,{x:t.x+x*4,z:t.z+z*4},.64)){i.x=x;i.z=z;i.dash=true;break;}
            }
          }
        }
        const d=Math.hypot(i.aim.x-t.x,i.aim.z-t.z);
        const fire=i.fire||t.role==='artillery'&&!!sim.enemies.length&&d<17;
        const swapping=swapWindow(t,sim.elapsed);
        const pad=swapping&&args.includes('--swap')&&sim.elapsed-t.kit!.last>.3?landing(sim,t):undefined;
        const threats=(p:Point)=>sim.enemies.filter(e=>dist(p,e)<4).length+
          sim.hazards.filter(h=>h.kind==='circle'&&h.delay<.5&&h.delay>=0&&dist(h,p)<h.radius+.65).length*3;
        const escape=pad&&typeof pad!=='string'&&m.powerTime<=0&&!i.power&&threats(t)>threats(pad);
        let dispatch=false;
        if(t.role==='engineer'&&args.includes('--dispatch')){
          const field=t.kit?.field;
          if(field&&canDispatch(t,sim.elapsed)&&sim.elapsed-t.kit!.last>=SHOP.arm){
            const q=patient(sim.targetPlayers(),field);
            dispatch=!!q&&(q.hp<.6*q.maxHp||dist(q,field)>=field.r&&q.maxHp-q.hp>=8);
          }
          if(canRedeploy(t,m.powerTime)){
            i.power=sim.soloCrew?m.powerTime<1.3:[...sim.members.values()].some(q=>q.tank.hp<=0&&q.rescueProgress!==undefined);
          }
        }
        let shift=false;
        if(t.role==='artillery'&&(moveStorm||earlyDischarge)){
          const field=t.kit?.field;
          if(moveStorm&&field&&canShift(t,sim.elapsed)&&sim.enemies.some(e=>e.hp>0&&dist(e,t)<=17))
            shift=!sim.enemies.some(e=>e.hp>0&&dist(e,field)<=field.r);
          const n=readyRods(t,sim.elapsed);
          if(earlyDischarge&&n&&m.powerTime>0){
            const hits=sim.enemies.filter(e=>e.hp>0&&energized(e,t.kit!.circuit!.rods)).length;
            i.power=hits>=2||n===3&&hits>=1;
          }
        }
        if(t.role==='assault'&&args.includes('--rush')&&m.powerTime>0)
          i.power=stages(t)===3&&[...sim.members.values()].some(q=>q.tank.hp>0&&q.dashCooldown>1);
        const skill=shift||dispatch||!!escape||!swapping&&(team?!!sim.enemies.length&&d<17&&!(t.role==='guardian'&&(m.powerTime>0||i.power)):fire&&d<16)&&sim.elapsed>=t.kit!.next;
        inputs.set(m.id,{...i,aim:{x:i.aim.x,z:i.aim.z},fire,skill,...(skill&&touch?{skillAim:'auto' as const}:{})});
      }else inputs.delete(m.id);
    }
    sim.updateAll(1/60,inputs);
    // Skills and powers are edge-triggered even when bots hold their direction for six ticks.
    for(const i of inputs.values()){i.skill=false;i.power=false;}
    if(host&&sim.tick%60===0){
      host.tick=sim.tick;
      if(!validSnapshot(host.snapshot(),context)||!validCheckpoint(host.checkpoint(),context))
        throw Error('Invalid network state at seed '+seed+', wave '+sim.wave+', tick '+sim.tick);
    }
    peakEnemies=Math.max(peakEnemies,sim.enemies.length+sim.portals.length);
    peakBullets=Math.max(peakBullets,sim.bullets.length);
    peakHazards=Math.max(peakHazards,sim.hazards.length);
    if(peakEnemies>12||peakBullets>160||peakHazards>36)throw Error('Simulation budget exceeded');
    for(const e of sim.drainEvents()){
      if(e.type==='explode'&&e.owner==='roma'&&e.target!==undefined&&e.target<0)downs++;
      if(e.weapon==='swap')swaps++;
      if(e.weapon==='shift')shifts++;
      if(e.type==='scenery'&&e.weapon==='breaker')breakerShots++;
      if(e.weapon==='overdrive'){boosts++;if(e.powered)early++;if(e.amount===3)maxBoost++;}
      if(e.weapon==='rod')rods++;
      if(e.weapon==='arc'&&e.type==='explode'&&e.amount===1.5)critical++;
      if(e.weapon==='arc'&&e.type==='crate')shattered++;
      // The Barrier also emits a discharge sound, without a player circuit.
      if(e.weapon==='discharge'&&e.actorId!==undefined&&sim.members.has(e.actorId)){
        discharges++;
        if(e.powered&&e.amount===200)triple++;
        if(sim.members.get(e.actorId!)!.powerTime>0)manual++;
        if(e.impacts?.length===3)full++;
      }
      if(e.weapon==='delivery')deliveries++;
      if(e.weapon==='plates')reserve++;
      if(e.type==='rescue'&&e.actorId!==e.target)rescues++;
    }
  }
  if(args.includes('--require-win')&&!sim.expedition?.won)process.exitCode=1;
  console.log(JSON.stringify({seed,roles,late,night,team,middle,evade,touch,peakEnemies,peakBullets,peakHazards,at:sim.wave,won:!!sim.expedition?.won,downs,swaps,deliveries,reserve,rescues,
    shifts,rods,discharges,manual,full,triple,critical,shattered,breakerShots,boosts,early,maxBoost,
    result:sim.phase==='playing'?(night?'survived':'timeout'):sim.phase,seconds:Math.round(sim.elapsed),wait:Math.round(wait/60)}));
}
