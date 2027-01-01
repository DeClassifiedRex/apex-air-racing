import * as T from 'three';
import type { Aircraft } from './physics';
import { layouts } from './airframes';

// World-space ribbon history stays behind the aircraft during a bank.
export function makeVapor(scene:T.Scene) {
  const count=96;
  const geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array(count*4*3),3);
  const opacity=new T.BufferAttribute(new Float32Array(count*4),1);
  const indices:number[]=[];
  for(let i=4;i<count*4;i+=4){
    for(const a of [i,i+2])indices.push(a-4,a-3,a,a,a-3,a+1);
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position',position);
  geometry.setAttribute('opacity',opacity);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`attribute float opacity; varying float alpha;
      void main(){alpha=opacity;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float alpha;void main(){gl_FragColor=vec4(.77,.83,.9,alpha);}`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.visible=false;
  scene.add(mesh);
  const history=Array.from({length:count},()=>({
    left:new T.Vector3(),right:new T.Vector3(),strength:0,age:0
  }));
  let elapsed=0;
  const center=new T.Vector3(),side=new T.Vector3();
  function reset(){
    mesh.visible=false;
    history.forEach(sample=>sample.strength=0);
  }
  function update(aircraft:Aircraft,camera:T.Camera,dt:number,humid:boolean){
    elapsed+=dt;
    const altitude=aircraft.position.y;
    const vapor=T.MathUtils.smoothstep(aircraft.gForce,3,6)*(humid?.44:.27);
    const condensation=T.MathUtils.smoothstep(altitude,6000,8000)*.34;
    const strength=Math.max(vapor,condensation);
    if(elapsed>.032){
      const end=history.pop()!;
      history.unshift(end);
      const layout=layouts[aircraft.spec.id];
      const extent=condensation>vapor?Math.max(.42,layout.engine):layout.span*.5;
      const z=condensation>vapor?layout.tail:layout.wing.at(-1)![2];
      end.left.set(-extent,0,z).multiplyScalar(1.12).applyQuaternion(aircraft.quaternion).add(aircraft.position);
      end.right.set(extent,0,z).multiplyScalar(1.12).applyQuaternion(aircraft.quaternion).add(aircraft.position);
      end.strength=strength;
      end.age=0;
      elapsed=0;
    }
    mesh.visible=false;
    const duration=condensation>0?3:.67;
    for(let i=0;i<count;i++){
      const sample=history[i];
      sample.age+=dt;
      if(sample.strength>0&&sample.age<duration)mesh.visible=true;
    }
    if(!mesh.visible)return;
    for(let i=0;i<count;i++){
      const sample=history[i];
      const alpha=sample.strength*Math.max(0,1-sample.age/duration);
      for(let j=0;j<2;j++){
        const point=j===0?sample.left:sample.right;
        center.copy(point).sub(camera.position).normalize();
        side.crossVectors(center,aircraft.velocity).normalize().multiplyScalar(.09+sample.age*.5);
        const n=i*4+j*2;
        position.setXYZ(n,point.x-side.x,point.y-side.y,point.z-side.z);
        position.setXYZ(n+1,point.x+side.x,point.y+side.y,point.z+side.z);
        opacity.setX(n,alpha);
        opacity.setX(n+1,alpha);
      }
    }
    position.needsUpdate=opacity.needsUpdate=true;
  }
  return {reset,update};
}
