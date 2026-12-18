import { GroundMarks } from './melee-warning';
import { bay, berths, exposed, FACTORY, hinge, progress, rim, valve } from './factory-shape';
import { clamp01, offset } from './melee-shape';
import { localPoint } from './ranged-shape';
import type { Point, Simulation } from './simulation';

const gold=0xffbc30,white=0xfffadd,red=0xec3017,mint=0x3fffc3;
export class FactoryWarning extends GroundMarks {
  private ring(p:Point,r:number,u:number){
    const edge=(j:number)=>offset(p,j*Math.PI/10,r);
    for(let i=0;i<20;i++)this.line(edge(i),edge(i+1),.145,i<20*u?white:gold);
  }
  private dock(origin:Point,a:number,medical:boolean){
    const at=(x:number,z:number)=>localPoint(origin,a,x,z);
    for(const side of [-1,1]){
      this.line(at(side*1.15,-1.2),at(side*1.15,1.4),.15,gold);
      this.line(at(side*1.15,-1.2),at(side*.56,-1.2),.15,gold);
    }
    if(medical){
      this.line(at(-.77,0),at(.77,0),.3,mint);
      this.line(at(0,-.77),at(0,.77),.3,mint);
    }else for(const z of [0,.6])this.arrow(at(0,z),a,gold);
  }
  update(s:Simulation){
    this.marks.count=this.wash.count=0;
    const op=s.expedition!.operation!,g=op.production?.cycle,t=op.tick;
    this.root.visible=true;
    if(s.wave===29){
      for(const b of berths)for(const side of [-1,1])
        this.dock(localPoint(b,b.angle,side*FACTORY.bayX,FACTORY.bayZ),b.angle,side<0);
    }else if(s.wave===14){
      for(const e of s.enemies)if(e.kind==='medic')this.dock(e,e.bodyAngle,true);
    }else if(g?.kind==='batch'&&t<g.end){
      for(const l of g.lines){
        if(l.result!=='pending')continue;
        this.dock(bay(g,l),g.angle,l.product==='medic');
        if(exposed(l,t))this.ring(hinge(g,l),FACTORY.hingeRadius+.24,progress(l,t));
      }
    }else if(g?.kind==='steam'&&t<g.end){
      const v=valve(g),u=clamp01((t-g.start)/FACTORY.warning);
      for(let i=0;i<=FACTORY.slices;i++){
        const edge=rim(g,i);
        if(i<FACTORY.slices)this.line(edge,rim(g,i+1),.18,u===1?white:red);
        if(i===0||i===FACTORY.slices)this.line(v,edge,.18,red);
        this.line(v,edge,.55);
        if(i%4===0)this.line(v,{x:v.x+(edge.x-v.x)*u,z:v.z+(edge.z-v.z)*u},.105,white);
      }
    }
    this.root.visible=this.marks.count>0;
    this.flush();
  }
}
