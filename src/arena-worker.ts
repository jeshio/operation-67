import type { ArenaMessage, ArenaReply } from './arena-thread';
import { GameRenderer } from './render';
import { Simulation } from './simulation';

const view=new Simulation();
let arena:GameRenderer|undefined;
const reply=(message:ArenaReply)=>self.postMessage(message);
const failed=()=>reply({type:'failed'});

self.onmessage=({data}:MessageEvent<ArenaMessage>)=>{
  try{
    if(data.type==='start'){
      data.canvas.addEventListener('webglcontextlost',failed);
      arena=new GameRenderer(data.canvas);
      reply({type:'ready'});
      return;
    }
    if(!arena)return;
    // Structured cloning transfers the view's data, not its simulation methods.
    Object.assign(view,data.view);
    arena.drawRemote(view,data);
    const web=arena.renderer;
    if(web.getContext().isContextLost()){failed();return;}
    const {calls,triangles}=web.info.render;
    reply({type:'drawn',vehicles:arena.tankStats(),pixelRatio:web.getPixelRatio(),drawCalls:calls,triangles});
  }catch{failed();}
};
