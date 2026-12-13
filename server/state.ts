import { schema,t } from '@colyseus/schema';
import type { RoomInfo } from '../src/protocol';
const ParticipantState=schema({
 planJson:t.string().default(''),yardVote:t.int8().default(-1),id:t.int16().default(0),name:t.string().default(''),skin:t.uint8().default(0),role:t.string().default('assault'),
 connected:t.boolean().default(false),foreground:t.boolean().default(false),present:t.boolean().default(false),sessionId:t.string().default(''),
},'ParticipantState');
export class RoomState extends schema({
 revision:t.uint32().default(0),reason:t.string().default('created'),matchId:t.string().default(''),code:t.string().default(''),public:t.boolean().default(false),
 owner:t.int16().default(0),round:t.uint32().default(0),countdown:t.int8().default(-1),host:t.int16().default(0),backup:t.int16().default(0),hostEpoch:t.uint32().default(0),stage:t.string().default('waiting'),
 yardFormat:t.string().default('pairs'),yardPartner:t.int16().default(0),
 battleMode:t.string().default('coop'),nextMode:t.string().default(''),
 players:t.map(ParticipantState),
},'BattleRoomState') {
 update(info:RoomInfo){
  const {players,countdown,nextMode,...fields}=info;Object.assign(this,fields);this.countdown=countdown??-1;this.nextMode=nextMode??'';
  for(const id of this.players.keys())if(!players.some(p=>String(p.id)===id))this.players.delete(id);
  for(const player of players){const id=String(player.id),existing=this.players.get(id);const {plan,...seat}=player;
    const data={...seat,planJson:plan?JSON.stringify(plan):'',yardVote:player.yardVote??-1,sessionId:player.sessionId??''};
    if(existing)existing.assign(data);else this.players.set(id,new ParticipantState(data));}
 }
}
