import * as T from 'three';
import { GRID, WORLD_SIZE } from './terrain';

export const side = GRID*4+1;
export const surfaceSize = GRID*2+1;
const spacing = WORLD_SIZE/(side-1);
const tiles = 24;
const cells = (side-1)/tiles;
const span = WORLD_SIZE/tiles;
const steps = [.25,.5,1,2,4,8,16];

export function decodeRelief(buffer:ArrayBuffer) {
  const bytes=side*side*2;
  if(buffer.byteLength!==bytes+surfaceSize**2*3) throw Error('Invalid relief layer');
  const delta = new Int16Array(buffer,0,side*side);
  const heights = new Float32Array(delta.length);
  for(let i=0;i<delta.length;i+=side){
    let h=0;
    for(let j=i;j<i+side;j++) heights[j]=(h+=delta[j])*.1;
  }
  return {heights,surface:new Uint8Array(buffer,bytes)};
}

export async function loadRelief(id:string) {
  const response=await fetch('/world/relief-'+id+'.bin');
  if(!response.ok||!response.body) throw Error('Missing visual terrain for '+id);
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  return decodeRelief(await new Response(stream).arrayBuffer());
}

export function elevation(heights:Float32Array,x:number,z:number) {
  const u=T.MathUtils.clamp((x+7500)/spacing,0,side-1.001);
  const v=T.MathUtils.clamp((z+7500)/spacing,0,side-1.001);
  const i=Math.floor(u)+Math.floor(v)*side;
  const a=u%1,b=v%1;
  return a+b<=1 ? heights[i]+a*(heights[i+1]-heights[i])+b*(heights[i+side]-heights[i]) :
    heights[i+side+1]+(1-a)*(heights[i+side]-heights[i+side+1])+(1-b)*(heights[i+1]-heights[i+side+1]);
}

// Adjacent patches share the same global lattice. Only odd vertices move
// during a transition. At a fine/coarse edge the fine midpoint lies exactly
// on the coarse segment, including on the diagonal of a parent triangle.
export const reliefVertex = `
  uniform highp sampler2D elevationMap, survey, stoneDetail;
  attribute vec4 edges;
  attribute vec2 refinement;
  varying vec3 land, landNormal, landMasks;
  float elevationAt(ivec2 p) {
    return texelFetch(elevationMap,clamp(p,ivec2(0),ivec2(1920)),0).r;
  }
  vec3 gradientAt(ivec2 p, int stride) {
    ivec2 x=ivec2(stride,0),z=x.yx;
    return normalize(vec3(elevationAt(p-x)-elevationAt(p+x),15.625*float(stride),
                          elevationAt(p-z)-elevationAt(p+z)));
  }
  float halfHeight(ivec2 halfGrid){
    ivec2 start=halfGrid/2;
    ivec2 cell=halfGrid%2;
    ivec2 end=start+cell;
    if(cell.x+cell.y==2){start.y++;end.y--;}
    float h=.5*(elevationAt(start)+elevationAt(end));
    if(cell.x+cell.y>0){
      float detail=textureLod(stoneDetail,vec2(halfGrid)*3.90625/24.,3.).a-.5;
      h+=detail*.85*smoothstep(8.,32.,h);
    }
    return h;
  }
`;
export const displacement = `
  land=(instanceMatrix*vec4(position,1.)).xyz;
  ivec2 quarterGrid=ivec2(round((land.xz+7500.)/1.953125));
  ivec2 halfGrid=quarterGrid/2;
  ivec2 p=halfGrid/2;
  int stride=max(1,int(refinement.x));
  vec2 uv=position.xz/625.;
  float blend=max(refinement.y,max(max(edges.x*(1.-smoothstep(0.,.12,uv.x)),
                                        edges.y*(1.-smoothstep(0.,.12,uv.y))),
                                     max(edges.z*smoothstep(.88,1.,uv.x),edges.w*smoothstep(.88,1.,uv.y))));
  ivec2 odd=(p/stride)%2;
  ivec2 offset=odd*stride;
  if(odd.x+odd.y==2) offset.y=-offset.y;
  float mid=.5*(elevationAt(p-offset)+elevationAt(p+offset));
  land.y=mix(elevationAt(p),mid,blend);
  if(refinement.x<1.){
    ivec2 subcell=halfGrid%2;
    ivec2 start=p;
    ivec2 end=p+subcell;
    if(subcell.x+subcell.y==2){start.y++;end.y--;}
    land.y=.5*(elevationAt(start)+elevationAt(end));
    land.y=mix(halfHeight(halfGrid),land.y,blend);
    if(refinement.x<.5){
      ivec2 quarter=quarterGrid%2;
      ivec2 a=halfGrid,b=halfGrid+quarter;
      if(quarter.x+quarter.y==2){a.y++;b.y--;}
      land.y=.5*(halfHeight(a)+halfHeight(b));
      if(quarter.x+quarter.y>0){
        float grain=textureLod(stoneDetail,vec2(quarterGrid)*1.953125/11.,2.).a-.5;
        land.y+=grain*.36*smoothstep(8.,32.,land.y)*(1.-blend);
      }
    }
  }
  transformed.y=land.y;
  landNormal=gradientAt(p,stride);
  if(blend>0.&&refinement.x>=1.) landNormal=normalize(mix(landNormal,gradientAt(p,stride*2),blend));
  landMasks=texture2D(survey,(land.xz/15000.+.5)*960./961.+.5/961.).rgb;
`;

export function reliefMesh({heights,surface}:ReturnType<typeof decodeRelief>,material:T.MeshStandardMaterial) {
  const root=new T.Group();
  const map=new T.DataTexture(heights,side,side,T.RedFormat,T.FloatType);
  map.needsUpdate=true;
  const bytes=new Uint8Array(surfaceSize**2*4);
  for(let i=0;i<surfaceSize**2;i++){
    bytes[4*i]=surface[3*i];
    bytes[4*i+1]=surface[3*i+1];
    bytes[4*i+2]=surface[3*i+2];
    bytes[4*i+3]=255;
  }
  const survey=new T.DataTexture(bytes,surfaceSize,surfaceSize);
  survey.minFilter=survey.magFilter=T.LinearFilter;
  survey.needsUpdate=true;
  material.userData.elevationMap={value:map};
  material.userData.survey={value:survey};
  material.userData.shade=survey;
  const count=tiles*tiles;
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
  depth.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{elevationMap:material.userData.elevationMap,
      survey:material.userData.survey,stoneDetail:material.userData.stoneDetail});
    shader.vertexShader=reliefVertex+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+displacement);
  };
  const patches=Array.from({length:count},(_,i)=>{
    const x=i%tiles,z=Math.floor(i/tiles);
    let min=Infinity,max=-Infinity,error=0;
    for(let b=0;b<=cells;b+=4)for(let a=0;a<=cells;a+=4){
      const k=(z*cells+b)*side+x*cells+a;
      const h=heights[k];
      min=Math.min(min,h);
      max=Math.max(max,h);
      if(a>0&&a<cells)error=Math.max(error,Math.abs(h-(heights[k-4]+heights[k+4])*.5));
      if(b>0&&b<cells)error=Math.max(error,Math.abs(h-(heights[k-4*side]+heights[k+4*side])*.5));
    }
    return {x:x*span-7500,z:z*span-7500,min,max,error,level:0,morph:0};
  });
  const batches=steps.map(step=>{
    const geo=new T.PlaneGeometry(span,span,cells/step,cells/step);
    geo.rotateX(-Math.PI/2);
    geo.translate(span/2,0,span/2);
    const edges=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
    const refinement=new T.InstancedBufferAttribute(new Float32Array(count*2),2);
    geo.setAttribute('edges',edges);
    geo.setAttribute('refinement',refinement);
    const mesh=new T.InstancedMesh(geo,material,count);
    mesh.frustumCulled=false;
    mesh.castShadow=true;
    mesh.customDepthMaterial=depth;
    mesh.receiveShadow=true;
    root.add(mesh);
    return {mesh,edges,refinement};
  });
  const matrix=new T.Matrix4();
  const index=(i:number,d:number)=>patches[i+d];
  const frustum=new T.Frustum();
  const projection=new T.Matrix4();
  const bounds=new T.Box3();
  const update=(camera:T.PerspectiveCamera,velocity?:T.Vector3,aircraft?:T.Vector3)=>{
    const eye=camera.position;
    // The full landscape casts through the horizon sweep. The aircraft light
    // covers just 26 m, so only submit near tiles to that extra depth pass.
    const castsNear=aircraft!==undefined&&aircraft.y-elevation(heights,aircraft.x,aircraft.z)<65;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const scale=1/Math.tan(camera.fov*Math.PI/360);
    for(const p of patches){
      const dx=Math.max(0,p.x-eye.x,eye.x-p.x-span);
      const dz=Math.max(0,p.z-eye.z,eye.z-p.z-span);
      const dy=Math.max(0,p.min-eye.y,eye.y-p.max);
      const ahead=velocity?Math.max(0,(p.x+span/2-eye.x)*velocity.x+(p.z+span/2-eye.z)*velocity.z):0;
      const distance=Math.sqrt(dx*dx+dz*dz+dy*dy)-Math.min(170,ahead/4600);
      const error=Math.min(1.85,1.03+p.error/64);
      const lod=distance<140?T.MathUtils.smoothstep(distance,30,140):
        distance<460?1+T.MathUtils.smoothstep(distance,140,460):
        2+Math.log2(Math.max(1,distance/(1050*error*scale)));
      p.level=Math.min(steps.length-1,Math.floor(lod));
      p.morph=p.level===steps.length-1?0:T.MathUtils.smoothstep(lod-p.level,.45,1);
    }
    // Limit the difference across every shared edge to one subdivision.
    for(let i=0;i<count;i++){
      const p=patches[i];
      if(i%tiles)p.level=Math.min(p.level,index(i,-1).level+1);
      if(i>=tiles)p.level=Math.min(p.level,index(i,-tiles).level+1);
    }
    for(let i=count-1;i>=0;i--){
      const p=patches[i];
      if(i%tiles!==tiles-1)p.level=Math.min(p.level,index(i,1).level+1);
      if(i<count-tiles)p.level=Math.min(p.level,index(i,tiles).level+1);
    }
    for(const b of batches)b.mesh.count=0;
    for(let i=0;i<count;i++){
      const p=patches[i],b=batches[p.level];
      bounds.min.set(p.x,p.min-25,p.z);
      bounds.max.set(p.x+span,p.max+25,p.z+span);
      // Keep the underside of the view for water reflections.
      if(!frustum.intersectsBox(bounds)){
        bounds.min.y=-p.max-25;
        bounds.max.y=-p.min+25;
        if(!frustum.intersectsBox(bounds))continue;
      }
      const k=b.mesh.count++;
      const edge=(other:typeof p)=>other.level>p.level?1:other.level<p.level?0:Math.max(p.morph,other.morph);
      b.mesh.setMatrixAt(k,matrix.makeTranslation(p.x,0,p.z));
      b.refinement.setXY(k,steps[p.level],p.morph);
      b.edges.setXYZW(k,i%tiles?edge(index(i,-1)):0,i>=tiles?edge(index(i,-tiles)):0,
        i%tiles!==tiles-1?edge(index(i,1)):0,i<count-tiles?edge(index(i,tiles)):0);
    }
    for(const b of batches){
      b.mesh.castShadow=castsNear&&b!==batches[batches.length-1];
      b.mesh.instanceMatrix.needsUpdate=true;
      b.edges.needsUpdate=b.refinement.needsUpdate=true;
    }
  };
  root.userData.dispose=()=>{map.dispose();survey.dispose();depth.dispose()};
  // Sample the displayed triangle at the placement anchor. The fine
  // subdivisions contribute less than half a metre of extra displacement.
  const groundAt=(x:number,z:number)=>{
    const u=T.MathUtils.clamp((x+7500)/spacing,0,side-1.001);
    const v=T.MathUtils.clamp((z+7500)/spacing,0,side-1.001);
    const patch=patches[Math.floor(v/cells)*tiles+Math.floor(u/cells)];
    const step=Math.max(1,steps[patch.level]);
    const triangle=(stride:number)=>{
      const a=Math.floor(u/stride)*stride,b=Math.floor(v/stride)*stride;
      const s=(u-a)/stride,t=(v-b)/stride;
      const i=b*side+a,dz=stride*side;
      const h=heights[i],right=heights[i+stride],down=heights[i+dz],corner=heights[i+stride+dz];
      return s+t<=1?h+s*(right-h)+t*(down-h):corner+(1-s)*(down-corner)+(1-t)*(right-corner);
    };
    const h=triangle(step);
    return patch.morph>0?T.MathUtils.lerp(h,triangle(step*2),patch.morph):h;
  };
  return {root,update,groundAt};
}
