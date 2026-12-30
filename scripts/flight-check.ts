import * as T from 'three';
import { readFileSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { COURSES, jetById } from '../src/data';
import { Aircraft, crossedGate, EMPTY_INPUT } from '../src/physics';
import { readTerrain } from '../src/terrain';
import { spawnPoint } from '../src/routes';

// A feedback pilot uses the same controls as a player. No position or
// orientation corrections are applied after launch.
const flights:Record<string,number>={};
for(const course of COURSES){
  const {route,sample,gates,gateDirections}=readTerrain(course,readFileSync('public/world/'+course.id+'.bin').buffer as ArrayBuffer);
  const aircraft=new Aircraft(jetById('hornet'));
  const spawn=spawnPoint(route,0);
  aircraft.reset(spawn.position,spawn.direction);
  const length=route.getLength();
  let distance=-190,progress=0,elapsed=0,margin=Infinity;
  const dt=1/60;
  const clamp=(x:number)=>T.MathUtils.clamp(x,-1,1);
  const point=(d:number)=>route.getPointAt(((d/length)%1+1)%1);
  for(let i=0;i<length/dt/110&&progress<20;i++){
    const before=aircraft.position.clone();
    const speed=aircraft.speed;
    const direction=route.getTangentAt(((distance/length)%1+1)%1);
    distance+=before.clone().sub(point(distance)).dot(direction);
    const target=point(distance+speed*.98);
    const aim=target.sub(before).normalize();
    const local=aim.applyQuaternion(aircraft.quaternion.clone().invert());
    const turn=Math.atan2(local.x,-local.z);
    const pitch=Math.atan2(local.y,-local.z);
    const bank=new T.Vector3(1,0,0).applyQuaternion(aircraft.quaternion).y;
    const yaw=clamp(turn*4.3+aircraft.angular.y*.6);
    const roll=clamp(turn*2.4+bank*1.1+aircraft.angular.z*.43);
    const input={...EMPTY_INPUT,
      pitch:clamp(pitch*4.2-aircraft.angular.x*.7),yaw,roll,
      throttle:clamp((152-speed)*.1),brake:speed>166};
    aircraft.step(dt,input,true,0);
    elapsed+=dt;
    const p=aircraft.position;
    margin=Math.min(margin,p.y-Math.max(3,sample(p.x,p.z)));
    if(margin<5)break;
    if(crossedGate(before,p,gates[progress],gateDirections[progress]))progress++;
    if(distance>length+400)break;
  }
  console.log(course.id,progress,Math.round(elapsed),Math.round(margin),Math.round(distance));
  assert.equal(progress,20);
  assert(margin>5);
  flights[course.id]=Math.round(elapsed);
}
writeFileSync('src/lap-times.json',JSON.stringify(flights,null,2));


