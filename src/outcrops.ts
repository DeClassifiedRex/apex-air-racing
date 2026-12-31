import type { Course } from './data';
import { elevation, side } from './relief';
import { hash, noise, WORLD_SIZE, type TerrainData } from './terrain';
import { corridor } from './placements';

const spacing=WORLD_SIZE/(side-1);
const half=WORLD_SIZE/2;

// Build exposed ridges before the terrain is uploaded, shaded or populated.
// The same heights drive the LOD mesh, sun occlusion, vegetation and impacts.
export function shapeOutcrops(course:Course,data:TerrainData,heights:Float32Array){
  const safe=corridor(data);
  const {seed,biome}=course;
  const uplift=new Float32Array(heights.length);
  const step=50;
  const extent=Math.floor((half-300)/step);
  let count=0;
  for(let iz=-extent;iz<extent;iz++)for(let ix=-extent;ix<extent;ix++){
    const r=(n:number)=>hash(ix,iz,seed+n*13);
    if(r(3)>.16)continue;
    const x=(ix+r(1))*step,z=(iz+r(2))*step;
    if(biome==='city'&&Math.abs(x)<4100&&Math.abs(z+300)<3300)continue;
    const y=elevation(heights,x,z);
    if(y<46)continue;
    const dx=(elevation(heights,x+16,z)-elevation(heights,x-16,z))/32;
    const dz=(elevation(heights,x,z+16)-elevation(heights,x,z-16))/32;
    const slope=Math.hypot(dx,dz);
    if(slope<.44||r(3)>.025+.135*noise(x/180,z/180,seed+74)**2)continue;
    const radius=74+118*r(4),depth=radius*(.42+.38*r(8));
    const height=radius*(.16+.33*r(7));
    const top=y+height+radius*slope;
    if(!safe(x,z,top,radius*1.25))continue;
    count++;
    // Follow the contour, then offset the crest uphill. An irregular
    // apron tapers to zero at its boundary, even where beds overlap.
    const nx=dx/slope,nz=dz/slope;
    const skew=(r(12)-.5)*.85;
    const cx=(x+half)/spacing,cz=(z+half)/spacing;
    const reach=radius*1.25/spacing;
    for(let j=Math.ceil(cz-reach);j<=cz+reach;j++)for(let i=Math.ceil(cx-reach);i<=cx+reach;i++){
      const a=(i-cx)*spacing,b=(j-cz)*spacing;
      const across=(a*nz-b*nx)/radius;
      const uphill=(a*nx+b*nz)/depth;
      if(across*across+uphill*uphill>1.25**2)continue;
      const warp=noise(i*.18,j*.18,seed+51)-.5;
      const ridge=uphill-.18*across*skew+.18*warp;
      const distance=Math.hypot(across,ridge);
      const apron=Math.max(0,1-distance*distance);
      const crags=1-Math.abs(noise(i*.32,j*.32,seed+52)*2-1);
      const spine=1-Math.min(1,Math.abs(ridge-.2-.14*warp));
      const profile=apron*apron*(.22+.59*spine**3+.24*crags+.26*warp);
      const k=j*side+i;
      uplift[k]=Math.max(uplift[k],height*profile);
    }
  }
  for(let i=0;i<heights.length;i++)heights[i]+=uplift[i];
  return count;
}
