import * as T from 'three';
import { hash, type TerrainData } from './terrain';
import type { Course } from './data';

// All structures are positioned in surveyed world coordinates. Elevated
// structures are excluded from the racing envelope, including wing tips.
export function landmarks(course:Course,terrain:TerrainData,night:{value:number},rocks:{stone:T.Material,cliff:T.BufferGeometry}) {
  const group=new T.Group();
  const path=terrain.route.getSpacedPoints(560);
  const safe=(x:number,z:number,top:number,radius:number)=>path.every(p=>
    p.y>top+180 || Math.hypot(x-p.x,z-p.z)>radius+200);
  const box=new T.BoxGeometry();
  const stone=rocks.cliff;
  const floe=stone;
  const concrete=new T.MeshStandardMaterial({color:0x96928b,roughness:.91});
  const lights=new T.MeshBasicMaterial({color:0xffdb93});
  const slate=rocks.stone;
  const ice=new T.MeshStandardMaterial({color:0xb6d7e5,roughness:.64,side:T.DoubleSide});
  const pieces=new Map<T.Material,{matrix:T.Matrix4,color:T.Color}[]>();
  const dummy=new T.Object3D();
  const build=(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,tint=0xffffff,angle=0)=>{
    const items=pieces.get(mat)??[];
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);
    dummy.rotation.set(0,angle,0);
    dummy.updateMatrix();
    items.push({matrix:dummy.matrix.clone(),color:new T.Color(tint)});
    pieces.set(mat,items);
  };
  if(course.id==='monsoon'){
    for(let i=-8;i<=6;i++){
      const x=i*132;
      build(concrete,x,63,640,132,9,55);
      build(concrete,x,14,640,15,105,29);
      build(lights,x,70,662,4,4,4);
    }
    // An eroded rock arch under the high plateau crossing.
    for(let i=0;i<=36;i++){
      const a=i*Math.PI/36,x=650+Math.cos(a)*235,y=55+Math.sin(a)*220;
      if(safe(x,-1180,y+65,65))build(slate,x,y,-1180,97,118,120,0xbcb5a9,a);
    }
  }
  if(course.id==='arctic'){
    for(let i=0;i<440;i++){
      const x=(hash(i,1,course.seed)-.5)*8300,z=(hash(i,3,course.seed)-.5)*7900;
      const ground=terrain.sample(x,z);
      if(ground<-10&&safe(x,z,60,70))build(ice,x,1,z,45+hash(i,4,88)*74,6+hash(i,6,88)*19,38+hash(i,9,88)*70,0xffffff,hash(i,1,7)*6);
    }
  }
  for(const [material,items] of pieces){
    const geometry=material===slate?stone:material===ice?floe:box;
    const mesh=new T.InstancedMesh(geometry,material,items.length);
    items.forEach((item,i)=>{
      mesh.setMatrixAt(i,item.matrix);
      mesh.setColorAt(i,item.color);
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  group.userData.update=()=>{lights.color.setRGB(1,.78,.46).multiplyScalar(.4+night.value*3)};
  group.userData.dispose=()=>{
    box.dispose();
    for(const mat of [concrete,lights,ice])mat.dispose();
  };
  return group;
}
