import { writeFileSync } from 'node:fs';
import { hash } from '../src/terrain';

// Tileable gradient and cellular fields. A pair of channels supplies the
// cloud body and its smaller, independently sampled erosion pattern.
const size=64;
const noise=new Uint8Array(size**3*2);
function field(x:number,y:number,z:number,period:number){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
  const u=x-i,v=y-j,w=z-k;
  const fade=(t:number)=>t*t*t*(t*(t*6-15)+10);
  const f=fade(u),g=fade(v),h=fade(w);
  let gradient=0,nearest=10;
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
    const cell=(i+a+period)%period+period*((j+b+period)%period+period*((k+c+period)%period));
    const rx=hash(cell,0,387),ry=hash(cell,1,387),rz=hash(cell,2,387);
    const dx=u-a,dy=v-b,dz=w-c;
    nearest=Math.min(nearest,(dx-rx)**2+(dy-ry)**2+(dz-rz)**2);
    if(a<0||b<0||c<0)continue;
    gradient+=(dx*(rx-.5)+dy*(ry-.5)+dz*(rz-.5))*(a?f:1-f)*(b?g:1-g)*(c?h:1-h);
  }
  return [gradient,1-Math.sqrt(nearest)];
}
const clamp=(n:number)=>Math.min(255,Math.max(0,Math.round(n*255)));
for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const [gradient,cell]=field(x/16,y/16,z/16,4);
  const [,detail]=field(x/8,y/8,z/8,8);
  const i=2*(x+size*(y+size*z));
  noise[i]=clamp(.22+gradient*.96+cell*.48+detail*.24);
  noise[i+1]=clamp(detail);
}
writeFileSync('public/world/clouds.bin',noise);


