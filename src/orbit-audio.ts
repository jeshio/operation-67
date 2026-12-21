import { ORBIT } from './orbit';

// The downbeat of bar five lands on ignition. The score starts four bars
// (96 BPM) earlier, as the shadow reaches the pad.
export const scoreStart=ORBIT.ignite-10*60;
const stems={
  engines:{url:'./audio/omega-arrival.mp3',start:0,loop:false,level:.64},
  score:{url:'./audio/music/omega.mp3',start:scoreStart,loop:true,level:1},
};

// Two independent audio buses follow one host clock. Decoding never starts
// playback on its own, so a late response can't leak into a pause or restart.
export class OrbitAudio {
  private buffer?:AudioBuffer;
  private retryAt=0;
  private voice?:{source:AudioBufferSourceNode;gain:GainNode;start:number};
  private clip:typeof stems[keyof typeof stems];
  constructor(private ctx:AudioContext,private output:GainNode,stem:keyof typeof stems){
    this.clip=stems[stem];
  }
  get playing(){return !!this.voice;}
  private async load(){
    this.retryAt=Infinity;
    try{
      const res=await fetch(this.clip.url);
      if(!res.ok)throw Error('Missing orbital audio');
      this.buffer=await this.ctx.decodeAudioData(await res.arrayBuffer());
    }catch{
      this.retryAt=this.ctx.currentTime+2;
    }
  }
  update(age:number){
    const now=this.ctx.currentTime;
    if(!this.buffer){
      if(now>=this.retryAt)void this.load();
      return;
    }
    const elapsed=(age-this.clip.start)/60;
    if(elapsed<0||!this.clip.loop&&elapsed>=this.buffer.duration){
      this.pause();
      return;
    }
    // Correct long stalls, but leave ordinary frame jitter alone.
    if(this.voice&&Math.abs(now-this.voice.start-elapsed)<.18)return;
    this.pause();
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    source.buffer=this.buffer;
    source.loop=this.clip.loop;
    source.connect(gain);gain.connect(this.output);
    gain.gain.value=0;
    gain.gain.setTargetAtTime(this.clip.level,now,elapsed<.06 ? 0.002 : 0.012);
    this.voice={source,gain,start:now-elapsed};
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(this.voice?.source===source)this.voice=undefined;
    };
    source.start(now,elapsed%this.buffer.duration);
  }
  pause(){
    if(!this.voice)return;
    const {source,gain}=this.voice,now=this.ctx.currentTime;
    gain.gain.setTargetAtTime(0,now,.008);
    source.stop(now+.045);
    this.voice=undefined;
  }
}
