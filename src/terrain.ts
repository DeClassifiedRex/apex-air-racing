import * as THREE from 'three';
import type { Course } from './data';

export const WORLD_SIZE = 15000;
export const GRID = 480;
const fract = (x:number) => x-Math.floor(x);
const mix = (a:number,b:number,t:number)=>a+(b-a)*t;
export function hash(x:number,y:number,seed:number) { return fract(Math.sin(x*127.1+y*311.7+seed*19.19)*43758.5453); }
export function noise(x:number,y:number,seed:number) {
  const ix=Math.floor(x), iy=Math.floor(y); let u=fract(x),v=fract(y);
  u=u*u*(3-2*u);v=v*v*(3-2*v);
  return mix(mix(hash(ix,iy,seed),hash(ix+1,iy,seed),u),mix(hash(ix,iy+1,seed),hash(ix+1,iy+1,seed),u),v);
}
export function fbm(x:number,y:number,seed:number) {
  let v=0,a=0.5;
  for(let i=0;i<6;i++){v+=noise(x,y,seed+i*7)*a;x=x*2.03+7.1;y=y*2.03+3.7;a*=0.5;}return v;
}
import { createRoute, type Circuit } from './routes';
export { createRoute };
export const cell = WORLD_SIZE / GRID;
export const samples = (GRID + 1) ** 2;
export const landscape = { treeDensity: 1, rockDensity: 1 };
export interface TerrainData {
  heights: Float32Array;
  moisture: Uint8Array;
  flow: Uint8Array;
  curvature: Uint8Array;
  slope: Uint8Array;
  normals: Int8Array;
  masks: Uint8Array;
  lod: Float32Array[];
  sample: (x:number,z:number)=>number;
  route: Circuit;
  gates: THREE.Vector3[];
  gateDirections: THREE.Vector3[];
}

export const terrainBytes = 12*samples + 4*((GRID/2+1)**2 + (GRID/4+1)**2);
export function terrainFields(buffer:ArrayBuffer) {
  if (buffer.byteLength !== terrainBytes) throw Error('Unexpected terrain asset size');
  const heights = new Float32Array(buffer,0,samples);
  const normals = new Int8Array(buffer,4*samples,2*samples);
  const moisture = new Uint8Array(buffer,6*samples,samples);
  const flow = new Uint8Array(buffer,7*samples,samples);
  const curvature = new Uint8Array(buffer,8*samples,samples);
  const slope = new Uint8Array(buffer,9*samples,samples);
  const masks = new Uint8Array(buffer,10*samples,2*samples);
  const lod = [heights, new Float32Array(buffer,12*samples,(GRID/2+1)**2),
    new Float32Array(buffer,12*samples+4*(GRID/2+1)**2,(GRID/4+1)**2)];
  return {heights,normals,moisture,flow,curvature,slope,masks,lod};
}

export function readTerrain(course:Course,buffer:ArrayBuffer):TerrainData {
  const fields=terrainFields(buffer);
  const {heights}=fields;
  const route=createRoute(course);
  const sample=(x:number,z:number)=>{
    const gx=THREE.MathUtils.clamp(x/cell+GRID/2,0,GRID-.001);
    const gz=THREE.MathUtils.clamp(z/cell+GRID/2,0,GRID-.001);
    const ix=Math.floor(gx),iz=Math.floor(gz),u=gx-ix,v=gz-iz,i=iz*(GRID+1)+ix;
    return u+v<=1 ? heights[i]+u*(heights[i+1]-heights[i])+v*(heights[i+GRID+1]-heights[i]) :
      heights[i+GRID+2]+(1-u)*(heights[i+GRID+1]-heights[i+GRID+2])+(1-v)*(heights[i+1]-heights[i+GRID+2]);
  };
  const gates=Array.from({length:20},(_,i)=>route.getPointAt(i/20));
  const gateDirections=gates.map((_,i)=>route.getTangentAt(i/20));
  return {...fields,sample,route,gates,gateDirections};
}

const cache = new Map<string,Promise<TerrainData>>();
export function loadTerrain(course:Course) {
  const cached=cache.get(course.id);
  if(cached)return cached;
  const pending=fetch('/world/'+course.id+'.bin').then(response=>{
    if(!response.ok)throw Error('Terrain unavailable for '+course.name);
    return response.arrayBuffer();
  }).then(buffer=>readTerrain(course,buffer)).catch(error=>{
    // An evicted request can fail after a newer load of the same course.
    if(cache.get(course.id)===pending)cache.delete(course.id);
    throw error;
  });
  cache.set(course.id,pending);
  if(cache.size>3)cache.delete(cache.keys().next().value!);
  return pending;
}

// A full-resolution GPU height field is shared by the water and atmosphere.
export function heightTexture(data:TerrainData) {
  const texture=new THREE.DataTexture(data.heights,GRID+1,GRID+1,THREE.RedFormat,THREE.FloatType);
  texture.magFilter=texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Sweep toward the light. Each row receives the previous row's projected
// skyline, so a peak can cast shadows across the entire world in linear time.
export const shadowSize=GRID/4+1;
export function updateTerrainShadows(data:TerrainData,texture:THREE.DataTexture,direction:THREE.Vector3) {
  const pixels=texture.image.data as Uint8Array;
  const horizontal=Math.max(.001,Math.hypot(direction.x,direction.z));
  const majorX=Math.abs(direction.x)>Math.abs(direction.z);
  const major=majorX?direction.x:direction.z,minor=majorX?direction.z:direction.x;
  const step=minor/Math.max(.001,Math.abs(major));
  const fall=direction.y*cell*4/Math.max(.001,Math.abs(major));
  const h=data.lod[2];
  let last=new Float32Array(shadowSize).fill(-1e5),next=new Float32Array(shadowSize);
  for(let row=0;row<shadowSize;row++){
    const a=major>0?shadowSize-1-row:row;
    for(let b=0;b<shadowSize;b++){
      const i=majorX?b*shadowSize+a:a*shadowSize+b;
      const other=THREE.MathUtils.clamp(b+step,0,shadowSize-1);
      const p=Math.floor(other);
      const horizon=THREE.MathUtils.lerp(last[p],last[Math.min(p+1,shadowSize-1)],other-p)-fall;
      const softness=14+32*horizontal;
      pixels[i]=Math.round(255*THREE.MathUtils.smoothstep(h[i]-horizon,-softness,softness));
      next[b]=Math.max(horizon,h[i]);
    }
    [last,next]=[next,last];
  }
  texture.needsUpdate=true;
}

