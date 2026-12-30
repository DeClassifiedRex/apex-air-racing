import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MathUtils } from 'three';
import { COURSES, type Course } from '../src/data';
import { cell, GRID, samples, terrainBytes, terrainFields, fbm, noise, createRoute } from '../src/terrain';

const size=GRID+1;
const droplets=1_000_000;
const {smoothstep,lerp,clamp}=MathUtils;
const byte=(value:number)=>Math.round(clamp(value,0,1)*255);
const peak=(x:number,z:number,cx:number,cz:number,rx:number,rz:number)=>Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));

// Each geological province has a different structure. The noise is applied
// at the regional scale before drainage and local sediment transport.
function geology(c:Course,x:number,z:number) {
  const seed=c.seed;
  const warpX=fbm(x/1820,z/1550,seed)-.5,warpZ=fbm(x/1590,z/1960,seed+77)-.5;
  const u=x+warpX*830,v=z+warpZ*720;
  const broad=fbm(u/2600,v/2350,seed+28);
  let ridge=0,weight=1;
  for(let j=0;j<6;j++) {
    const k=2**j/1720;
    const r=1-Math.abs(noise(u*k+37*j,v*k,seed+173+j)*2-1);
    ridge+=r*r*weight*.46**j;
    weight=clamp(r*1.9,.3,1);
  }
  const rough=fbm(u/430,v/360,seed+32)-.5;
  const crag=.3+broad*.64+ridge*.41+rough*.19;
  const relief=clamp(crag,.1,1.7);
  let h=0;
  switch(c.id) {
    case 'alpine': {
      const belt=peak(u,v,1700,-500,1300,5200)+peak(u,v,-1550,0,1100,4100);
      h=130+relief**2*(480+1160*belt)-460*peak(u,v,-2320,1170,810,490);
      break;
    }
    case 'canyon': {
      const mesa=clamp(broad*1.8+ridge*.31-.55,0,1.3);
      const tier=Math.floor(mesa*3);
      h=75+mesa*235+170*tier+rough*65;
      h-=240*peak(u,v,1050,1280,1290,1180);
      break;
    }
    case 'pacific': {
      const islands=[[-2800,-790,1050,780],[1150,-380,1420,1060],[3500,890,1100,900],
        [-1750,1250,720,690],[-4400,930,910,690],[5600,-3600,2200,1000],[500,3800,1100,1300]];
      let land=0;
      for(const [cx,cz,rx,rz] of islands) land+=peak(u,v,cx,cz,rx,rz);
      h=(land*1.7-.32)*300*relief+rough*85;
      break;
    }
    case 'arctic': {
      const channel=Math.min(Math.abs(u-420-220*Math.sin(v/900)),Math.abs(u+1550+360*Math.cos(v/1100)));
      const ice=smoothstep(channel,230,1200);
      h=-100+ice*relief**1.5*1560+180*peak(u,v,0,-2600,1500,790);
      break;
    }
    case 'metro': {
      const shore=1050+Math.sin(u/1300)*460+warpZ*240;
      h=14+smoothstep(z,shore+1800,shore+3100)*broad*390;
      if(z>shore)h=lerp(14,-75,smoothstep(z,shore,shore+260));
      if(Math.abs(x+700)<260) h=-25;
      break;
    }
    case 'volcano': {
      const r=Math.hypot(u-50,v+180);
      const cone=1-smoothstep(r,650,3900);
      const rim=1-smoothstep(Math.abs(r-1350),80,620);
      const crater=1-smoothstep(r,510,1290);
      h=90+cone*1180+rim*500+ridge*260-790*crater+rough*175;
      h-=330*peak(u,v,-630,2250,890,1950);
      break;
    }
    case 'fjord': {
      const river=Math.abs(v-300*Math.sin(u/740)-300);
      h=60+relief**2*390+175*Math.cos(u/1180+v/580);
      h-=500*(1-smoothstep(river,60,490))+570*peak(u,v,650,1650,920,570);
      break;
    }
    case 'dunes': {
      const knob=peak(u,v,280,-1200,2100,1400)+peak(u,v,3800,1900,1200,770);
      const mesa=smoothstep(broad+knob*.18,.61,.72);
      h=40+smoothstep(v,-120,420)*35+rough*45+mesa*380;
      h+=Math.sin(u/170+v/380)*24*smoothstep(broad,.38,.65);
      break;
    }
    case 'monsoon': {
      const cliff=1000*Math.cos(v/850)+warpX*460+700;
      const coast=smoothstep(u,cliff-190,cliff+240);
      h=lerp(-90,270+relief*560,coast)+peak(u,v,-2300,600,830,810)*440;
      break;
    }
    case 'midnight': {
      const ridgeA=Math.abs(u+v*.55+900),ridgeB=Math.abs(v-u*.62-700);
      const range=Math.exp(-ridgeA/930)+Math.exp(-ridgeB/850);
      h=190+relief**2*(670+range*1480)+rough*190;
      break;
    }
  }
  return lerp(h,-110,smoothstep(Math.max(Math.abs(x),Math.abs(z)),6200,7500));
}

function drain(h:Float32Array) {
  const flow=new Float32Array(samples).fill(1);
  const order=Array.from(h.keys()).sort((a,b)=>h[b]-h[a]);
  for(const i of order) {
    if(i<size||i>=samples-size||i%size===0||i%size===GRID||h[i]<0)continue;
    let low=i;
    for(const d of [-size-1,-size,-size+1,-1,1,size-1,size,size+1]) {
      if(h[i+d]<h[low])low=i+d;
    }
    if(low!==i)flow[low]+=flow[i];
  }
  for(let i=0;i<samples;i++)h[i]-=Math.min(24,Math.log1p(flow[i])**1.7*.85);
  return flow;
}

// Bilinear splats conserve the suspended sediment. The erosion brush is
// wider than the deposit footprint to avoid deep, single-cell pits.
function erode(h:Float32Array, seed:number, flow:Float32Array) {
  let state=seed;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
  const brush:number[]=[];
  for(let z=-2;z<=2;z++)for(let x=-2;x<=2;x++){
    const weight=Math.max(0,2.25-Math.hypot(x,z));
    if(weight)brush.push(x+z*size,weight);
  }
  const total=brush.reduce((s,v,i)=>i%2?s+v:s,0);
  for(let j=1;j<brush.length;j+=2)brush[j]/=total;
  const deposit=(i:number,u:number,v:number,amount:number)=>{
    h[i]+=amount*(1-u)*(1-v);h[i+1]+=amount*u*(1-v);
    h[i+size]+=amount*(1-u)*v;h[i+size+1]+=amount*u*v;
  };
  const sample=(i:number,u:number,v:number)=>lerp(lerp(h[i],h[i+1],u),lerp(h[i+size],h[i+size+1],u),v);
  for(let k=0;k<droplets;k++){
    let x=3+random()*(GRID-6),z=3+random()*(GRID-6);
    let dx=0,dz=0,water=1,speed=1,sediment=0;
    for(let age=0;age<30;age++){
      const ix=x|0,iz=z|0,i=ix+iz*size,u=x-ix,v=z-iz;
      const here=sample(i,u,v);
      flow[i]+=water;
      dx=dx*.3-lerp(h[i+1]-h[i],h[i+size+1]-h[i+size],v)*.7;
      dz=dz*.3-lerp(h[i+size]-h[i],h[i+size+1]-h[i+1],u)*.7;
      const length=Math.sqrt(dx*dx+dz*dz);
      if(length<.001||here<0||age===29){deposit(i,u,v,sediment);break;}
      dx/=length;dz/=length;x+=dx;z+=dz;
      if(x<3||z<3||x>GRID-3||z>GRID-3){deposit(i,u,v,sediment);break;}
      const drop=here-sample((x|0)+(z|0)*size,x-(x|0),z-(z|0));
      const capacity=Math.max(.05,drop)*speed*water*.3;
      if(drop<0||sediment>capacity){
        const amount=drop<0?Math.min(-drop,sediment):(sediment-capacity)*.32;
        deposit(i,u,v,amount);
        sediment-=amount;
      }else{
        const amount=Math.min(drop*.21,(capacity-sediment)*.18,3.1);
        for(let j=0;j<brush.length;j+=2)h[i+brush[j]]-=amount*brush[j+1];
        sediment+=amount;
      }
      speed=Math.sqrt(Math.max(.05,speed*speed+drop*9.81/cell));
      water*=.955;
    }
  }
}
function stabilize(h:Float32Array,c:Course) {
  const talus = c.biome==='desert'||c.biome==='coastal'?1.55:.94;
  const delta=new Float32Array(samples);
  for(let pass=0;pass<13;pass++){
    delta.fill(0);
    for(let z=1;z<GRID;z++)for(let x=1;x<GRID;x++){
      const i=z*size+x;
      let low=i;
      for(const j of [i-1,i+1,i-size,i+size])if(h[j]<h[low])low=j;
      const move=Math.max(0,h[i]-h[low]-talus*cell)*.18;
      delta[i]-=move;delta[low]+=move;
    }
    for(let i=0;i<samples;i++)h[i]+=delta[i];
  }
}

function corridor(c:Course,h:Float32Array) {
  const route=createRoute(c);
  const path=route.getSpacedPoints(Math.ceil(route.getLength()/20));
  const ceiling=new Float32Array(samples).fill(Infinity);
  for(const p of path){
    const radius=c.corridor*1.6;
    const cx=p.x/cell+GRID/2,cz=p.z/cell+GRID/2;
    const spread=Math.ceil(radius/cell);
    for(let z=Math.floor(cz)-spread;z<=cz+spread;z++)for(let x=Math.floor(cx)-spread;x<=cx+spread;x++){
      const d=Math.hypot(x-cx,z-cz)*cell;
      if(d>radius)continue;
      const i=z*size+x;
      const valley=p.y-c.clearance+Math.max(0,d-180)*(.75+smoothstep(d,220,600)*.88);
      ceiling[i]=Math.min(ceiling[i],valley);
    }
  }
  for(let i=0;i<samples;i++){
    if(!Number.isFinite(ceiling[i]))continue;
    const x=i%size,z=Math.floor(i/size);
    const floor=ceiling[i]+(fbm(x/17,z/17,c.seed+41)-.5)*75;
    const cut=Math.max(0,h[i]-floor);
    h[i]-=cut;
    if(cut>0)h[i]-=Math.min(cut*.045,26);
  }
}

function bake(c:Course) {
  const start=performance.now();
  const buffer=new ArrayBuffer(terrainBytes);
  const data=terrainFields(buffer);
  const h=data.heights;
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    h[z*size+x]=geology(c,(x-GRID/2)*cell,(z-GRID/2)*cell);
  }
  const flow=drain(h);
  erode(h,c.seed,flow);
  stabilize(h,c);
  corridor(c,h);
  for(let i=0;i<samples;i++){
    const x=i%size,z=Math.floor(i/size);
    const l=h[x>0?i-1:i],r=h[x<GRID?i+1:i],u=h[z>0?i-size:i],d=h[z<GRID?i+size:i];
    const length=Math.hypot(l-r,cell*2,u-d);
    const up=cell*2/length;
    data.normals[2*i]=Math.round(127*(l-r)/length);
    data.normals[2*i+1]=Math.round(127*(u-d)/length);
    data.slope[i]=byte(1-up);
    data.curvature[i]=byte((l+r+u+d-4*h[i])/100+.5);
    data.flow[i]=byte(Math.log1p(flow[i])/8);
    data.moisture[i]=byte(Math.log1p(flow[i])*.11+fbm(x/35,z/35,c.seed)*.36);
    data.masks[i*2]=byte(fbm(x/24,z/24,c.seed+33));
    data.masks[i*2+1]=byte(smoothstep(up,.63,.91)*smoothstep(h[i],0,80));
  }
  for(const step of [2,4]){
    const level=data.lod[step/2];
    for(let z=0;z<=GRID/step;z++)for(let x=0;x<=GRID/step;x++)
      level[z*(GRID/step+1)+x]=h[(z*size+x)*step];
  }
  writeFileSync('public/world/'+c.id+'.bin',new Uint8Array(buffer));
  const row={id:c.id,seed:c.seed,resolution:size,metresPerCell:cell,droplets,bytes:terrainBytes,
    durationMs:Math.round(performance.now()-start),min:Math.round(Math.min(...data.lod[2])),max:Math.round(Math.max(...data.lod[2]))};
  console.log(JSON.stringify(row));
  return row;
}
mkdirSync('public/world',{recursive:true});
const selected=process.argv[2];
const previous=selected?JSON.parse(readFileSync('public/world/bake.json','utf8')):[];
const stats=COURSES.map((course,i)=>!selected||selected===course.id?bake(course):previous[i]);
writeFileSync('public/world/bake.json',JSON.stringify(stats,null,2));

