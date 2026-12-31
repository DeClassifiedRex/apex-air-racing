import * as T from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { heightTexture, type TerrainData } from './terrain';

const vertexShader='varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}';
const shared=`
  varying vec2 uv0;
  uniform sampler2D depth;
  uniform vec2 clipRange;
  float meters(vec2 uv){
    float d=texture2D(depth,uv).r;
    return clipRange.x*clipRange.y/max(.001,clipRange.y-d*(clipRange.y-clipRange.x));
  }`;
const scatter=shared+`
  uniform mat4 inverseProjection,worldMatrix;
  uniform sampler3D noiseVolume;
  uniform sampler2D landHeight;
  uniform vec3 eye,skyColor,hazeColor,sunlight,sunDir,cloudCenter;
  uniform float time,cloudCover,cloudSteps,night;
  uniform float weatherFog;
  uniform vec4 trail[12];
  float density(vec3 world,float local){
    vec3 p=world-vec3(3.5,0.,1.3)*time;
    vec3 uv=p/3100.;
    vec2 shape=texture(noiseVolume,uv).rg;
    vec3 warp=vec3(shape.y,shape.x,shape.y-shape.x)*.085;
    float weather=texture(noiseVolume,uv*.24).r;
    float fine=texture(noiseVolume,uv*4.+warp).g;
    float base=shape.x*.65+weather*.24+fine*.11;
    float height=smoothstep(1830.,2070.,world.y)*(1.-smoothstep(2560.,2960.,world.y));
    float body=smoothstep(.51-cloudCover*.07,.71,base)*height;
    if(local>.5){
      float radius=length((p-cloudCenter)/vec3(590.,185.,570.));
      body+=smoothstep(.44,.65,base)*(1.-smoothstep(.20,1.06,radius));
      for(int i=0;i<12;i++){
        vec4 gap=trail[i];
        float d=distance(p,gap.xyz);
        body*=1.-gap.w*(1.-smoothstep(13.,48.,d+fine*9.));
      }
    }
    return body;
  }
  float visible(vec3 p) {
    float v=1.;
    for(int j=0;j<5;j++){
      float d=85.*exp2(float(j));
      vec3 q=p+sunDir*d;
      float h=texture2D(landHeight,q.xz/15000.+.5).r;
      v*=smoothstep(-65.,95.,q.y-h);
    }
    return v;
  }
  void main(){
    vec4 view=inverseProjection*vec4(uv0*2.-1.,1.,1.);
    vec3 ray=normalize(mat3(worldMatrix)*view.xyz);
    float farPlane=meters(uv0);
    float travel=min(18000.,farPlane*length(view.xyz)/max(.001,-view.z));
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    float cosine=dot(ray,sunDir);
    float phase=.75*(1.+cosine*cosine);
    float mie=.065/pow(max(.06,1.55-1.47*cosine),1.5);
    float trans=1.;
    vec3 radiance=vec3(0.);
    if(farPlane<20000.){
      float interval=travel/6.;
      for(int i=0;i<6;i++){
        vec3 p=eye+ray*(float(i)+jitter)*interval;
        float air=exp(-max(0.,p.y)*.00045);
        float valley=exp(-max(0.,p.y)*.0022);
        float mist=weatherFog*(.28+.72*exp(-max(0.,p.y)*.0013));
        float extinction=(air*.000039+valley*.00006+mist)*interval;
        float fraction=1.-exp(-extinction);
        vec3 lit=hazeColor*(.44+.24*phase)+sunlight*mie*.1*visible(p);
        lit=mix(lit,hazeColor*.82,clamp(weatherFog*1200.,0.,1.));
        radiance+=lit*trans*fraction;
        trans*=1.-fraction;
      }
    }
    if(cloudCover>.01){
      float inv=1./(abs(ray.y)<.001?.001:ray.y);
      float a=(1830.-eye.y)*inv,b=(2960.-eye.y)*inv;
      float near=max(0.,min(a,b)),far=min(travel,max(a,b));
      if(eye.y>1830.&&eye.y<2960.)near=0.;
      vec3 delta=cloudCenter+vec3(3.5,0.,1.3)*time-eye;
      float closest=dot(delta,ray);
      float offset=length(delta-closest*ray);
      float local=offset<660.&&closest>-660.&&closest<travel+660.?1.:0.;
      if(local>.5){
        float begin=max(0.,closest-660.);
        float end=min(travel,closest+660.);
        float stepSize=max(0.,end-begin)/10.;
        for(int i=0;i<10;i++){
          vec3 p=eye+ray*(begin+(float(i)+jitter)*stepSize);
          float d=density(p,1.);
          float alpha=1.-exp(-d*stepSize*.0045);
          vec3 glow=skyColor*.55+hazeColor*.42+sunlight*.13;
          radiance+=trans*glow*alpha;
          trans*=1.-alpha;
        }
      }
      float start=near;
      float stop=far;
      float interval=min(540.,max(0.,stop-start)/cloudSteps);
      if(interval>0.){
        for(int i=0;i<24;i++){
          if(float(i)>=cloudSteps||trans<.025)break;
          vec3 p=eye+ray*(start+(float(i)+jitter)*interval);
          float d=density(p,0.);
          if(d<.005)continue;
          float shade=density(p+sunDir*90.,0.)+density(p+sunDir*320.,0.);
          vec3 ambient=(skyColor*.52+hazeColor*.43)*(.6+.3*(1.-night));
          vec3 light=ambient+sunlight*(.16+mie*.085)*exp(-shade*1.65);
          float alpha=1.-exp(-d*interval*.0034);
          radiance+=trans*alpha*light;
          trans*=1.-alpha;
        }
      }
    }
    gl_FragColor=vec4(radiance,trans);
  }`;
const composite=shared+`
  uniform sampler2D color,air;
  uniform vec2 pixel;
  void main(){
    float d=meters(uv0);
    vec4 accum=vec4(0.);
    float total=0.;
    for(int i=0;i<4;i++){
      vec2 offset=(vec2(float(i%2),float(i/2))-.5)*pixel;
      float w=1./(1.+abs(meters(uv0+offset)-d)/max(4.,d*.035));
      accum+=texture2D(air,uv0+offset)*w;
      total+=w;
    }
    accum/=total;
    vec3 base=texture2D(color,uv0).rgb;
    if(!all(lessThan(abs(base),vec3(64.))))base=texture2D(color,uv0+pixel).rgb;
    if(!all(lessThan(abs(accum),vec4(64.))))accum=vec4(0.,0.,0.,1.);
    gl_FragColor=vec4(clamp(base*accum.a+accum.rgb,0.,48.),1.);
  }`;

export class AtmospherePass extends Pass {
  private target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  private raymarch:FullScreenQuad;
  private composite:FullScreenQuad;
  private depth={value:null as T.DepthTexture|null};
  private clipRange={value:new T.Vector2()};
  private trail=Array.from({length:12},()=>new T.Vector4());
  private last=-1;
  private height?:T.DataTexture;
  private center=new T.Vector3();
  private pixel=new T.Vector2();
  private sky!:Record<string,T.IUniform>;
  readonly weatherFog={value:0};
  constructor(private camera:T.PerspectiveCamera,noise:Uint8Array){
    super();
    const volume=new T.Data3DTexture(noise,64,64,64);
    volume.format=T.RGFormat;
    volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping;
    volume.magFilter=volume.minFilter=T.LinearFilter;
    volume.needsUpdate=true;
    this.raymarch=new FullScreenQuad(new T.ShaderMaterial({
      uniforms:{depth:this.depth,clipRange:this.clipRange,noiseVolume:{value:volume},weatherFog:this.weatherFog,
        landHeight:{value:null},eye:{value:camera.position},inverseProjection:{value:camera.projectionMatrixInverse},
        worldMatrix:{value:camera.matrixWorld},cloudCenter:{value:this.center},trail:{value:this.trail}},
      vertexShader,fragmentShader:scatter,depthTest:false,depthWrite:false
    }));
    this.composite=new FullScreenQuad(new T.ShaderMaterial({
      uniforms:{depth:this.depth,clipRange:this.clipRange,color:{value:null},air:{value:this.target.texture},pixel:{value:this.pixel}},

      vertexShader,fragmentShader:composite,depthTest:false,depthWrite:false
    }));
  }
  setCourse(terrain:TerrainData,sky:Record<string,T.IUniform>){
    this.sky=sky;
    this.height?.dispose();
    this.height=heightTexture(terrain);
    Object.assign((this.raymarch.material as T.ShaderMaterial).uniforms,sky,{landHeight:{value:this.height}});
    this.center.copy(terrain.route.getPointAt(.31));
    this.last=-1;
    this.trail.forEach(p=>p.set(0,0,0,0));
  }
  disturb(jet:T.Vector3,dt:number){
    for(const p of this.trail)p.w=Math.max(0,p.w-dt*.68);
    const time=this.sky.time.value;
    if(time-this.last<.07)return;
    this.last=time;
    const x=jet.x-time*3.5,z=jet.z-time*1.3;
    if(Math.hypot(x-this.center.x,jet.y-this.center.y,z-this.center.z)>720)return;
    this.trail.unshift(this.trail.pop()!.set(x,jet.y,z,1));
  }
  setSize(width:number,height:number){
    this.target.setSize(Math.ceil(width/2),Math.ceil(height/2));
    this.pixel.set(1/width,1/height);
  }
  render(renderer:T.WebGLRenderer,write:T.WebGLRenderTarget,read:T.WebGLRenderTarget){
    this.depth.value=read.depthTexture;
    this.clipRange.value.set(this.camera.near,this.camera.far);
    renderer.setRenderTarget(this.target);
    this.raymarch.render(renderer);
    (this.composite.material as T.ShaderMaterial).uniforms.color.value=read.texture;
    renderer.setRenderTarget(write);
    this.composite.render(renderer);
  }
}


