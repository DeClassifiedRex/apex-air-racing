import * as T from 'three';
import { hash, type TerrainData } from './terrain';
import type { Course } from './data';

// All structures are positioned in surveyed world coordinates. Elevated
// structures are excluded from the racing envelope, including wing tips.
export function landmarks(course:Course,terrain:TerrainData,night:{value:number}) {
  const group=new T.Group();
  const path=terrain.route.getSpacedPoints(560);
  const safe=(x:number,z:number,top:number,radius:number)=>path.every(p=>
    p.y>top+180 || Math.hypot(x-p.x,z-p.z)>radius+200);
  const box=new T.BoxGeometry();
  const stone=new T.CylinderGeometry(.42,.62,1,8,4);
  const vertices=stone.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const edge=1+.17*Math.sin(x*8+z*6+y*4)+.09*Math.cos(x*11-z*9);
    vertices.setXYZ(i,x*edge+.07*y,y+.055*Math.cos(7*x+5*z),z*edge);
  }
  stone.computeVertexNormals();
  const floe=new T.DodecahedronGeometry(.6,0);
  const windowMat=new T.MeshStandardMaterial({roughness:.32,metalness:.42});
  windowMat.onBeforeCompile=shader=>{
    shader.uniforms.darkness=night;
    shader.vertexShader='varying vec3 facade;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      facade=(instanceMatrix*vec4(position,1.)).xyz;
    `);
    shader.fragmentShader='varying vec3 facade; uniform float darkness;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 coord=vec2(facade.x+facade.z,facade.y)/vec2(5.,4.2);
      vec2 panel=fract(coord);
      float pane=smoothstep(.08,.16,panel.x)*smoothstep(.18,.27,panel.y);
      pane*=1.-smoothstep(.78,.91,panel.x);
      float light=fract(sin(dot(floor(coord),vec2(91.7,21.2)))*435.1);
      float distant=smoothstep(.45,1.8,length(fwidth(coord)));
      pane=mix(pane,.56,distant);
      light=mix(smoothstep(.62,.82,light),.14,distant);
      diffuseColor.rgb*=mix(vec3(.57),vec3(.29,.48,.63),pane);
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(1.,.78,.49)*darkness*pane*light*1.25;
    `);
  };
  const concrete=new T.MeshStandardMaterial({color:0x96928b,roughness:.91});
  const lights=new T.MeshBasicMaterial({color:0xffdb93});
  const slate=new T.MeshStandardMaterial({color:course.rock,roughness:.86,flatShading:true});
  const ice=new T.MeshStandardMaterial({color:0xb6d7e5,roughness:.64,flatShading:true});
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
  if(course.id==='metro'){
    for(let i=-26;i<=26;i++)for(let j=-21;j<=16;j++){
      const x=i*140,z=j*140,base=terrain.sample(x,z);
      if(base<5||Math.abs(x+700)<310||Math.abs(z+930)<120)continue;
      const core=Math.exp(-((x/1850)**2+((z+750)/1400)**2));
      const h=28+hash(i,j,12)**2*(80+core*440);
      const w=50+hash(i,j,32)*52,d=56+hash(i,j,44)*54;
      const height=safe(x,z,base+h+21,80)?h:Math.min(48,h);
      const tint=[0xb3b8c4,0x758594,0xb6aaa4,0x929fa6][Math.floor(hash(i,j,59)*4)];
      build(windowMat,x,base+height/2,z,w,height+4,d,tint);
      build(concrete,x,base+height+1,z,w+2,3,d+2);
      if(height>140)build(concrete,x,base+height+10,z,w*.45,16,d*.56);
      if(height>200)build(lights,x,base+height+20,z,3,4,3);
    }
    for(let i=-25;i<=25;i++){
      const x=i*130;
      build(concrete,x,54,-930,130,8,92,0x636973);
      build(concrete,x,25,-930,14,55,15);
      for(const side of [-1,1])build(lights,x,61,-930+side*43,4,3,5);
    }
    for(let i=-12;i<14;i++){
      const z=i*130;
      build(concrete,-700,32,z,74,7,130,0x767c84);
      build(concrete,-700,5,z,14,55,12);
      build(lights,-735,37,z,4,3,6);
    }
  }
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
  if(course.id==='arctic'||course.id==='volcano'||course.id==='dunes'){
    for(let i=0;i<440;i++){
      const x=(hash(i,1,course.seed)-.5)*8300,z=(hash(i,3,course.seed)-.5)*7900;
      const ground=terrain.sample(x,z);
      if(course.id==='arctic'){
        if(ground<-10&&safe(x,z,60,70))build(ice,x,1,z,45+hash(i,4,88)*74,6+hash(i,6,88)*19,38+hash(i,9,88)*70,0xffffff,hash(i,1,7)*6);
      }else if(ground>20&&ground<490&&safe(x,z,ground+140,38)){
        const h=30+hash(i,6,13)*112;
        build(slate,x,ground+h*.29,z,28+hash(i,10,20)*36,h,32,0xb6ada4,hash(i,14,22)*6);
      }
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
    box.dispose();stone.dispose();floe.dispose();
    for(const mat of [windowMat,concrete,lights,ice,slate])mat.dispose();
  };
  return group;
}


