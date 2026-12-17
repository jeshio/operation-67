import { fortressBlast } from './roles';

// Bake the whole wave, including the individual pieces of glass, into one
// voice. A fixed noise sequence keeps the mix independent of gameplay RNG.
export function fortressSound(ctx:BaseAudioContext,rate:number,final:boolean){
  const duration=final?1.78:1.14;
  const buffer=ctx.createBuffer(1,Math.ceil(duration*rate),rate);
  const out=buffer.getChannelData(0);
  let seed=final?853:219;
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  const tau=Math.PI*2;
  let air=0,mid=0,low=0,sub=0,phase=0;
  for(let i=0;i<out.length;i++){
    const t=i/rate,n=random()*2-1;
    air+=(n-air)*.66;
    mid+=(air-mid)*.17;
    low+=(mid-low)*.052;
    sub+=(low-sub)*.017;
    // The pressure drop has upper harmonics so the hit survives on a phone.
    phase+=tau*((final?39:53)+135*Math.exp(-t/.033)+10*low)/rate;
    const thump=Math.sin(phase)+.45*Math.sin(phase*2.04)+.26*Math.sin(phase*3.13);
    const crack=(air-mid)*1.9*Math.exp(-t/.033);
    const blast=(mid-low)*2.3*Math.exp(-t/(final ? .19 : .105));
    const roll=(sub*6+(low-sub)*2.6)*Math.exp(-t/(final ? .57 : .31));
    const impact=.86*thump*Math.exp(-t/(final ? .16 : .11));
    // A second pressure pulse underneath the breaking glass.
    const age=t-fortressBlast.lead*.29;
    const swell=final&&age>0 ? (.44*thump+2*low)*Math.exp(-age/.21)*Math.min(1,age*45) : 0;
    out[i]=(crack+blast+impact+roll+swell)*(1-Math.exp(-t*420));
  }

  // Armour locks in heavy steps. On release the first fracture is followed
  // by smaller, higher splinters as the crack runs down the glass.
  const count=final?36:4;
  for(let k=0;k<count;k++){
    const f=k/count;
    const time=final?fortressBlast.lead*(.26+.69*f+random()*.035):.014+.29*f;
    const start=Math.round(time*rate);
    const hz=final?850+random()*1760+f*610:192+random()*132;
    const level=final ? (k===0 ? .54 : .12+.14*random())*(1-.55*f) : .54*(1-.48*f);
    const decay=final ? .026+.047*random() : .048;
    const end=Math.min(out.length,start+Math.ceil(rate*decay*5));
    for(let i=start;i<end;i++){
      const t=(i-start)/rate,p=t*hz*tau;
      const ring=Math.sin(p)+.59*Math.sin(p*1.51)+.35*Math.sin(p*2.37);
      const snap=(random()*2-1)*2.8*Math.exp(-t/.006);
      out[i]+=level*(snap+ring*.55)*Math.exp(-t/decay)*Math.min(1,t*1550);
    }
  }
  // Muffle the reflections to let the glass cut through the rumble.
  const near=Math.round(rate*.084),far=Math.round(rate*.183);
  let echo=0;
  for(let i=0;i<out.length;i++){
    const bounce=(i>=near ? .24*out[i-near] : 0)+(i>=far ? .19*out[i-far] : 0);
    echo+=(bounce-echo)*.21;
    out[i]=Math.tanh((out[i]+echo)*1.28)*Math.min(1,(out.length-1-i)/(.11*rate));
  }
  return buffer;
}
