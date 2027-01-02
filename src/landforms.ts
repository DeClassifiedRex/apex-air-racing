import { MathUtils } from 'three';
import type { Course } from './data';
import { GRID, type TerrainData } from './terrain';
import { side } from './relief';

export const fieldSize=512;
export function readLandforms(bytes:Uint8Array){
  if(bytes.length!==fieldSize*fieldSize*4)throw Error('Invalid terrain noise field');
  return bytes;
}

// Each texel spans one 7.8125 m relief cell. Wrap the field with a
// course-specific origin, reserving the shoreline and city foundations.
export function applyLandforms(course:Course,data:TerrainData,heights:Float32Array,field:Uint8Array){
  const {seed,biome}=course;
  const wind=biome==='desert'||biome==='arctic';
  const city=biome==='city';
  const mask=fieldSize-1;
  for(let j=0;j<side;j++){
    const row=((j+seed*7)&mask)*fieldSize;
    for(let i=0;i<side;i++){
      const k=j*side+i;
      const h=heights[k];
      if(h<8||city&&Math.abs(i-960)<535&&Math.abs(j-920)<436)continue;
      const survey=Math.round(j/4)*(GRID+1)+Math.round(i/4);
      const slope=data.slope[survey]/255;
      const runoff=data.flow[survey]/255;
      const index=4*(row+((i+seed*3)&mask));
      const ridge=field[index]/255-.576;
      const drift=field[index+1]/255-.502;
      const cracks=field[index+2]/255-.293;
      const scrub=field[index+3]/255-.546;
      const stone=(ridge*14+cracks*5)*slope;
      const cover=(wind?drift*6:scrub*4)*(1-slope);
      heights[k]+=(stone+cover)*MathUtils.smoothstep(h,8,48)*(1-runoff*.78);
    }
  }
}
