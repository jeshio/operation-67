const formatter=new Intl.NumberFormat('ru-RU');
let lastValue:number|undefined,lastText='';

export function hudNumber(value:number){
  if(value!==lastValue){
    lastText=formatter.format(value);
    lastValue=value;
  }
  return lastText;
}

/** Reassigning hidden, even to true twice, can invalidate :has() selectors. */
export function setHidden(el:HTMLElement,hidden:boolean){
  if(el.hidden!==hidden)el.hidden=hidden;
}

export function setLabel(el:HTMLElement,label:string){
  if(el.getAttribute('aria-label')!==label)el.setAttribute('aria-label',label);
}

export function setText(el:Element,text:string){
  if(el.textContent!==text)el.textContent=text;
}

/** Keep moving arrows mounted. Only hide those that disappeared since the last frame. */
export class EdgeMarkers {
  private previous=new Set<HTMLElement>();
  private current=new Set<HTMLElement>();

  place(el:HTMLElement,point:{x:number;y:number}){
    this.previous.delete(el);
    this.current.add(el);
    setHidden(el,false);
    el.style.left=point.x+'px';
    el.style.top=point.y+'px';
  }

  finish(){
    for(const el of this.previous)setHidden(el,true);
    this.previous.clear();
    const empty=this.previous;
    this.previous=this.current;
    this.current=empty;
  }
}
