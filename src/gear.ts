import * as T from 'three';
import type { JetSpec } from './data';
import { layouts } from './airframes';

// The hangar displays the aircraft with its gear down. Race starts are
// airborne, so each assembly folds into the fuselage before the countdown.
export function landingGear(spec:JetSpec,skin:T.Material){
  const layout=layouts[spec.id];
  const group=new T.Group();
  const rubber=new T.MeshStandardMaterial({color:0x212225,roughness:.86});
  const steel=new T.MeshStandardMaterial({color:0xa9a9a3,metalness:.74,roughness:.31});
  const recess=new T.MeshStandardMaterial({color:0x272c2f,roughness:.96});
  const assemblies:{leg:T.Group,doors:T.Mesh[],wheels:T.Mesh[],side:number}[]=[];
  const add=(parent:T.Group,geo:T.BufferGeometry,material:T.Material,x:number,y:number,z:number)=>{
    const mesh=new T.Mesh(geo,material);
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  };
  const strut=(parent:T.Group,a:T.Vector3,b:T.Vector3,r:number)=>{
    const p=a.clone().lerp(b,.5);
    const mesh=add(parent,new T.CylinderGeometry(r,r,a.distanceTo(b),12),steel,p.x,p.y,p.z);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());
  };
  for(const side of [-1,0,1]){
    const nose=side===0;
    const station=new T.Group();
    group.add(station);
    const height=nose?1.39:1.13;
    const x=side*layout.body*.73;
    const z=nose?layout.cockpit-.6:1.74;
    station.position.set(x,nose?-.41:-.57,z);
    const well=add(station,new T.BoxGeometry(.59,.15,1.02),recess,0,-.06,.18);
    well.receiveShadow=true;
    const leg=new T.Group();
    station.add(leg);
    const radius=nose?.22:.32;
    const axle=new T.Vector3(side*.29,-height,.12);
    strut(leg,new T.Vector3(),axle,.065);
    strut(leg,new T.Vector3(0,0,.4),axle.clone().multiplyScalar(.64),.038);
    strut(leg,axle.clone().multiplyScalar(.3),axle.clone().multiplyScalar(.78),.091);
    const wheels:T.Mesh[]=[];
    const pair=nose&&(spec.id==='hornet'||spec.id==='fulcrum'||spec.id==='rafale');
    for(const dx of pair?[-.105,.105]:[0]){
      const tire=add(leg,new T.CylinderGeometry(radius,radius,.135,28),rubber,axle.x+dx,axle.y,axle.z);
      tire.rotation.z=Math.PI/2;
      wheels.push(tire);
      for(const s of [-1,1]){
        const rim=add(leg,new T.CylinderGeometry(radius*.56,radius*.56,.016,24),steel,axle.x+dx+s*.07,axle.y,axle.z);
        rim.rotation.z=Math.PI/2;
      }
    }
    const doors=[-1,1].map(s=>{
      const door=add(station,new T.BoxGeometry(.3,.037,1.08),skin,s*.3,-.09,.2);
      door.geometry.translate(-s*.15,0,0);
      return door;
    });
    assemblies.push({leg,doors,wheels,side});
  }
  let extension=0,spin=0;
  const update=(deployed:boolean,speed:number,dt:number)=>{
    extension=T.MathUtils.damp(extension,deployed?1:0,6,dt);
    group.visible=extension>.01;
    if(!group.visible)return;
    spin+=speed*dt*3.7;
    for(const {leg,doors,wheels,side} of assemblies){
      leg.rotation.x=(1-extension)*1.54;
      leg.position.y=-.04*extension;
      doors.forEach((door,i)=>{door.rotation.z=(i?1:-1)*extension*1.4});
      wheels.forEach(wheel=>{wheel.rotation.y=spin});
      leg.rotation.z=side*(1-extension)*.24;
    }
  };
  return {group,update};
}
