import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const vertexShader='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// Reproject the depth buffer into the previous camera. The aircraft's own
// motion is removed around its projected footprint to keep it sharp in chase.
const velocity=`
  varying vec2 vUv;
  uniform sampler2D depth;
  uniform mat4 inverseViewProjection,previous;
  uniform vec4 aircraft;
  uniform vec2 airspeed,clipRange;
  uniform float enabled;
  void main(){
    float z=texture2D(depth,vUv).r;
    float d=clipRange.x*clipRange.y/max(.001,clipRange.y-z*(clipRange.y-clipRange.x));
    vec4 pos=inverseViewProjection*vec4(vUv*2.-1.,z*2.-1.,1.);
    vec4 old=previous*pos;
    vec2 delta=(vUv-.5)-old.xy/max(.00001,old.w)*.5;
    float hull=(1.-smoothstep(.15,.3,length((vUv-aircraft.xy)*vec2(1.6,1.))))*
      (1.-smoothstep(8.,19.,abs(d-aircraft.z)));
    vec2 velocity=mix(delta,airspeed,hull)*enabled;
    velocity*=min(1.,.018/max(.00001,length(velocity)));
    gl_FragColor=vec4(velocity,min(65000.,d),1.);
  }`;
const bloom=`
  uniform sampler2D image;
  uniform vec2 pixel;
  varying vec2 vUv;
  void main(){
    vec3 sum=vec3(0.);
    for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
      vec3 c=texture2D(image,vUv+pixel*vec2(float(i),float(j))).rgb;
      if(!all(lessThan(abs(c),vec3(64.))))continue;
      float brightness=max(c.r,max(c.g,c.b));
      sum+=c*smoothstep(1.1,2.6,brightness)*.04;
    }
    gl_FragColor=vec4(sum,1.);
  }`;
const finish=`
  uniform sampler2D tDiffuse,velocityMap,glow;
  uniform float heat,heatTime;
  uniform float rain,rainTime;
  uniform vec2 rainDirection;
  uniform vec2 nozzle,pixel;
  varying vec2 vUv;
  float dropHash(vec2 q){
    vec3 p=fract(vec3(q.xyx)*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float showers(vec2 uv,float layer){
    vec2 pos=uv*vec2(pixel.y/pixel.x,1.);
    pos.x+=pos.y*rainDirection.x;
    pos.y+=rainTime*(1.3+layer*.64);
    vec2 grid=pos*vec2(148.,8.)/(1.+layer*.52);
    vec2 id=floor(grid);
    float seed=dropHash(id+layer*13.);
    vec2 center=vec2(.15+.7*seed,.22+.56*dropHash(id+11.));
    vec2 d=fract(grid)-center;
    float width=.065+.04*seed;
    float tail=1.-smoothstep(.005,.09+seed*.17,abs(d.y));
    float body=1.-smoothstep(width,width+.09,abs(d.x));
    return body*tail*smoothstep(.67,.88,seed);
  }
  void main(){
    vec2 p=vUv;
    if(heat>.001){
      vec2 d=(p-nozzle)*vec2(1.78,1.);
      float air=exp(-dot(d,d)*170.)*smoothstep(-.15,.02,-d.y);
      p+=air*heat*.002*vec2(sin(p.y*470.+heatTime*19.),cos(p.x*340.-heatTime*13.));
    }
    vec3 motion=texture2D(velocityMap,p).xyz;
    vec3 col=texture2D(tDiffuse,p).rgb;
    if(length(motion.xy)>.00035){
      float total=1.;
      for(int i=1;i<=6;i++){
        vec2 uv=p-motion.xy*(float(i)/6.);
        float d=texture2D(velocityMap,uv).z;
        float weight=1.-smoothstep(.018,.1,abs(d-motion.z)/max(1.,motion.z));
        col+=texture2D(tDiffuse,uv).rgb*weight;
        total+=weight;
      }
      col/=total;
    }
    float edge=smoothstep(.34,.72,length(p-.5));
    vec2 prism=(p-.5)*pixel*edge*.65;
    col.r=mix(col.r,texture2D(tDiffuse,p+prism).r,edge*.45);
    col.b=mix(col.b,texture2D(tDiffuse,p-prism).b,edge*.45);
    col+=texture2D(glow,p).rgb*.115;
    if(rain>.001){
      float drops=showers(p,0.)*.45+showers(p+.17,1.)*.28+showers(p+.08,2.)*.16;
      float visibility=smoothstep(1.5,18.,motion.z);
      col+=rain*visibility*drops*vec3(.84,.9,1.)*(.22+.26*min(1.,col.g));
    }
    float luma=dot(col,vec3(.2126,.7152,.0722));
    col*=mix(vec3(.97,1.,1.035),vec3(1.035,1.,.975),smoothstep(.1,.9,luma));
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    gl_FragColor=vec4(max(vec3(0.),col*(1.-edge*.12)+(grain-.5)*.002),1.);
    #include <tonemapping_fragment>
    // Grade the complete linear image after the filmic shoulder. Preserve
    // bright glints and keep the shadow floor black across all weather.
    float value=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
    float chroma=1.18-.12*smoothstep(.6,1.,value);
    vec3 vivid=mix(vec3(value),gl_FragColor.rgb,chroma);
    vec3 contrasted=vivid+vivid*(1.-vivid)*(vivid-.42)*.38;
    // Keep moonlit detail above black even in the darkest fjords.
    contrasted+=vivid*(1.-smoothstep(.0,.14,value))*.24;
    gl_FragColor.rgb=clamp((contrasted-.0018)*1.002,0.,1.);
    #include <colorspace_fragment>
  }`;

export class FinishPass extends ShaderPass {
  private motionBuffer=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  private bloomBuffer=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  private motionQuad:FullScreenQuad;
  private bloomQuad:FullScreenQuad;
  private previous=new T.Matrix4();
  private matrix=new T.Matrix4();
  private last=new T.Vector2();
  private initialized=false;
  private velocityUniforms={
    depth:{value:null as T.DepthTexture|null},inverseViewProjection:{value:new T.Matrix4()},
    previous:{value:this.previous},aircraft:{value:new T.Vector4()},airspeed:{value:new T.Vector2()},
    clipRange:{value:new T.Vector2()},enabled:{value:0}
  };
  constructor(private camera:T.PerspectiveCamera){
    super(new T.ShaderMaterial({uniforms:{
      tDiffuse:{value:null},velocityMap:{value:null},glow:{value:null},heat:{value:0},heatTime:{value:0},
      rain:{value:0},rainTime:{value:0},rainDirection:{value:new T.Vector2()},
      nozzle:{value:new T.Vector2()},pixel:{value:new T.Vector2()}
    },vertexShader,fragmentShader:finish,depthWrite:false,depthTest:false}));
    this.uniforms.velocityMap.value=this.motionBuffer.texture;
    this.uniforms.glow.value=this.bloomBuffer.texture;
    this.motionQuad=new FullScreenQuad(new T.ShaderMaterial({uniforms:this.velocityUniforms,vertexShader,fragmentShader:velocity}));
    this.bloomQuad=new FullScreenQuad(new T.ShaderMaterial({uniforms:{image:{value:null},pixel:{value:new T.Vector2()}},vertexShader,fragmentShader:bloom}));
  }
  setSize(width:number,height:number){
    this.motionBuffer.setSize(Math.ceil(width/2),Math.ceil(height/2));
    this.bloomBuffer.setSize(Math.ceil(width/6),Math.ceil(height/6));
    this.uniforms.pixel.value.set(1/width,1/height);
    (this.bloomQuad.material as T.ShaderMaterial).uniforms.pixel.value.set(2/width,2/height);
  }
  resetHistory(){this.initialized=false;}
  update(jet:T.Vector3,enabled:boolean){
    const u=this.velocityUniforms;
    this.matrix.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
    u.inverseViewProjection.value.copy(this.matrix).invert();
    u.clipRange.value.set(this.camera.near,this.camera.far);
    const p=jet.clone().project(this.camera);
    const x=p.x*.5+.5,y=p.y*.5+.5;
    u.aircraft.value.set(x,y,jet.distanceTo(this.camera.position),0);
    u.airspeed.value.set(x-this.last.x,y-this.last.y);
    this.last.set(x,y);
    u.enabled.value=enabled&&this.initialized?.52:0;
    this.initialized=enabled;
  }
  render(renderer:T.WebGLRenderer,write:T.WebGLRenderTarget,read:T.WebGLRenderTarget){
    this.velocityUniforms.depth.value=write.depthTexture;
    renderer.setRenderTarget(this.motionBuffer);
    this.motionQuad.render(renderer);
    this.previous.copy(this.matrix);
    (this.bloomQuad.material as T.ShaderMaterial).uniforms.image.value=read.texture;
    renderer.setRenderTarget(this.bloomBuffer);
    this.bloomQuad.render(renderer);
    super.render(renderer,write,read,0,false);
  }
}


