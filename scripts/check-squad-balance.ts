// --touch exercises the same one-tap skill targeting as a phone.
// Standard runs start from wave 1. --late explicitly tests the last seven waves
// with an equipped crew. Neither run grants immunity or skips ongoing battles.
import { practiceLoadout } from '../src/qa-eclipse-scenario';
import { tankStats } from '../src/modules';
import { CoopSimulation } from '../src/coop';
import { autopilot } from '../src/autopilot';
import { emptyInput, type Input } from '../src/simulation';
import { type Role } from '../src/roles';
import { talentWindow } from '../src/tactics';
import { voting } from '../src/expedition';

const squads:Role[][]=[['assault'],['artillery'],['assault','assault','assault','assault'],
  ['assault','engineer','guardian','scout'],['artillery','engineer','guardian','scout']];
const args=process.argv.slice(2),late=args.includes('--late'),evade=args.includes('--evade');
const touch=args.includes('--touch');
const numbers=args.filter(x=>!x.startsWith('--')).map(Number);
const seeds=numbers.length?numbers:[6702,149,581,871,42];
for(const seed of seeds)for(const roles of squads){
  if(args.includes('--solo')&&roles.length>1)continue;
  const sim=new CoopSimulation(seed);
  roles.forEach((role,i)=>sim.assignRole(sim.addMember(-1-i,role,i),role));
  sim.start(false);
  if(late){
    sim.wave=60;
    sim.beginWave();
    for(const m of sim.members.values()){
      const t=m.tank;
      Object.assign(t,practiceLoadout(t.role!));
      const side=(seed-m.id)%2===0?0:1;
      Object.assign(t.kit!,{spec:side,mods:{15:side,30:side,50:side},learned:['drive','haste'],bonus:20});
      t.hp=t.maxHp=tankStats(t).maxHp;
      m.charge=67;
    }
  }
  let downs=0,peak=0,wait=0,stuck=0;
  const inputs=new Map<number,Input>();
  while(sim.phase==='playing'&&sim.elapsed<5400){
    if(peak!==sim.wave){peak=sim.wave;stuck=sim.elapsed;}
    // Large boss pairs can outlast the first three minutes with a lone survivor.
    if(sim.elapsed-stuck>600)break;
    if(sim.breakTime)wait++;
    for(const m of sim.members.values()){
      const wave=sim.wave,slot:0|1=(seed+wave+Math.abs(m.id))%2===0?0:1;
      const t=m.tank;
      if(sim.breakTime){
        const tactic=talentWindow(wave,sim.breakTime)?{wave,slot,talent:true as const}:
          voting(wave,sim.breakTime)?{wave,slot:0 as const,route:true as const}:undefined;
        inputs.set(m.id,{...emptyInput(),tactic});
      }else if(t.hp>0){
        if(sim.tick%6!==0&&inputs.has(m.id))continue;
        const i=sim.inPlayer(m,()=>autopilot(sim));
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
        const skill=fire&&d<16&&sim.elapsed>=t.kit!.next;
        inputs.set(m.id,{...i,aim:{x:i.aim.x,z:i.aim.z},fire,skill,...(skill&&touch?{skillAim:'auto' as const}:{})});
      }else inputs.delete(m.id);
    }
    sim.updateAll(1/60,inputs);
    for(const e of sim.drainEvents())if(e.type==='explode'&&e.owner==='roma'&&e.target!==undefined&&e.target<0)downs++;
  }
  console.log(JSON.stringify({seed,roles,late,evade,touch,at:sim.wave,won:!!sim.expedition?.won,downs,
    result:sim.phase==='playing'?'timeout':sim.phase,seconds:Math.round(sim.elapsed),wait:Math.round(wait/60)}));
}
