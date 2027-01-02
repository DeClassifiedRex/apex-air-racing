import * as T from 'three';
import type { Course } from './data';
import { displacement, reliefVertex } from './relief';
import { fieldSize, readLandforms } from './landforms';

// Load only the current climate's surfaces. All the color and linear data
// maps are local and mipmapped. A course switch releases their GPU storage.
const palette:Record<Course['biome'],string[]>={
  alpine:['granite','grass','gravel','floor','snow'],
  desert:['sandstone','soil','gravel','mud','sand'],
  forest:['limestone','grass','scree','floor','moss'],
  arctic:['granite','snow','gravel','ice','snow'],
  volcanic:['basalt','soil','gravel','basalt','moss'],
  island:['basalt','grass','scree','floor','sand'],
  coastal:['limestone','grass','gravel','moss','sand'],
  city:['granite','grass','soil','mud','asphalt']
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
  const [layers,bytes]=await Promise.all([
    Promise.all(names.map(async name=>({color:await get(name),detail:await get(name+'-detail',true)}))),
    fetch('/world/materials/landforms.bin').then(r=>r.arrayBuffer())
  ]);
  const field=readLandforms(new Uint8Array(bytes));
  const landforms=new T.DataTexture(field,fieldSize,fieldSize);
  landforms.wrapS=landforms.wrapT=T.RepeatWrapping;
  landforms.generateMipmaps=true;
  landforms.minFilter=T.LinearMipmapLinearFilter;
  landforms.magFilter=T.LinearFilter;
  landforms.needsUpdate=true;
  return {layers,field,landforms,dispose:()=>{
    landforms.dispose();
    new Set(layers.flatMap(l=>[l.color,l.detail])).forEach(t=>t.dispose());
  }};
}

const projection=`
  uniform highp sampler2D stoneDetail;
  uniform sampler2D stoneColor,soilColor,soilDetail,gravelColor,gravelDetail;
  uniform sampler2D wetColor,wetDetail,capColor,capDetail,regionDetail;
  uniform highp sampler2D survey;
  uniform sampler2D contactMap;
  uniform vec3 waterSun;
  uniform vec2 contactCenter;
  uniform float cloudTime,coverage,snowLine,biome,treeLine,wetness;
  uniform float cityNight;
  uniform vec3 stoneTint,groundTint;
  varying vec3 land,landNormal,landMasks;
  struct Surface { vec3 color; vec3 slope; float rough; float height; float ao; };
  Surface surface(vec4 c,vec4 d,vec3 gradient) {
    return Surface(c.rgb,gradient,d.b,d.a,c.a);
  }
  Surface blendSurface(Surface a,Surface b,float w){
    float t=clamp(w,0.,1.);
    float k=smoothstep(.16,.84,t+(b.height-a.height)*.68*t*(1.-t)*4.);
    return Surface(mix(a.color,b.color,k),mix(a.slope,b.slope,k),mix(a.rough,b.rough,k),
                   mix(a.height,b.height,k),mix(a.ao,b.ao,k));
  }
  vec2 gradient(vec4 normal){return (normal.rg*2.-1.)/max(.48,sqrt(max(0.,1.-dot(normal.rg*2.-1.,normal.rg*2.-1.))));}
  Surface level(sampler2D c,sampler2D d,vec2 uv){
    vec4 data=texture2D(d,uv);
    vec2 slope=gradient(data);
    return surface(texture2D(c,uv),data,vec3(slope.x,0.,slope.y));
  }
  vec3 projectionWeights(vec3 n){
    vec3 w=pow(abs(n),vec3(6.));
    return w/max(.001,dot(w,vec3(1.)));
  }
  // Each projection has a distinct tangent basis. Combine slopes in
  // world space before projecting them onto the displaced surface.
  Surface projected(sampler2D colorMap,sampler2D detailMap,vec3 q,vec3 w){
    vec4 x=texture2D(detailMap,q.zy),y=texture2D(detailMap,q.xz),z=texture2D(detailMap,q.xy);
    vec4 c=texture2D(colorMap,q.zy)*w.x+texture2D(colorMap,q.xz)*w.y+texture2D(colorMap,q.xy)*w.z;
    vec2 a=gradient(x),b=gradient(y),e=gradient(z);
    vec3 slope=vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(e,0.)*w.z;
    return surface(c,x*w.x+y*w.y+z*w.z,slope);
  }
  vec4 detailAt(sampler2D map,vec3 q,vec3 w){
    return texture2D(map,q.zy)*w.x+texture2D(map,q.xz)*w.y+texture2D(map,q.xy)*w.z;
  }
  float grainHash(vec2 p){
    vec3 h=fract(vec3(p.xyx)*.1031);
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float grainNoise(vec2 p){
    vec2 a=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(grainHash(a),grainHash(a+vec2(1,0)),f.x),
      mix(grainHash(a+vec2(0,1)),grainHash(a+1.),f.x),f.y);
  }
`;

const ground=`
  vec3 axis=normalize(landNormal);
  vec3 weights=projectionWeights(axis);
  vec4 field=texture2D(survey,(land.xz/15000.+.5)*960./961.+.5/961.);
  float distanceToEye=length(cameraPosition-land);
  vec2 pos=land.xz;
  float wet=field.x;
  float hollow=field.y;
  float sediment=field.z;
  float exposure=field.a;
  float dry=1.-step(.5,abs(biome-1.));
  float fire=1.-step(.5,abs(biome-4.));
  float ice=1.-step(.5,abs(biome-3.));
  float shore=1.-smoothstep(2.,24.,land.y);
  float green=1.-max(max(dry,ice),fire);
  vec2 drift=vec2(landMasks.z,landMasks.x)*.18;
  vec4 regional=texture2D(regionDetail,pos/840.+drift);
  vec4 weather=texture2D(regionDetail,mat2(.78,.625,-.625,.78)*pos/246.+.25);
  float variation=(regional.a-.546)*1.3+(weather.a-.546)*.85+(landMasks.z-.5)*.45;
  float twist=texture2D(regionDetail,mat2(.63,.777,-.777,.63)*pos/335.).g;
  vec3 warp=vec3(variation*5.+twist*2.,variation*2.,(weather.r-.576)*4.);
  warp*=mix(.24,1.,smoothstep(35.,270.,distanceToEye));
  vec3 point=land+warp;
  vec4 strataField=detailAt(regionDetail,land/255.,weights);
  float macroBreakup=(strataField.r-.576)*.45+(regional.a-.546)*.33;
  vec4 grains=detailAt(gravelDetail,land/3.4,weights);
  vec4 fracture=detailAt(stoneDetail,land/7.6,weights);
  vec4 breakup=detailAt(regionDetail,land/18.,weights);
  float maskNoise=(grains.a-.5)*.24+(fracture.a-.5)*.32+(breakup.a-.546)*.21;
  float grainScale=1.-smoothstep(.2,.8,length(fwidth(pos*5.)));
  maskNoise+=(grainNoise(pos*5.)-.5)*.13*grainScale;
  float reliefNoise=(breakup.r-.576)*.55+(weather.r-.576)*.56+(twist-.5)*.33;
  vec3 soilPoint=point+vec3(variation*7.,0.,twist*11.)*smoothstep(30.,190.,distanceToEye);
  Surface soil=projected(soilColor,soilDetail,soilPoint/17.,weights);
  vec2 secondUV=mat2(.82,.57,-.57,.82)*point.xz/52.+drift;
  Surface secondary=level(soilColor,soilDetail,secondUV);
  secondary.slope.xz=mat2(.82,-.57,.57,.82)*secondary.slope.xz;
  soil=blendSurface(soil,secondary,.44+.32*variation);
  soil.color*=groundTint;
  Surface gravel=projected(gravelColor,gravelDetail,point/14.,weights);
  Surface stone=projected(stoneColor,stoneDetail,point/26.,weights);
  vec3 rotated=land+warp*2.;
  rotated.xz=mat2(.76,.65,-.65,.76)*rotated.xz;
  vec3 rotatedAxis=axis;
  rotatedAxis.xz=mat2(.76,.65,-.65,.76)*axis.xz;
  Surface slab=projected(stoneColor,stoneDetail,rotated/97.,projectionWeights(rotatedAxis));
  slab.slope.xz=mat2(.76,-.65,.65,.76)*slab.slope.xz;
  stone=blendSurface(stone,slab,.4+.25*weather.a+macroBreakup*.23);
  stone.color*=stoneTint;
  float hill=1.-axis.y;
  float slope=hill+variation*.08+maskNoise*.42;
  float scree=smoothstep(.09,.32,slope+hollow*.09+sediment*.19+maskNoise);
  float rock=smoothstep(.10,.49,slope+(1.-hollow)*.09+maskNoise*.7);
  rock=max(rock,1.-smoothstep(.29,.55,axis.y));
  float strata=land.y+pos.x*.014+pos.y*.023+variation*6.+(strataField.g-.5)*9.;
  float bands=sin(strata*.14+reliefNoise)+.34*sin(strata*.29)+.22*sin(strata*.6);
  bands*=.55+.7*twist;
  stone.color*=1.+bands*(.035+dry*.14+fire*.07);
  float joints=1.-smoothstep(.018,.115,breakup.b);
  float faults=1.-smoothstep(.012,.09,strataField.b);
  stone.color*=1.+(fracture.a-.5)*.31+(breakup.r-.576)*.25+macroBreakup*.46;
  stone.color*=1.-joints*(.16+.17*fire)-faults*(.12+.1*fire);
  stone.color*=1.+(strataField.g-.5)*(.18+.22*dry);
  stone.color*=mix(vec3(1.),vec3(.75,.79,.84),ice);
  gravel.color*=mix(vec3(.72,.83,.97),vec3(.92,.49,.31),dry);
  Surface base=blendSurface(soil,gravel,scree*.8);
  Surface damp=projected(wetColor,wetDetail,point/19.,weights);
  float forestFloor=green*smoothstep(.44,.83,wet+variation*.26+hollow*.1+(strataField.a-.546)*.24);
  float basin=smoothstep(.46,.84,hollow*.52+sediment*.54+wet*.28+maskNoise);
  base=blendSurface(base,damp,max(forestFloor,basin*(1.-green)*.69)*(1.-rock));
  Surface result=blendSurface(base,stone,max(rock,fire*.67));
  Surface cap=projected(capColor,capDetail,point/24.,weights);
  Surface capWide=projected(capColor,capDetail,rotated/79.,projectionWeights(rotatedAxis));
  capWide.slope.xz=mat2(.76,-.65,.65,.76)*capWide.slope.xz;
  cap=blendSurface(cap,capWide,.47+.28*variation);
  float snow=smoothstep(-130.,130.,land.y-snowLine+variation*310.+hollow*95.-exposure*70.-axis.x*90.);
  snow*=1.-smoothstep(.19,.57,slope+variation*.12+maskNoise);
  cap.color*=mix(vec3(1.),vec3(1.82,1.97,2.12),max(snow,ice));
  if(biome==2.||biome==6.)snow=shore*(1.-smoothstep(.11,.36,slope));
  if(biome==1.)snow=(1.-smoothstep(.06,.28,slope+maskNoise))*smoothstep(-.46,.18,variation+maskNoise);
  float windDrift=(weather.g-.502)*.75+(breakup.g-.502)*.45;
  float driftMask=(1.-smoothstep(.15,.4,slope))*(1.-rock);
  float windBand=pos.x*.19+pos.y*.41+weather.g*4.+variation*3.;
  float driftRidges=sin(windBand)*(.58+.42*sin(windBand*2.+twist*3.));
  driftRidges*=1.-smoothstep(.04,1.25,fwidth(windBand));
  float ridgeLight=driftRidges*driftMask*(dry+ice*.65);
  result.color*=1.+ridgeLight*.11;
  result.slope+=vec3(.06,0.,.14)*ridgeLight;
  cap.slope+=vec3(.06,0.,.14)*ridgeLight;
  cap.color*=1.+windDrift*(.17*ice+.25*dry)+ridgeLight*.13;
  if(biome==1.){
    cap.color*=vec3(1.48,.99,.7);
    float wind=pos.x*.73+pos.y*.41+variation*7.+windDrift*1.5;
    float ripples=sin(wind*6.+twist*12.)*(1.-smoothstep(.02,.4,fwidth(wind)));
    cap.slope+=vec3(.12,0.,.07)*ripples;
    cap.color*=1.+.09*ripples;
  }
  if(biome==4.){
    snow=.55*smoothstep(.2,.63,wet+variation*.4)*(1.-rock);
    result.color*=mix(vec3(.83,.9,1.),vec3(1.52,.93,.73),smoothstep(.08,.63,variation));
  }
  vec3 streetLight=vec3(0.);
  if(biome==5.){
    vec4 street=texture2D(capColor,pos/vec2(8192.,6144.)+.5);
    float district=(1.-smoothstep(3650.,3800.,abs(pos.x)))*
                   (1.-smoothstep(2850.,3000.,abs(pos.y+300.)))*smoothstep(4.,12.,land.y);
    snow=0.;
    result.color=mix(result.color,street.rgb*(.85+grains.a*.38),district);
    streetLight=street.a*district*cityNight*vec3(.86,.44,.16);
  }
  if(biome==0.&&land.y>treeLine)result=blendSurface(result,gravel,smoothstep(treeLine,treeLine+180.,land.y)*.68);
  snow=clamp(snow+maskNoise*1.1*snow*(1.-snow)*4.,0.,1.);
  result=blendSurface(result,cap,snow);
  float snowCover=max(ice,1.-step(.5,biome))*snow;
  snowCover=max(snowCover,ice*(1.-rock)*(.88-.31*basin));
  // Suppress distant periodic contrast while keeping local snow crystals.
  float snowFade=snowCover*smoothstep(65.,300.,distanceToEye);
  vec3 snowBase=vec3(.58,.64,.72)*(1.+macroBreakup*.52+variation*.28);
  result.color=mix(result.color,snowBase,snowFade*.81);
  float dryDust=dry*(1.-rock);
  float microScale=1.-smoothstep(.2,.8,length(fwidth(pos*14.)));
  float crystal=grainNoise(pos*14.)*microScale;
  float sparkle=smoothstep(.78,.96,crystal)*snowCover;
  vec4 micro=grains;
  float nearDetail=1.-smoothstep(40.,360.,distanceToEye);
  float regionalTone=clamp(.84+.65*variation+.3*twist+macroBreakup*.25,.45,1.55);
  float alteration=detailAt(regionDetail,(land+vec3(variation*21.,0.,twist*15.))/148.,weights).a;
  regionalTone*=.78+.45*alteration;
  float dampness=clamp(wet*.24+shore*.87+basin*.28,0.,1.)*(1.-snowCover)*(1.-dryDust*.85);
  dampness=max(dampness,wetness*(.68+.32*basin)*(1.-snowCover));
  float cavity=smoothstep(.49,.98,hollow)*(.68+.32*sediment);
  float cracks=max(1.-smoothstep(.16,.52,fracture.a),max(joints*.72,faults*.62));
  float occlusion=1.-.36*cavity-.23*cracks*rock;
  vec2 contactUV=(pos-contactCenter)*vec2(1.,-1.)/2048.+.5;
  float contact=texture2D(contactMap,contactUV).r*(1.-smoothstep(.38,.49,length(contactUV-.5)));
  float ao=clamp(result.ao*occlusion+.09,.29,1.)*(1.-contact*.39);
  diffuseColor.rgb=result.color*regionalTone*(1.-dampness*.28)*mix(1.,.76+.5*micro.a,nearDetail);
  diffuseColor.rgb*=1.+(fracture.a-.5)*rock*.16;
  diffuseColor.rgb*=mix(1.,.82+.29*fracture.a,rock*dry);
  diffuseColor.rgb*=1.+(breakup.a-.546)*.14;
  diffuseColor.rgb*=mix(1.,occlusion,.48);
  float cloud=texture2D(regionDetail,pos/2600.+cloudTime*.004).a;
  float sunlight=exposure*(1.-coverage*.5*smoothstep(.43,.87,cloud))*(1.-contact);
`;

export function terrainMaterial(course:Course,library:Awaited<ReturnType<typeof loadSurfaces>>) {
  const material=new T.MeshStandardMaterial({roughness:.9,metalness:0});
  const cloudTime={value:0},coverage={value:0};
  material.userData={cloudTime,coverage,wetness:{value:0},lightDirection:new T.Vector3(0,1,0),stoneDetail:{value:library.layers[0].detail}};
  material.addEventListener('dispose',library.dispose);
  const index=['alpine','desert','island','arctic','volcanic','city','coastal','forest'].indexOf(course.biome);
  const rockTints=[[.84,1.16,1.46],[.72,.41,.28],[1.28,1.48,1.62],[.56,.71,1.06],[.82,.96,1.14],[.94,.97,1.1],[.6,.76,1.04],[.55,.79,.92]];
  material.userData.stoneTint={value:new T.Vector3(...rockTints[index])};
  const snow=course.biome==='arctic'?course.terrain*.16:course.biome==='alpine'?course.terrain*.69:1e5;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      contactMap:material.userData.contactMap,contactCenter:material.userData.contactCenter,
      waterSun:material.userData.waterSun,
      cityNight:material.userData.cityNight??{value:0},
      cloudTime,coverage,wetness:material.userData.wetness,biome:{value:index},
      stoneTint:material.userData.stoneTint,
      groundTint:{value:course.biome==='desert'?new T.Vector3(1.43,1.02,.68):course.biome==='arctic'?new T.Vector3(1.,1.,1.1):new T.Vector3(.62,1.19,.74)},
      snowLine:{value:snow},treeLine:{value:course.terrain*.55},
      elevationMap:material.userData.elevationMap,survey:material.userData.survey
    });
    shader.uniforms.regionDetail={value:library.landforms};
    ['stone','soil','gravel','wet','cap'].forEach((name,i)=>{
      shader.uniforms[name+'Color']={value:name==='cap'&&material.userData.streets?material.userData.streets:library.layers[i].color};
      shader.uniforms[name+'Detail']={value:library.layers[i].detail};
    });
    shader.vertexShader=reliefVertex+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+displacement+'\nvNormal=normalize(normalMatrix*landNormal);');
    shader.fragmentShader=projection+shader.fragmentShader.replace('#include <color_fragment>',ground)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=mix(.62+result.rough*.37,.94,dryDust);
        roughnessFactor=mix(roughnessFactor,.78-.26*sparkle,snowCover);
        roughnessFactor=clamp(roughnessFactor-dampness*.49+.06*rock,.24,.99);
      `).replace('#include <normal_fragment_maps>',`
        vec3 perturb=result.slope*(1.-smoothstep(650.,3600.,distanceToEye)*.46);
        perturb*=1.-snowFade*.4;
        vec2 fine=gradient(micro);
        vec2 fissures=gradient(fracture);
        perturb+=vec3(fine.x,0.,fine.y)*nearDetail*.35;
        perturb+=vec3(fissures.x,0.,fissures.y)*rock*.36;
        perturb+=vec3(crystal-.5,0.,grainNoise(pos.yx*17.)-.5)*snowCover*microScale*.13;
        perturb-=axis*dot(axis,perturb);
        normal=normalize(normal+mat3(viewMatrix)*perturb*.88);
      `).replace('#include <lights_physical_fragment>',`
        #include <lights_physical_fragment>
        material.specularColor*=.78+.26*rock+.42*dampness+.32*snowCover+sparkle*2.;
      `).replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        reflectedLight.directDiffuse*=sunlight;
        reflectedLight.directSpecular*=sunlight;
        reflectedLight.indirectDiffuse*=ao;
        reflectedLight.indirectSpecular*=ao;
        reflectedLight.indirectDiffuse+=streetLight;
        float wash=(1.-smoothstep(.5,8.,land.y))*smoothstep(.15,.95,1.-axis.y);
        float lightPattern=texture2D(regionDetail,land.xz/21.+cloudTime*vec2(.012,.007)).a;
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*waterSun*wash*sunlight*lightPattern*vec3(.022,.062,.078);
      `).replace('#include <fog_fragment>',`
        float density=exp(-max(0.,land.y+cameraPosition.y)*.00022);
        vec3 extinction=vec3(.85,1.03,1.26)*fogDensity*distanceToEye*(.52+.65*density);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-extinction));
      `);
  };
  return material;
}
