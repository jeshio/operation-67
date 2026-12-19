import { isRole, pilotOf } from '../roles';
import { dockTank } from '../factory-shape';
import { ballot, equip } from '../challenge';
import { CAMPAIGN } from '../arenas';
import { SectorSimulation } from '../sector-simulation';
import { RaceSimulation } from '../race-simulation';
import { InterceptSimulation } from '../intercept-simulation';
import { CoopSimulation } from '../coop';
import { emptyInput, type Input } from '../simulation';
import { matches, validBatch, type BattleCheckpoint, type Envelope, type HostAssignment, type InputBatch, type InputFrame, type Participant, type WorldSnapshot } from '../protocol';
import { NET } from './config';

interface Driver {
  last:Input; at:number; received:number; controlEpoch:number; floor:number; commands:Set<number>; queue:{frame:InputFrame;at:number}[];
  tacticSeq?:number;
  actions:Map<number,{input:Input;at:number}>; seen:Set<number>;
}
export class HostSimulation {
  private squad=false;
  sim:CoopSimulation=new CoopSimulation();
  context:Envelope={matchId:'',round:0,hostEpoch:0};
  tick=0; ack:Record<string,number>={}; private drivers=new Map<number,Driver>();
  private events:WorldSnapshot['events']=[];
  load(assignment:HostAssignment) {
    this.context={matchId:assignment.matchId,round:assignment.round,hostEpoch:assignment.hostEpoch};
    const previous=assignment.checkpoint?.simulation;
    const mode=assignment.battleMode??(previous?.race?'race':previous?.sector?'sector':previous?.intercept?'intercept':'coop');
    this.squad=mode==='coop'||mode==='eclipse';
    const seed=Array.from(assignment.matchId).reduce((hash,c)=>Math.imul(hash,31)+c.charCodeAt(0)|0, assignment.round);
    this.sim=mode==='race'?new RaceSimulation(seed):mode==='sector'?new SectorSimulation(seed):mode==='intercept'?new InterceptSimulation(seed):new CoopSimulation(seed,seed,mode==='eclipse'?ballot(assignment.players,seed):CAMPAIGN[0].arena);
    this.sim.campaignRound=assignment.round;
    const available=assignment.checkpoint;
    const cp=available?.round===assignment.round?available:null;
    if(cp)this.sim.importCheckpoint(cp.simulation);
    this.tick=cp?.tick??0;this.ack=cp&&matches(cp,this.context)?{...cp.ack}:{};this.drivers.clear();this.events=[];
    this.syncMembers(assignment.players);
    if(assignment.round>0&&cp?.round!==assignment.round){
      if(this.sim instanceof InterceptSimulation||this.sim instanceof SectorSimulation||this.sim instanceof RaceSimulation){
        const lineup=assignment.players.filter(p=>p.present&&p.connected&&p.foreground).map(p=>p.id);
        this.sim.start(false,lineup,assignment.yard);
      }else {
        this.sim.start(false);
        if(mode==='eclipse'){
          this.sim.beginEclipse(true);
          for(const p of assignment.players)if(p.present)equip(this.sim.members.get(p.id)!,p);
        }
      }
      this.tick=0;this.ack={};
    }
    this.sim.drainEvents();
    if(cp&&matches(cp,this.context))for(const [id,seen] of Object.entries(cp.actions??{}))this.driver(Number(id)).seen=new Set(seen);
  }
  syncMembers(players:Participant[]) {
    const present=new Map(players.filter(p=>p.present).map(p=>[p.id,p]));
    for(const m of this.sim.members.values())if(!present.has(m.id)){m.present=false;m.connected=false;this.drivers.delete(m.id);}
    for(const p of present.values()){
      let m=this.sim.members.get(p.id);
      const fresh=!m;
      if(!m?.present)m=this.sim.addMember(p.id,p.name,p.skin);
      const yard=this.sim.intercept??this.sim.sector??this.sim.race;
      if(yard&&(!yard.roles[p.id]||this.sim.phase==='menu'))yard.roles[p.id]=isRole(p.role)?p.role:'assault';
      if(this.squad&&p.role&&(!pilotOf(m.tank)||this.sim.phase==='menu'))this.sim.assignRole(m,p.role);
      if(fresh&&this.sim.expedition?.standalone)equip(m,p);
      m.name=p.name;m.skin=p.skin;m.tank.displayName=p.name;m.tank.skin=p.skin;m.connected=p.connected;m.away=!p.foreground;
      if(!p.connected||!p.foreground)this.drivers.delete(p.id);
    }
    const op=this.sim.expedition?.operation;
    if(op&&present.size){
      // Keep the shared charge and any locked target coordinates when its owner leaves.
      const successor=players.find(p=>p.present&&p.connected&&p.foreground)??present.values().next().value!;
      const owner=(id:number)=>id&&!present.has(id)?successor.id:id;
      if(op.attack){
        op.attack.target=owner(op.attack.target);
        op.attack.hit=op.attack.hit.filter(id=>present.has(id));
      }
      if(op.polar)op.polar.ready=owner(op.polar.ready);
      if(op.mine)op.mine.operators=op.mine.operators.map(owner);
      if(op.melee){
        op.melee.target=owner(op.melee.target);
        if(op.melee.kind==='drill'){
          op.melee.pushed=op.melee.pushed.filter(id=>present.has(id));
          const b=op.melee.bore;
          if(b)b.crossings=b.crossings.filter(q=>present.has(q.id));
        }
      }
      const g=op.ranged;
      if(g)g.target=owner(g.target);
      if(op.foundry){
        const a=op.foundry;
        if(a.target&&!present.has(a.target.id))delete a.target;
        a.grace=a.grace.filter(g=>present.has(g.id));
        for(const z of a.zones)z.hit=z.hit.filter(id=>id>0||present.has(id));
        for(const e of this.sim.enemies)if(dockTank(e.kind)&&e.targetId&&!present.has(e.targetId))delete e.targetId;
      }
      if(op.arsenal){
        const a=op.arsenal;
        a.drivers=a.drivers.filter(d=>present.has(d.id));
        for(const e of this.sim.enemies)if(dockTank(e.kind)&&e.targetId&&!present.has(e.targetId))delete e.targetId;
        if(a.last&&!present.has(a.last.id))delete a.last;
        a.hits=a.hits.filter(h=>present.has(h.id));
        if(a.load){
          a.load.victims=a.load.victims.filter(id=>present.has(id));
          if(a.load.cut&&!present.has(a.load.cut.by))a.load.cut.by=0;
        }
      }
      if(op.pole){
        const p=op.pole,o=p.order;
        p.hits=p.hits.filter(q=>present.has(q.id));
        p.guided=p.guided.filter(q=>present.has(q.target));
        p.motion=p.motion.filter(q=>present.has(q.id));
        if(p.flare)p.flare.targets=p.flare.targets.map(id=>id!==null&&present.has(id)?id:null);
        if(o){
          o.crew=o.crew.map(id=>id!==null&&present.has(id)?id:null);
          o.tracks=o.tracks.filter(r=>present.has(r.id));
        }
      }
      if(op.thunder){
        const h=op.thunder;
        h.hits=h.hits.filter(q=>present.has(q.id));
        h.guided=h.guided.filter(q=>present.has(q.target));
        if(h.locks)h.locks=h.locks.map(id=>id!==null&&present.has(id)?id:null);
      }
      if(op.hurricane){
        op.hurricane.hits=op.hurricane.hits.filter(hit=>present.has(hit.id));
        if(g?.kind==='hail'&&g.battery?.locks){
          g.battery.locks=g.battery.locks.map(id=>id!==null&&present.has(id)?id:null);
          op.hurricane.guided=op.hurricane.guided.filter(q=>present.has(q.target));
        }
      }
      if(g?.kind==='hail'&&g.orbital)g.orbital.returned=owner(g.orbital.returned);
    }
  }
  private driver(id:number):Driver {
    let d=this.drivers.get(id);if(!d){d={last:emptyInput(),at:-Infinity,received:this.ack[id]??-1,controlEpoch:this.sim.members.get(id)?.tank.controlEpoch??0,floor:this.ack[id]??-1,commands:new Set(),queue:[],actions:new Map(),seen:new Set()};this.drivers.set(id,d);}return d;
  }
  accept(batch:InputBatch,sender:number,now:number) {
    if(!validBatch(batch,sender,this.context))return false;
    const member=this.sim.members.get(sender);if(!member?.present||!member.connected)return false;
    let d=this.driver(sender);if(d.controlEpoch!==(member.tank.controlEpoch??0)){this.drivers.delete(sender);d=this.driver(sender);}
    for(const f of batch.frames){
      if(f.controlEpoch!==(member.tank.controlEpoch??0)||f.seq>d.received+600||f.seq<=d.floor||f.seq<d.received-128||d.commands.has(f.seq))continue;
      d.commands.add(f.seq);while(d.commands.size>128)d.commands.delete(d.commands.values().next().value!);
      // A reliable action can arrive after newer fast frames; reject it once the input timeline has moved on.
      const recent=f.seq>=d.received-Math.ceil(NET.inputExpiryMs*NET.tickRate/1000);
      if(recent&&(f.input.skill||f.input.firePressed||f.input.power||f.input.dash||f.input.tactic)&&!d.seen.has(f.seq)&&!d.actions.has(f.seq)){
        if(d.actions.size<30)d.actions.set(f.seq,{input:{...f.input},at:now});
      }
      if(f.seq<=d.received)continue;d.received=f.seq;
      if(!f.input.x&&!f.input.z&&!f.input.fire&&!f.input.firePressed&&!f.input.dash&&!f.input.power)d.queue=[];
      d.queue.push({frame:{...f,input:{...f.input,firePressed:false,skill:false,skillAim:undefined,power:false,dash:false,tactic:undefined}},at:now});
      if(d.queue.length>NET.queueFrames)d.queue.splice(0,d.queue.length-NET.queueFrames);
    }
    return true;
  }
  step(now:number) {
    const inputs=new Map<number,Input>(),epochs=new Map<number,number>();
    for(const m of this.sim.members.values()){
      epochs.set(m.id,m.tank.controlEpoch??0);let d=this.drivers.get(m.id);if(d&&d.controlEpoch!==(m.tank.controlEpoch??0)){this.drivers.delete(m.id);d=undefined;}if(!d||!m.connected||!m.present)continue;
      while(d.queue.length&&now-d.queue[0].at>NET.inputExpiryMs)d.queue.shift();
      // Bound catch-up: a late burst never grants extra simulation steps.
      if(d.queue.length>6)d.queue.splice(0,d.queue.length-6);
      const next=d.queue.shift();
      if(next){d.last=next.frame.input;d.at=now;this.ack[m.id]=next.frame.seq;}
      const input=now-d.at<NET.inputExpiryMs?{...d.last}:{...emptyInput(),aim:{x:m.tank.x+Math.sin(m.tank.angle),z:m.tank.z+Math.cos(m.tank.angle)}};
      for(const [seq,action] of d.actions){
        if(now-action.at<=NET.inputExpiryMs&&seq>(this.ack[m.id]??-1))continue;
        d.actions.delete(seq);d.seen.add(seq);
        if(now-action.at<=NET.inputExpiryMs&&action.input.tactic&&seq>(d.tacticSeq??-1)){
          input.tactic=action.input.tactic;
          d.tacticSeq=seq;
        }
        if(now-action.at<=NET.inputExpiryMs){
          if(action.input.firePressed){
            input.shotId=action.input.shotId;
            // A later neutral frame can already have moved the cursor. Keep
            // the tapped ground position for this launch only.
            if(m.tank.role==='artillery'&&this.sim.expedition)input.aim=action.input.aim;
          }
          input.firePressed ||= action.input.firePressed;input.power ||= action.input.power;input.dash ||= action.input.dash;
          if(action.input.skill){input.skill=true;input.skillAim=action.input.skillAim??action.input.aim;}
        }
      }
      while(d.seen.size>128)d.seen.delete(d.seen.values().next().value!);
      inputs.set(m.id,input);
    }
    this.sim.updateAll(1/NET.tickRate,inputs);this.tick++;
    for(const m of this.sim.members.values())if(epochs.get(m.id)!==(m.tank.controlEpoch??0))this.drivers.delete(m.id);
    this.events.push(...this.sim.drainEvents());if(this.events.length>NET.maxEvents)this.events.splice(0,this.events.length-NET.maxEvents);
  }
  snapshot():WorldSnapshot {
    const state=this.sim.state();
    if(state.race){
      // Clients have the same track geometry. AI paths are needed only when restoring the host.
      state.obstacles=[];
      state.enemies=state.enemies.map(enemy=>({...enemy,path:[]}));
    }
    return structuredClone({...this.context,kind:'snapshot',tick:this.tick,state,ack:this.ack,events:this.events.splice(0),eventCursor:this.sim.eventCursor});
  }
  checkpoint():BattleCheckpoint {
    return {...this.context,version:1,tick:this.tick,simulation:this.sim.exportCheckpoint(),ack:{...this.ack},eventCursor:this.sim.eventCursor,actions:Object.fromEntries([...this.drivers].map(([id,d])=>[id,[...d.seen]]))};
  }
}
export { validCheckpoint } from './validation';
