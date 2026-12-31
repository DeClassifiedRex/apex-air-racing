import * as T from 'three';
import type { Course } from './data';
import { displacement, reliefVertex } from './relief';

// Load only the current climate's surfaces. All the color and linear data
// maps are local and mipmapped. A course switch releases their GPU storage.
const palette:Record<Course['biome'],string[]>={
  alpine:['granite','grass','gravel','floor','snow','meadow'],
  desert:['sandstone','soil','gravel','mud','sand','weathered'],
  forest:['limestone','grass','scree','floor','moss','meadow'],
  arctic:['granite','snow','gravel','ice','snow','weathered'],
  volcanic:['basalt','soil','gravel','basalt','moss','weathered'],
  island:['basalt','grass','scree','floor','sand','meadow'],
  coastal:['limestone','grass','gravel','moss','sand','meadow'],
  city:['granite','grass','soil','mud','asphalt','meadow']
};
const loader=new T.TextureLoader();
export async function loadSurface(name:string,linear=false) {
  const t=await loader.loadAsync('/world/materials/'+name+'.webp');
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.colorSpace=linear?T.NoColorSpace:T.SRGBColorSpace;
  t.anisotropy=4;
  return t;
}
export async function loadSurfaces(course:Course){
  const names=palette[course.biome].slice();
  if(course.id==='midnight') names[3]='ice';
  const images=new Map<string,Promise<T.Texture>>();
  const get=(name:string,linear=false)=>{
    if(!images.has(name))images.set(name,loadSurface(name,linear));
    return images.get(name)!;
  };
  const layers=await Promise.all(names.map(async name=>({color:await get(name),detail:await get(name+'-detail',true)})));
  return {layers,dispose:()=>new Set(layers.flatMap(l=>[l.color,l.detail])).forEach(t=>t.dispose())};
}

const projection=`
  uniform highp sampler2D stoneDetail;
  uniform sampler2D stoneColor,soilColor,soilDetail,gravelColor,gravelDetail;
  uniform sampler2D wetColor,wetDetail,capColor,capDetail,regionDetail;
  uniform highp sampler2D survey;
  uniform sampler2D contactMap;
  uniform vec2 contactCenter;
  uniform float cloudTime,coverage,snowLine,biome,treeLine;
  uniform vec3 stoneTint,groundTint;
  varying vec3 land,landNormal,landMasks;
  struct Surface { vec3 color; vec3 slope; float rough; float height; float ao; };
  Surface surface(vec4 c,vec4 d,vec3 gradient) {
    return Surface(c.rgb,gradient,d.b,d.a,c.a);
  }
  Surface blendSurface(Surface a,Surface b,float w){
    float k=smoothstep(.06,.94,w+(b.height-a.height)*.42*w*(1.-w)*4.);
    return Surface(mix(a.color,b.color,k),mix(a.slope,b.slope,k),mix(a.rough,b.rough,k),
                   mix(a.height,b.height,k),mix(a.ao,b.ao,k));
  }
  vec2 gradient(vec4 normal){return (normal.rg*2.-1.)/max(.48,sqrt(max(0.,1.-dot(normal.rg*2.-1.,normal.rg*2.-1.))));}
  Surface level(sampler2D c,sampler2D d,vec2 uv){
    vec4 data=texture2D(d,uv);
    vec2 slope=gradient(data);
    return surface(texture2D(c,uv),data,vec3(slope.x,0.,slope.y));
  }
  Surface crag(vec3 p,vec3 axis,float scale){
    vec3 w=pow(abs(axis),vec3(5.));
    w/=max(.001,dot(w,vec3(1.)));
    vec3 q=p/scale;
    vec4 x=texture2D(stoneDetail,q.zy),y=texture2D(stoneDetail,q.xz),z=texture2D(stoneDetail,q.xy);
    vec4 c=texture2D(stoneColor,q.zy)*w.x+texture2D(stoneColor,q.xz)*w.y+texture2D(stoneColor,q.xy)*w.z;
    vec2 a=gradient(x),b=gradient(y),e=gradient(z);
    vec3 slope=vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(e,0.)*w.z;
    return surface(c,x*w.x+y*w.y+z*w.z,slope);
  }
`;

const ground=`
  vec3 axis=normalize(landNormal);
  float distanceToEye=length(cameraPosition-land);
  vec2 pos=land.xz;
  float wet=landMasks.x;
  float hollow=landMasks.y;
  float exposure=texture2D(survey,(pos/15000.+.5)*480./481.+.5/481.).a;
  float dry=1.-step(.5,abs(biome-1.));
  float fire=1.-step(.5,abs(biome-4.));
  float ice=1.-step(.5,abs(biome-3.));
  float shore=1.-smoothstep(2.,24.,land.y);
  float green=1.-max(max(dry,ice),fire);
  vec2 drift=vec2(landMasks.z,wet)*.42;
  vec4 regional=texture2D(regionDetail,pos/840.+drift);
  vec4 weather=texture2D(regionDetail,mat2(.78,.625,-.625,.78)*pos/246.+.25);
  float variation=(regional.a-.5)*1.3+(weather.a-.5)*.85+(landMasks.z-.5)*.45;
  float twist=texture2D(regionDetail,mat2(.63,.777,-.777,.63)*pos/335.).a;
  vec3 warp=vec3(variation*5.+twist*2.,variation*2.,weather.r*3.);
  warp*=mix(.24,1.,smoothstep(35.,270.,distanceToEye));
  vec3 point=land+warp;
  vec2 uv=point.xz/17.;
  vec4 foot=texture2D(soilDetail,uv);
  uv+=gradient(foot)*.002*(1.-smoothstep(10.,65.,distanceToEye));
  Surface soil=level(soilColor,soilDetail,uv);
  vec2 secondUV=mat2(.82,.57,-.57,.82)*point.xz/52.+drift;
  Surface secondary=level(soilColor,soilDetail,secondUV);
  secondary.slope.xz=mat2(.82,-.57,.57,.82)*secondary.slope.xz;
  soil=blendSurface(soil,secondary,.44+.32*variation);
  soil.color*=groundTint;
  Surface gravel=level(gravelColor,gravelDetail,point.xz/14.);
  Surface stone=crag(point,axis,33.);
  Surface slab=crag(land+warp*2.,axis,131.);
  stone=blendSurface(stone,slab,.36+.25*weather.a);
  stone.color*=stoneTint;
  float hill=1.-axis.y;
  float slope=hill+variation*.12+(gravel.height-.5)*.16;
  float scree=smoothstep(.11,.34,slope+hollow*.12+wet*.04);
  float rock=smoothstep(.1,.43,slope+(1.-hollow)*.14);
  float strata=land.y+pos.x*.014+pos.y*.023+variation*6.;
  float bands=sin(strata*.105)+.48*sin(strata*.233)+.28*sin(strata*.46);
  bands*=.55+.7*twist;
  stone.color*=1.+bands*(.035+dry*.105+fire*.07);
  stone.color*=mix(vec3(1.),vec3(.75,.79,.84),ice);
  gravel.color*=mix(vec3(.72,.83,.97),vec3(.92,.49,.31),dry);
  Surface base=blendSurface(soil,gravel,scree*.8);
  Surface damp=level(wetColor,wetDetail,point.xz/19.);
  float forestFloor=green*smoothstep(.59,.93,wet+variation*.26+hollow*.06);
  float sediment=smoothstep(.55,.82,hollow+wet*.23+variation*.33);
  base=blendSurface(base,damp,max(forestFloor,sediment*(1.-green)*.69)*(1.-rock));
  Surface result=blendSurface(base,stone,max(rock,fire*.67));
  Surface cap=level(capColor,capDetail,point.xz/24.);
  Surface capWide=level(capColor,capDetail,mat2(.51,.86,-.86,.51)*point.xz/91.);
  capWide.slope.xz=mat2(.51,-.86,.86,.51)*capWide.slope.xz;
  cap=blendSurface(cap,capWide,.4+.28*variation);
  float snow=smoothstep(-130.,130.,land.y-snowLine+variation*310.+hollow*95.-exposure*70.-axis.x*90.);
  snow*=1.-smoothstep(.23,.7,slope+variation*.15);
  cap.color*=mix(vec3(1.),vec3(1.82,1.97,2.12),max(snow,ice));
  if(biome==2.||biome==6.)snow=shore*(1.-smoothstep(.11,.36,slope));
  if(biome==1.)snow=(1.-smoothstep(.06,.28,slope))*smoothstep(-.5,.18,variation);
  if(biome==1.){
    cap.color*=vec3(1.48,.99,.7);
    float wind=pos.x*.73+pos.y*.41+variation*7.;
    float ripples=sin(wind*6.+twist*12.)*(1.-smoothstep(.02,.4,fwidth(wind)));
    cap.slope+=vec3(.12,0.,.07)*ripples;
    cap.color*=1.+.09*ripples;
  }
  if(biome==4.){
    snow=.55*smoothstep(.2,.63,wet+variation*.4)*(1.-rock);
    result.color*=mix(vec3(.83,.9,1.),vec3(1.52,.93,.73),smoothstep(.08,.63,variation));
  }
  if(biome==5.){
    vec2 blocks=abs(mod(pos+70.,140.)-70.);
    float road=1.-smoothstep(9.,11.,min(blocks.x,blocks.y));
    float district=1.-smoothstep(3150.,3900.,max(abs(land.x),abs(land.z+350.)));
    snow=road*district;
    float pavement=1.-smoothstep(12.,16.,min(blocks.x,blocks.y));
    float park=1.-smoothstep(250.,290.,abs(land.x+700.));
    result.color=mix(result.color,gravel.color*.58,district*.74*(1.-park));
    result.color=mix(result.color,vec3(.27,.25,.22),pavement*district);
    cap.color*=.28;
  }
  if(biome==0.&&land.y>treeLine)result=blendSurface(result,gravel,smoothstep(treeLine,treeLine+180.,land.y)*.68);
  result=blendSurface(result,cap,snow);
  vec4 micro=texture2D(gravelDetail,pos/3.3);
  float nearDetail=1.-smoothstep(40.,360.,distanceToEye);
  float regionalTone=clamp(.84+.59*variation+.3*twist,.45,1.55);
  float alteration=texture2D(regionDetail,vec2(pos.x+land.y*.35,pos.y-land.y*.21)/122.).a;
  regionalTone*=.78+.45*alteration;
  float dampness=clamp(wet*.33+shore*.74+sediment*.25,0.,1.);
  vec2 contactUV=(pos-contactCenter)*vec2(1.,-1.)/2048.+.5;
  float contact=texture2D(contactMap,contactUV).r*(1.-smoothstep(.38,.49,length(contactUV-.5)));
  float ao=clamp(result.ao*(.75+.23*hollow)+.15,.35,1.)*(1.-contact*.39);
  diffuseColor.rgb=result.color*regionalTone*(1.-dampness*.28)*mix(1.,.76+.5*micro.a,nearDetail);
  float cloud=texture2D(regionDetail,pos/2600.+cloudTime*.004).a;
  float sunlight=exposure*(1.-coverage*.5*smoothstep(.43,.87,cloud))*(1.-contact);
`;

export function terrainMaterial(course:Course,library:Awaited<ReturnType<typeof loadSurfaces>>) {
  const material=new T.MeshStandardMaterial({roughness:.9,metalness:0});
  const cloudTime={value:0},coverage={value:0};
  material.userData={cloudTime,coverage,lightDirection:new T.Vector3(0,1,0)};
  material.addEventListener('dispose',library.dispose);
  const index=['alpine','desert','island','arctic','volcanic','city','coastal','forest'].indexOf(course.biome);
  const rockTints=[[.84,1.16,1.46],[.72,.41,.28],[1.28,1.48,1.62],[.56,.71,1.06],[.82,.96,1.14],[.94,.97,1.1],[.6,.76,1.04],[.55,.79,.92]];
  const snow=course.biome==='arctic'?course.terrain*.16:course.biome==='alpine'?course.terrain*.69:1e5;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      contactMap:material.userData.contactMap,contactCenter:material.userData.contactCenter,
      cloudTime,coverage,biome:{value:index},
      stoneTint:{value:new T.Vector3(...rockTints[index])},
      groundTint:{value:course.biome==='desert'?new T.Vector3(1.43,1.02,.68):course.biome==='arctic'?new T.Vector3(1.,1.,1.1):new T.Vector3(.62,1.19,.74)},
      snowLine:{value:snow},treeLine:{value:course.terrain*.55},
      elevationMap:material.userData.elevationMap,survey:material.userData.survey
    });
    ['stone','soil','gravel','wet','cap','region'].forEach((name,i)=>{
      shader.uniforms[name+'Color']={value:library.layers[i].color};
      shader.uniforms[name+'Detail']={value:library.layers[i].detail};
    });
    shader.vertexShader=reliefVertex+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+displacement);
    shader.fragmentShader=projection+shader.fragmentShader.replace('#include <color_fragment>',ground)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=clamp(result.rough*.74+.23-dampness*.38,.28,.99);
      `).replace('#include <normal_fragment_maps>',`
        vec3 perturb=result.slope*(1.-smoothstep(800.,4500.,distanceToEye)*.6);
        vec2 fine=gradient(micro);
        perturb+=vec3(fine.x,0.,fine.y)*nearDetail*.32;
        perturb-=axis*dot(axis,perturb);
        normal=normalize(normal+mat3(viewMatrix)*perturb*.82);
      `).replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        reflectedLight.directDiffuse*=sunlight;
        reflectedLight.directSpecular*=sunlight;
        reflectedLight.indirectDiffuse*=ao;
        reflectedLight.indirectSpecular*=ao;
      `).replace('#include <fog_fragment>',`
        float density=exp(-max(0.,land.y+cameraPosition.y)*.00022);
        vec3 extinction=vec3(.85,1.03,1.26)*fogDensity*distanceToEye*(.52+.65*density);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-extinction));
      `);
  };
  return material;
}
