import { readFileSync,writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { MathUtils } from 'three';
import { COURSES,type Course } from '../src/data';
import { readTerrain,GRID,cell,type TerrainData } from '../src/terrain';
import { side,surfaceSize } from '../src/relief';
import { ridges,warped,terrace,volume,weather } from './geomorphology';

const {clamp,smoothstep}=MathUtils;
const spacing=cell/4;
const count=side*side;
const byte=(x:number)=>Math.round(clamp(x,0,1)*255);

// Bound the rendering-only deformation against the original flight envelope.
// The coast and the city platform retain their surveyed elevations.
function protection(data:TerrainData){
  const distances=new Float32Array(count).fill(900**2);
  const path=data.route.getSpacedPoints(Math.ceil(data.route.getLength()/18));
  for(const p of path){
    const x=(p.x+7500)/spacing,z=(p.z+7500)/spacing;
    const r=840/spacing;
    for(let j=Math.max(0,Math.floor(z-r));j<=Math.min(side-1,z+r);j++){
      const dz=(j-z)**2;
      for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(side-1,x+r);i++){
        const k=j*side+i;
        distances[k]=Math.min(distances[k],((x-i)**2+dz)*spacing**2);
      }
    }
  }
  return distances;
}

// Route surface runoff from high cells to low cells. Steepest descent is
// weighted by diagonal distance. Water in tributaries accumulates downstream.
function drainage(h:Float32Array){
  const flow=new Float32Array(count).fill(1);
  const next=new Int32Array(count);
  const bins=new Uint32Array(65536);
  const downstream=[-1,1,-side,side,-side-1,-side+1,side-1,side+1];
  for(let i=0;i<count;i++){
    const bucket=clamp(Math.round(h[i]*10)+8000,0,bins.length-1);
    next[i]=bins[bucket];
    bins[bucket]=i+1;
  }
  for(let bucket=bins.length-1;bucket>=8000;bucket--){
    for(let node=bins[bucket];node;node=next[node-1]){
      const i=node-1;
      if(i<side||i>=count-side||i%side===0||i%side===side-1)continue;
      let target=i,gradient=0;
      for(let j=0;j<8;j++){
        const k=i+downstream[j];
        const drop=(h[i]-h[k])*(j<4?1:Math.SQRT1_2);
        if(drop>gradient){target=k;gradient=drop;}
      }
      if(target!==i)flow[target]+=flow[i];
    }
  }
  return flow;
}

export function bakeRelief(course:Course){
  const start=performance.now();
  const source=readFileSync('public/world/'+course.id+'.bin');
  const data=readTerrain(course,source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength) as ArrayBuffer);
  const {biome,id,seed}=course;
  const dry=biome==='desert',ice=biome==='arctic',fire=biome==='volcanic';
  const alpine=biome==='alpine',coast=biome==='coastal'||biome==='island';
  const base=new Float32Array(count),h=new Float32Array(count);
  const hardness=new Float32Array(count);
  const distance=protection(data);
  const bed= dry?32:fire?19:46;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=i*spacing-7500,z=j*spacing-7500,k=j*side+i;
    const y=data.sample(x,z);
    base[k]=h[k]=y;
    if(y<5)continue;
    const g=Math.round(i/4)+Math.round(j/4)*(GRID+1);
    const basin=clamp((data.curvature[g]/255-.4)*2.4+data.flow[g]/460,0,1);
    const slope=data.slope[g]/255;
    const cliff=smoothstep(slope,.045,.51);
    const warp=warped(x,z,seed,480);
    const u=warp.x,v=warp.z;
    const rock=volume(u/173,y/101,v/225,seed+31);
    hardness[k]=clamp(.54+.31*rock,.12,.94);
    const crest=ridges(u/290,v/360,seed+77,5,basin);
    const fracture=ridges((u+v*.27)/64,(v-u*.25)/117,seed+23,3,basin);
    const faults=1-Math.abs(volume(u/65,y/164,v/111,seed+48));
    const relief=(alpine||ice?64:dry?32:fire?41:34)*(.18+cliff*.83)*(1-.85*basin);
    const ledges=terrace(u,y,v,seed+94,bed)*(dry?.9:fire?.47:coast?.39:.22)*cliff;
    const cut=-Math.pow(faults,8)*cliff*(alpine?11:7);
    const sharp=crest*relief+fracture*(5+cliff*14)+cut+ledges;
    const talus=volume(u/48,y/93,v/51,seed+17)*2.2*(1-cliff);
    const dunes=id==='dunes'?Math.sin(u/29+v/95+rock*2)*4.4*(1-cliff):0;
    h[k]+=sharp+talus+dunes;
  }
  const flow=drainage(h);
  for(let i=0;i<count;i++){
    const stream=Math.log1p(flow[i]);
    h[i]-=Math.min(18,Math.max(0,stream-2)**1.55*(1.04-hardness[i])*.86);
  }
  const sediment=weather({heights:h,size:side,spacing,seed,flow,hardness,
    droplets:1_200_000,talus:dry||coast?1.23:.89});
  const encoded=new Int16Array(count);
  let min=Infinity,max=-Infinity;
  for(let k=0;k<count;k++){
    const x=k%side,z=Math.floor(k/side);
    const distanceToPath=Math.sqrt(distance[k]);
    let limit=2.5+smoothstep(distanceToPath,215,720)*(alpine||ice?42:27);
    if(id==='metro')limit*=smoothstep(Math.max(Math.abs(x-960),Math.abs(z-960)),590,670);
    limit*=smoothstep(base[k],5,43);
    const offset=h[k]-base[k];
    // A soft limit preserves erosion detail near the route without clipping plateaus.
    const height=limit>0?base[k]+limit*Math.tanh(offset/limit):base[k];
    const value=Math.round(height*10);
    h[k]=value*.1;
    encoded[k]=value-(x?Math.round(h[k-1]*10):0);
    min=Math.min(min,h[k]);max=Math.max(max,h[k]);
  }
  // The material channels describe the same eroded surface as the mesh.
  const fields=new Uint8Array(surfaceSize**2*3);
  for(let z=0;z<surfaceSize;z++)for(let x=0;x<surfaceSize;x++){
    const k=(z*side+x)*2,g=Math.round(x/2)+Math.round(z/2)*(GRID+1);
    const at=(a:number,b:number)=>h[clamp(z*2+b,0,side-1)*side+clamp(x*2+a,0,side-1)];
    const curvature=(at(-2,0)+at(2,0)+at(0,-2)+at(0,2)-4*h[k])*.25;
    const runoff=Math.log1p(flow[k])/9;
    const soil=sediment[k]+(x<surfaceSize-1?sediment[k+1]:0)+(z<surfaceSize-1?sediment[k+side]:0);
    const index=(z*surfaceSize+x)*3;
    fields[index]=byte(data.moisture[g]/255*.51+runoff*.49);
    fields[index+1]=byte(.5+curvature*.08);
    fields[index+2]=byte(.22*data.masks[g*2]/255+.55*runoff+.23*Math.min(1,soil*.24));
  }
  const payload=Buffer.concat([Buffer.from(encoded.buffer),Buffer.from(fields)]);
  const packed=gzipSync(payload,{level:6});
  writeFileSync('public/world/relief-'+id+'.bin',packed);
  console.log(id,packed.length,Math.round(min),Math.round(max),Math.round(performance.now()-start)+' ms');
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const selection=process.argv.slice(2);
  for(const course of COURSES)if(!selection.length||selection.includes(course.id))bakeRelief(course);
}
