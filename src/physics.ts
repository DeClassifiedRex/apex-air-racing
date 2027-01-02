import * as THREE from 'three';
import type { JetSpec } from './data';
export interface FlightInput { pitch:number; roll:number; yaw:number; throttle:number; boost:boolean; brake:boolean; }
export const EMPTY_INPUT:FlightInput={pitch:0,roll:0,yaw:0,throttle:0,boost:false,brake:false};
const UP=new THREE.Vector3(0,1,0),FORWARD=new THREE.Vector3(0,0,-1),RIGHT=new THREE.Vector3(1,0,0);
export function cruiseLimit(spec:JetSpec){return 210+(spec.speed-5)*6;}
export class Aircraft {
  position=new THREE.Vector3();velocity=new THREE.Vector3();quaternion=new THREE.Quaternion();angular=new THREE.Vector3();
  stamina=100;throttle=0.72;boosting=false;gForce=1;stalled=false;speed=0;crashes=0;
  private exhausted=false;
  constructor(public spec:JetSpec){}
  reset(position:THREE.Vector3,direction:THREE.Vector3) {
    this.position.copy(position);this.quaternion.setFromUnitVectors(FORWARD,direction.clone().normalize());
    this.velocity.copy(direction).normalize().multiplyScalar(165);this.angular.set(0,0,0);this.stamina=100;this.exhausted=false;this.stalled=false;this.speed=165;
  }
  step(dt:number,input:FlightInput,assist:boolean,wind:number) {
    dt=Math.min(dt,1/30);
    const forward=FORWARD.clone().applyQuaternion(this.quaternion),up=UP.clone().applyQuaternion(this.quaternion),right=RIGHT.clone().applyQuaternion(this.quaternion);
    const airVelocity=this.velocity.clone().sub(new THREE.Vector3(wind,0,wind*0.3));
    const speed=Math.max(1,airVelocity.length()),vhat=airVelocity.clone().divideScalar(speed);
    this.throttle=THREE.MathUtils.clamp(this.throttle+input.throttle*dt*0.35,0.25,1);
    if(this.stamina>=22)this.exhausted=false;
    this.boosting=input.boost&&this.stamina>0&&!this.exhausted;
    const duration=3.7+this.spec.stamina*0.48;
    this.stamina=THREE.MathUtils.clamp(this.stamina+(this.boosting?-100/duration:12)*dt,0,100);
    if(this.stamina===0)this.exhausted=true;
    // Point-mass aerodynamics with body-axis attitude: rho falls with altitude;
    // dynamic pressure drives lift/drag, and induced drag penalizes hard turns.
    const rho=1.225*Math.exp(-Math.max(0,this.position.y)/8500),q=0.5*rho*speed*speed;
    const alpha=Math.asin(THREE.MathUtils.clamp(-vhat.dot(up),-1,1));
    const stallAngle=0.28;this.stalled=speed<72||Math.abs(alpha)>stallAngle;
    const cl=THREE.MathUtils.clamp(0.3+alpha*4.2,-1.1,1.5)*(Math.abs(alpha)>stallAngle?0.35:1);
    const mass=9500,area=29;
    const lift=up.clone().addScaledVector(vhat,-up.dot(vhat)).normalize().multiplyScalar(q*area*cl/mass);
    const top=cruiseLimit(this.spec);
    const dragCoefficient=0.019+0.065*cl*cl+(input.brake?0.12:0);
    const drag=vhat.clone().multiplyScalar(-q*area*dragCoefficient/mass);
    const accel=(8.7+this.spec.acceleration*0.6)*this.throttle*(this.boosting?1.65:1);
    const force=forward.clone().multiplyScalar(accel).add(lift).add(drag).add(new THREE.Vector3(0,-9.81,0));
    // Race tuning smoothly limits top speed; boost trades stamina for +30% speed.
    const cap=top*(this.boosting?1.3:1);
    if(speed>cap)force.addScaledVector(vhat,-(speed-cap)*0.9);
    if(assist) {
      // Stability augmentation reduces slip and trims lift to maintain a readable racing line.
      const lateral=airVelocity.clone().addScaledVector(forward,-airVelocity.dot(forward));
      force.addScaledVector(lateral,-0.75);
      force.addScaledVector(up,THREE.MathUtils.clamp(9.81*up.y-lift.length(),-18,18));
    }
    this.velocity.addScaledVector(force,dt);this.position.addScaledVector(this.velocity,dt);this.speed=this.velocity.length();
    const authority=THREE.MathUtils.clamp(speed/145,0.15,1.2)*(this.stalled?0.45:1);
    const agility=0.65+this.spec.agility*0.048;
    const bank=Math.atan2(-right.y,up.y);
    const yawAssist=assist?-Math.sin(bank)*0.52:0;
    const target=new THREE.Vector3(input.pitch*0.48*agility,-input.yaw*0.38+yawAssist,-input.roll*1.25*agility).multiplyScalar(authority);
    if(assist&&Math.abs(input.roll)<0.05)target.z+=bank*0.85;
    this.angular.lerp(target,1-Math.exp(-dt*4));
    const dq=new THREE.Quaternion().setFromEuler(new THREE.Euler(this.angular.x*dt,this.angular.y*dt,this.angular.z*dt,'XYZ'));
    this.quaternion.multiply(dq).normalize();
    this.gForce=THREE.MathUtils.clamp(lift.length()/9.81+Math.abs(this.angular.x)*speed/100,0,9);
  }
}
export function crossedGate(previous:THREE.Vector3,current:THREE.Vector3,center:THREE.Vector3,normal:THREE.Vector3,radius=150) {
  const a=previous.clone().sub(center).dot(normal),b=current.clone().sub(center).dot(normal);
  if(a>0||b<0||Math.abs(b-a)<1e-8)return false;
  const hit=previous.clone().lerp(current,-a/(b-a));return hit.distanceTo(center)<radius;
}
