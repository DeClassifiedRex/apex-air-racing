import { MathUtils, Vector3 } from 'three';
import type { Circuit } from './routes';
import type { Aircraft, FlightInput } from './physics';

// Follow the bend using the same controls as the flight validation pilot.
// The plane travels under its own power. A steering input hands it straight
// back to the pilot, even on a manual-flight circuit.
export class Approach {
  private readonly length:number;
  constructor(private route:Circuit, private distance:number){
    this.length=route.getLength();
  }

  private fraction(distance:number){
    return ((distance/this.length)%1+1)%1;
  }

  controls(aircraft:Aircraft, input:FlightInput):FlightInput {
    const {position,quaternion,angular,speed}=aircraft;
    const t=this.fraction(this.distance);
    const delta=position.clone().sub(this.route.getPointAt(t));
    this.distance+=delta.dot(this.route.getTangentAt(t));
    const ahead=this.route.getPointAt(this.fraction(this.distance+speed*.98));
    const local=ahead.sub(position).applyQuaternion(quaternion.clone().invert());
    const turn=Math.atan2(local.x,-local.z);
    const pitch=Math.atan2(local.y,-local.z);
    const bank=new Vector3(1,0,0).applyQuaternion(quaternion).y;
    const clamp=(value:number)=>MathUtils.clamp(value,-1,1);
    return {
      ...input,
      pitch:clamp(pitch*4.2-angular.x*.7),
      yaw:clamp(turn*4.3+angular.y*.6),
      roll:clamp(turn*2.4+bank*1.1+angular.z*.43),
      throttle:input.throttle||clamp((165-speed)*.1),
      brake:input.brake||(!input.boost&&speed>180)
    };
  }
}
