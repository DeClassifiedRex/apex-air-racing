import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { hash, type TerrainData } from './terrain';
import { WaterLight } from './water-light';
import type { Course } from './data';

export function waveSpectrum(seed:number) {
  return Array.from({length:64},(_,i)=>{
    const wavelength=280/Math.pow(1.085,i);
    const initial=2*Math.PI/wavelength;
    const angle=.4+(hash(i,2,seed)-.5)*2.4;
    const direction=new T.Vector2(Math.cos(angle),Math.sin(angle)).multiplyScalar(initial*512/(2*Math.PI)).round();
    const k=direction.length()*2*Math.PI/512;
    direction.normalize();
    const amplitude=.48*Math.pow(wavelength/280,.72)*(.45+hash(i,6,seed));
    return {k,amplitude,omega:Math.sqrt(9.81*k),phase:hash(i,9,seed)*Math.PI*2,
      direction,steepness:.35+hash(i,5,seed)*.42};
  });
}
const vertex=`
  varying vec3 surface;
  varying vec4 reflected;
  uniform sampler2D waves;
  uniform mat4 reflectionMatrix;
  uniform vec4 wake[16];
  void main(){
    vec3 p=(modelMatrix*vec4(position,1.)).xyz;
    vec4 swell=texture2D(waves,p.xz/512.);
    p.y+=swell.z;
    for(int i=0;i<16;i++){
      vec4 trail=wake[i];
      vec2 delta=p.xz-trail.xy;
      float radius=length(delta);
      p.y+=trail.w*.33*sin(radius*.36-trail.z*6.)*exp(-abs(radius-12.*trail.z)*.12);
    }
    surface=p;
    reflected=reflectionMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const fragment=`
  varying vec3 surface;
  varying vec4 reflected;
  uniform sampler2D waves,mirror,caustics,bedColor,shade;
  uniform highp sampler2D terrain;
  uniform vec3 sunDir,skyColor,sunlight,fogColor,waterColor;
  uniform vec4 wake[16];
  uniform float time,reflectionReady,clarity;
  float floorHeight(vec2 p){
    vec2 q=clamp((p+7500.)/7.8125,vec2(0.),vec2(1919.999));
    ivec2 k=ivec2(q);
    vec2 f=fract(q);
    float a=texelFetch(terrain,k,0).r,b=texelFetch(terrain,k+ivec2(1,0),0).r;
    float c=texelFetch(terrain,k+ivec2(0,1),0).r,d=texelFetch(terrain,k+ivec2(1,1),0).r;
    return f.x+f.y<=1.?a+f.x*(b-a)+f.y*(c-a):d+(1.-f.x)*(c-d)+(1.-f.y)*(b-d);
  }
  void main(){
    vec2 p=surface.xz;
    vec3 viewDir=normalize(cameraPosition-surface);
    vec4 swell=texture2D(waves,p/512.);
    vec4 ripple=texture2D(waves,p/74.+vec2(time*.008,0.));
    float distanceToEye=length(cameraPosition-surface);
    vec4 fine=texture2D(waves,p/17.+vec2(0.,time*.016));
    vec2 slope=(swell.xy+ripple.xy*.53+fine.xy*.18)*mix(1.,.28,smoothstep(110.,2300.,distanceToEye));
    vec2 uv=p/15000.+.5;
    float depth=surface.y-floorHeight(p);
    if(max(abs(uv.x-.5),abs(uv.y-.5))>.5)depth=350.;
    float foam=0.;
    for(int i=0;i<16;i++){
      vec4 trail=wake[i];
      vec2 delta=p-trail.xy;
      float r=length(delta);
      float front=exp(-abs(r-trail.z*14.)*.25)*trail.w;
      foam+=front*.54;
      slope+=delta/max(r,.01)*front*.25*sin(r*.7-trail.z*7.);
    }
    vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
    vec3 reflectedRay=reflect(-viewDir,normal);
    vec2 uvMirror=reflected.xy/reflected.w*.5+.5;
    vec3 sky=mix(fogColor,skyColor,max(0.,reflectedRay.y));
    // Deflect the planar image in camera space. Reduce the offset on
    // grazing views so distant mountains don't dissolve in the ripples.
    vec2 distortion=(mat3(viewMatrix)*vec3(slope.x,0.,slope.y)).xy;
    vec2 lookup=uvMirror+distortion*(.024+.034*viewDir.y);
    vec3 scenery=texture2D(mirror,clamp(lookup,.002,.998)).rgb;
    float edge=1.-smoothstep(.47,.5,max(abs(lookup.x-.5),abs(lookup.y-.5)));
    vec3 reflection=mix(sky,scenery,edge*reflectionReady);
    float cosine=max(0.,dot(normal,viewDir));
    float fresnel=.042+.958*pow(1.-cosine,4.);
    float light=clamp(dot(normal,sunDir),.05,1.);
    float sunVisibility=texture2D(shade,uv*960./961.+.5/961.).a;
    vec3 deep=waterColor*vec3(.09,.41,.69);
    vec3 shallow=waterColor*vec3(.55,1.62,1.42);
    vec3 base=mix(deep,shallow,exp(-vec3(.11,.054,.042)*max(0.,depth)))*(.48+.52*light);
    // Trace the transmitted view to the relief, then back-project that
    // point toward the sun. The two rays have different incident angles.
    vec3 transmitted=refract(-viewDir,normal,.75);
    vec2 bend=transmitted.xz/max(.38,-transmitted.y);
    vec2 bed=p+bend*clamp(depth,0.,34.);
    float bedDepth=clamp(surface.y-floorHeight(bed),0.,34.);
    bed=p+bend*mix(clamp(depth,0.,34.),bedDepth,.64);
    vec3 sunRay=refract(-sunDir,vec3(0.,1.,0.),.75);
    vec2 source=bed+sunRay.xz*bedDepth/sunRay.y;
    float focused=texture2D(caustics,source/74.).r;
    vec2 secondary=mat2(.76,.65,-.65,.76)*source;
    float ripples=texture2D(caustics,secondary/31.+vec2(0.,time*.016)).r;
    float caustic=clamp(.66*focused+.34*ripples,0.,3.8);
    float focus=smoothstep(.15,1.8,bedDepth)*(1.-smoothstep(7.,26.,bedDepth));
    vec3 bedLight=skyColor*.34+sunlight*sunVisibility*max(.1,sunDir.y)*mix(.84,caustic,focus);
    vec3 bottom=texture2D(bedColor,bed/22.).rgb*bedLight;
    float path=bedDepth/max(.4,-transmitted.y);
    vec3 transmission=exp(-vec3(.21,.095,.065)*path/clarity);
    float visible=(1.-smoothstep(16.,32.,depth))*(1.-smoothstep(220.,1450.,distanceToEye));
    base=mix(base,bottom,transmission*visible);
    float spec=pow(max(0.,dot(reflectedRay,sunDir)),115.);
    vec3 color=mix(base,reflection,fresnel)+sunlight*spec*sunVisibility;
    float noise=ripple.w*.45+fine.z*.31;
    float breakers=1.-smoothstep(.35,2.6,depth+noise*2.);
    foam+=smoothstep(.48,.78,swell.w+noise*.6)*.32+breakers*smoothstep(.06,.35,noise+swell.w*.3);
    foam*=smoothstep(-.25,.48,noise+swell.z*.24+.1);
    color=mix(color,vec3(.77,.86,.92)*(skyColor*.55+sunlight*.24),clamp(foam,0.,.68));
    color=mix(color,fogColor,1.-exp(-distanceToEye*.00012));
    gl_FragColor=vec4(color,1.);
  }`;
const waveShader=`
  uniform vec4 waves[64],parameters[64];
  uniform float time;
  varying vec2 vUv;
  void main(){
    vec4 sum=vec4(0.);
    for(int i=0;i<64;i++){
      vec4 w=waves[i],q=parameters[i];
      float phase=dot(w.xy,vUv*512.)-w.z*time+q.x;
      float crest=sin(phase);
      sum.xy+=w.xy*w.w*cos(phase);
      sum.z+=crest*w.w;
      sum.w+=crest*q.y*w.w*length(w.xy);
    }
    gl_FragColor=sum;
  }`;

export class Ocean {
  readonly mesh:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  private target=new T.WebGLRenderTarget(640,360,{type:T.HalfFloatType});
  private field=new T.WebGLRenderTarget(192,192,{type:T.HalfFloatType,depthBuffer:false,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping});
  private mirror=new T.PerspectiveCamera();
  private waveQuad:FullScreenQuad;
  private wake=Array.from({length:16},()=>new T.Vector4());
  private last=-1;
  private spray:T.Points<T.BufferGeometry,T.PointsMaterial>;
  readonly light:WaterLight;
  private terrain:TerrainData;
  private direction=new T.Vector3();
  private side=new T.Vector3();
  private frames=0;
  constructor(course:Course,terrain:TerrainData,sky:Record<string,T.IUniform>,land:T.MeshStandardMaterial,bedColor:T.Texture){
    this.terrain=terrain;

    const spectrum=waveSpectrum(course.seed);
    const time={value:0};
    this.light=new WaterLight(this.field.texture,sky.sunDir,time);
    land.userData.waterSun=sky.sunlight;
    this.waveQuad=new FullScreenQuad(new T.ShaderMaterial({
      uniforms:{time,waves:{value:spectrum.map(w=>new T.Vector4(w.direction.x*w.k,w.direction.y*w.k,w.omega,w.amplitude))},
        parameters:{value:spectrum.map(w=>new T.Vector4(w.phase,w.steepness,0,0))}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:waveShader
    }));
    const material=new T.ShaderMaterial({uniforms:{
      time,reflectionReady:{value:0},waves:{value:this.field.texture},terrain:land.userData.elevationMap,shade:land.userData.survey,
      caustics:{value:this.light.texture},bedColor:{value:bedColor},clarity:{value:course.biome==='island'?1.35:course.biome==='arctic'?.72:1},mirror:{value:this.target.texture},
      reflectionMatrix:{value:new T.Matrix4()},wake:{value:this.wake},waterColor:{value:new T.Color(course.water)},
      sunDir:sky.sunDir,skyColor:sky.skyColor,sunlight:sky.sunlight,fogColor:sky.hazeColor
    },vertexShader:vertex,fragmentShader:fragment});
    const geometry=new T.PlaneGeometry(1,1,192,192);
    const pointsXZ=geometry.attributes.position;
    for(let i=0;i<pointsXZ.count;i++){
      const x=pointsXZ.getX(i)*2,z=pointsXZ.getY(i)*2;
      pointsXZ.setXY(i,x*(225+x*x*35000),z*(225+z*z*35000));
    }
    this.mesh=new T.Mesh(geometry,material);
    this.mesh.rotation.x=-Math.PI/2;
    this.mesh.frustumCulled=false;
    const points=new T.BufferGeometry();
    points.setAttribute('position',new T.BufferAttribute(new Float32Array(16*12*3),3));
    const spray=new T.PointsMaterial({color:0xc3e4ee,size:1.1,transparent:true,opacity:.43,depthWrite:false});
    spray.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
        'diffuseColor.a*=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));');
    };
    this.spray=new T.Points(points,spray);

    this.spray.frustumCulled=false;
    this.mesh.add(this.spray);
    this.spray.rotation.x=Math.PI/2;
    this.mesh.userData.dispose=()=>{
      this.light.dispose();this.target.dispose();this.field.dispose();
      this.waveQuad.material.dispose();this.waveQuad.dispose();
      this.spray.geometry.dispose();this.spray.material.dispose();
    };
  }
  lightAircraft(mesh:T.Group,wetness:number){
    const {x,y,z}=mesh.position;
    const {waterBounce,waterLight}=mesh.userData;
    mesh.userData.wetness.value=wetness;
    waterLight.value=this.light.texture;
    const strength=y<75?1-T.MathUtils.smoothstep(this.terrain.sample(x,z),-5,4):0;
    const light=this.mesh.material.uniforms;
    waterBounce.value.copy(light.sunlight.value).multiply(light.waterColor.value)
      .multiplyScalar(strength*(1-T.MathUtils.smoothstep(y,4,75))*.58);
  }
  disturb(position:T.Vector3,speed:number,time:number,dt:number) {
    for(const sample of this.wake){
      sample.z+=dt;sample.w*=Math.exp(-dt*.83);
    }
    if(position.y<31&&time-this.last>.065){
      this.last=time;
      this.wake.unshift(this.wake.pop()!.set(position.x,position.z,0,Math.min(1,speed/175)*Math.max(0,1-position.y/31)));
    }
    const attr=this.spray.geometry.attributes.position;
    let n=0;
    for(const [i,p] of this.wake.entries()){
      if(p.w<.15||p.z>.75)continue;
      for(let j=0;j<12;j++){
        const a=hash(i,j,73)*Math.PI*2, radius=6+p.z*18;
        attr.setXYZ(n++,p.x+Math.cos(a)*radius,p.z*(1-p.z/.8)*22*p.w,p.y+Math.sin(a)*radius);
      }
    }
    attr.needsUpdate=true;
    this.spray.geometry.setDrawRange(0,n);
  }
  draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera,sky:T.Mesh,quality:string){
    const old=renderer.getRenderTarget();
    const uniforms=this.mesh.material.uniforms;
    const cameraPos=camera.position;
    const mirror=this.mirror;
    camera.updateMatrixWorld();
    this.mesh.position.set(cameraPos.x,0,cameraPos.z);
    this.spray.position.set(-cameraPos.x,cameraPos.z,0);
    if(this.frames%2===0){
      renderer.setRenderTarget(this.field);
      this.waveQuad.render(renderer);
      this.light.draw(renderer);
    }
    const direction=camera.getWorldDirection(this.direction);
    const side=this.side.set(-direction.z,0,direction.x).normalize();
    // Test the forward sector for water before rendering a second scene.
    // Landlocked valleys can use the sky fallback until water is in view.
    let oceanVisible=cameraPos.y<140;
    for(let i=0;!oceanVisible&&i<7;i++){
      const d=180+i*460;
      for(let j=-1;j<=1;j++){
        const x=cameraPos.x+d*(direction.x+side.x*j*.58);
        const z=cameraPos.z+d*(direction.z+side.z*j*.58);
        if(this.terrain.sample(x,z)<12) oceanVisible=true;
      }
    }
    if(!oceanVisible)uniforms.reflectionReady.value=0;
    const skipMirror=this.frames++%2===1&&(cameraPos.y>=140||quality!=='high');
    if(skipMirror||cameraPos.y<0||!oceanVisible){
      renderer.setRenderTarget(old);
      return;
    }
    const width=quality==='high'?960:quality==='medium'?640:384;
    if(this.target.width!==width)this.target.setSize(width,Math.round(width/camera.aspect));
    mirror.position.copy(cameraPos);
    mirror.position.y*=-1;
    const forward=direction;
    forward.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);
    mirror.up.y*=-1;
    mirror.lookAt(mirror.position.clone().add(forward));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    // Render beyond the viewport to leave room for wave distortion.
    mirror.projectionMatrix.elements[0]*=.89;
    mirror.projectionMatrix.elements[5]*=.89;
    uniforms.reflectionMatrix.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    // Clip reflected geometry against the waterline, keeping the sky above it.
    const plane=new T.Plane(new T.Vector3(0,1,0),.1).applyMatrix4(mirror.matrixWorldInverse);
    const clip=new T.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const matrix=mirror.projectionMatrix.elements;
    const corner=new T.Vector4((Math.sign(clip.x)+matrix[8])/matrix[0],(Math.sign(clip.y)+matrix[9])/matrix[5],-1,(1+matrix[10])/matrix[14]);
    clip.multiplyScalar(2/clip.dot(corner));
    matrix[2]=clip.x;matrix[6]=clip.y;matrix[10]=clip.z+1;matrix[14]=clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    this.mesh.visible=false;
    sky.position.copy(mirror.position);
    const shadows=renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate=false;
    renderer.setRenderTarget(this.target);
    renderer.render(scene,mirror);
    uniforms.reflectionReady.value=1;
    renderer.shadowMap.autoUpdate=shadows;
    sky.position.copy(cameraPos);
    this.mesh.visible=true;
    renderer.setRenderTarget(old);
  }
}
