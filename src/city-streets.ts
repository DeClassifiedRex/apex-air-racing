import * as T from 'three';
import { cityPlan, streetLevel, type Lot } from './city-plan';

type Plan=ReturnType<typeof cityPlan>;

// Rasterize the same rotated blocks the towers use. Alpha stores the
// intensity of the street lighting, sampled by the ground material at dusk.
export function streets(plan:Plan){
  const canvas=document.createElement('canvas');
  canvas.width=4096;
  canvas.height=3072;
  const ctx=canvas.getContext('2d')!;
  ctx.scale(canvas.width/8192,canvas.height/6144);
  ctx.translate(4096,3072);
  ctx.fillStyle='#353b45';
  ctx.fillRect(-4096,-3072,8192,6144);
  const paint=(lot:Lot,color:string,inset=0)=>{
    ctx.save();
    ctx.translate(lot.x,lot.z);
    ctx.rotate(-lot.angle);
    ctx.fillStyle=color;
    ctx.fillRect(-lot.width/2+inset,-lot.depth/2+inset,lot.width-2*inset,lot.depth-2*inset);
    ctx.restore();
  };
  for(const block of plan.blocks){
    paint(block,'#9e9c94');
    paint(block,'#676c72',5);
    ctx.save();
    ctx.translate(block.x,block.z);
    ctx.rotate(-block.angle);
    ctx.strokeStyle='#e0bc77';
    ctx.lineWidth=1.7;
    ctx.setLineDash([7,9]);
    ctx.strokeRect(-block.width/2-7,-block.depth/2-7,block.width+14,block.depth+14);
    ctx.restore();
  }
  for(const lot of plan.buildings){
    paint(lot,'#343942',-3);
    paint(lot,'#1e252e');
  }
  paint({x:-1730,z:-940,width:530,depth:670,angle:0},'#365e3b');
  paint({x:-1730,z:-940,width:480,depth:630,angle:0},'#507545');
  ctx.strokeStyle='#c5b995';
  ctx.lineWidth=6;
  ctx.beginPath();
  ctx.ellipse(-1730,-940,200,270,0,0,Math.PI*2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1960,-1200);
  ctx.lineTo(-1500,-700);
  ctx.moveTo(-1500,-1200);
  ctx.lineTo(-1960,-700);
  ctx.stroke();
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  const bytes=pixels.data;
  for(let i=3;i<bytes.length;i+=4)bytes[i]=0;
  for(const block of plan.blocks){
    const {x,z,angle,width,depth}=block;
    const c=Math.cos(angle),s=Math.sin(angle);
    for(const side of [-1,1])for(let v=-depth/2;v<depth/2;v+=38){
      const u=side*(width/2+3);
      const a=Math.round((x+c*u+s*v+4096)/2);
      const b=Math.round((z-s*u+c*v+3072)/2);
      for(let j=-7;j<=7;j++)for(let i=-7;i<=7;i++){
        const k=4*((b+j)*canvas.width+a+i)+3;
        bytes[k]=Math.max(bytes[k],255*Math.exp(-(i*i+j*j)*.057));
      }
    }
  }
  const map=new T.DataTexture(new Uint8Array(bytes.buffer),canvas.width,canvas.height);
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

// A separate skyline survey casts long shadows without changing ground
// height, water depth, aircraft collision or the scenery anchors.
export function roofSurvey(plan:Plan){
  const roofs=new Float32Array(961*961);
  for(const lot of plan.buildings){
    const {x,z,width,depth,angle,height}=lot;
    const c=Math.cos(angle),s=Math.sin(angle);
    const r=Math.hypot(width,depth)/2;
    const base=streetLevel+height*(lot.crown==='flat'?.94:.68);
    for(let j=Math.floor((z-r)/15.625+480);j<=(z+r)/15.625+480;j++){
      for(let i=Math.floor((x-r)/15.625+480);i<=(x+r)/15.625+480;i++){
        const a=(i-480)*15.625-x,b=(j-480)*15.625-z;
        if(Math.abs(a*c-b*s)<width/2&&Math.abs(a*s+b*c)<depth/2)
          roofs[j*961+i]=base;
      }
    }
  }
  return roofs;
}
