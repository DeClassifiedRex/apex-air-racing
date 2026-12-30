import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { hash, heightTexture, type TerrainData } from './terrain';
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
  uniform sampler2D waves,mirror,terrain;
  uniform vec3 sunDir,skyColor,sunlight,fogColor,waterColor;
  uniform vec4 wake[16];
  uniform float time,reflectionReady;
  void main(){
    vec2 p=surface.xz;
    vec3 viewDir=normalize(cameraPosition-surface);
    vec4 swell=texture2D(waves,p/512.);
    vec4 ripple=texture2D(waves,p/74.+vec2(time*.008,0.));
    vec2 slope=(swell.xy+ripple.xy*.53)*mix(1.,.22,smoothstep(150.,2300.,length(cameraPosition-surface)));
    vec2 uv=p/15000.+.5;
    float depth=surface.y-texture2D(terrain,uv).r;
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
    vec2 uvMirror=reflected.xy/reflected.w*.5+.5;
    vec3 sky=mix(fogColor,skyColor,max(0.,reflect(-viewDir,normal).y));
    vec3 scenery=texture2D(mirror,clamp(uvMirror+slope*.084,.002,.998)).rgb;
    float edge=1.-smoothstep(.46,.52,max(abs(uvMirror.x-.5),abs(uvMirror.y-.5)));
    vec3 reflection=mix(sky,scenery,edge*reflectionReady);
    float fresnel=.025+.975*pow(1.-max(0.,dot(normal,viewDir)),5.);
    float light=clamp(dot(normal,sunDir),.05,1.);
    vec3 deep=waterColor*vec3(.12,.46,.75);
    vec3 shallow=waterColor*vec3(.70,2.1,1.56);
    vec3 absorption=exp(-vec3(.18,.076,.044)*max(0.,depth));
    vec3 base=mix(deep,shallow,absorption)*(.53+.47*light);
    float spec=pow(max(0.,dot(reflect(-viewDir,normal),sunDir)),110.);
    vec3 color=mix(base,reflection,fresnel)+sunlight*spec*.95;
    float noise=ripple.w*.45+texture2D(waves,p/23.+time*.013).z*.38;
    float breakers=1.-smoothstep(1.,12.,depth+noise*10.);
    foam+=smoothstep(.25,.63,swell.w+noise*.6)*.4+breakers*smoothstep(-.2,.36,noise+swell.w*.3);
    foam*=smoothstep(-.4,.48,noise+swell.z*.24+.1);
    color=mix(color,vec3(.77,.86,.92)*(.28+sunlight*.24),clamp(foam,0.,.8));
    color=mix(color,fogColor,1.-exp(-length(cameraPosition-surface)*.00012));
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
  private height:T.DataTexture;
  private terrain:TerrainData;
  private direction=new T.Vector3();
  private side=new T.Vector3();
  private frames=0;
  constructor(course:Course,terrain:TerrainData,sky:Record<string,T.IUniform>){
    this.terrain=terrain;
    this.height=heightTexture(terrain);
    const spectrum=waveSpectrum(course.seed);
    const time={value:0};
    this.waveQuad=new FullScreenQuad(new T.ShaderMaterial({
      uniforms:{time,waves:{value:spectrum.map(w=>new T.Vector4(w.direction.x*w.k,w.direction.y*w.k,w.omega,w.amplitude))},
        parameters:{value:spectrum.map(w=>new T.Vector4(w.phase,w.steepness,0,0))}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:waveShader
    }));
    const material=new T.ShaderMaterial({uniforms:{
      time,reflectionReady:{value:0},waves:{value:this.field.texture},terrain:{value:this.height},mirror:{value:this.target.texture},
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
      this.height.dispose();this.target.dispose();this.field.dispose();
      this.waveQuad.material.dispose();this.waveQuad.dispose();
      this.spray.geometry.dispose();this.spray.material.dispose();
    };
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
  draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera,sky:T.Mesh){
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
    if(this.frames++%2===1||cameraPos.y<0||!oceanVisible){
      renderer.setRenderTarget(old);
      return;
    }
    mirror.position.copy(cameraPos);
    mirror.position.y*=-1;
    const forward=direction;
    forward.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);
    mirror.up.y*=-1;
    mirror.lookAt(mirror.position.clone().add(forward));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    uniforms.reflectionMatrix.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    // Clip reflected geometry against the waterline, keeping the sky above it.
    const plane=new T.Plane(new T.Vector3(0,1,0),.1).applyMatrix4(mirror.matrixWorldInverse);
    const clip=new T.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const matrix=mirror.projectionMatrix.elements;
    const corner=new T.Vector4((Math.sign(clip.x)+matrix[8])/matrix[0],(Math.sign(clip.y)+matrix[9])/matrix[5],-1,(1+matrix[10])/matrix[14]);
    clip.multiplyScalar(2/clip.dot(corner));
    matrix[2]=clip.x;matrix[6]=clip.y;matrix[10]=clip.z+1;matrix[14]=clip.w;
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


