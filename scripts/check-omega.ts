// Local rehearsal only. Compare the same circular routes with and without
// deliberate counters. Both variants fire, use class skills and change host.
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { emptyInput, type Input, type Point } from '../src/simulation';
import { bearing } from '../src/walker-shape';
import { connector, laneDistance } from '../src/omega-shape';
import { ORBIT } from '../src/orbit';
import { packets, transfer } from '../tests/campaign-packets';

// Isolate the cost of plasma without changing the host or the movement routes.
const noDash=process.argv.includes('--no-dash');
const dodgePlasma=!process.argv.includes('--no-plasma-dash');
function duel(size:number,counters:boolean,radius:number){
  let {sim:s}=practiceCampaign('assault',67,undefined,0,size===1?'pair':'orbit',size);
  if(size===2)for(let i=0;i<=ORBIT.ready;i++)s.updateAll(1/60,new Map());
  for(const m of s.members.values()){m.tank.hp=m.tank.maxHp;m.shield=0;}
  let tick=0,damage=0,plasma=0;
  for(;tick<60*250&&s.phase==='playing';tick++){
    const op=s.expedition!.operation!,q=op.siege!.omega!.pair!,t=op.tick-q.since;
    if(q.finished)break;
    const input=new Map<number,Input>();
    for(const p of s.targetPlayers()){
      const a=bearing({x:0,z:0},p),d=Math.hypot(p.x,p.z);
      let move=a+Math.PI/2+Math.atan((d-radius)*.66);
      const dist=(e:Point)=>Math.hypot(p.x-e.x,p.z-e.z);
      const e=s.enemies.filter(e=>e.hp).sort((a,b)=>dist(a)-dist(b))[0];
      const node=s.enemies.map((e,i)=>connector(q,e,!!i,t)).find(e=>e&&s.lineOfSight(p,e));
      const aim=counters&&node?node:{x:e.x,z:e.z};
      if(counters){
        if(q.move==='scissors'&&t>24&&t<118||q.move==='vise'&&t<180)
          move=q.axis+Math.PI/2*(Math.sin(a-q.axis)>0?1:-1);
        if(q.move==='slam'&&t>9&&t<66&&dist(q.center)<8)move=bearing(q.center,p)+.14;
      }
      const dash=counters&&!noDash&&(q.move==='slam'&&t===58&&dist(q.center)<7.7||
        q.move==='link'&&t>=87&&t<186&&laneDistance(p,s.enemies[0],s.enemies[1])<3||
        q.move==='transfer'&&t===123||dodgePlasma&&s.bullets.some(b=>b.owner==='enemy'&&dist(b)<4));
      input.set(p.id,{...emptyInput(),x:Math.sin(move),z:Math.cos(move),aim,fire:true,skill:tick%90===0,skillAim:'auto',power:true,dash});
    }
    s.updateAll(1/60,input);
    for(const event of s.drainEvents())if(event.type==='hit'&&event.target!==undefined&&s.members.has(event.target)){
      damage+=event.damage??0;
      if(event.weapon==='omega-plasma')plasma+=event.damage??0;
    }
    if(tick%149===0)s=transfer(s);
  }
  packets(s);
  const omega=s.expedition!.operation!.siege!.omega!;
  return {size,counters,radius,seconds:Math.round(tick/60),hp:Math.ceil(100*omega.hp/omega.maxHp),damage,plasma,
    result:omega.pair!.finished?'win':s.phase==='playing'?'timeout':'loss'};
}
for(const size of [1,2])for(const counters of [false,true]){
  const runs=[6,8,10,12,13].map(r=>duel(size,counters,r));
  console.table(runs.map(r=>({...r,damage:+r.damage.toFixed(2),plasma:+r.plasma.toFixed(2)})));
  const mean=(key:'damage'|'plasma')=>+(runs.reduce((n,r)=>n+r[key],0)/runs.length).toFixed(2);
  console.log({size,counters,dash:!counters||noDash?'off':dodgePlasma?'all':'combos',
    wins:runs.filter(r=>r.result==='win').length,meanDamage:mean('damage'),meanPlasma:mean('plasma')});
}
