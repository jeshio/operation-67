import type { Member } from './coop';
import type { Input, IncomingHit, Point, Tank } from './simulation';
import type { YardSetup } from './intercept';
import { PvpSimulation } from './pvp-simulation';
import { inSector, openingPads, SECTOR, secondSite, sectorPhase, sectorPoint, sectorRadius, sectorScore, stationCover, type SectorState } from './sector';

const epsilon=1e-8;

export class SectorSimulation extends PvpSimulation {
  declare sector: SectorState;

  constructor(seed:number) {
    super(seed);
    this.sector=this.newMatch();
    this.obstacles=stationCover();
  }

  protected get respawns(){return this.sector.respawnAt;}
  protected get spawnPads(){return SECTOR.spawns;}
  protected override padsFor(member:Member){
    const m=this.sector;
    if(this.elapsed===0){
      const pads=openingPads(m.map),side=m.teams?.sides[member.id];
      return side?pads.filter(p=>(p.x*p.z>0)===(side==='blue')):pads;
    }
    const primary=sectorPoint(m,this.elapsed),second=secondSite(m);
    const targets=second?[primary,second]:[primary];
    const pads=this.approachPads(member,targets).filter(p=>
      targets.every(t=>Math.hypot(t.x-p.x,t.z-p.z)>=9)&&Math.hypot(p.x,p.z)>4);
    return pads.length?pads:this.spawnPads;
  }

  private newMatch():SectorState {
    return {
      map:0, roles:{}, teams:null, round:0, finalAt:null,
      site:0, nextSite:1, switchAt:SECTOR.rotationTime, control:{}, respawnAt:{},
      holder:null, secondHolder:null, secondContested:false, overtime:false, overtimeHold:0, winner:null,
      relayOwner:null, relayProgress:0, relayReady:0, boosts:{}, boostUntil:{},
    };
  }

  override start(_intro=false,lineup=[...this.members.values()].filter(m=>m.present&&m.connected).map(m=>m.id),setup?:YardSetup){
    const roles=this.sector.roles;
    const m=this.sector=this.newMatch();
    m.map=setup?.map??0;
    for(const id of this.members.keys())m.roles[id]=roles[id]??'assault';
    const blue=setup?setup.blue:lineup.slice(0,2);
    if(lineup.length===4&&blue&&blue[0]!==blue[1]&&blue.every(id=>lineup.includes(id))){
      m.teams={sides:{},scores:{blue:0,orange:0},winner:null};
      for(const id of lineup)m.teams.sides[id]=blue.includes(id)?'blue':'orange';
    }
    // Clear lobby occupancy before PvpSimulation places the new lineup one by one.
    for(const member of this.members.values())member.tank.hp=0;
    super.start(false);
    this.activateSite(0);
  }

  override addMember(id:number,name:string,skin:number){
    const teams=this.sector.teams;
    if(teams){
      const size=(color:string)=>[...this.members.values()].filter(p=>p.present&&p.id!==id&&teams.sides[p.id]===color).length;
      const side=teams.sides[id];
      if(!side||size(side)>=2)teams.sides[id]=size('blue')<=size('orange')?'blue':'orange';
    }
    return super.addMember(id,name,skin);
  }

  override beginWave(){this.obstacles=stationCover(this.sector.map);}

  override damageTank(tank:Tank,amount:number,source?:number,weapon?:string,incoming?:IncomingHit){
    const armored=this.sector.roles[tank.id]==='guardian'&&inSector(this.sector,this.elapsed,tank);
    super.damageTank(tank,armored?amount*.85:amount,source,weapon,incoming);
  }

  private activateSite(site:number){
    const m=this.sector;
    const previous=m.site;
    m.site=site;
    // The amber preview of the pair must survive host transfer and the rotation.
    m.nextSite=sectorPhase(m.round)==='double'?previous:(site+1+Math.floor(this.random()*(SECTOR.sites.length-1)))%SECTOR.sites.length;
    this.capture={...sectorPoint(m,this.elapsed),progress:0,hold:0,duration:SECTOR.controlToWin,status:'away'};
    m.holder=m.secondHolder=null;
    m.secondContested=false;
  }

  private final(overtime:boolean){
    const m=this.sector;
    m.finalAt??=this.elapsed;
    m.overtime=overtime;
    m.relayOwner=m.holder=m.secondHolder=null;
    m.secondContested=false;
    m.relayProgress=0;
    m.boostUntil={};
    this.capture={...sectorPoint(m,this.elapsed),progress:0,hold:0,
      duration:overtime?SECTOR.overtimeTime:SECTOR.controlToWin,status:'away'};
    this.emit('capture',this.capture,'complete');
  }

  private side(id:number){return this.sector.teams?.sides[id]??id;}

  private finish(winner:number){
    const m=this.sector;
    m.winner=winner;
    if(m.teams)m.teams.winner=m.teams.sides[winner]!;
    if(this.capture)Object.assign(this.capture,sectorPoint(m,this.elapsed));
    this.phase='over';
    this.bullets=[];
  }

  private updateLimit(present:Member[]){
    const m=this.sector;
    if(present.length&&this.members.size>1&&!present.some(p=>this.side(p.id)!==this.side(present[0].id))){
      this.finish(present[0].id);
      return;
    }
    if(m.overtime)return;
    const score=(p:Member)=>sectorScore(m,p.id);
    const leader=present.reduce<Member|undefined>((best,p)=>!best||score(p)>score(best)?p:best,undefined);
    if(!leader)return;
    if(this.elapsed>=SECTOR.duration){
      const tied=present.some(p=>this.side(p.id)!==this.side(leader.id)&&Math.abs(score(p)-score(leader))<epsilon);
      if(tied)this.final(true);
      else this.finish(leader.id);
    }else if(m.finalAt===null&&(this.elapsed>=SECTOR.duration-SECTOR.finalTime||score(leader)>=SECTOR.finalScore-epsilon))
      this.final(false);
  }

  private occupants(active:Member[],point:Point,radius:number){
    const inside=active.filter(({tank})=>Math.hypot(tank.x-point.x,tank.z-point.z)<=radius);
    const contested=inside.some(p=>this.side(p.id)!==this.side(inside[0].id));
    return {inside,contested,holder:contested?null:inside[0]?.id??null};
  }

  private updateRelay(active:Member[],dt:number){
    const m=this.sector,pad=SECTOR.relay;
    if(m.finalAt!==null||this.elapsed<m.relayReady)return;
    const {holder}=this.occupants(active,pad,pad.radius);
    if(holder===null||m.relayOwner===null||this.side(m.relayOwner)!==this.side(holder))m.relayProgress=0;
    m.relayOwner=holder;
    if(holder===null)return;
    m.relayProgress+=dt;
    if(m.relayProgress<pad.hold-epsilon)return;
    m.boosts[holder]=(m.boosts[holder]??0)+1;
    for(const p of this.members.values())if(p.present&&this.side(p.id)===this.side(holder))m.boostUntil[p.id]=this.elapsed+pad.boost;
    m.relayOwner=null;
    m.relayProgress=0;
    m.relayReady=this.elapsed+pad.cooldown;
    this.emit('pickup',pad,'Разгон · 10 с','roma',{actorId:holder,pickupKind:'charge'});
  }

  private accrue(group:Member[],dt:number){
    const m=this.sector;
    const add=(seconds=0)=>Math.min(SECTOR.controlToWin,seconds+dt);
    for(const p of group)m.control[p.id]=add(m.control[p.id]);
    // Team time accrues once per site even with both players inside it.
    const id=group[0].id;
    if(m.teams){
      const side=m.teams.sides[id]!;
      m.teams.scores[side]=add(m.teams.scores[side]);
    }
    if(sectorScore(m,id)>=SECTOR.controlToWin-epsilon)this.finish(id);
  }

  override updateAll(dt:number,inputs:Map<number,Input>){
    if(this.phase!=='playing')return;
    this.tick++;
    this.elapsed+=dt;
    const present=[...this.members.values()].filter(p=>p.present);
    this.updateLimit(present);
    if(this.phase!=='playing')return;
    const m=this.sector;
    while(m.finalAt===null&&this.elapsed>=m.switchAt){
      m.round++;
      m.switchAt+=SECTOR.rotationTime;
      this.activateSite(m.nextSite);
    }
    this.stepDrivers(present,inputs,dt);
    this.updateBullets(dt);
    const active=present.filter(p=>p.connected&&!p.away&&p.tank.hp>0);
    this.updateRelay(active,dt);
    const site=this.capture!;
    Object.assign(site,sectorPoint(m,this.elapsed));
    const radius=sectorRadius(m,this.elapsed);
    const {holder,inside,contested}=this.occupants(active,site,radius);
    site.status=contested?'contested':holder===null?'away':'hold';
    const previous=m.holder;
    m.holder=holder;
    if(m.overtime){
      if(holder===null||previous===null||this.side(holder)!==this.side(previous))m.overtimeHold=0;
      if(holder!==null){
        m.overtimeHold=Math.min(SECTOR.overtimeTime,m.overtimeHold+dt);
        if(m.overtimeHold>=SECTOR.overtimeTime-epsilon)this.finish(holder);
      }
      site.progress=m.overtimeHold;
      return;
    }
    if(holder!==null)this.accrue(inside,dt);
    const second=secondSite(m);
    if(second){
      const other=this.occupants(active,second,radius);
      m.secondHolder=other.holder;
      m.secondContested=other.contested;
      if(other.holder!==null)this.accrue(other.inside,dt);
    }
    site.progress=holder===null?0:sectorScore(m,holder);
  }
}
