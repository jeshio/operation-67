import { groundFire } from './skills';
import { animateDistrict } from './living-world';
import { CoopSimulation, type Member } from './coop';
import { CONFIG as C } from './config';
import { emptyInput, type Input, type IncomingHit, type Point, type Tank } from './simulation';

const RESPAWN_DELAY = 5;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export abstract class PvpSimulation extends CoopSimulation {
  protected abstract get respawns(): Record<number, number>;
  protected abstract get spawnPads(): readonly Point[];
  protected padsFor(_member: Member) { return this.spawnPads; }
  protected spawnAngle(pad: Point) { return Math.atan2(-pad.x, -pad.z); }

  // Only evaluated on entry or respawn. Keep a short, open approach and a buffer
  // from every live driver. Fall back to the arena pads if the fight blocks it.
  protected approachPads(member:Member,targets:Point[],forward=0){
    const others=this.targetPlayers().filter(t=>t.id!==member.id);
    const pads:Point[]=[];
    for(const target of targets)for(const radius of [12,15])for(let i=0;i<24;i++){
      const angle=i*Math.PI/12,dx=radius*Math.cos(angle);
      if(forward&&dx*forward<3)continue;
      const p={x:target.x+dx,z:target.z+radius*Math.sin(angle)};
      if(!this.walkable(p.x,p.z,1)||!this.canDrive(p,target,C.player.radius)
        ||others.some(t=>distance(p,t)<8)||this.enemies.some(e=>distance(p,e)<6))continue;
      if(this.hazards.some(h=>{
        const x=p.x-h.x,z=p.z-h.z,r=h.radius+1;
        if(h.kind==='circle')return distance(p,h)<=r;
        const along=x*Math.sin(h.angle)+z*Math.cos(h.angle);
        return along>=-r&&along<=h.length+r&&Math.abs(x*Math.cos(h.angle)-z*Math.sin(h.angle))<=r;
      }))continue;
      pads.push(p);
    }
    return pads;
  }

  override spawn(member: Member, hp: number) {
    const rivals = this.targetPlayers().filter(tank => tank.id !== member.id);
    const clearance = (pad: Point) => Math.min(...rivals.map(rival => distance(pad, rival)));
    const pads = [...this.padsFor(member)].sort((a,b) => clearance(b) - clearance(a));
    const pad = pads.find(p => this.walkable(p.x, p.z, C.player.radius) && clearance(p) >= 2 * C.player.radius
      && this.enemies.every(enemy => distance(p, enemy) >= C.player.radius + C.enemy[enemy.kind].radius + .5));
    if (!pad) {
      member.tank.hp = 0;
      this.respawns[member.id] ??= this.elapsed;
      return false;
    }
    const angle = this.spawnAngle(pad);
    Object.assign(member.tank, pad, {
      hp, angle, bodyAngle: angle, cooldown: 0, recoil: 0, modules: [], adrenaline: false,
      knockback: undefined, lastDamageAt: this.elapsed, controlEpoch: (member.tank.controlEpoch ?? 0) + 1,
    });
    member.shield = 1.15;
    member.dashCooldown = member.dashTime = 0;
    member.deadWave = -1;
    delete this.respawns[member.id];
    return true;
  }

  override damageTank(tank: Tank, amount: number, source?: number, weapon?: string, incoming?:IncomingHit) {
    const wasAlive = tank.hp > 0;
    super.damageTank(tank, amount, source, weapon, incoming);
    if (wasAlive && tank.hp === 0) this.respawns[tank.id] = this.elapsed + RESPAWN_DELAY;
  }

  protected stepDrivers(present: Member[], inputs: Map<number, Input>, dt: number, waiting: readonly number[] = []) {
    animateDistrict(this,present.filter(m=>m.connected&&!m.away&&m.tank.hp>0&&!waiting.includes(m.id)).map(p=>p.tank),dt);
    this.advanceCrewHoliday(present);
    for (const member of present) {
      member.shield = Math.max(0, member.shield - dt);
      // A cast already in flight keeps its original impact time even after a knockout.
      if(member.tank.hp===0&&member.tank.cast)this.inPlayer(member,()=>groundFire(this,member.tank));
      const respawn = this.respawns[member.id];
      if (member.tank.hp === 0 && member.connected && !waiting.includes(member.id) && respawn !== undefined && this.elapsed >= respawn) {
        this.spawn(member, C.player.hp);
      }
      if (member.tank.hp > 0) {
        const {x,z,angle} = member.tank;
        this.inPlayer(member, () => this.updateControlled(dt, inputs.get(member.id) ?? { ...emptyInput(), aim: { x: x + Math.sin(angle), z: z + Math.cos(angle) } }));
      }
    }
  }
}
