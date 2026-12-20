import { matches, type GamePacket, type InputBatch, type InputFrame } from '../protocol';
import { pack, unpack } from './codec';
import { NET } from './config';

// A single authenticated sender and battle context apply to the whole batch.
// Keep full precision and distinguish missing buttons from explicit releases.
export function packInput(batch:InputBatch){
  const {matchId,round,hostEpoch,frames}=batch;
  const playerId=frames[0].playerId;
  const rows=frames.map(frame=>{
    if(frame.playerId!==playerId||!matches(batch,frame))throw Error('Mixed input batch');
    const {seq,controlEpoch,input:i}=frame;
    const shot=i.shotId===`${round}:${hostEpoch}:${playerId}:${seq}`?0:i.shotId??null;
    const row:unknown[]=[seq,controlEpoch,i.x,i.z,i.aim.x,i.aim.z,i.fire,i.power,i.dash??null,
      i.firePressed??null,i.skill??null,shot];
    if(i.skillAim!==undefined||i.tactic!==undefined)row.push(i.skillAim??null,i.tactic??null);
    if(i.tankDrive!==undefined)row.push(i.tankDrive);
    return row;
  });
  return pack([0,matchId,round,hostEpoch,playerId,rows]);
}

// Only expand bounded tuples. The usual validBatch checks still run against
// the actual sender, match, round and host epoch at the relay and host.
export function unpackGame(bytes:Uint8Array):GamePacket{
  const value=unpack<unknown>(bytes);
  if(!Array.isArray(value))return value as GamePacket;
  const [tag,matchId,round,hostEpoch,playerId,rows]=value;
  if(value.length!==6||tag!==0||typeof matchId!=='string'||!Number.isSafeInteger(round)||
    !Number.isSafeInteger(hostEpoch)||!Number.isSafeInteger(playerId)||!Array.isArray(rows)||
    !rows.length||rows.length>NET.queueFrames)throw Error('Invalid input batch');
  const frames=rows.map((row):InputFrame=>{
    if(!Array.isArray(row)||row.length<12||row.length>15||!Number.isSafeInteger(row[0]))
      throw Error('Invalid input frame');
    const [seq,controlEpoch,x,z,ax,az,fire,power,dash,firePressed,skill,shot]=row;
    const input:InputFrame['input']={x,z,aim:{x:ax,z:az},fire,power};
    if(dash!==null)input.dash=dash;
    if(firePressed!==null)input.firePressed=firePressed;
    if(skill!==null)input.skill=skill;
    if(shot!==null)input.shotId=shot===0?`${round}:${hostEpoch}:${playerId}:${seq}`:shot;
    if(row.length>=14){
      if(row[12]!=null)input.skillAim=row[12];
      if(row[13]!=null)input.tactic=row[13];
    }
    // Only tank controls append a true flag after the 12 or 14 normal fields.
    if(row.length===13||row.length===15){
      if(row.at(-1)!==true)throw Error('Invalid tank drive flag');
      input.tankDrive=true;
    }
    return {matchId,round,hostEpoch,playerId,seq,controlEpoch,input};
  });
  return {kind:'input',matchId,round,hostEpoch,frames};
}
