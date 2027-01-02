import * as T from 'three';
import { GRID, shadowSize, WORLD_SIZE, hash, noise, landscape, type TerrainData } from './terrain';
import type { Course } from './data';

const cell = WORLD_SIZE / GRID;
const tile = 40;
const clamp = T.MathUtils.clamp;
const smooth = T.MathUtils.smoothstep;

// Periodic height, tangent-space slope and microsurface roughness in one
// mipmapped texture. The shader rotates and rescales it between projections.
function surfaceTexture() {
  const size=256, relief=new Float32Array(size*size);
  const texels=new Uint8Array(size*size*4);
  for(let octave=0;octave<6;octave++){
    const period=4<<octave;
    const wave=(x:number,y:number)=>hash(x%period,y%period,89+octave);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x*period/size,v=y*period/size;
      const a=Math.floor(u),b=Math.floor(v);
      const s=smooth(u-a,0,1),t=smooth(v-b,0,1);
      relief[y*size+x]+=T.MathUtils.lerp(T.MathUtils.lerp(wave(a,b),wave(a+1,b),s),
        T.MathUtils.lerp(wave(a,b+1),wave(a+1,b+1),s),t)*.52**octave;
    }
  }
  const at=(x:number,y:number)=>relief[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x;
    texels[4*i]=clamp(128+(at(x+1,y)-at(x-1,y))*1250,0,255);
    texels[4*i+1]=clamp(128+(at(x,y+1)-at(x,y-1))*1250,0,255);
    texels[4*i+2]=clamp(128+(relief[i]-1)*250,0,255);
    texels[4*i+3]=clamp(128+(relief[i]-1)*190+hash(x,y,46)*68-34,0,255);
  }
  const texture=new T.DataTexture(texels,size,size);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

function terrainMaterial(course:Course,data:TerrainData) {
  const material=new T.MeshStandardMaterial({roughness:.9,metalness:0});
  const shade=new T.DataTexture(new Uint8Array(shadowSize**2).fill(255),shadowSize,shadowSize,T.RedFormat);
  shade.magFilter=shade.minFilter=T.LinearFilter;
  shade.needsUpdate=true;
  const detail=surfaceTexture();
  const cloudTime={value:0}, coverage={value:0};
  material.userData={shade,cloudTime,coverage};
  material.addEventListener('dispose',()=>{shade.dispose();detail.dispose()});
  const dry=course.biome==='desert', ice=course.biome==='arctic';
  const green=['alpine','island','forest'].includes(course.biome);
  const rock=course.biome==='volcanic'?'#474544':dry?course.rock:course.id==='fjord'?'#a28f7c':'#75716a';
  const snow=ice?course.terrain*.22:course.biome==='alpine'?course.terrain*.73:1e5;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      horizon:{value:shade},detailMap:{value:detail},cloudTime,coverage,
      stone:{value:new T.Color(rock)},grass:{value:new T.Color(green?'#657341':dry?'#c59161':'#514d47')},
      soil:{value:new T.Color(dry?'#a66b42':'#776346')},snowLine:{value:snow},
      forest:{value:green?1:0},sand:{value:course.biome==='island'?1:0},
      strata:{value:dry?1:course.biome==='volcanic'?.72:.38},
      volcanic:{value:course.biome==='volcanic'?1:0}
    });
    shader.vertexShader=`
      attribute vec3 masks;
      attribute float relief;
      varying vec3 land,landNormal,landMasks;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.y+=relief*smoothstep(1600.,2400.,distance(position,cameraPosition));
      land=transformed;
      landNormal=normal;
      landMasks=masks;
    `);
    shader.fragmentShader=`
      varying vec3 land,landNormal,landMasks;
      uniform sampler2D horizon,detailMap;
      uniform vec3 stone,grass,soil;
      uniform float snowLine,forest,sand,cloudTime,coverage,strata,volcanic;
      vec4 surface(vec2 p) {
        vec4 a=texture2D(detailMap,p);
        vec4 b=texture2D(detailMap,mat2(.73,.68,-.68,.73)*p*.37+vec2(.36,.25));
        b.rg=mat2(.73,-.68,.68,.73)*(b.rg-.5)+.5;
        return mix(a,b,.42);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 axis=normalize(landNormal);
      vec3 weights=pow(abs(axis),vec3(5.));
      weights/=dot(weights,vec3(1.));
      vec3 p=land+vec3(landMasks.z*18.,0.,landMasks.z*7.);
      vec4 x=surface(p.yz/78.),y=surface(p.xz/78.),z=surface(p.xy/78.);
      vec4 grit=x*weights.x+y*weights.y+z*weights.z;
      vec4 macro=texture2D(detailMap,land.xz/530.);
      vec4 micro=texture2D(detailMap,land.xz/9.);
      float breakup=(grit.b-.5)*.27+(macro.b-.5)*.48;
      float slope=1.-axis.y+breakup*.45;
      float wet=landMasks.x;
      float hollow=landMasks.y;
      float exposure=texture2D(horizon,land.xz/15000.+.5).r;
      float cover=smoothstep(.15,.51,slope+hollow*.07);
      float scree=smoothstep(.09,.32,slope+breakup*.35);
      float meadow=1.-smoothstep(.16,.39,slope+breakup*.48+wet*.12);
      meadow*=smoothstep(0.,38.,land.y)*(.7+.3*exposure);
      vec3 ground=mix(soil,grass,meadow);
      ground=mix(ground,vec3(.055,.081,.029),forest*meadow*smoothstep(.42,.76,wet+breakup));
      ground=mix(ground,stone*.74,scree*.68);
      ground=mix(ground,stone,cover);
      float bedding=land.y+macro.b*26.+land.x*.008+land.z*.013;
      float bands=sin(bedding*.15)+.38*sin(bedding*.46)+.26*sin(bedding*.87);
      ground*=1.+strata*.18*bands*(.3+.7*cover);
      ground=mix(ground,vec3(.024,.021,.018),volcanic*smoothstep(.42,.64,macro.b+wet*.22));
      ground=mix(ground,vec3(.22,.065,.025),volcanic*smoothstep(.75,.86,macro.b+wet*.25)*.54);
      float snow=smoothstep(-120.,115.,land.y-snowLine+breakup*390.+hollow*100.-exposure*54.-axis.x*75.);
      snow*=1.-smoothstep(.26,.65,slope+breakup*.3);
      ground=mix(ground,vec3(.79,.84,.89),snow);
      ground=mix(ground,vec3(.61,.49,.31),sand*(1.-smoothstep(3.,27.,land.y+breakup*18.)));
      float shore=1.-smoothstep(1.,22.,land.y+breakup*14.);
      ground*=1.-shore*.44;
      float grain=.51+.69*grit.b+.17*micro.b+.22*macro.b;
      diffuseColor.rgb=ground*grain*(1.-.23*hollow)*(1.-wet*.15);
      float cloud=texture2D(detailMap,land.xz/2600.+cloudTime*.004).b;
      float sunlight=exposure*(1.-coverage*.5*smoothstep(.43,.87,cloud));
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.76+.3*(grit.a-.5)+.17*meadow-.16*wet-.34*shore,.26,.98);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 perturb=vec3(0.,x.rg-.5)*weights.x+vec3(y.r-.5,0.,y.g-.5)*weights.y+vec3(z.rg-.5,0.)*weights.z;
      perturb-=axis*dot(perturb,axis);
      perturb+=vec3(micro.r-.5,0.,micro.g-.5)*.22;
      normal=normalize(normal-mat3(viewMatrix)*perturb*(.85+.85*cover));
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>

      reflectedLight.directDiffuse*=sunlight;
      reflectedLight.directSpecular*=sunlight;
    `).replace('#include <fog_fragment>',`
      float distanceToEye=length(cameraPosition-land);
      float density=exp(-max(0.,land.y+cameraPosition.y)*.00022);
      vec3 extinction=vec3(.85,1.03,1.26)*fogDensity*distanceToEye*(.52+.65*density);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-extinction));
    `);
  };
  return material;
}

export function landscapeMesh(course:Course,data:TerrainData){
  const root=new T.Group();
  const material=terrainMaterial(course,data);
  const tiles:{mesh:T.Mesh,levels:T.BufferGeometry[],center:T.Vector3}[]=[];
  // Only the grid topology and UVs are common to all tiles at a given LOD.
  const templates=[1,2,4].map(step=>{
    const segments=tile/step;
    const plane=new T.PlaneGeometry(tile*cell,tile*cell,segments,segments);
    return {index:plane.index!,uv:plane.attributes.uv};
  });
  const build=(tx:number,tz:number,step:number)=>{
    const segments=tile/step;
    const lod=step===1?0:step/2;
    const template=templates[lod];
    const geo=new T.BufferGeometry();
    geo.setIndex(template.index.clone());
    geo.setAttribute('uv',template.uv.clone());
    const count=(segments+1)**2;
    const positions=new Float32Array(count*3);
    const masks=new Float32Array(count*3);
    const relief=new Float32Array(count);
    const normals=new Float32Array(count*3);
    const level=data.lod[lod];
    const width=GRID/step+1;
    for(let j=0;j<count;j++){
      const a=j%(segments+1),b=Math.floor(j/(segments+1));
      const x=tx*tile+a*step,z=tz*tile+b*step;
      const i=z*(GRID+1)+x;
      const height=level[(z/step)*width+x/step];
      const offset=j*3;
      positions[offset]=(x-GRID/2)*cell;
      positions[offset+1]=height;
      positions[offset+2]=(z-GRID/2)*cell;
      const nx=data.normals[i*2]/127,nz=data.normals[i*2+1]/127;
      normals[offset]=nx;
      normals[offset+1]=Math.sqrt(Math.max(0,1-nx*nx-nz*nz));
      normals[offset+2]=nz;
      masks[offset]=data.moisture[i]/255;
      masks[offset+1]=data.curvature[i]/255;
      masks[offset+2]=data.masks[2*i]/255;
      // Shared edges converge to the next coarser surface before the swap.
      if(step<4){
        const stride=step*2;
        const cx=x-x%stride,cz=z-z%stride;
        const u=(x-cx)/stride,v=(z-cz)/stride;
        const k=cz*(GRID+1)+cx;
        const dx=stride,dz=stride*(GRID+1);
        const h=data.heights;
        const coarse=u+v<=1?h[k]+u*(h[k+dx]-h[k])+v*(h[k+dz]-h[k]):
          h[k+dx+dz]+(1-u)*(h[k+dz]-h[k+dx+dz])+(1-v)*(h[k+dx]-h[k+dx+dz]);
        relief[j]=coarse-height;
      }
    }
    geo.setAttribute('position',new T.BufferAttribute(positions,3));
    geo.setAttribute('normal',new T.BufferAttribute(normals,3));
    geo.setAttribute('relief',new T.BufferAttribute(relief,1));
    geo.setAttribute('masks',new T.BufferAttribute(masks,3));
    geo.computeBoundingSphere();
    return geo;
  };
  for(let z=0;z<GRID/tile;z++)for(let x=0;x<GRID/tile;x++){
    const levels=[1,2,4].map(step=>build(x,z,step));
    const mesh=new T.Mesh(levels[2],material);
    mesh.receiveShadow=true;
    root.add(mesh);
    tiles.push({mesh,levels,center:levels[0].boundingSphere!.center});
  }
  const vegetation=scatter(course,data);
  root.add(vegetation);
  root.userData.update=(camera:T.Camera)=>{
    for(const {mesh,levels,center} of tiles){
      const d=camera.position.distanceToSquared(center);
      mesh.geometry=levels[d<3300**2?0:d<6100**2?1:2];
    }
    vegetation.userData.update(camera);
  };
  root.userData.dispose=()=>tiles.forEach(({levels})=>levels.forEach(geo=>geo.dispose()));
  return {root,material};
}

function scatter(course:Course,data:TerrainData){
  const group=new T.Group();
  const forest=['forest','alpine','island'].includes(course.biome);
  const evergreen=course.biome!=='island'&&course.id!=='monsoon';
  const foliage=new T.BufferGeometry();
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const rings=evergreen?[[.1,.035],[.22,.22],[.32,.145],[.35,.21],[.56,.095],[.58,.14],[1,.001]]:
    [[.06,.035],[.31,.055],[.36,.27],[.6,.34],[.86,.19],[1,.001]];
  for(const [j,[y,r]] of rings.entries()){
    for(let i=0;i<7;i++){
      const angle=i*Math.PI*2/7;
      const radius=r*(.8+.36*hash(i,j,12));
      positions.push(radius*Math.cos(angle),y+.04*hash(i,j,44),radius*Math.sin(angle));
      const shade=.34+.74*y;
      colors.push(shade,shade,shade);
      if(j){
        const a=j*7+i,b=j*7+(i+1)%7;
        indices.push(a-7,a,b,b,a-7,b-7);
      }
    }
  }
  foliage.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  foliage.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  foliage.setIndex(indices);
  foliage.computeVertexNormals();
  const closeFoliage=foliage.clone();
  if(evergreen){
    // Repeat irregular whorls around a tapered trunk for low passes.
    const vertices:number[]=[];
    const tint:number[]=[];
    const faces:number[]=[];
    for(let level=0;level<7;level++){
      const height=.17+level*.115;
      for(let b=0;b<10;b++){
        const a=b*.628+level*2.38;
        const radius=(1-height)*(.19+.14*hash(b,level,37));
        const x=Math.cos(a)*radius,z=Math.sin(a)*radius;

        const i=vertices.length/3;
        vertices.push(0,height+.12,0,x-z*.28,height,x*.28+z,x+z*.28,height,z-x*.28,x*.86,height-.035,z*.86);
        faces.push(i,i+1,i+2,i+2,i+1,i+3);
        const v=.48+height*.55;
        tint.push(v*.6,v*.6,v*.6,v,v,v,v,v,v,v*.82,v*.82,v*.82);
      }
    }
    const old=closeFoliage.attributes.position.count;
    const points=Array.from(closeFoliage.attributes.position.array).concat(vertices);
    const shades=Array.from(closeFoliage.attributes.color.array).concat(tint);
    closeFoliage.setAttribute('position',new T.Float32BufferAttribute(points,3));
    closeFoliage.setAttribute('color',new T.Float32BufferAttribute(shades,3));
    closeFoliage.setIndex(indices.concat(faces.map(i=>i+old)));
    closeFoliage.computeVertexNormals();
  }
  const rock=new T.DodecahedronGeometry(1,0);
  const bark=new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide});
  const gravel=new T.MeshStandardMaterial({roughness:.97,flatShading:true});
  const shadow=new T.PlaneGeometry(1,1);
  shadow.rotateX(-Math.PI/2);
  const shade=new T.MeshBasicMaterial({color:0x14201a,transparent:true,opacity:.36,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  // UVs for the soft contact patch are supplied by the plane.
  shade.onBeforeCompile=shader=>{

    shader.vertexShader='varying vec2 contact;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n contact=uv;');
    shader.fragmentShader='varying vec2 contact;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>','diffuseColor.a*=1.-smoothstep(.1,.5,length(contact-.5));');
  };
  const instance=new T.Object3D();
  const normal=new T.Vector3();
  const up=new T.Vector3(0,1,0);
  const batches:{mesh:T.InstancedMesh,range:number}[]=[];
  for(let z=0;z<10;z++)for(let x=0;x<10;x++){
    const trees:T.InstancedMesh=new T.InstancedMesh(foliage,bark,700);
    const rocks=new T.InstancedMesh(rock,gravel,240);
    const contacts=new T.InstancedMesh(shadow,shade,940);
    trees.count=rocks.count=contacts.count=0;
    const seed=course.seed+x*17+z*331;
    for(let i=0;i<1050;i++){
      const px=(x+hash(i,11,seed)-5)*1500,pz=(z+hash(i,27,seed)-5)*1500;
      const h=data.sample(px,pz);
      if(h<10||h>course.terrain*.85||course.biome==='city')continue;
      const sx=(data.sample(px+4,pz)-data.sample(px-4,pz))/8;
      const sz=(data.sample(px,pz+4)-data.sample(px,pz-4))/8;
      normal.set(-sx,1,-sz).normalize();
      const zone=noise(px/180,pz/180,seed)+.35*noise(px/65,pz/65,course.seed);
      const tree=forest&&zone>(course.id==='fjord'?.42:.58)&&normal.y>.74&&h<course.terrain*.63&&trees.count<700&&hash(i,5,seed)<landscape.treeDensity;
      if(!tree&&(rocks.count>=240||normal.y<.56||hash(i,17,seed)>landscape.rockDensity*(normal.y<.86?.42:.085)))continue;
      const size=tree?9+hash(i,2,seed)*19:2+hash(i,7,seed)**3*8;
      const variation=.68+.52*hash(i,8,seed);
      const mesh=tree?trees:rocks;
      instance.position.set(px,h-(tree?size*.07:Math.min(size*.22,2)),pz);
      instance.rotation.set(0,hash(i,9,seed)*6.28,0);
      instance.scale.set(size*variation,size,size*variation);
      if(!tree)instance.scale.y=Math.max(4,size*.65);
      instance.updateMatrix();
      mesh.setMatrixAt(mesh.count,instance.matrix);
      mesh.setColorAt(mesh.count++,new T.Color(tree?evergreen?'#354c2d':'#4e642d':course.biome==='desert'?course.rock:'#766f63').multiplyScalar(variation));
      instance.quaternion.setFromUnitVectors(up,normal);
      instance.position.set(px,h+.34,pz);
      instance.scale.setScalar(size*(tree?.84:2.4));
      instance.updateMatrix();
      contacts.setMatrixAt(contacts.count++,instance.matrix);
    }
    for(const [mesh,range] of [[trees,5200],[rocks,2400],[contacts,1600]] as const){
      if(!mesh.count){mesh.dispose();continue;}
      mesh.computeBoundingSphere();
      group.add(mesh);
      batches.push({mesh,range});
    }
  }
  group.userData.dispose=()=>{foliage.dispose();closeFoliage.dispose()};
  group.userData.update=(camera:T.Camera)=>{
    for(const {mesh,range} of batches){
      const distance=mesh.boundingSphere!.center.distanceToSquared(camera.position);
      mesh.visible=distance<range**2;
      if(mesh.material===bark)mesh.geometry=distance<960**2?closeFoliage:foliage;
    }
  };
  return group;
}

