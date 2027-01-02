import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { strict as assert } from 'node:assert';
import { Vector3 } from 'three';
import { COURSES } from '../src/data';
import { readTerrain } from '../src/terrain';
import { decodeRelief,elevation,side } from '../src/relief';
import { shapeOutcrops } from '../src/outcrops';
import { applyLandforms,readLandforms } from '../src/landforms';
import { populate, corridor, type Kind } from '../src/placements';

const field=readLandforms(readFileSync('public/world/materials/landforms.bin'));
const survey=COURSES.map(course=>{
  const data=readTerrain(course,readFileSync('public/world/'+course.id+'.bin').buffer as ArrayBuffer);
  const packed=gunzipSync(readFileSync('public/world/relief-'+course.id+'.bin'));
  const {heights}=decodeRelief(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength) as ArrayBuffer);
  assert.equal(heights.length,side**2);
  applyLandforms(course,data,heights,field);
  const outcrops=shapeOutcrops(course,data,heights);
  const {route,gates,gateDirections}=data;
  assert.equal(gates.length,20);
  const path=route.getSpacedPoints(Math.ceil(route.getLength()/4));
  const check=(p:Vector3)=>p.y-Math.max(3,elevation(heights,p.x,p.z));
  let clearance=Infinity,gateRim=Infinity;
  for(let i=1;i<path.length;i++){
    const p=path[i];
    const right=p.clone().sub(path[i-1]).cross(new Vector3(0,1,0)).normalize();
    for(const offset of [-12,0,12])clearance=Math.min(clearance,check(p.clone().addScaledVector(right,offset)));
  }
  for(const [i,p] of gates.entries()){
    const normal=gateDirections[i];
    const right=new Vector3(-normal.z,0,normal.x).normalize();
    const up=right.clone().cross(normal);
    for(let k=0;k<180;k++){
      const angle=k*Math.PI/90;
      const rim=p.clone().addScaledVector(right,150*Math.cos(angle)).addScaledVector(up,150*Math.sin(angle));
      gateRim=Math.min(gateRim,check(rim));
    }
  }
  assert(clearance>100&&gateRim>10,course.id);
  const safe=corridor(data);
  // Independently check nearby placements against the denser route survey.
  // Do not reuse the generation predicate to validate its own result.
  const nearby=new Map<number,Vector3[]>();
  const cell=(x:number,z:number)=>Math.floor(x/250)+Math.floor(z/250)*128;
  for(const p of path){
    const key=cell(p.x,p.z);
    const samples=nearby.get(key)??[];
    samples.push(p);
    nearby.set(key,samples);
  }
  const counts:Partial<Record<Kind,number>>={};
  const grid=30;
  for(let z=0;z<grid;z++)for(let x=0;x<grid;x++){
    for(const p of populate(course,data,heights,safe,x,z,grid)){
      counts[p.kind]=(counts[p.kind]??0)+1;
      const radius=Math.hypot(p.width,p.depth,p.height)*.5;
      const key=cell(p.x,p.z);
      const top=p.y+p.height+radius*.25;
      for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
        const samples=nearby.get(key+u+v*128);
        if(!samples)continue;
        for(const q of samples){
          if(q.y-top>157)continue;
          assert((p.x-q.x)**2+(p.z-q.z)**2>(157+radius)**2,course.id+' '+p.kind);
        }
      }
    }
  }
  console.log(course.id,clearance.toFixed(1),gateRim.toFixed(1),JSON.stringify(counts));
  return {id:course.id,outcrops,clearance,gateRim,counts};
});
mkdirSync('test-results/terrain',{recursive:true});
writeFileSync('test-results/terrain/clearance.json',JSON.stringify(survey,null,2));
