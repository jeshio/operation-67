import { corners, miniature } from './miniature';
import type { Obstacle } from './config';

const snow=0xe0f3f5,slate=0x516e80,steel=0x2d4556,amber=0xffb343;

/** Neutral snow caps indicate permanent cover. Wood and crossed braces indicate breakable crates. */
export function obstacleModel(o:Pick<Obstacle,'kind'|'w'|'d'>,yard:boolean){
  if(o.kind==='crate'){
    const crate=miniature('cargo',m=>{
      m.block(0x9d542c,0,.54,0,1,1.08,1,.065);
      m.block(0xd88c3e,0,1.052,0,.887,.082,.887);
      for(const s of [-1,1]){
        m.block(0x613e31,.369*s,.57,0,.089,1.14,1.028);
        m.block(0xf3b568,0,.55,.49*s,.64,.76,.045);
        m.face(0xffda8b,[-.3,1.123,-.27*s-.063],[-.3,1.123,-.27*s+.063],[.3,1.123,.27*s+.063],[.3,1.123,.27*s-.063]);
      }
    });
    crate.scale.set(o.w,1,o.d);
    return crate;
  }
  const cover=miniature(yard?'freight-wall':'wall',m=>{
    m.loft('y',0,0,0,slate,[[0,corners(1,1,.075)],[.2,corners(1,1,.075),steel],
      [.86,corners(.97,.97,.081)],[.92,corners(.97,.97,.081),steel]],false);
    m.loft('y',0,0,0,snow,[[.92,corners(1.025,1.025,.082)],[1.028,corners(1.025,1.025,.082)],
      [1.124,corners(.952,.952,.092)]],false);
    for(const s of [-1,1]){
      const x=.314*s;
      const c=yard?steel:amber;
      m.face(c,[x-.034,.355,.501],[x+.034,.355,.501],[x+.034,.791,.492],[x-.034,.791,.492]);
      m.face(c,[.501,.355,x+.034],[.501,.355,x-.034],[.492,.791,x-.034],[.492,.791,x+.034]);
    }
  });
  cover.scale.set(o.w,yard?(o.w>=10?2.36:1.55):1.12,o.d);
  return cover;
}

export function depot(blackout=false){
  const windowLight=blackout?0x0b1019:0xffd480;
  return miniature(blackout?'depot-dark':'depot',m=>{
    m.block(slate,0,1.435,.91,6.82,2.87,1.02,.16);
    for(const side of [-1,1]){
      m.block(steel,side*3.23,1.573,0,.601,3.146,3.18,.117);
      m.block(amber,side*3.23,2.476,-1.582,.435,.83,.116);
      m.block(0x2c4553,side*2.2,1.477,1.448,1.79,1.297,.14);
      for(const inset of [-.396,.396])m.block(windowLight,side*2.2+inset,1.559,1.538,.65,.748,.073);
    }
    m.block(0x397287,0,2.864,0,7.321,.626,3.572,.23);
    m.loft('y',0,0,0,snow,[[3.127,corners(7.46,3.665,.18)],[3.337,corners(7.46,3.665,.18)],
      [3.56,corners(7.098,3.302,.18)]],false);
    m.block(steel,0,1.27,1.493,1.59,2.54,.155);
    m.block(amber,0,2.58,1.676,2.072,.19,.54);
    m.block(windowLight,0,2.081,1.578,.938,.413,.085);
  });
}
