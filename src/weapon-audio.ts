// Short, pre-rendered reports keep each shot to one Web Audio voice.
const profiles = {
  cannon: { duration:.22, crack:.70, body:.48, boom:.28, tail:.14, pitch:152, floor:66 },
  heavy: { duration:.54, crack:.86, body:.64, boom:.49, tail:.36, pitch:117, floor:48 },
  mortar: { duration:.37, crack:.48, body:.52, boom:.40, tail:.24, pitch:106, floor:57 },
  rocket: { duration:.74, crack:.64, body:.46, boom:.31, tail:.48, pitch:198, floor:80 },
} as const;
export type WeaponReport = keyof typeof profiles;

export function buildWeaponReports(context:BaseAudioContext) {
  const rate=24000;
  const reports={} as Record<WeaponReport,AudioBuffer>;
  const envelope=(time:number,attack:number,decay:number)=>(1-Math.exp(-time/attack))*Math.exp(-time/decay);
  for(const name of Object.keys(profiles) as WeaponReport[]){
    const profile=profiles[name], rocket=name==='rocket';
    const buffer=context.createBuffer(1,Math.ceil(rate*profile.duration),rate), samples=buffer.getChannelData(0);
    let hiss=0, mid=0, rumble=0, phase=0;
    for(let i=0;i<samples.length;i++){
      const time=i/rate, noise=2*Math.random()-1;
      hiss+=(noise-hiss)*.59;
      mid+=(noise-mid)*.23;
      rumble+=(mid-rumble)*.061;
      const pressure=profile.floor+(profile.pitch-profile.floor)*Math.exp(-time/.046);
      const motor=rocket ? 190*Math.sin(Math.PI*time/profile.duration) : 0;
      phase+=2*Math.PI*(pressure+motor)/rate;
      const crack=(hiss-rumble)*profile.crack*envelope(time,.002,.023);
      const shell=(Math.sin(phase)+.38*Math.sin(phase*2))*profile.body*envelope(time,.004,name==='cannon'?.036:.095);
      const boom=rumble*3.1*profile.boom*envelope(time,.006,name==='cannon'?.065:.18);
      const tail=(mid-rumble+rumble*1.35)*profile.tail*(rocket?3.5:2.2)*envelope(time,rocket?.077:.018,profile.duration*.40);
      const release=Math.min(1,(profile.duration-time)/.045);
      samples[i]=Math.tanh((crack+shell+boom+tail)*1.32)*release;
    }
    reports[name]=buffer;
  }
  return reports;
}
