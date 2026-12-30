import * as T from 'three';

// Dimensions in metres. Planform stations are half-span, leading edge,
// trailing edge and maximum half thickness in local coordinates, nose toward -Z.
export type Section = [number,number,number,number];
export type Station = [number,number,number,number];
interface Layout {
  length:number; span:number; nose:number; tail:number; cockpit:number;
  body:number; intake:number; engine:number; cant:number; fin:number;
  wing:Section[]; tailSpan:number; inlet:'chin'|'side'|'under'|'box'|'buried';
}
export const layouts:Record<string,Layout>={
  hornet:{length:17.07,span:11.43,nose:-8.55,tail:8.04,cockpit:-3.96,body:.87,intake:-2.08,engine:.68,cant:.35,fin:2.67,tailSpan:3.34,inlet:'under',
    wing:[[.88,-.56,3.65,.18],[2.44,.26,3.62,.135],[5.6,1.78,3.47,.061]]},
  tigershark:{length:14.2,span:8.13,nose:-7.1,tail:6.84,cockpit:-3.28,body:.58,intake:-1.42,engine:0,cant:0,fin:2.5,tailSpan:2.3,inlet:'side',
    wing:[[.57,-.58,2.78,.145],[1.5,-.08,2.76,.1],[4.02,1.51,2.54,.04]]},
  falcon:{length:15.06,span:9.96,nose:-7.53,tail:7.28,cockpit:-3.55,body:.87,intake:-2.62,engine:0,cant:0,fin:2.8,tailSpan:3.2,inlet:'chin',
    wing:[[.72,-1.1,3.1,.19],[4.93,1.62,2.95,.06]]},
  raptor:{length:18.92,span:13.56,nose:-9.46,tail:8.64,cockpit:-4.4,body:1.18,intake:-2.84,engine:.92,cant:.49,fin:2.71,tailSpan:4.8,inlet:'box',
    wing:[[1.16,-1.89,4.85,.25],[6.78,1.24,3.53,.071],[5.81,3.54,4.6,.045]]},
  eagle:{length:19.43,span:13.06,nose:-9.72,tail:9.35,cockpit:-4.66,body:1.04,intake:-2.38,engine:.79,cant:.04,fin:3.21,tailSpan:4.23,inlet:'box',
    wing:[[1.3,-1.63,4.38,.24],[5.9,1.6,4.32,.082],[6.53,2.1,3.97,.05]]},
  lightning:{length:15.67,span:10.7,nose:-7.84,tail:7.44,cockpit:-3.58,body:1.17,intake:-2.44,engine:0,cant:.46,fin:2.1,tailSpan:3.43,inlet:'buried',
    wing:[[1.16,-1.53,3.8,.24],[5.35,1.26,3.13,.08]]},
  flanker:{length:21.94,span:14.7,nose:-10.97,tail:8.95,cockpit:-5.75,body:1.3,intake:-1.74,engine:1.18,cant:.06,fin:3.4,tailSpan:4.5,inlet:'under',
    wing:[[1.7,-1.78,4.9,.23],[7.35,2.23,4.54,.09]]},
  berkut:{length:22.6,span:16.7,nose:-11.3,tail:9.5,cockpit:-6.05,body:1.28,intake:-2.96,engine:1.02,cant:.23,fin:3.05,tailSpan:4.05,inlet:'side',
    wing:[[1.52,-.96,4.16,.24],[5.3,-1.85,1.12,.14],[8.35,-3.71,-1.8,.068]]},
  typhoon:{length:15.96,span:10.95,nose:-7.98,tail:7.61,cockpit:-3.76,body:.98,intake:-2.32,engine:.56,cant:0,fin:3.07,tailSpan:0,inlet:'chin',
    wing:[[.7,-2.85,5.1,.19],[5.48,3.36,4.9,.079]]},
  rafale:{length:15.3,span:10.9,nose:-7.65,tail:7.37,cockpit:-3.55,body:.89,intake:-2.12,engine:.55,cant:0,fin:2.71,tailSpan:0,inlet:'under',
    wing:[[.8,-2.43,4.85,.18],[5.45,2.47,4.51,.07]]},
  gripen:{length:14.1,span:8.4,nose:-7.05,tail:6.75,cockpit:-3.32,body:.71,intake:-1.98,engine:0,cant:0,fin:2.47,tailSpan:0,inlet:'side',
    wing:[[.63,-2.13,4.05,.15],[4.2,2.58,3.88,.06]]},
  mirage:{length:14.36,span:9.13,nose:-7.18,tail:6.96,cockpit:-3.41,body:.75,intake:-1.94,engine:0,cant:0,fin:2.76,tailSpan:0,inlet:'side',
    wing:[[.68,-3.56,4.86,.16],[4.57,3.41,4.63,.058]]},
  fulcrum:{length:17.32,span:11.4,nose:-8.77,tail:6.54,cockpit:-3.48,body:1.06,intake:-1.6,engine:.96,cant:.07,fin:2.68,tailSpan:3.95,inlet:'under',
    wing:[[1.72,.25,4.5,.16],[5.7,2.12,3.8,.07]]}
};

// Smooth the loft along its length while keeping the sections monotonic.
// Superelliptical sections allow the flat cheeks of ducts and stealth bodies.
export function loft(stations:Station[],sides=40,roundness=1,steps=3) {
  const vertices:number[]=[],indices:number[]=[],uv:number[]=[];
  const curve=new T.CatmullRomCurve3(stations.map(([z,w,h])=>new T.Vector3(z,w,h)),false,'catmullrom',.32);
  const count=(stations.length-1)*steps;
  const shape=(v:number)=>Math.sign(v)*Math.abs(v)**roundness;
  for(let i=0;i<=count;i++){
    const {x:z,y:w,z:h}=curve.getPoint(i/count);
    const j=Math.min(stations.length-2,Math.floor(i/steps));
    const mid=T.MathUtils.lerp(stations[j][3],stations[j+1][3],i/steps-j);
    for(let a=0;a<sides;a++){
      const angle=a*Math.PI*2/sides;
      vertices.push(w*shape(Math.cos(angle)),mid+h*shape(Math.sin(angle)),z);
      uv.push(a/sides,i/count);
      if(!i)continue;
      const b=(i-1)*sides+a,c=(i-1)*sides+(a+1)%sides;
      indices.push(b,c,b+sides,c,c+sides,b+sides);
    }
  }
  return geometry(vertices,indices,uv);
}

function geometry(points:number[],indices:number[],uv:number[]){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Cosine-spaced chord stations resolve the rounded nose and narrow trailing edge.
export function wing(sections:Section[],side:number,detail=14,dihedral=0){
  const points:number[]=[],indices:number[]=[],uv:number[]=[];
  const count=detail*2;
  const chord=(i:number)=>.5-.5*Math.cos(i*Math.PI/detail);
  for(const [j,[x,front,back,depth]] of sections.entries()){
    for(let k=0;k<count;k++){
      const t=chord(k);
      const thickness=(Math.sqrt(t)-.48*t-.52*t*t)*2.55;
      const y=(k<detail?1:-1)*depth*thickness+dihedral*x;
      points.push(x*side,y,front+(back-front)*t);
      uv.push(x/8,t);
      if(!j)continue;
      const a=(j-1)*count+k,b=(j-1)*count+(k+1)%count;
      if(side>0)indices.push(a,b,a+count,b,b+count,a+count);
      else indices.push(a,a+count,b,b,a+count,b+count);
    }
  }
  const last=(sections.length-1)*count;
  for(let i=1;i<count-1;i++)indices.push(last,last+i,last+i+1);
  return geometry(points,indices,uv);
}
