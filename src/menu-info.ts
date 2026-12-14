export type Fact=readonly [string,string|number];

export function facts(rows:Fact[]){
  const list=document.createElement('dl');
  list.className='menu-facts';
  for(const [label,value] of rows){
    const term=document.createElement('dt'),detail=document.createElement('dd');
    term.textContent=label;
    detail.textContent=String(value);
    const pair=document.createElement('div');
    pair.append(term,detail);
    list.append(pair);
  }
  return list;
}

export function stats(title:string,rows:Fact[],color?:string){
  const card=document.createElement('div'),heading=document.createElement('b');
  card.className='match-stats';
  heading.textContent=title;
  if(color)heading.style.color=color;
  card.append(heading,facts(rows));
  return card;
}

export class MenuSection {
  private panel=document.createElement('details');
  private value=document.createElement('strong');
  private key='';
  constructor(parent:HTMLElement,title:string){
    const summary=document.createElement('summary');
    summary.append(title,this.value);
    this.panel.name='battle-info';
    this.panel.append(summary);
    parent.append(this.panel);
  }
  update(value:string,rows:Fact[]){
    const key=JSON.stringify([value,rows]);
    if(key===this.key)return;
    this.key=key;
    this.panel.hidden=!rows.length;
    this.value.textContent=value;
    this.panel.querySelector('dl')?.remove();
    this.panel.append(facts(rows));
  }
}
