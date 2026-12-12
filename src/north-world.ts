import * as THREE from 'three';
import type {ArenaId} from './arenas';

const sky=[0x88afc0,0x263e62,0x947d79];
const frost=['#94bece','#375275','#8a9ea9'];
const snow=['#d0e6ea','#90b4d7','#ded6c9'];
const asphalt=['#9fbecb','#536e93','#a7a5a1'];
const block=new THREE.BoxGeometry(),tank=new THREE.CylinderGeometry(1,1,1,10);
const floe=new THREE.IcosahedronGeometry(1);
const metal=new THREE.MeshStandardMaterial({roughness:.92});
const light=new THREE.MeshBasicMaterial({toneMapped:false});
const quad=new THREE.PlaneGeometry(1,1);

function surface(size:number,width:number,depth:number,y:number,base:string){
  const c=document.createElement('canvas');
  c.width=size;c.height=Math.round(depth/width*size);
  const ctx=c.getContext('2d')!;
  ctx.fillStyle=base;ctx.fillRect(0,0,c.width,c.height);
  ctx.translate(c.width/2,c.height/2);ctx.scale(c.width/width,c.height/depth);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(quad,new THREE.MeshStandardMaterial({map,roughness:.91}));
  mesh.scale.set(width,depth,1);mesh.rotation.x=-Math.PI/2;mesh.position.y=y;mesh.receiveShadow=true;
  return {ctx,mesh};
}
function wash(ctx:CanvasRenderingContext2D,x:number,z:number,r:number,color:string){
  const g=ctx.createRadialGradient(x,z,0,x,z,r);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=g;ctx.fillRect(x-r,z-r,r*2,r*2);
}
function stripe(ctx:CanvasRenderingContext2D,x:number,z:number,w:number,length:number,color:string){
  ctx.fillStyle=color;ctx.fillRect(x-w/2,z-length/2,w,length);
}

// Terrain detail is painted once per round. Light pools and tracks need no additional passes.
function yard(id:ArenaId,random:()=>number){
  const {mesh,ctx}=surface(768,39.1,31.1,-.019,snow[id]);
  for(let i=0;i<68;i++)wash(ctx,random()*40-20,random()*32-16,2+random()*5,i%2?'#ffffff4d':'#487ca234');
  for(const [x,z,angle] of [[0,0,0],[0,id===2?-4:1,Math.PI/2]]){
    ctx.save();ctx.translate(x,z);ctx.rotate(angle);
    const w=id===1?6:5;
    stripe(ctx,0,0,w,50,asphalt[id]+(id===1?'be':'a3'));
    for(const side of [-1,1]){
      stripe(ctx,side*(w/2-.14),0,.085,50,'#ffffffaa');
      for(let i=-21;i<21;i+=.28)stripe(ctx,side*.8,i,.4,.14,'#33597826');
    }
    for(let i=-19;i<=19;i+=2)stripe(ctx,0,i,.09,1,'#fffaeebb');
    if(id===1)for(const d of [-4,6])for(let i=-2.4;i<2.6;i+=.53)stripe(ctx,i,d,.26,1,'#f1f7ff77');
    ctx.restore();
  }
  ctx.strokeStyle='#234d6859';ctx.lineWidth=.09;ctx.strokeRect(-18.65,-14.55,37.3,29.1);
  ctx.setLineDash([.48,.5]);ctx.lineWidth=.16;ctx.strokeStyle='#ffffffda';ctx.strokeRect(-18.4,-14.3,36.8,28.6);
  for(let i=0;i<6000;i++)stripe(ctx,random()*40-20,random()*32-16,.04+random()*.13,.045,i%3?'#ffffff70':'#20496b32');
  for(const x of [-18,18])for(const z of [-14,14])wash(ctx,x,z,6,'#ffe389d9');
  for(let x=-3;x<=3;x+=.48){ctx.save();ctx.translate(x,11.55);ctx.rotate(.55);stripe(ctx,0,0,.24,.62,'#d98731db');ctx.restore();}
  return mesh;
}
export class NorthWorld {
  root=new THREE.Group();
  readonly sun:THREE.Color;
  readonly background:THREE.Color;
  private surfaces:ReturnType<typeof yard>[]=[];
  constructor(readonly id:ArenaId){
    this.sun=new THREE.Color([0xffedd3,0x9ab8ff,0xffcb96][id]);
    this.background=new THREE.Color(sky[id]);
    let seed=1267+id;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const floor=surface(768,128,128,-1.24,frost[id]),ctx=floor.ctx;
    this.surfaces=[floor.mesh,yard(id,random)];
    this.root.add(...this.surfaces);
    const parts=[block,block,tank,floe,quad].map(()=>[] as {matrix:THREE.Matrix4;color:THREE.Color}[]);
    const obj=new THREE.Object3D();
    function add(x:number,y:number,z:number,w:number,h:number,d:number,color:number,kind=0,angle=0){
      obj.position.set(x,y-1.23,z);obj.scale.set(w,h,d);obj.rotation.y=angle;obj.updateMatrix();
      parts[kind].push({matrix:obj.matrix.clone(),color:new THREE.Color(color)});
    }
    for(let i=0;i<180;i++)wash(ctx,random()*94-47,random()*94-47,3+random()*8,i%2?'#ebffff2e':'#173e6544');
    for(const n of [-1,1]){
      const x=n*27,z=n*22;
      if(id===0){
        ctx.save();ctx.translate(x,0);ctx.rotate(n*.12);
        stripe(ctx,0,0,10,110,'#d0edfa');stripe(ctx,0,0,9,110,'#4e92ad');
        for(let i=0;i<53;i++){
          const a=random()*8-4,b=random()*72-36;
          ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(a+1,b+random()*2);
          ctx.lineTo(a+.7,b+2.6);ctx.lineTo(a+1.6,b+3.4);
          ctx.strokeStyle='#b9eeff87';ctx.lineWidth=.06;ctx.stroke();
          if(i%2===0)add(x+a+b*n*.12,.04,b,1.3+random(),.18,1+random(),0xafd9e6,3,b);
        }
        ctx.restore();
        // Timber footbridge with two warm guide lights on each bank.
        add(x,.36,z*.48,13,.4,3,0x546779);
        for(let i=-6;i<=6;i++)add(x+i,.58,z*.48,.86,.12,3,0xb7d4dc);
        for(const side of [-1,1])for(const t of [-1,1]){
          add(x+side*5,1.14,z*.48+t*1.35,.2,1.6,.2,0x344c61);
          add(x+side*5,2,z*.48+t*1.35,.3,.36,.3,0xffd079,1);
        }
      }else{
        stripe(ctx,x,0,6,96,'#20385380');stripe(ctx,0,z,90,6,'#20385380');
        for(let i=-42;i<43;i+=3){stripe(ctx,x,i,.12,1.4,'#ffd991cf');stripe(ctx,i,z,1.4,.12,'#ffd991cf');}
      }
      for(let i=-4;i<=4;i++){
        const a=i*6.4,b=i*5.7;
        if(id===1) {
          house(a,n*28);if(Math.abs(i)<4)house(n*33,b);
        }else if(id===2&&i%2===0){
          oil(a,n*26);if(Math.abs(i)<4)oil(n*32,b);
        }else if(id===0&&i%2===0)house(a,n*24);
        if(id!==0){
          const px=x-n*3.1,pz=b+2;
          add(px,1.6,pz,.14,3.2,.14,0x192f47);
          add(px,3.25,pz,.56,.27,.54,0xffcb72,1);
          wash(ctx,px,pz,4,'#ffbd579e');
        }
        add(a,.12,n*(17.3+random()),2.8,.72,1.4,0xbad2de,3,random()*.4);
      }
    }
    function house(x:number,z:number){
      const h=id===1?3+Math.floor(random()*4)*1.25:2.6;
      wash(ctx,x+1,z,6,'#132943ad');
      add(x,h*.5,z,4.7,h,4,[0x485d7a,0x82594e,0x306277][Math.floor(random()*3)]);
      add(x,h+.1,z,5,.25,4.3,0xc3deed);
      add(x-1,h+.49,z-.93,.65,.95,.62,0x364459);
      for(let y=1.3;y<h;y+=1.35)for(const u of [-1.4,0,1.4]){
        if(random()>.24)add(x+u,y,z+2.03,.82,.62,.06,0xffcf78,4);
        if(random()>.3)add(x+2.37,y,z+u,.67,.58,.06,0x99deff,4,Math.PI/2);
      }
      wash(ctx,x,z+2,3,'#ffbd677f');
    }
    function oil(x:number,z:number){
      wash(ctx,x,z,7,'#163850af');
      add(x,1.8,z,2.4,3.6,2.4,0xb8653c,2);add(x,3.64,z,2.48,.23,2.48,0xc9d9db,2);
      add(x,2.8,z,2.42,.51,2.42,0xf5c583,2);
      add(x+3,4,z,.37,8,.37,0x2a4153,2);
      for(let i=0;i<3;i++)add(x+3,5.25+i,z,.39,.42,.39,0xff9746,2);
      add(x+3,8.1,z,.23,.33,.23,0xff4229,1);
      add(x,1.1,z+2.64,11,.48,.48,0xcc6c38);
    }
    [block,block,tank,floe,quad].forEach((geometry,k)=>{
      if(!parts[k].length)return;
      const batch=new THREE.InstancedMesh(geometry,k===1||k===4?light:metal,parts[k].length);
      parts[k].forEach(({matrix,color},i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,color);});
      this.root.add(batch);
    });
  }
  dispose(){
    this.root.removeFromParent();
    for(const mesh of this.surfaces){mesh.material.map?.dispose();mesh.material.dispose();}
    for(const part of this.root.children)if(part instanceof THREE.InstancedMesh)part.dispose();
  }
}
