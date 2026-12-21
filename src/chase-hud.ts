import { ChaseAwareness, radarRange } from './chase-awareness';
import { hullLabels, ReloadRing, sightTarget, type SightView } from './chase-sight';
import { setHidden, setText } from './hud-dom';
import type { Point, Simulation } from './simulation';
import { chaseSightY, clamp, rearAlertTop } from './view';

const svgNS='http://www.w3.org/2000/svg';

/** One main-thread overlay for both the local and worker-rendered arenas. */
export class ChaseHud {
  readonly state=new ChaseAwareness();
  private root=document.createElement('div');
  private arcs:SVGPathElement[]=[];
  private rear:HTMLElement;
  private blips:SVGGElement;
  private dots:SVGCircleElement[]=[];
  private reload=new ReloadRing();
  private gauge:HTMLElement;
  private progress:SVGCircleElement;
  private focus:HTMLElement;
  private bars:{root:HTMLElement;fill:HTMLElement;hp:HTMLElement}[]=[];
  private hits:{root:HTMLElement;flash:HTMLElement;amount:HTMLElement}[]=[];
  private refresh=0;

  constructor(host:HTMLElement){
    host.style.setProperty('--sight-y',chaseSightY*100+'%');
    this.root.id='chase-awareness';
    this.root.hidden=true;
    this.root.setAttribute('aria-hidden','true');
    this.root.innerHTML=`
      <div class="chase-focus" hidden></div>
      <div class="chase-reload" hidden>
        <svg viewBox="0 0 40 40" fill="none">
          <circle cx="20" cy="20" r="18" stroke="#09243685" stroke-width="3"/>
          <circle cx="20" cy="20" r="18" stroke="#b8fff2" stroke-width="2" stroke-linecap="round"
            pathLength="100" stroke-dasharray="100" transform="rotate(-90 20 20)"/>
        </svg>
      </div>
      <svg class="incoming-fire" viewBox="-60 -60 120 120"></svg>
      <div class="rear-alert" hidden>
        <svg viewBox="0 0 16 16"><path d="m2 3 6 4 6-4m-12 6 6 4 6-4"/></svg>СЗАДИ
      </div>
      <svg class="chase-radar" viewBox="-50 -50 100 100" aria-label="Радар">
        <circle r="48" fill="#092432" fill-opacity=".68" stroke="#adf1ef" stroke-opacity=".7" stroke-width="1.5"/>
        <path d="M0 0 -26 -40 A48 48 0 0 1 26 -40Z" fill="#63eee2" opacity=".17"/>
        <g fill="none" stroke="#ccfffc">
          <circle r="24" opacity=".24"/>
          <path d="M0-47V47M-47 0H47" opacity=".16"/>
          <path d="M0-48V-42M-48 0H-44M48 0H44M0 48V44" stroke-width="2" opacity=".8"/>
        </g>
        <g class="radar-blips"/>
        <path d="M0-7 6 6 0 3 -6 6Z" fill="#fff" stroke="#073345" stroke-width="1.4" stroke-linejoin="round"/>
      </svg>`;
    this.rear=this.root.querySelector('.rear-alert')!;
    this.gauge=this.root.querySelector('.chase-reload')!;
    this.progress=this.gauge.querySelector('circle:last-child')!;
    this.focus=this.root.querySelector('.chase-focus')!;
    this.blips=this.root.querySelector('.radar-blips')!;
    const ring=this.root.querySelector('.incoming-fire')!;
    for(let i=0;i<4;i++){
      const arc=document.createElementNS(svgNS,'path');
      arc.setAttribute('d','M-25-42 Q0-62 25-42 Q0-50-25-42Z');
      arc.style.display='none';
      ring.append(arc);
      this.arcs.push(arc);
    }
    host.append(this.root);
  }

  clear(){
    this.state.reset();
    this.reload.reset();
    if(!this.root.hidden)this.root.hidden=true;
    this.refresh=0;
  }

  // Called after the active projection has been set, also on frames that
  // submit the scene to the offscreen worker.
  sight(sim:Simulation,view:SightView,aim?:Point){
    const {yaw,hostiles}=this.state;
    if(this.root.hidden||yaw===undefined)return;
    if(this.state.rear)this.rear.style.top=rearAlertTop(view.layout)+'px';
    const {player}=sim;
    const remaining=Math.max(player.cooldown,(player.cast?.until??0)-sim.elapsed);
    const fraction=this.reload.update(sim.fortressActive?0:remaining);
    setHidden(this.gauge,fraction===undefined);
    if(fraction!==undefined)this.progress.setAttribute('stroke-dashoffset',String(100*(1-fraction)));
    const target=sightTarget(sim,hostiles,yaw,aim);
    const labels=hullLabels(sim,hostiles,target,view);
    const tracked=labels[0]?.focused;
    if(this.focus.hidden===!!tracked)this.focus.hidden=!tracked;
    if(tracked){
      const {x,y,width,height}=labels[0];
      this.focus.style.transform=`translate(${x-width/2}px,${y-height/2}px)`;
      this.focus.style.width=width+'px';
      this.focus.style.height=height+'px';
    }
    let i=0;
    for(const label of labels){
      let bar=this.bars[i++];
      if(!bar){
        const root=document.createElement('div'),fill=document.createElement('i'),hp=document.createElement('span');
        root.className='chase-hp';
        root.append(fill,hp);
        this.root.insertBefore(root,this.focus);
        bar={root,fill,hp};this.bars.push(bar);
      }
      const {root,fill,hp}=bar;
      if(root.hidden)root.hidden=false;
      root.classList.toggle('focused',label.focused);
      const pad=label.focused?33:21;
      const x=clamp(label.x,pad+5,view.layout.width-pad-5);
      root.style.transform=`translate(${Math.round(x-pad)}px,${Math.round(label.barY-3)}px)`;
      fill.style.transform=`scaleX(${clamp(label.hp/label.maxHp,0,1)})`;
      const text=label.focused?Math.ceil(label.hp)+' / '+Math.ceil(label.maxHp):'';
      if(hp.textContent!==text)hp.textContent=text;
    }
    for(;i<this.bars.length;i++)if(!this.bars[i].root.hidden)this.bars[i].root.hidden=true;
    this.showHits(sim,view);
  }

  private showHits(sim:Simulation,view:SightView){
    const {width,height}=view.layout;
    let i=0;
    for(const {event,age,damage} of this.state.strikes){
      const incoming=event.target===0;
      const tank=incoming?sim.player:this.state.hostiles.find(t=>t.id===event.target);
      // Keep a fatal hit at the last known position, without revealing a hidden tank.
      if(!tank&&sim.enemies.some(t=>t.id===event.target&&t.hp>0))continue;
      const anchor=view.screen(tank??event,1);
      if(anchor.x<0||anchor.x>width||anchor.y<0||anchor.y>height)continue;
      const contact=event.impacts?.[0];
      const at=view.screen(contact??event,event.y??1);
      const centre=view.screen(event,1);
      const dx=at.x-centre.x,dy=at.y-centre.y;
      const radius=tank?clamp(view.pixelsPerUnit(tank),16,88):24;
      let side=dx< -3?-1:1;
      // Keep the number close to its own outline when targets line up.
      const space=radius+(incoming?24:15);
      if(anchor.x+space*side>width-18||anchor.x+space*side<18)side=-side;
      let hit=this.hits[i++];
      if(!hit){
        const root=document.createElement('div'),flash=document.createElement('i'),amount=document.createElement('b');
        root.className='hull-hit';
        root.append(flash,amount);this.root.append(root);
        hit={root,flash,amount};this.hits.push(hit);
      }
      const {root,flash,amount}=hit;
      setHidden(root,false);
      root.classList.toggle('incoming',incoming);
      root.style.transform='translate('+anchor.x+'px,'+anchor.y+'px)';
      flash.style.transform='translate('+dx+'px,'+dy+'px)';
      flash.style.opacity=String(clamp((.24-age)/.15,0,1));
      // The armor readout rounds both endpoints up, including fractional buffs.
      const after=event.hpAfter;
      const loss=after===undefined?Math.round(damage):Math.ceil(after+damage-1e-7)-Math.ceil(after);
      setText(amount,'−'+Math.max(1,loss));
      amount.style.left=side*space+'px';
      amount.style.top=(incoming?dy:-radius*.36)+'px';
      amount.style.setProperty('--rise',-age*26+'px');
      amount.style.opacity=String(clamp((.62-age)*5,0,1));
    }
    for(;i<this.hits.length;i++)setHidden(this.hits[i].root,true);
  }

  update(sim:Simulation,yaw:number,dt:number,touch:boolean){
    const state=this.state;
    state.update(sim,yaw,dt);
    if(this.root.hidden)this.root.hidden=false;
    this.arcs.forEach((path,i)=>{
      const arc=state.impacts[i];
      if(!arc){if(!path.style.display)path.style.display='none';return;}
      path.style.display='';
      path.setAttribute('transform','rotate('+((yaw-arc.bearing)*180/Math.PI)+')');
      path.style.opacity=String(Math.min(1,arc.life/.45));
    });
    if(this.rear.hidden===!!state.rear)this.rear.hidden=!state.rear;
    if(!touch)return;
    this.refresh-=dt;
    if(this.refresh>0)return;
    this.refresh=1/20;
    let n=0;
    for(const c of state.contacts){
      let dot=this.dots[n++];
      if(!dot){
        dot=document.createElementNS(svgNS,'circle');
        this.blips.append(dot);this.dots.push(dot);
      }
      dot.style.display='';
      dot.setAttribute('class',c===state.rear?'rear':c.kind);
      dot.setAttribute('r',c.kind==='boss'?'5':c.kind==='ally'?'3.1':'3.9');
      // Leave enough room for the centre arrow even at bumper-to-bumper range.
      const scale=(9+34*c.distance/radarRange)/c.distance;
      dot.setAttribute('cx',String(c.right*scale));
      dot.setAttribute('cy',String(-c.forward*scale));
    }
    for(;n<this.dots.length;n++)this.dots[n].style.display='none';
  }
}
