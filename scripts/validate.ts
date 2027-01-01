import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {COURSES} from '../src/data';
import {readTerrain} from '../src/terrain';
import {paths,spawnPoint,routeInfo} from '../src/routes';
import {crossedGate} from '../src/physics';

const count=128;
const unit=(points:T.Vector3[])=>{
  const p=points.slice(0,count).map(p=>new T.Vector2(p.x,p.z));
  const center=p.reduce((s,v)=>s.add(v),new T.Vector2()).divideScalar(count);
  const scale=Math.sqrt(p.reduce((s,v)=>s+v.sub(center).lengthSq(),0)/count);
  return p.map(v=>v.divideScalar(scale));
};
// Minimize RMS error over every cyclic shift, reflection, direction and rotation.
function similarity(a:T.Vector2[],b:T.Vector2[]){
  let best=2;
  for(const mirror of [-1,1])for(const direction of [-1,1])for(let shift=0;shift<count;shift++){
    let dot=0,cross=0;
    for(let i=0;i<count;i++){
      const p=a[i],q=b[(shift+direction*i+count)%count];
      dot+=p.x*q.x+p.y*q.y*mirror;
      cross+=p.x*q.y*mirror-p.y*q.x;
    }
    best=Math.min(best,Math.sqrt(Math.max(0,2-2*Math.hypot(dot,cross)/count)));
  }
  return best;
}
function minimumSeparation(points:T.Vector3[]){
  // The route repeats its first point at the end. Keep the original indices for the cyclic gap.
  const size=points.length-1;
  const order=Array.from({length:size},(_,i)=>i).sort((a,b)=>points[a].x-points[b].x);
  let best=Infinity;
  for(let i=0;i<size;i++){
    const p=points[order[i]];
    for(let j=i+1;j<size;j++){
      const q=points[order[j]];
      const dx=q.x-p.x;
      // Every later point is at least this far away along x alone.
      if(dx>=best)break;
      const gap=Math.abs(order[j]-order[i]);
      if(Math.min(gap,size-gap)>100)best=Math.min(best,Math.hypot(dx,q.z-p.z));
    }
  }
  return best;
}
const shapeOnly=process.argv.includes("--shape");
const routes=COURSES.map(course=>{
  const data=readTerrain(course,readFileSync('public/world/'+course.id+'.bin').buffer as ArrayBuffer);
  const {route,gates,gateDirections,sample}=data;
  const points=route.getSpacedPoints(Math.ceil(route.getLength()/9));
  const stats=routeInfo(course);
  if(shapeOnly)return {details:{id:course.id,name:course.name,length:Math.round(stats.length),min:stats.min,max:stats.max},shape:unit(route.getSpacedPoints(count)),points:stats.points.map(p=>p.toArray())};
  const clearance=(p:T.Vector3)=>p.y-Math.max(3,sample(p.x,p.z));
  const separation=minimumSeparation(points);
  let min=Infinity,gateMin=Infinity,turn=Infinity,grade=0;
  for(let i=0;i<points.length-1;i++){
    const p=points[i],prev=points[(i+points.length-2)%(points.length-1)],next=points[i+1];
    const a=p.clone().sub(prev),b=next.clone().sub(p);
    grade=Math.max(grade,Math.abs(b.y)/b.length());
    turn=Math.min(turn,b.length()/a.angleTo(b));
    const side=new T.Vector3(-b.z,0,b.x).normalize();
    for(const distance of [-12,0,12])min=Math.min(min,clearance(p.clone().addScaledVector(side,distance)));
  }
  for(const [i,p] of gates.entries()){
    const normal=gateDirections[i];
    const right=new T.Vector3(-normal.z,0,normal.x).normalize();
    const up=right.clone().cross(normal);
    for(let k=0;k<72;k++){
      const a=k*Math.PI/36;
      const rim=p.clone().addScaledVector(right,150*Math.cos(a)).addScaledVector(up,150*Math.sin(a));
      gateMin=Math.min(gateMin,clearance(rim));
    }
    assert(crossedGate(route.getPointAt((i/20+.9995)%1),route.getPointAt(i/20+.0005),p,normal));
  }
  for(let slot=0;slot<8;slot++){
    const spawn=spawnPoint(route,0,slot);
    assert(clearance(spawn.position)>30);
    assert(crossedGate(spawn.position,spawn.position.clone().addScaledVector(spawn.direction,550),gates[0],gateDirections[0]));
  }
  const details={id:course.id,name:course.name,controlPoints:paths[course.id].length,length:Math.round(stats.length),
    min:Math.round(stats.min),max:Math.round(stats.max),clearance:Math.round(min),gateClearance:Math.round(gateMin),
    turnRadius:Math.round(turn),maxGrade:+grade.toFixed(3),separation:Math.round(separation)};
  console.log(details.id,details.length,details.clearance,details.gateClearance,details.turnRadius,details.maxGrade,details.separation);
  assert(min>100&&gateMin>10&&turn>400&&grade<.34&&separation>300,JSON.stringify(details));
  return {details,shape:unit(route.getSpacedPoints(count)),points:stats.points.map(p=>p.toArray())};
});
const pairs=[];
for(let i=0;i<routes.length;i++)for(let j=0;j<i;j++){
  const score=similarity(routes[i].shape,routes[j].shape);
  pairs.push({a:routes[i].details.id,b:routes[j].details.id,rms:+score.toFixed(4)});
}
pairs.sort((a,b)=>a.rms-b.rms);
console.log('Closest pair',pairs[0]);
assert.equal(pairs.length,45);
assert(pairs[0].rms>.12);
mkdirSync('test-results',{recursive:true});
writeFileSync('test-results/routes.json',JSON.stringify({routes:routes.map(({details,points})=>({details,points})),pairs}));
