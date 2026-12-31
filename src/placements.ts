import type { Course } from './data';
import { hash, noise, landscape, type TerrainData } from './terrain';
import { elevation } from './relief';

export type Kind='cliff'|'rock'|'pine'|'fir'|'broadleaf'|'palm'|'shrub'|'fern'|'grass'|'fallen';
export interface Placement {
  kind:Kind;
  x:number; y:number; z:number;
  width:number; height:number; depth:number;
  angle:number; variant:number; tint:number;
  slopeX:number; slopeZ:number;
}

// Cache route samples in world space bins. The 200 m lateral margin covers
// the complete 150 m gate rim, both wings and the spacing between samples.
export function corridor(data:TerrainData) {
  const route=data.route;
  const path=route.getSpacedPoints(Math.ceil(route.getLength()/15));
  const bins=new Map<number,typeof path>();
  const key=(x:number,z:number)=>Math.floor(x/500)+Math.floor(z/500)*64;
  for(const p of path){
    const id=key(p.x,p.z);
    const bin=bins.get(id)??[];
    bin.push(p);
    bins.set(id,bin);
  }
  return (x:number,z:number,top:number,radius:number)=>{
    const center=key(x,z);
    const reach=200+radius;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const points=bins.get(center+a+b*64);
      if(points)for(const p of points){
        if(p.y-top<180&&(p.x-x)**2+(p.z-z)**2<reach**2)return false;
      }
    }
    return true;
  };
}

export function populate(course:Course,data:TerrainData,heights:Float32Array,
  safe=corridor(data),tileX=0,tileZ=0,tiles=1) {
  const result:Placement[]=[];
  const {id,biome,seed}=course;
  const forest=['island','alpine','forest','coastal','city'].includes(biome);
  const arid=biome==='desert'||biome==='volcanic';
  const city=biome==='city';
  const tundra=biome==='arctic';
  const forestLimit=course.terrain*(id==='midnight'?.42:id==='alpine'?.61:.82);
  const sample=(x:number,z:number)=>elevation(heights,x,z);
  const add=(kind:Kind,x:number,z:number,w:number,h:number,d:number,angle:number,variant:number,tint:number,slopeX:number,slopeZ:number)=>{
    const y=sample(x,z);
    if(y<1||Math.max(Math.abs(x),Math.abs(z))>7400)return;
    const radius=Math.hypot(w,d)*.5;
    if(!safe(x,z,y+h+radius*.3,radius))return;
    result.push({kind,x,y,z,width:w,height:h,depth:d,angle,variant,tint,slopeX,slopeZ});
  };
  // A jittered lattice gives a minimum spacing. A second, independent
  // field controls stand boundaries, talus belts and exposed ridges.
  const spacing=forest?18:26;
  const extent=Math.floor(7350/spacing);
  const start=(index:number)=>Math.floor(index*extent*2/tiles)-extent;
  for(let iz=start(tileZ);iz<start(tileZ+1);iz++)for(let ix=start(tileX);ix<start(tileX+1);ix++){
    const r=(n:number)=>hash(ix,iz,seed+n*13);
    const x=(ix+.5+(r(1)-.5)*.8)*spacing,z=(iz+.5+(r(2)-.5)*.8)*spacing;
    const y=sample(x,z);
    if(y<2)continue;
    const k=Math.round(x/31.25+240)+481*Math.round(z/31.25+240);
    const wet=data.moisture[k]/255,flow=data.flow[k]/255,hollow=data.curvature[k]/255;
    const dx=(sample(x+11,z)-sample(x-11,z))/22;
    const dz=(sample(x,z+11)-sample(x,z-11))/22;
    const steep=Math.hypot(dx,dz);
    const cluster=noise(x/183,z/183,seed)+.36*noise(x/63,z/63,seed+30);
    const patch=noise(x/84,z/84,seed+74);
    const exposure=1-hollow;
    const angle=r(5)*Math.PI*2;
    const tint=.71+.56*r(6);
    const urban=city&&Math.abs(x)<3800&&Math.abs(z+300)<3000;
    const park=urban&&Math.abs(x+700)<275&&Math.abs(x+700)>54&&Math.abs(z+930)>130;
    if(urban&&!park&&Math.min(Math.abs(x%140),Math.abs(z%140))<28)continue;
    const street=urban&&Math.abs(Math.abs(x-Math.round(x/140)*140)-18)<4&&Math.abs(z-Math.round(z/140)*140)>23;
    if(urban&&!park&&!street)continue;
    if(steep>.78&&y>38&&r(3)<.006+.077*patch**2&&(!city||!urban)){
      const width=34+82*r(4);
      const height=width*(.31+.66*r(7));
      // Long axes follow the contour, with the overhang facing downhill.
      const bearing=Math.atan2(-dx,-dz);
      add('cliff',x,z,width,height,width*(.34+.23*r(8)),bearing,Math.floor(3*r(14)),tint,dx,dz);
      if(r(15)>.54){
        const distance=width*.43;
        const px=x+distance*Math.cos(bearing),pz=z-distance*Math.sin(bearing);
        add('cliff',px,pz,width*.71,height*.65,width*.38,bearing+.2,Math.floor(3*r(18)),tint*.92,dx,dz);
      }
    }
    const talus=steep>.28&&steep<1.4&&hollow>.45;
    const shore=y<36;
    const rockChance=(.006+.036*patch**2+.07*Number(talus)+.046*Number(shore)+flow*.014)*landscape.rockDensity;
    if(!urban&&r(9)<rockChance){
      const size=1.8+r(10)**4*(talus?12:6.5);
      const variation=Math.floor(r(11)*7);
      add('rock',x,z,size,size*(.45+.61*r(12)),size*(.6+.56*r(13)),angle,variation,tint,dx,dz);
      if(talus||shore)for(let j=0;j<3;j++){
        const a=r(16+j)*Math.PI*2;
        const distance=size*(.6+r(19+j)*1.9);
        const w=size*(.11+.33*r(23+j));
        add('rock',x+Math.sin(a)*distance,z+Math.cos(a)*distance,w,w*.66,w*.87,a,(variation+j+1)%7,tint,dx,dz);
      }
    }
    if(steep>.89||y<5||y>forestLimit)continue;
    const zone=cluster+.24*(wet-.5)+.12*(hollow-.5)-.16*steep-.11*exposure;
    const density=id==='fjord'?.76:biome==='island'?.8:biome==='coastal'?.3:.59;
    const stand=zone>(biome==='island'?.43:.54)&&r(31)<density*landscape.treeDensity;
    if((forest&&stand)||park||street||(arid&&r(32)<.0014&&wet>.45)){
      const species=biome==='island'?(y<70&&r(33)<.55?'palm':'broadleaf'):
        biome==='alpine'?(r(33)<.56?'pine':'fir'):
        biome==='forest'?(r(33)<.38?'broadleaf':r(33)<.74?'fir':'pine'):'broadleaf';
      const age=.55+r(34)*.7;
      const h=(species==='palm'?15:species==='broadleaf'?13:23)*age*(arid?.46:1)*(park||street?.8:1);
      const w=h*(species==='broadleaf'?.85:species==='palm'?.58:.54);
      add(species,x,z,w,h,w,angle,0,tint,dx,dz);
      if(r(35)<.013)add('fallen',x+5,z,h*.66,h*.035,h*.04,angle,0,tint,dx,dz);
    }
    if(r(36)<(arid||tundra?.055:.29)*patch){
      const h=.6+2*r(37);
      add('shrub',x+3,z-3,h*1.25,h,h,angle,0,tint,dx,dz);
    }
    if(forest&&r(38)<.14*wet&&zone>.48)add('fern',x-4,z+3,1.4,1.4,1.4,angle,0,tint,dx,dz);
    if(forest&&r(39)<.41&&patch>.24){
      const w=.55+r(40)*1.3;
      add('grass',x-2,z+5,w,w*.85,w,angle,Number(wet<.4),tint,dx,dz);
      if(patch>.62)for(let j=1;j<=3;j++){
        const a=angle+j*2.4;
        add('grass',x-2+Math.sin(a)*w,z+5+Math.cos(a)*w,w*.8,w*.68,w*.72,a,Number(wet<.4),tint,dx,dz);
      }
    }
  }
  return result;
}
