/** Passive timings; no UI, identifiers or persistent storage. */
export class FrameMetrics {
  private samples:{at:number;ms:number}[]=[];
  record(ms:number,at:number){
    if(!Number.isFinite(ms)||ms<=0||ms>10_000)return;
    this.samples.push({at,ms});if(this.samples.length>600)this.samples.shift();
  }
  clear(){this.samples=[];}
  read(at:number){
    const values=this.samples.filter(s=>at>=s.at&&at-s.at<=2000).map(s=>s.ms).sort((a,b)=>a-b);
    if(!values.length)return{frameP95Ms:null,fps:null};
    return{frameP95Ms:Math.round(values[Math.min(values.length-1,Math.floor(values.length*.95))]*10)/10,
      fps:Math.round(10000/(values.reduce((a,b)=>a+b,0)/values.length))/10};
  }
}
