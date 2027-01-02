import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { JETS, COURSES, DEFAULT_SETTINGS } from '../src/data';
import { Aircraft, EMPTY_INPUT, crossedGate } from '../src/physics';
import { readFileSync } from 'node:fs';
import { createRoute, readTerrain } from '../src/terrain';
import { recoveryPoint, spawnPoint } from '../src/routes';
import { Approach } from '../src/approach';
import { Rival } from '../src/rival';
import { cityPlan, radius, streetLevel } from '../src/city-plan';

test('all airframes have equal budgets and none strictly dominates another',()=>{
  assert.equal(JETS.length,13);assert.equal(new Set(JETS.map(j=>j.id)).size,13);
  for(const jet of JETS){assert.equal(jet.speed+jet.agility+jet.acceleration+jet.stamina,28);for(const other of JETS){if(other===jet)continue;assert.ok(!(other.speed>=jet.speed&&other.agility>=jet.agility&&other.acceleration>=jet.acceleration&&other.stamina>=jet.stamina&&(other.speed>jet.speed||other.agility>jet.agility||other.acceleration>jet.acceleration||other.stamina>jet.stamina)));}}
});
test('boost empties, locks out at exhaustion, and recharges without negative stamina',()=>{
  const a=new Aircraft(JETS[0]);a.reset(new THREE.Vector3(0,1000,0),new THREE.Vector3(0,0,-1));
  for(let i=0;i<600&&a.stamina>0;i++)a.step(1/60,{...EMPTY_INPUT,boost:true},true,0);
  a.step(1/60,{...EMPTY_INPUT,boost:true},true,0);
  assert.ok(a.stamina>=0&&a.stamina<22);assert.equal(a.boosting,false);
  for(let i=0;i<600;i++)a.step(1/60,EMPTY_INPUT,true,0);
  assert.equal(a.stamina,100);
  a.step(1/60,{...EMPTY_INPUT,boost:true},true,0);assert.equal(a.boosting,true);
});
test('all airframes stay numerically stable in aggressive maneuvers',()=>{
  for(const spec of JETS){const a=new Aircraft(spec);a.reset(new THREE.Vector3(0,1200,0),new THREE.Vector3(0,0,-1));
    for(let i=0;i<2400;i++)a.step(1/60,{pitch:Math.sin(i/100),roll:Math.cos(i/200),yaw:0.15,throttle:0,boost:i%500<200,brake:i%600>500},i%2===0,12);
    assert.ok(a.position.toArray().every(Number.isFinite));assert.ok(a.velocity.toArray().every(Number.isFinite));assert.ok(Math.abs(a.quaternion.length()-1)<1e-7);assert.ok(a.speed<450);assert.ok(a.stamina>=0&&a.stamina<=100);
  }
});
test('boost increases speed and airbraking reduces it',()=>{
  const normal=new Aircraft(JETS[0]),boost=new Aircraft(JETS[0]),brake=new Aircraft(JETS[0]);
  for(const a of [normal,boost,brake])a.reset(new THREE.Vector3(0,1000,0),new THREE.Vector3(0,0,-1));
  for(let i=0;i<300;i++){normal.step(1/60,EMPTY_INPUT,true,0);boost.step(1/60,{...EMPTY_INPUT,boost:true},true,0);brake.step(1/60,{...EMPTY_INPUT,brake:true},true,0);}
  assert.ok(boost.speed>normal.speed+15);assert.ok(brake.speed<normal.speed-10);
});
test('gravity acts without lift at low speed and manual flight can stall',()=>{
  const a=new Aircraft(JETS[0]);a.reset(new THREE.Vector3(0,1000,0),new THREE.Vector3(0,0,-1));a.velocity.set(0,0,-35);a.step(1/60,EMPTY_INPUT,false,0);
  assert.equal(a.stalled,true);assert.ok(a.velocity.y<0);
});
test('gate detection counts only forward crossings through the aperture',()=>{
  const c=new THREE.Vector3(),n=new THREE.Vector3(0,0,1);
  assert.equal(crossedGate(new THREE.Vector3(0,0,-20),new THREE.Vector3(0,0,20),c,n),true);
  assert.equal(crossedGate(new THREE.Vector3(0,0,20),new THREE.Vector3(0,0,-20),c,n),false);
  assert.equal(crossedGate(new THREE.Vector3(151,0,-20),new THREE.Vector3(151,0,20),c,n),false);
  assert.equal(crossedGate(new THREE.Vector3(0,0,-20),new THREE.Vector3(0,0,-1),c,n),false);
  assert.equal(crossedGate(new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,0),c,n),false);
});
const generateTerrain=(course:typeof COURSES[number])=>readTerrain(course,readFileSync('public/world/'+course.id+'.bin').buffer as ArrayBuffer);
test('recovery gives a clear run-up before every gate, including lap rollover',()=>{
  for(const course of COURSES){
    const {route,sample,gates,gateDirections}=generateTerrain(course);
    for(let progress=0;progress<=20;progress++){
      const {position,direction,distance}=recoveryPoint(route,progress);
      const target=gates[progress%20];
      assert.ok(position.distanceTo(target)>1000,course.id+' gate '+progress);
      assert.ok(position.y-sample(position.x,position.z)>100);
      const guide=new Approach(route,distance);
      const jet=new Aircraft(JETS[0]);
      jet.reset(position,direction);
      let reached=false;
      for(let i=0;i<1200&&!reached;i++){
        const prev=jet.position.clone();
        jet.step(1/60,guide.controls(jet,EMPTY_INPUT),true,0);
        const p=jet.position;
        assert.ok(p.y>Math.max(3,sample(p.x,p.z))+5,course.id+' gate '+progress);
        reached=crossedGate(prev,p,target,gateDirections[progress%20]);
      }
      assert.ok(reached,course.id+' gate '+progress);
    }
    assert.ok(spawnPoint(route,0).position.distanceTo(gates[0])<191);
  }
});
test('each difficulty step makes practice rivals faster on every circuit',()=>{
  for(const course of COURSES){
    const route=createRoute(course);
    let previous=Infinity;
    for(let level=1;level<=5;level++){
      const rival=new Rival(route,JETS[0],0,level);
      let ticks=0;
      while(rival.progress<20&&ticks<4200){
        rival.step(.05);
        ticks++;
      }
      assert.equal(rival.progress,20,course.id);
      assert.ok(ticks<previous,course.id+' difficulty '+level);
      previous=ticks;
    }
  }
});
test('rivals race the chosen airframe at a faster pace and cross gates in order',()=>{
  for(const course of COURSES){
    const {route,gates,gateDirections}=generateTerrain(course);
    for(const [index,spec] of JETS.entries()){
      const slot=index%7;
      const rival=new Rival(route,spec,slot);
      assert.equal(rival.spec,spec);
      let elapsed=0;
      while(rival.progress<20&&elapsed<150){
        const prev=rival.position.clone(),gate=rival.progress;
        rival.step(.05);
        if(rival.progress!==gate){
          assert.equal(rival.progress,gate+1);
          assert.ok(crossedGate(prev,rival.position,gates[gate],gateDirections[gate]),course.id+' gate '+gate);
        }
        elapsed+=.05;
      }
      assert.equal(rival.progress,20);
      assert.ok(route.getLength()/elapsed>186,course.id+' slot '+slot);
    }
  }
});
test('Metropolitan towers leave the ordered racing line and gate rims clear',()=>{
  const course=COURSES.find(c=>c.id==='metro')!;
  const terrain=generateTerrain(course);
  const {buildings}=cityPlan(terrain);
  assert.ok(buildings.some(b=>b.height>400));
  assert.ok(new Set(buildings.map(b=>b.angle)).size>20);
  const route=terrain.route;
  const samples=route.getSpacedPoints(Math.ceil(route.getLength()/8));
  for(const b of buildings){
    const top=streetLevel+b.height;
    const reach=radius(b)+160;
    for(const p of samples){
      if(p.y>top+160)continue;
      assert.ok((p.x-b.x)**2+(p.z-b.z)**2>reach**2,'Tower in the flight corridor');
    }
  }
});
test('ten deterministic courses are closed, distinct, and have terrain clearance',()=>{
  assert.equal(COURSES.length,10);const signatures=new Set<string>();
  for(const c of COURSES){const data=generateTerrain(c),route=createRoute(c);assert.ok(route.getPointAt(0).distanceTo(route.getPointAt(1))<0.01);
    assert.ok(route.getLength()>6500&&route.getLength()<22000);
    for(const gate of data.gates)assert.ok(gate.y-Math.max(0,data.sample(gate.x,gate.z))>65,`${c.id}: gate must clear terrain`);
    assert.ok(data.heights.every(Number.isFinite));signatures.add(data.heights.slice(23000,23100).join(','));
  }
  assert.equal(signatures.size,10);const a=generateTerrain(COURSES[0]),b=generateTerrain(COURSES[0]);assert.deepEqual(a.heights,b.heights);
});
