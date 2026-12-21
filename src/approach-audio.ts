import { audibleRange, type Contact } from './chase-awareness';

// A two-stroke engine under a short metallic clatter. Integer cycle counts
// keep the tonal part seamless at the end of the one-second loop.
function tracks(ctx:BaseAudioContext){
  const buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++){
    const t=i/samples.length,p=2*Math.PI*t;
    const link=t*13%1;
    const motor=.35*Math.sin(78*p)+.24*Math.sin(156*p+.55*Math.sin(13*p))+.13*Math.sin(234*p);
    const clank=.23*Math.sin(689*p)+.18*Math.sin(1105*p)+.36*(Math.random()-.5);
    samples[i]=motor*(.82+.18*Math.cos(13*p))+clank*Math.exp(-6*link)*Math.min(1,link*44);
  }
  return buffer;
}

/** One spatial voice for the closest enemy, independent of the number of tanks. */
export class ApproachAudio {
  private buffer:AudioBuffer;
  private voice?:{motor:AudioBufferSourceNode;position:PannerNode;level:GainNode};
  constructor(private ctx:BaseAudioContext,private output:AudioNode){
    this.buffer=tracks(ctx);
  }

  follow(enemy:Contact){
    const ctx=this.ctx,now=ctx.currentTime;
    if(!this.voice){
      const motor=ctx.createBufferSource(),position=ctx.createPanner(),level=ctx.createGain();
      motor.buffer=this.buffer;motor.loop=true;
      position.panningModel='HRTF';
      position.rolloffFactor=0;
      level.gain.value=0;
      motor.connect(position).connect(level).connect(this.output);
      motor.onended=()=>{motor.disconnect();position.disconnect();level.disconnect();};
      motor.start();
      this.voice={motor,position,level};
    }
    const {motor,position,level}=this.voice;
    // The default Web Audio listener faces -Z. Keep that listener untouched
    // so the radio and narration retain their own positions.
    const near=1-enemy.distance/audibleRange;
    position.positionX.setTargetAtTime(enemy.right/enemy.distance,now,.035);
    position.positionZ.setTargetAtTime(-enemy.forward/enemy.distance,now,.035);
    motor.playbackRate.setTargetAtTime((enemy.kind==='boss' ? .78 : .95)+.19*near,now,.16);
    level.gain.setTargetAtTime(.47*near*near,now,.065);
  }

  stop(){
    if(!this.voice)return;
    const {motor,level}=this.voice;
    level.gain.setTargetAtTime(0,this.ctx.currentTime,.025);
    motor.stop(this.ctx.currentTime+.12);
    this.voice=undefined;
  }
}
