import { matches, type Envelope, type SnapshotDelta, type WorldSnapshot } from '../protocol';
import { pack, unpack } from './codec';
import { NET } from './config';

// Each packet references only the latest full MessagePack frame. No mutation of
// decoded objects, no arbitrary property paths, no dependency on preceding deltas.
// Larger states retain the ordinary full-frame path and its protocol limits.
const MAX=65535;
type Base=Envelope & {tick:number; bytes:Uint8Array};
const slot=(a:Uint8Array,i:number)=>Math.imul(
  a[i]|a[i+1]<<8|a[i+2]<<16|a[i+3]<<24,0x9e3779b1)>>>16;

export class SnapshotEncoder {
  private base?:Base;
  private index?:Uint16Array;
  reset(){this.base=undefined;}
  isBase(bytes:Uint8Array){return this.base?.bytes===bytes;}

  encode(frame:WorldSnapshot){
    const bytes=pack(frame),{matchId,round,hostEpoch,tick}=frame;
    const base=this.base;
    if(bytes.length>MAX){this.reset();return bytes;}
    if(base&&matches(base,frame)&&tick>base.tick&&tick-base.tick<NET.keyframeTicks){
      const patch=this.diff(base.bytes,bytes);
      if(patch&&patch.length+128<bytes.length){
        const delta:SnapshotDelta={kind:'delta',matchId,round,hostEpoch,tick,baseTick:base.tick,size:bytes.length,patch};
        return pack(delta);
      }
    }
    this.base={matchId,round,hostEpoch,tick,bytes};
    const table=this.index??=new Uint16Array(65536);
    table.fill(0);
    for(let i=0;i+4<=bytes.length;i++)table[slot(bytes,i)]=i+1;
    return bytes;
  }

  // 0..127 = 1..128 literal bytes. 128..255 = 4..131 bytes from a
  // 16-bit offset in the immutable base. Verify all hash hits byte by byte.
  private diff(base:Uint8Array,next:Uint8Array){
    const patch=new Uint8Array(next.length);
    let out=0,i=0,literal=0,shift=0;
    while(i<next.length){
      let offset=i+shift,length=0;
      if(i+4<=next.length){
        const max=Math.min(131,next.length-i);
        while(length<max&&base[offset+length]===next[i+length])length++;
        if(length<4){
          const hit=this.index![slot(next,i)]-1;
          if(hit>=0&&hit!==offset){
            offset=hit;length=0;
            while(length<max&&base[offset+length]===next[i+length])length++;
          }
        }
      }
      if(length>=4){
        patch[out++]=128+length-4;patch[out++]=offset>>>8;patch[out++]=offset&255;
        shift=offset-i;i+=length;literal=0;
      }else{
        if(!literal)patch[out++]=0;
        patch[out++]=next[i++];patch[out-literal-2]=literal;
        literal=(literal+1)%128;
      }
      if(out>=next.length)return;
    }
    return patch.subarray(0,out);
  }
}

export function validDelta(d:SnapshotDelta){
  return Number.isSafeInteger(d.tick)&&Number.isSafeInteger(d.baseTick)&&d.baseTick>=0&&
    d.tick>d.baseTick&&d.tick-d.baseTick<NET.keyframeTicks&&
    Number.isSafeInteger(d.size)&&d.size>0&&d.size<=MAX&&d.patch instanceof Uint8Array&&
    d.patch.length<d.size&&d.size<=d.patch.length*44;
}

export class SnapshotDecoder {
  private base?:Base;
  reset(){this.base=undefined;}
  // Called only after the ordinary snapshot validator and sender checks.
  remember(frame:WorldSnapshot,bytes:Uint8Array){
    const {matchId,round,hostEpoch,tick}=frame;
    this.base=bytes.length<=MAX?{matchId,round,hostEpoch,tick,bytes}:undefined;
  }
  restore(delta:SnapshotDelta){
    const base=this.base;
    if(!base||!matches(delta,base)||delta.baseTick!==base.tick||!validDelta(delta))return;
    const {patch,size}=delta,bytes=new Uint8Array(size);
    let out=0;
    for(let i=0;i<patch.length;){
      const tag=patch[i++],copy=tag>=128,length=copy?tag-128+4:tag+1;
      if(out+length>size||i+(copy?2:length)>patch.length)return;
      const source=copy?base.bytes:patch,offset=copy?(patch[i]<<8)|patch[i+1]:i;
      if(offset+length>source.length)return;
      bytes.set(source.subarray(offset,offset+length),out);
      i+=copy?2:length;out+=length;
    }
    if(out!==size)return;
    try{
      const frame=unpack<WorldSnapshot>(bytes);
      if(frame?.kind==='snapshot'&&frame.tick===delta.tick&&matches(frame,delta))return frame;
    }catch{/* Corruption cannot replace the base. */}
  }
}
