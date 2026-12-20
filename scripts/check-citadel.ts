// Local first-life rehearsal. Only the starting loadouts are assigned here.
// Drivers know the lock times. They fire at the hull or nearby guards and
// do not deliberately aim for the cylinders, pads or coils. With --intercept
// they switch fire to visible, active drones on the same driving routes.
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput, type Input } from '../src/simulation';
import { firingWindow, repairStatus, SIEGE } from '../src/siege-shape';
import { WALK } from '../src/walker-shape';
import { tankStats } from '../src/modules';
import { transfer, packets } from '../tests/campaign-packets';

const roles=['assault','guardian','artillery','scout'] as const;
const radii=[12.58,13.58,14.58,15.58,16.58];
const limit=8*60*60;
const intercept=process.argv.includes('--intercept');
function run(size:number,radius:number,equipped:boolean){
  let {sim:s}=practiceCampaign('assault',67,undefined,0,'ground');
  for(let i=1;i<size;i++)s.assignRole(s.addMember(-1-i,'Пилот '+i,i),roles[i]);
  for(const {tank} of s.members.values()){
    tank.talents=['drive','haste'];
    Object.assign(tank.kit!,{learned:['drive','haste'],mods:{15:0,30:0,50:0},bonus:20});
    tank.tactic='guard';
    tank.modules=equipped?['armor','cannon','loader','repair']:[];
    tank.hp=tank.maxHp=tankStats(tank).maxHp;
  }
  const ticks=[0,0,0],dirs=roles.map(()=>1);
  let waves=0,healed=0;
  for(let j=0;j<limit&&s.phase==='playing';j++){
    const op=s.expedition!.operation!,v=op.siege!,w=v.walk,a=v.order,boss=s.enemies[0];
    if(v.done)break;
    const input=new Map<number,Input>(),age=w?op.tick-w.since:0;
    const window=a&&firingWindow(a,op.tick);
    const job=intercept&&repairStatus(v,op.tick,boss);
    for(let i=0;i<size;i++){
      const p=s.members.get(-1-i)!.tank;
      const dx=p.x-boss.x,dz=p.z-boss.z,r=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
      const error=(radius+i*.75-r)*.66;
      if(a&&window&&op.tick===window.lock+(a.kind==='rockets'?36:0)&&(!window.index||a.kind==='salvo'))dirs[i]*=-1;
      const distance=(q:{x:number;z:number})=>Math.hypot(p.x-q.x,p.z-q.z);
      const near=s.enemies.slice(1).filter(q=>s.lineOfSight(p,q)&&distance(q)<9).sort((a,b)=>distance(a)-distance(b))[0];
      const gap=w?.gaps[i]??w?.gaps[0],sin=Math.sin(angle),cos=Math.cos(angle);
      let x=dirs[i]*cos+error*sin,z=-dirs[i]*sin+error*cos;
      if(gap!==undefined&&age<WALK.pulse+WALK.sweep+1){
        const da=Math.atan2(Math.sin(gap-angle),Math.cos(gap-angle));
        x=cos*da*r;z=-sin*da*r;
      }
      const dash=!!w&&(w.move==='low'&&age===90||w.move==='high'&&age===59||
        w.move==='stride'&&age===78&&distance(w.stamp)<7)||
        s.bullets.some(b=>b.owner==='enemy'&&b.weapon==='citadel-shell'&&distance(b)<4.7)||
        s.hazards.some(h=>h.delay<.17&&distance(h)<h.radius+1);
      const aim=job&&job.working&&s.lineOfSight(p,job.p)?job.p:near??{x:boss.x,z:boss.z};
      input.set(p.id,{...emptyInput(),x,z,fire:j>=SIEGE.entry,dash,power:true,skill:j>151&&j%90===0,skillAim:'auto',aim});
    }
    ticks[op.phase-1]++;
    s.updateAll(1/60,input);
    for(const event of s.drainEvents()){
      if(event.weapon==='siege-pulse'||event.weapon==='siege-inward')waves++;
      if(event.weapon==='siege-weld'||event.weapon==='siege-repaired')healed+=event.amount??0;
    }
    if(j%149===0)s=transfer(s);
  }
  packets(s);
  const op=s.expedition!.operation!;
  const result=op.siege!.done?'win':s.phase==='playing'?'timeout':'loss';
  const restoredPct=Math.round(1000*healed/s.enemies[0].maxHp)/10;
  return {size,radius,result,seconds:Math.round(op.tick/60),phases:ticks.map(t=>Math.round(t/60)).join('/'),waves,alive:s.targetPlayers().length,restoredPct};
}

for(const equipped of [false,true]){
  const runs=roles.flatMap((_,i)=>radii.map(radius=>run(i+1,radius,equipped)));
  const wins=runs.filter(r=>r.result==='win').map(r=>r.seconds).sort((a,b)=>a-b);
  const mid=Math.floor(wins.length/2);
  const median=wins.length?(wins[mid]+wins[Math.floor((wins.length-1)/2)])/2:null;
  console.table(runs);
  const meanRestoredPct=Math.round(10*runs.reduce((sum,r)=>sum+r.restoredPct,0)/runs.length)/10;
  console.log({intercept,modules:equipped?4:0,wins:wins.length,timeouts:runs.filter(r=>r.result==='timeout').length,median,meanRestoredPct});
}
