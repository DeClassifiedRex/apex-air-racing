import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { JETS, COURSES } from '../src/data';
import { Aircraft, EMPTY_INPUT, crossedGate } from '../src/physics';
import { readFileSync } from 'node:fs';
import { readTerrain } from '../src/terrain';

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
test('ten deterministic courses are closed, distinct, and have terrain clearance',()=>{
  assert.equal(COURSES.length,10);const signatures=new Set<string>();
  const first=generateTerrain(COURSES[0]);
  for(const c of COURSES){
    const data=c===COURSES[0]?first:generateTerrain(c);
    const {route}=data;
    assert.ok(route.getPointAt(0).distanceTo(route.getPointAt(1))<0.01);
    assert.ok(route.getLength()>6500&&route.getLength()<22000);
    for(const gate of data.gates)assert.ok(gate.y-Math.max(0,data.sample(gate.x,gate.z))>65,`${c.id}: gate must clear terrain`);
    assert.ok(data.heights.every(Number.isFinite));signatures.add(data.heights.slice(23000,23100).join(','));
  }
  assert.equal(signatures.size,10);
  assert.deepEqual(first.heights,generateTerrain(COURSES[0]).heights);
});
