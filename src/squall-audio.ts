// Render once per AudioContext. Each round, including the extractor and
// the short reflection off the dock, then needs just one playback voice.
export function squallReports(ctx:BaseAudioContext,rate:number){
  let seed=6724;
  const noise=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/2147483648-1;
  };
  const tau=Math.PI*2;
  function bake(length:number,fill:(samples:Float32Array)=>void){
    const buffer=ctx.createBuffer(1,Math.ceil(rate*length),rate),samples=buffer.getChannelData(0);
    fill(samples);
    for(let i=0;i<samples.length;i++){
      samples[i]=Math.tanh(samples[i])*Math.min(1,i/(rate*.00035),(samples.length-1-i)/(rate*.009));
    }
    return buffer;
  }
  // Inharmonic modes ring for different lengths. The short noisy transient
  // distinguishes a hard contact from the sustained whistle of the metal.
  function strike(out:Float32Array,start:number,pitch:number,level:number,decay:number,modes:number[]){
    const first=Math.round(rate*start);
    for(let i=first;i<out.length;i++){
      const t=(i-first)/rate;
      let ring=0;
      for(let j=0;j<modes.length;j++){
        ring+=Math.sin(tau*t*pitch*modes[j])*Math.exp(-t*(1+j*.36)/decay)/(1+j*.48);
      }
      out[i]+=level*(ring+1.1*noise()*Math.exp(-t/.002))*Math.min(1,t*4200);
    }
  }
  function gun(side:number){
    return bake(.119,out=>{
      let high=0,mid=0,low=0,phase=0;
      const echo=Math.round(rate*(.045+side*.004));
      for(let i=0;i<out.length;i++){
        const t=i/rate;
        high+=(noise()-high)*.83;
        mid+=(high-mid)*.27;
        low+=(mid-low)*.064;
        phase+=tau*(103+side*9+255*Math.exp(-t/.006))/rate;
        const crack=(high-mid)*2.5*Math.exp(-t/.005);
        const body=(.76*Math.sin(phase)+.43*Math.sin(phase*1.96)+low*3.4)*Math.exp(-t/.017);
        const blast=(mid-low)*2.6*Math.exp(-t/.019);
        out[i]=crack+body+blast+(i>=echo?out[i-echo]*.13:0);
      }
      strike(out,.010,1+side*.061,.26,.006,[914,1717,2981,4229]);
      strike(out,.024,1-side*.039,.13,.004,[672,1310,2541]);
    });
  }
  return {
    rotorLeft:gun(-1),rotorRight:gun(1),
    brass:bake(.33,out=>{
      const shell=[2450,3722,5470,7214];
      strike(out,0,1,.52,.037,shell);
      strike(out,.034,1.14,.22,.021,shell);
      strike(out,.067,.86,.17,.014,[1574,2712,4863]);
      strike(out,.2375,.96,.31,.026,shell);
      strike(out,.286,1.06,.16,.012,shell);
    }),
    steel:bake(.17,out=>{
      strike(out,0,1,.47,.036,[451,986,2240,3670]);
      for(let i=0;i<out.length;i++){
        const t=i/rate;
        out[i]+=.32*Math.sin(tau*(2510*t-5900*t*t))*Math.exp(-t/.039)+noise()*.71*Math.exp(-t/.006);
      }
    }),
    timber:bake(.119,out=>{
      strike(out,0,1,.81,.014,[183,392,754]);
      strike(out,.014,.92,.49,.009,[318,890,1212]);
      for(let i=0;i<out.length;i++){
        const t=i/rate;
        out[i]+=noise()*Math.exp(-t/.021)*(.48+.41*Math.sin(tau*t*123));
      }
    }),
    plate:bake(.166,out=>{
      strike(out,0,1,.94,.037,[142,311,739,1345]);
      strike(out,.001,1,.57,.022,[1113,1810,3087,5809]);
      strike(out,.021,.95,.27,.019,[213,497,978]);
    }),
    deflect:bake(.107,out=>{
      strike(out,0,1,.43,.016,[853,1452,3140]);
      for(let i=0;i<out.length;i++){
        const t=i/rate;
        out[i]+=.39*Math.sin(tau*(442*t+6570*t*t))*Math.exp(-t/.035);
      }
    }),
  };
}
