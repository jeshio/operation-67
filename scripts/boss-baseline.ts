// Offline comparison only. No rooms, saved profiles or production bundles.
import { mkdirSync, writeFileSync } from 'node:fs';
import { ARENAS, arenaIds } from '../src/arenas';
import { autopilot } from '../src/autopilot';
import { Career } from '../src/career';
import { ENEMY_META, FINALE } from '../src/config';
import { CoopSimulation, type Member } from '../src/coop';
import { emptyInput, type Input, type Point } from '../src/simulation';
import { advancePrincipal } from '../src/operation';
import { planWave } from '../src/waves';

const dir='test-artifacts/stage7/balance',dt=1/60,seed=6702;
mkdirSync(dir,{recursive:true});
const round=(v:number)=>Math.round(v*100)/100;
function save(name:string,rows:Record<string,unknown>[]){
  const keys=Object.keys(rows[0]);
  const escape=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';
  writeFileSync(dir+'/'+name+'.csv',[keys.join(','),...rows.map(r=>keys.map(k=>escape(r[k])).join(','))].join('\n')+'\n');
}

class Recorder extends CoopSimulation {
  spawned:Record<string,number>={};
  drops:string[]=[];
  landed=new Set<number>();
  attacks:{wave:number;kind:string;id:number;attack:number;seconds:number;threat:boolean}[]=[];
  override advanceLoot(delta:number){
    super.advanceLoot(delta);
    for(const p of this.pickups)if(p.kind==='heal'&&!p.flight&&p.life>0)this.landed.add(p.id);
  }
  override updateEnemy(...args:Parameters<CoopSimulation['updateEnemy']>){
    const [e]=args,previous=e.attack,hazards=this.hazards.length,bullets=this.bullets.length;
    super.updateEnemy(...args);
    if(!this.expedition?.operation&&e.state==='windup'&&e.attack!==previous&&ENEMY_META[e.kind].tier!=='regular'){
      this.attacks.push({wave:this.wave,kind:e.kind,id:e.id,attack:e.attack,
        seconds:round(this.elapsed-this.expedition!.started),threat:threatens(this,e.id,hazards,bullets)});
    }
  }
  override createEnemy(...args:Parameters<CoopSimulation['createEnemy']>){
    const e=super.createEnemy(...args);
    this.spawned[e.kind]=(this.spawned[e.kind]??0)+1;
    return e;
  }
  override launchPickup(...args:Parameters<CoopSimulation['launchPickup']>){
    const previous=this.pickups.at(-1);
    super.launchPickup(...args);
    const p=this.pickups.at(-1);
    if(p&&p!==previous)this.drops.push([p.module??p.kind,p.reward,p.batchId].filter(Boolean).join(':'));
  }
}
function crew(size:number){
  const sim=new Recorder(seed);
  (['assault','engineer','guardian','scout'] as const).slice(0,size)
    .forEach((role,i)=>sim.assignRole(sim.addMember(-1-i,role,i),role));
  sim.start(false);
  return sim;
}
function matrix(){
  const rows=[];
  for(let size=1;size<=4;size++){
    const sim=crew(size);
    for(const arena of arenaIds)for(let wave=1;wave<=FINALE;wave++){
      sim.wave=wave;
      sim.expedition!.arena=arena;
      const plan=sim.wavePlan=planWave(wave,arena),pace=sim.pacing();
      rows.push({size,arena:ARENAS[arena],wave,bosses:plan.bosses.join('|'),roster:plan.roster.join('|'),
        point:plan.captureIndex,count:sim.countFor(size),cap:pace.maxActive,
        interval:round(plan.captureIndex===null?pace.spawnInterval:pace.captureInterval)});
    }
  }
  save('plans',rows);
}
function straight(){
  const rows=[];
  for(const [kind,w,d] of [['drill',5,20],['saw',3,14],['drill',5,9],['saw',3,7]] as const){
    const s=new CoopSimulation(seed),m=s.addMember(-1,'Игрок',0);
    s.start(false);s.wave=w-1;s.beginWave();s.obstacles=[];s.spawnTimer=999;m.shield=0;
    const p=s.targetPlayers()[0];
    Object.assign(p,{x:d/2,z:0});
    const e=s.createEnemy(kind,{x:-d/2,z:0});
    s.enemies=[e];e.cooldown=0;
    for(let t=0;t<155;t++)s.updateAll(dt,new Map());
    rows.push({kind,wave:w,distance:d,signedGap:round(p.x-e.x),hp:round(p.hp),contact:e.attackHit});
  }
  save('straight',rows);
}
function collect(s:CoopSimulation,m:Member){
  const t=m.tank,input=emptyInput();
  const dist=(p:Point)=>Math.hypot(t.x-p.x,t.z-p.z);
  const goal=s.pickups.filter(p=>!p.flight&&p.life>0&&(p.module?!s.moduleBlock(p,t):p.kind==='heal'&&t.hp<t.maxHp))
    .sort((a,b)=>Number(!!b.module)-Number(!!a.module)||dist(a)-dist(b))[0];
  if(!goal)return input;
  const next=s.canDrive(t,goal,.65)?goal:s.findPath(t,goal)[0];
  if(next&&dist(next)>.25){input.x=next.x-t.x;input.z=next.z-t.z;}
  return input;
}
// Replay only the new attack against the current, stationary crew. Keep cover,
// discard older shots, and measure contact before any damage mitigation.
function threatens(s:CoopSimulation,id:number,hazards:number,bullets:number){
  const copy=new CoopSimulation();
  copy.importCheckpoint(s.exportCheckpoint());
  const e=copy.enemies.find(x=>x.id===id)!;
  copy.bullets=copy.bullets.slice(bullets);
  copy.hazards=copy.hazards.slice(hazards);
  let contact=false;
  copy.damageTank=(_t,amount)=>{if(amount>0)contact=true;};
  for(let i=0;i<480;i++){
    if(e.state==='windup'||e.state==='execute'){
      const op=copy.expedition?.operation;
      if(op){op.tick++;advancePrincipal(copy,e,op,dt);}
      else if(i>0)copy.updateEnemy(e,dt);
    }
    else if(!copy.bullets.length&&!copy.hazards.length)return false;
    copy.updateBullets(dt);copy.updateHazards(dt);
    if(contact)return true;
    copy.elapsed+=dt;
  }
  throw Error('Attack replay timeout: '+e.kind);
}

function campaign(size:number,assisted:boolean){
  const s=crew(size),team=[...s.members.values()],career=new Career(null,'baseline');
  const observe=()=>career.observe({matchId:'baseline',round:1,hostEpoch:1,tick:s.tick,state:s,names:[]},'coop',new Date(2026,11,18,12));
  const hp=()=>team.map(m=>round(m.tank.hp)).join('|');
  const name=(assisted?'assisted':'normal')+'-'+size;
  const rows=[],inputs=new Map<number,Input>();
  const firstPower=new Map<number,number>(),firstReady=new Map<number,number>();
  const times=(values:Map<number,number>)=>team.map(m=>values.get(m.id)??'-').join('|');
  observe();
  while(s.phase==='playing'&&!s.expedition!.won){
    const {wave,elapsed:start,wavePlan:plan}=s,run=s.expedition!;
    const before=hp(),pressure=run.pressure,arena=ARENAS[run.arena];
    const previousRepairs=s.landed.size;
    let injected=0,assists=0,heals=0,zoneSeconds=0,modules=0,damage=0;
    const first=new Map<number,number>();
    s.spawned={};s.drops=[];
    function step(pause:boolean){
      if(s.elapsed-start>600)throw Error(name+' stuck on wave '+wave);
      for(const m of team){
        const t=m.tank;
        if(assisted&&t.hp>0&&t.hp<t.maxHp*.55){
          injected+=t.maxHp-t.hp;t.hp=t.maxHp;assists++;
        }
        if(s.tick%6===0||s.elapsed===start||!inputs.has(m.id)||s.opening){
          inputs.set(m.id,pause?collect(s,m):s.opening?emptyInput():s.inPlayer(m,()=>autopilot(s)));
        }
        const i=inputs.get(m.id)!;
        if(!pause&&!first.has(m.id)&&(i.fire||i.power||i.dash||i.x||i.z))first.set(m.id,round(s.elapsed-start));
      }
      if(s.repairZone)zoneSeconds+=dt;
      s.updateAll(dt,inputs);
      const op=s.expedition?.operation;
      const attack=op?.attack??op?.melee??op?.ranged??op?.production?.cycle;
      // Production is a supply action, not a damaging telegraph.
      if(op&&attack&&attack.kind!=='batch'&&attack.start===op.tick&&!pause){
        const e=s.enemies.find(e=>e.id===attack.source)!;
        s.attacks.push({wave,kind:e.kind,id:e.id,attack:e.attack,
          seconds:round(s.elapsed-start),threat:threatens(s,e.id,s.hazards.length,s.bullets.length)});
      }
      for(const event of s.drainEvents()){
        const id=event.actorId;
        if(event.type==='power'&&id!==undefined&&!firstPower.has(id))firstPower.set(id,round(s.elapsed));
        if(event.type==='ready'&&id!==undefined&&!firstReady.has(id))firstReady.set(id,round(s.elapsed));
        if(event.type==='hit'&&event.target!==undefined&&event.target<0&&!first.has(event.target)&&!pause)damage+=event.damage??0;
        if(event.type==='pickup'&&event.pickupKind==='heal')heals++;
        if(event.type==='upgrade'&&event.module)modules++;
      }
    }
    while(s.phase==='playing'&&!s.breakTime&&!run.won)step(false);
    inputs.clear();
    const fight=round(s.elapsed-start),clear=!!s.breakTime||run.won;
    while(s.phase==='playing'&&s.breakTime>0&&!run.won)step(true);
    observe();
    const attacks=s.attacks.filter(a=>a.wave===wave);
    rows.push({wave,arena,clear,pressure,planned:plan.count,bosses:plan.bosses.join('|'),point:plan.captureIndex,
      spawned:Object.entries(s.spawned).map(([k,v])=>k+'='+v).join('|'),fight,end:round(s.elapsed),
      attempts:attacks.length,miss:attacks.filter(a=>!a.threat).length,
      firstInput:times(first),earlyDamage:round(damage),hpStart:before,hpEnd:hp(),assists,injected:round(injected),
      drops:s.drops.join('|'),landed:s.landed.size-previousRepairs,heals,zoneSeconds:round(zoneSeconds),
      modules,equipped:team.map(m=>m.tank.modules?.length??0).join('|'),
      score:s.score,xp:career.xp,firstReady:times(firstReady),firstPower:times(firstPower)});
  }
  save(name,rows);
  save(name+'-attacks',s.attacks);
  console.log(name,rows.length,s.phase,s.expedition!.won,s.attacks.length);
  if(assisted&&!s.expedition!.won)throw Error(name+' failed');
}
if(!process.argv[2]){matrix();straight();}
else {
  const size=Number(process.argv[2]);
  if(![1,2,3,4].includes(size))throw Error('Expected a crew size from 1 to 4');
  campaign(size,false);
  campaign(size,true);
}
