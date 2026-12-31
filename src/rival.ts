import { Vector3 } from 'three';
import type { JetSpec } from './data';
import type { Circuit } from './routes';
import { cruiseLimit, crossedGate } from './physics';

// Practice pilots fly parallel lines through the gates. The faster pilots
// carry more speed through bends, leaving room for a well-timed boost.
export class Rival {
  readonly position=new Vector3();
  readonly direction=new Vector3();
  progress=0;
  private speed=165;
  private distance:number;
  private readonly lane:number;
  private readonly pace:number;
  private readonly length:number;
  private readonly previous=new Vector3();
  private readonly ahead=new Vector3();

  constructor(private route:Circuit, readonly spec:JetSpec, slot:number){
    this.length=route.getLength();
    this.distance=-230-slot*35;
    this.lane=(slot%2?1:-1)*(65+Math.floor(slot/2)*15);
    this.pace=cruiseLimit(spec)*(.92+slot*.01);
    this.place();
  }

  private fraction(distance:number){
    return ((distance/this.length)%1+1)%1;
  }

  private place(){
    const t=this.fraction(this.distance);
    this.route.getTangentAt(t,this.direction);
    this.route.getPointAt(t,this.position);
    this.position.x+=this.direction.z*this.lane;
    this.position.z-=this.direction.x*this.lane;
  }

  step(dt:number){
    this.previous.copy(this.position);
    this.route.getTangentAt(this.fraction(this.distance+320),this.ahead);
    const bend=1-this.direction.dot(this.ahead);
    const target=this.pace*(1-Math.min(.12,bend*.48));
    this.speed+=Math.max(-18*dt,Math.min(10*dt,target-this.speed));
    this.distance+=this.speed*dt;
    this.place();
    const gate=(this.progress%20)/20;
    if(crossedGate(this.previous,this.position,this.route.getPointAt(gate),this.route.getTangentAt(gate))){
      this.progress++;
    }
  }
}
