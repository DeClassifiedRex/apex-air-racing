import * as T from 'three';
import type { Course } from './data';
import { loadSurface, type loadSurfaces } from './terrain-material';
import { corridor, populate, type Placement, type Kind } from './placements';
import { foliageMaterial, plant } from './foliage';
import type { TerrainData } from './terrain';

function readMeshes(buffer:ArrayBuffer,fern=false){
  const meshes:T.BufferGeometry[]=[];
  const view=new DataView(buffer);
  let offset=0;
  while(offset<buffer.byteLength){
    const vertices=view.getUint32(offset,true),indices=view.getUint32(offset+4,true);
    offset+=8;
    const stride=fern?8:6;
    const geo=new T.BufferGeometry();
    const stream=new T.InterleavedBuffer(new Float32Array(buffer.slice(offset,offset+vertices*stride*4)),stride);
    offset+=vertices*stride*4;
    geo.setAttribute('position',new T.InterleavedBufferAttribute(stream,3,0));
    geo.setAttribute('normal',new T.InterleavedBufferAttribute(stream,3,3));
    if(fern)geo.setAttribute('uv',new T.InterleavedBufferAttribute(stream,2,6));
    geo.setIndex(new T.BufferAttribute(new Uint16Array(buffer.slice(offset,offset+indices*2)),1));
    offset+=indices*2;
    meshes.push(geo);
  }
  return meshes;
}

export async function loadScenery(course:Course){
  const get=async(name:string)=>{
    const response=await fetch('/world/materials/'+name+'.bin');
    if(!response.ok)throw Error('Missing mesh library '+name);
    return response.arrayBuffer();
  };
  const plants=!['arctic'].includes(course.biome);
  const [stones,atlas,bark,barkDetail,fern,fernMap]=await Promise.all([
    get('stone'),loadSurface('canopy'),loadSurface('bark'),loadSurface('bark-detail',true),
    plants?get('fern'):null,plants?loadSurface('fern'):null
  ]);
  return {stones:readMeshes(stones),atlas,bark,barkDetail,fern:fern?readMeshes(fern,true)[0]:null,fernMap,
    dispose:()=>[atlas,bark,barkDetail,fernMap].forEach(t=>t?.dispose())};
}

function rockMaterial(course:Course,library:Awaited<ReturnType<typeof loadSurfaces>>,land:T.MeshStandardMaterial){
  const mat=new T.MeshStandardMaterial({roughness:.89,metalness:0,side:T.DoubleSide});
  const dry=course.biome==='desert';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      stoneColor:{value:library.layers[0].color},stoneDetail:{value:library.layers[0].detail},
      mossColor:{value:library.layers[4].color},horizon:{value:land.userData.shade},
      wetness:land.userData.wetness,
      cloudTime:land.userData.cloudTime,coverage:land.userData.coverage,
      cloudDetail:{value:library.layers[5].detail},
      stoneTint:land.userData.stoneTint,strata:{value:dry?.14:.035},
      moss:{value:course.biome==='forest'||course.biome==='coastal'?1:0}
    });
    shader.vertexShader=`
      varying vec3 rockPos,rockNormal;
      varying float burial;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      rockPos=(instanceMatrix*vec4(position,1.)).xyz;
      rockNormal=normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
        dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));
      burial=position.y;
    `);
    shader.fragmentShader=`
      varying vec3 rockPos,rockNormal;
      varying float burial;
      uniform sampler2D stoneColor,stoneDetail,mossColor,horizon,cloudDetail;
      uniform vec3 stoneTint;
      uniform float strata,moss,wetness,cloudTime,coverage;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 axis=normalize(rockNormal);
      vec3 weight=pow(abs(axis),vec3(4.));
      weight/=max(.001,dot(weight,vec3(1.)));
      vec3 p=rockPos/26.;
      vec4 a=texture2D(stoneColor,p.zy),b=texture2D(stoneColor,p.xz),c=texture2D(stoneColor,p.xy);
      vec4 stone=a*weight.x+b*weight.y+c*weight.z;
      vec4 x=texture2D(stoneDetail,p.zy),y=texture2D(stoneDetail,p.xz),z=texture2D(stoneDetail,p.xy);
      float band=rockPos.y+rockPos.x*.014+rockPos.z*.023+stone.a*6.;
      float bands=1.+strata*(sin(band*.14)+.34*sin(band*.29)+.22*sin(band*.6));
      float wet=max(wetness,1.-smoothstep(2.,27.,rockPos.y));
      vec4 fractured=texture2D(stoneDetail,rockPos.zy/7.6)*weight.x+
                     texture2D(stoneDetail,rockPos.xz/7.6)*weight.y+
                     texture2D(stoneDetail,rockPos.xy/7.6)*weight.z;
      vec3 color=stone.rgb*stoneTint*bands*(.8+.36*fractured.a);
      color=mix(color,texture2D(mossColor,p.xz*2.7).rgb,moss*smoothstep(.55,.95,axis.y)*.6);
      diffuseColor.rgb*=color*(1.-.28*wet)*(.91+.09*smoothstep(-.28,.32,burial));
    `).replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=clamp(dot(vec3(x.b,y.b,z.b),weight)*.37+.62-wet*.49,.24,.99);
    `).replace('#include <normal_fragment_maps>',`
      vec3 slope=vec3(0.,x.g-.5,x.r-.5)*weight.x+vec3(y.r-.5,0.,y.g-.5)*weight.y+vec3(z.rg-.5,0.)*weight.z;
      normal=normalize(normal+mat3(viewMatrix)*(slope-axis*dot(slope,axis))*1.65);
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      float light=texture2D(horizon,(rockPos.xz/15000.+.5)*960./961.+.5/961.).a;
      float cloud=texture2D(cloudDetail,rockPos.xz/2600.+cloudTime*.004).a;
      light*=1.-coverage*.5*smoothstep(.43,.87,cloud);
      reflectedLight.directDiffuse*=light;
      reflectedLight.directSpecular*=light;
      reflectedLight.indirectDiffuse*=stone.a;
    `);
  };
  return mat;
}

// Rasterize the soft footprint of each caster into a camera-relative
// light mask. The terrain samples it directly, so shadows follow even a
// steep surface without floating cards or depth intersections.
function contactPass(land:T.MeshStandardMaterial) {
  const scene=new T.Scene();
  scene.background=new T.Color(0);
  const camera=new T.OrthographicCamera(-1024,1024,1024,-1024,.1,2);
  camera.up.set(0,0,-1);
  const target=new T.WebGLRenderTarget(1024,1024,{depthBuffer:false,stencilBuffer:false});
  const geometry=new T.PlaneGeometry(1,1);
  geometry.rotateX(-Math.PI/2);
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 uvShadow;
      void main(){
        uvShadow=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 uvShadow;
      void main(){
        float r=dot(uvShadow,uvShadow);
        float opacity=.56*(1.-smoothstep(.05,1.,r));
        gl_FragColor=vec4(1.,1.,1.,opacity);
      }`
  });
  const contacts=new T.InstancedMesh(geometry,material,8192);
  contacts.frustumCulled=false;
  contacts.name='contact';
  scene.add(contacts);
  const center=new T.Vector2();
  land.userData.contactMap={value:target.texture};
  land.userData.contactCenter={value:center};
  let dirty=false;
  return {
    contacts,
    update(eye:T.Vector3){
      center.set(Math.round(eye.x/2)*2,Math.round(eye.z/2)*2);
      camera.position.set(center.x,1,center.y);
      camera.lookAt(center.x,0,center.y);
      dirty=true;
    },
    draw(renderer:T.WebGLRenderer){
      if(!dirty)return;
      const previous=renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(previous);
      dirty=false;
    },
    dispose(){
      target.dispose();
      contacts.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}

function crossfade(material:T.MeshStandardMaterial){
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.vertexShader='attribute vec2 lodBand; varying float visibility;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float distanceToObject=length(cameraPosition-instanceMatrix[3].xyz);
        float level=smoothstep(.82,1.18,distanceToObject/abs(lodBand.x));
        visibility=(lodBand.x<0.?1.-level:level)*(1.-smoothstep(.84,1.,distanceToObject/lodBand.y));
      `);
    shader.fragmentShader='varying float visibility;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
      #include <alphatest_fragment>
      float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      if(visibility<threshold)discard;
    `);
  };
  material.customProgramCacheKey=()=>compile.toString();
}

const up=new T.Vector3(0,1,0);
const transform=new T.Object3D();
const rotation=new T.Quaternion();
const normal=new T.Vector3();
function pose(p:Placement){
  const stone=p.kind==='rock';
  const h=stone?p.y-p.height*.28:p.y-.24;
  transform.position.set(p.x,h,p.z);
  transform.scale.set(p.width,p.height,p.depth);
  transform.rotation.set(0,p.angle,0);
  if(p.kind==='rock'||p.kind==='fallen'){
    normal.set(-p.slopeX,1,-p.slopeZ).normalize();
    transform.quaternion.premultiply(rotation.setFromUnitVectors(up,normal));
  }
  transform.updateMatrix();
  return transform.matrix.clone();
}

interface Batch {
  near:T.InstancedMesh;
  far:T.InstancedMesh;
  limit:number;
  detail:number;
}
interface Entry {
  batch:Batch;
  pos:T.Vector3;
  matrix:T.Matrix4;
  color:T.Color;
  scale:number;
}

// Pack the current view into persistent instanced buffers. No geometry is
// constructed or uploaded when a tree or a boulder changes representation.
export function scenery(course:Course,data:TerrainData,heights:Float32Array,
  land:T.MeshStandardMaterial,surfaces:Awaited<ReturnType<typeof loadSurfaces>>,
  library:Awaited<ReturnType<typeof loadScenery>>,groundAt:(x:number,z:number)=>number){
  const group=new T.Group();
  const safe=corridor(data);
  const stone=rockMaterial(course,surfaces,land);
  const monument=rockMaterial(course,surfaces,land);
  const cliff=library.stones[14].clone();
  const leaves=foliageMaterial(library.atlas,library.bark,library.barkDetail,land);
  const fern=new T.MeshStandardMaterial({map:library.fernMap,side:T.DoubleSide,roughness:.92});
  for(const mat of [stone,leaves,fern])crossfade(mat);
  const shadow=contactPass(land);
  const contacts=shadow.contacts;
  const batches=new Map<string,Batch>();
  const stats:Partial<Record<Kind,number>>={};
  const tiles=30, span=15000/tiles;
  const chunks=new Map<number,Entry[]>();
  const pending:{key:number,priority:number}[]=[];
  const forward=new T.Vector3(),ahead=new T.Vector3(),direction=new T.Vector3();
  const frustum=new T.Frustum();
  const view=new T.Matrix4();
  const sphere=new T.Sphere();
  const contactSun=new T.Vector3();
  const sun=land.userData.lightDirection as T.Vector3;
  function createBatch(p:Placement){
    const {kind,variant}=p;
    const isStone=kind==='rock';
    const index=variant*2;
    const mat=isStone?stone:kind==='fern'?fern:leaves;
    const fine=isStone?library.stones[index]:kind==='fern'?library.fern!:plant(kind,true,variant);
    const coarse=isStone?library.stones[index+1]:kind==='fern'?fine:plant(kind,false,variant);
    const capacity=kind==='rock'?4096:kind==='grass'||kind==='fern'?2048:kind==='shrub'?4096:24576;
    const near=new T.InstancedMesh(fine,mat,Math.min(capacity,2048)),far=new T.InstancedMesh(coarse===fine?fine.clone():coarse,mat,capacity);
    for(const mesh of [near,far]){
      mesh.name=isStone?'rock':kind==='grass'||kind==='fern'||kind==='shrub'?kind:'trees';
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.count=0;
      group.add(mesh);
    }
    const limit=kind==='rock'?1650:kind==='grass'?260:kind==='fern'?140:kind==='shrub'?840:kind==='fallen'?480:3700;
    const detail=kind==='rock'?185:kind==='grass'?66:kind==='fern'?220:kind==='shrub'?160:kind==='palm'?450:160;
    for(const mesh of [near,far]){
      const band=new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*2),2);
      for(let i=0;i<band.count;i++)band.setXY(i,mesh===near?-detail:detail,limit);
      mesh.geometry.setAttribute('lodBand',band);
    }
    return {near,far,limit,detail};
  }
  function fill(key:number){
    const list=populate(course,data,heights,safe,key%tiles,Math.floor(key/tiles),tiles);
    const entries:Entry[]=[];
    for(const p of list){
      const id=p.kind+':'+p.variant;
      let batch=batches.get(id);
      if(!batch){
        batch=createBatch(p);
        batches.set(id,batch);
      }
      const color=new T.Color().setScalar(p.tint);
      if(p.kind==='shrub'&&course.biome==='desert')color.multiply(new T.Color(0xc6a876));
      entries.push({batch,pos:new T.Vector3(p.x,p.y,p.z),matrix:pose(p),color,scale:p.width});
    }
    chunks.set(key,entries);
  }
  const last=new T.Vector3(Infinity,0,0);
  const lastRequest=new T.Vector3(Infinity,0,0);
  let waiting=0;
  const shadowMatrix=new T.Matrix4();
  const submit=(mesh:T.InstancedMesh,e:Entry)=>{
    if(mesh.count>=mesh.instanceMatrix.count)return;
    mesh.setMatrixAt(mesh.count,e.matrix);
    mesh.setColorAt(mesh.count++,e.color);
  };
  group.userData.stats=stats;
  group.userData.update=(camera:T.PerspectiveCamera,velocity?:T.Vector3,gate=0)=>{
    const eye=camera.position;
    camera.getWorldDirection(forward);
    const moved=last.distanceToSquared(eye);
    const turned=direction.dot(forward)<.995;
    if(lastRequest.distanceToSquared(eye)>35**2||turned){
      lastRequest.copy(eye);
      ahead.copy(eye);
      if(velocity)ahead.addScaledVector(velocity,2.2);
      const target=data.gates[(gate+1)%20];
      const path=velocity&&target?target:eye;
      pending.length=0;
      for(let i=0;i<tiles*tiles;i++){
        const x=(i%tiles+.5)*span-7500,z=(Math.floor(i/tiles)+.5)*span-7500;
        const distance=Math.hypot(eye.x-x,eye.z-z);
        if(distance>5400){chunks.delete(i);continue;}
        if(chunks.has(i))continue;
        const predicted=Math.hypot(ahead.x-x,ahead.z-z);
        const course=Math.hypot(path.x-x,path.z-z);
        const priority=Math.min(distance,predicted+120,course+430);
        pending.push({key:i,priority});
      }
      pending.sort((a,b)=>b.priority-a.priority);
    }
    // Warm the immediate neighbourhood synchronously, then amortize the
    // outer ring. Only re-pack when a patch arrives or the view has moved.
    let loaded=false;
    const start=performance.now();
    while(pending.length&&(pending[pending.length-1].priority<1150||performance.now()-start<1.1)){
      fill(pending.pop()!.key);
      loaded=true;
    }
    // Batch small arrivals. At maximum speed the near ring is already in
    // memory, so waiting a few frames only affects the distant patches.
    if(loaded||waiting)waiting++;
    if(waiting<4&&moved<35**2&&!turned&&contactSun.distanceToSquared(sun)<.0001)return;
    waiting=0;
    contactSun.copy(sun);
    last.copy(eye);
    direction.copy(forward);
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {near,far} of batches.values())near.count=far.count=0;
    contacts.count=0;
    for(const key of Object.keys(stats))stats[key as Kind]=0;
    for(const [key,entries] of chunks){
      sphere.center.set((key%tiles+.5)*span-7500,eye.y,(Math.floor(key/tiles)+.5)*span-7500);
      const dx=sphere.center.x-eye.x,dz=sphere.center.z-eye.z;
      if(dx*dx+dz*dz>1650**2&&dx*forward.x+dz*forward.z< -800)continue;
      for(const e of entries){
        const distance=e.pos.distanceToSquared(eye);
        const {near,far,limit,detail}=e.batch;
        if(distance>limit*limit)continue;
        if(distance>850**2){
          sphere.center.copy(e.pos);
          sphere.radius=e.scale+80;
          if(!frustum.intersectsSphere(sphere))continue;
        }
        const base=groundAt(e.pos.x,e.pos.z);
        const anchor=e.matrix.elements[13]-e.pos.y;
        e.matrix.elements[13]=base+anchor;
        e.pos.y=base;
        if(distance<(detail*1.18+35)**2)submit(near,e);
        if(distance>Math.max(0,detail*.82-35)**2)submit(far,e);
        if(distance<850**2&&contacts.count<contacts.instanceMatrix.count){
          const width=e.scale*1.45;
          const length=Math.min(1.6,1/Math.max(.15,contactSun.y));
          const offset=e.scale*.38*length;
          shadowMatrix.makeRotationY(Math.atan2(contactSun.x,contactSun.z));
          shadowMatrix.scale(normal.set(width,1,width*(1+.65*length)));
          shadowMatrix.setPosition(e.pos.x-contactSun.x*offset,0,e.pos.z-contactSun.z*offset);
          contacts.setMatrixAt(contacts.count++,shadowMatrix);
        }
      }
    }
    for(const [key,b] of batches){
      const kind=key.split(':')[0] as Kind;
      stats[kind]=(stats[kind]??0)+b.near.count+b.far.count;
    }
    for(const {near,far} of batches.values())for(const mesh of [near,far]){
      if(!mesh.count)continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor){
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0,mesh.count*3);
        mesh.instanceColor.needsUpdate=true;
      }
    }
    contacts.instanceMatrix.clearUpdateRanges();
    contacts.instanceMatrix.addUpdateRange(0,contacts.count*16);
    contacts.instanceMatrix.needsUpdate=true;
    shadow.update(eye);
  };
  group.userData.dispose=()=>{
    library.dispose();
    for(const g of library.stones)g.dispose();
    library.fern?.dispose();
    shadow.dispose();
    for(const mat of [stone,leaves,fern,monument])mat.dispose();
    cliff.dispose();
  };
  return {group,stone:monument,cliff,shadow};
}
