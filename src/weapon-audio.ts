import { squallReports } from './squall-audio';
import { fortressSound } from './fortress-audio';

// Short, pre-rendered reports keep each shot to one Web Audio voice.
const profiles = {
  eclipse: { duration:.48, crack:.34, body:.52, boom:.21, tail:.16, pitch:335, floor:55 },
  cannon: { duration:.22, crack:.70, body:.48, boom:.28, tail:.14, pitch:152, floor:66 },
  heavy: { duration:.54, crack:.86, body:.64, boom:.49, tail:.36, pitch:117, floor:48 },
  mortar: { duration:.37, crack:.48, body:.52, boom:.40, tail:.24, pitch:106, floor:57 },
  rocket: { duration:.74, crack:.64, body:.46, boom:.31, tail:.48, pitch:198, floor:80 },
} as const;
export type WeaponReport = keyof typeof profiles|keyof ReturnType<typeof squallReports>|'siren'|'toll'|'armor'|'deploy'|'rupture';

// Short metallic attack and a dull knock, mixed once for small speakers.
function armorImpact(context:BaseAudioContext,rate:number){
  const buffer=context.createBuffer(1,Math.ceil(rate*.24),rate),out=buffer.getChannelData(0);
  for(let i=0;i<out.length;i++){
    const t=i/rate,p=2*Math.PI*t;
    const knock=.72*Math.sin(p*154)+.46*Math.sin(p*321);
    const ring=.48*Math.sin(p*781)+.27*Math.sin(p*1238)+.18*Math.sin(p*2130);
    out[i]=Math.tanh(knock*Math.exp(-t*24)+ring*Math.exp(-t*19))*Math.min(1,(.24-t)*100);
  }
  return buffer;
}

// Slightly detuned, inharmonic partials create a slow metallic beating.
// Mix once at unlock, so simultaneous waves don't exhaust the voice budget.
function toll(context:BaseAudioContext,rate:number){
  const buffer=context.createBuffer(1,rate*2,rate),out=buffer.getChannelData(0);
  for(let i=0;i<out.length;i++){
    const t=i/rate,p=t*2*Math.PI;
    const body=.39*Math.sin(91*p)+.33*Math.sin(182*p)+.22*Math.sin(185*p);
    const metal=.21*Math.sin(433*p)+.14*Math.sin(547*p)+.08*Math.sin(814*p);
    const strike=.32*Math.sin(1125*p)+.17*Math.sin(1711*p);
    out[i]=(1-Math.exp(-t*260))*Math.min(1,(2-t)*5)*Math.tanh(
      body*Math.exp(-t*1.78)+metal*Math.exp(-t*3.1)+strike*Math.exp(-t*29));
  }
  return buffer;
}

// One slow wail and two short yelps. Integrate the changing frequency
// so there is no click at the turnarounds or between the two cadences.
function patrolSiren(context:BaseAudioContext,rate:number){
  const duration=1.82,buffer=context.createBuffer(1,Math.ceil(rate*duration),rate);
  const out=buffer.getChannelData(0),echo=Math.round(.083*rate);
  let phase=0;
  for(let i=0;i<out.length;i++){
    const t=i/rate,turn=t<.96?t/.96:1+(t-.96)/.38;
    const rise=.5-.5*Math.cos(2*Math.PI*turn);
    phase+=2*Math.PI*(590+710*rise)/rate;
    const horn=Math.sin(phase)+.36*Math.sin(2*phase)+.17*Math.sin(3*phase)+.08*Math.sin(5*phase);
    const envelope=Math.min(1,t/.04,Math.max(0,(1.72-t)/.18));
    const reflection=i>=echo ? 0.19*out[i-echo] : 0;
    out[i]=(.53*envelope*Math.tanh(horn*1.32)+reflection)*Math.min(1,(duration-t)/.05);
  }
  return buffer;
}

export function buildWeaponReports(context:BaseAudioContext) {
  const rate=24000;
  const reports=squallReports(context,rate) as Record<WeaponReport,AudioBuffer>;
  const envelope=(time:number,attack:number,decay:number)=>(1-Math.exp(-time/attack))*Math.exp(-time/decay);
  reports.siren=patrolSiren(context,rate);
  reports.toll=toll(context,rate);
  reports.armor=armorImpact(context,rate);
  reports.deploy=fortressSound(context,rate,false);
  reports.rupture=fortressSound(context,rate,true);
  for(const name of Object.keys(profiles) as (keyof typeof profiles)[]){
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
      const shell=(Math.sin(phase)+.38*Math.sin(phase*2))*profile.body*envelope(time,.004,name==='cannon' ? 0.036 : 0.095);
      const boom=rumble*3.1*profile.boom*envelope(time,.006,name==='cannon' ? 0.065 : 0.18);
      const tail=(mid-rumble+rumble*1.35)*profile.tail*(rocket?3.5:2.2)*envelope(time,rocket ? 0.077 : 0.018,profile.duration*.40);
      const release=Math.min(1,(profile.duration-time)/.045);
      // A falling, detuned cry and a breath of filtered noise. Render it
      // into the same mono buffer so an entire volley uses one audio voice.
      let cry=0;
      if(name==='eclipse'){
        const rasp=Math.sin(phase*3.13+.84*Math.sin(phase*1.57));
        const overtone=Math.sin(phase*4.68+rasp)+.38*Math.sin(phase*6.28);
        cry=(.28*rasp+.15*overtone+.30*(hiss-mid))*envelope(time,.012,.134);
      }
      samples[i]=Math.tanh((crack+shell+boom+tail+cry)*1.32)*release;
    }
    reports[name]=buffer;
  }
  return reports;
}
