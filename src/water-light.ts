import * as T from 'three';

// Project a periodic patch of the animated wave field onto a shallow bed.
// Additive blending lets overlapping rays concentrate light at the folds.
const vertex=`
  uniform sampler2D waves;
  uniform vec3 sunDir;
  uniform float time;
  varying vec2 source;
  void main(){
    // Extend across the edges to let rays wrap into the adjacent tile.
    source=uv*1.16-.08;
    vec2 uv0=source+vec2(time*.008,0.);
    vec2 deltaUV=vec2(.009,0.);
    vec2 slope=texture2D(waves,uv0).xy*.4;
    slope+=.15*(texture2D(waves,uv0+deltaUV).xy+texture2D(waves,uv0-deltaUV).xy+
                texture2D(waves,uv0+deltaUV.yx).xy+texture2D(waves,uv0-deltaUV.yx).xy);
    vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
    vec3 ray=refract(-sunDir,normal,.75);
    vec3 flatRay=refract(-sunDir,vec3(0.,1.,0.),.75);
    vec2 delta=ray.xz/max(.25,-ray.y)-flatRay.xz/max(.25,-flatRay.y);
    gl_Position=vec4((source+delta*(8./74.))*2.-1.,0.,1.);
  }`;
const fragment=`
  varying vec2 source;
  void main(){
    // Source area per receiver pixel measures the local concentration.
    vec2 x=dFdx(source)*256.,y=dFdy(source)*256.;
    float energy=abs(x.x*y.y-x.y*y.x);
    gl_FragColor=vec4(vec3(min(energy,5.)),1.);
  }`;

export class WaterLight {
  private target=new T.WebGLRenderTarget(256,256,{
    type:T.HalfFloatType,depthBuffer:false,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  });
  readonly texture=this.target.texture;
  private scene=new T.Scene();
  private camera=new T.Camera();
  private grid:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;

  constructor(waves:T.Texture,sunDir:T.IUniform,time:T.IUniform){
    this.scene.background=new T.Color(0);
    const material=new T.ShaderMaterial({
      uniforms:{waves:{value:waves},sunDir,time},vertexShader:vertex,fragmentShader:fragment,
      side:T.DoubleSide,forceSinglePass:true,transparent:true,blending:T.AdditiveBlending,
      depthTest:false,depthWrite:false
    });
    this.grid=new T.Mesh(new T.PlaneGeometry(1,1,192,192),material);
    this.grid.frustumCulled=false;
    this.scene.add(this.grid);
  }
  draw(renderer:T.WebGLRenderer){
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene,this.camera);
  }
  dispose(){
    this.target.dispose();
    this.grid.geometry.dispose();
    this.grid.material.dispose();
  }
}
