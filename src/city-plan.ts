import { hash, type TerrainData } from './terrain';

export interface Lot {
  x:number; z:number; width:number; depth:number; angle:number;
}
export interface Building extends Lot {
  height:number; style:number; seed:number; crown:'flat'|'steps'|'spire'|'glass'|'terrace';
}
export const park=(x:number,z:number)=>Math.abs(x+1730)<265&&Math.abs(z+940)<335;
export const cityBounds=(x:number,z:number)=>Math.abs(x)<3800&&Math.abs(z+300)<3000;
export const streetLevel=14;
export const radius=(lot:Lot)=>Math.hypot(lot.width,lot.depth)/2;

// Reserve the entire footprint, including rooftop equipment and masts.
// The route samples are less than 15 m apart, including on the bends.
export function cityPlan(terrain:TerrainData){
  const path=terrain.route.getSpacedPoints(Math.ceil(terrain.route.getLength()/15));
  const clear=(lot:Lot,top:number)=>path.every(p=>p.y>top+180||
    Math.hypot(p.x-lot.x,p.z-lot.z)>radius(lot)+205);
  const buildings:Building[]=[];
  const blocks:Lot[]=[];
  const landmarks:Building[]=[
    {x:-1450,z:-510,width:105,depth:82,angle:-.12,height:435,style:1,seed:10,crown:'spire'},
    {x:905,z:-895,width:112,depth:95,angle:.18,height:465,style:0,seed:20,crown:'glass'},
    {x:1460,z:-1050,width:86,depth:75,angle:.18,height:365,style:2,seed:30,crown:'terrace'},
    {x:185,z:-630,width:82,depth:75,angle:-.25,height:302,style:1,seed:40,crown:'steps'},
    {x:-2170,z:-490,width:72,depth:64,angle:-.12,height:318,style:2,seed:50,crown:'steps'}
  ];
  for(const tower of landmarks){
    if(clear(tower,streetLevel+tower.height))buildings.push(tower);
  }
  let index=0;
  const random=()=>hash(index++,18,554);
  // Districts have their own street headings, block lengths and setbacks.
  // The river and expressway cut across the neighborhoods.
  for(const [left,right] of [[-3760,-990],[-410,3760]]){
    for(let x=left;x<right-130;){
      const w=Math.min(480+random()*440,right-x);
      for(let z=-3200;z<1480;){
        const d=460+random()*490;
        const angle=(random()-.5)*.54;
        const c=Math.cos(angle),s=Math.sin(angle);
        const centerX=x+w/2,centerZ=z+d/2;
        const local=(u:number,v:number,width:number,depth:number):Lot=>({
          x:centerX+u*c+v*s,z:centerZ-u*s+v*c,width,depth,angle
        });
        const bound=(lot:Lot)=>{
          const dx=(lot.width*c+lot.depth*Math.abs(s))/2;
          const dz=(lot.depth*c+lot.width*Math.abs(s))/2;
          return Math.abs(lot.x-centerX)+dx<w/2-5&&Math.abs(lot.z-centerZ)+dz<d/2-5;
        };
        for(let u=-w/2;u<w/2-72;){
          const width=90+random()*95;
          for(let v=-d/2;v<d/2-80;){
            const depth=145+random()*180;
            const block=local(u+width/2,v+depth/2,width-17,depth-21);
            v+=depth;
            if(!bound(block)||Math.abs(block.z+930)<58+block.depth/2||
               terrain.sample(block.x,block.z)<12||park(block.x,block.z))continue;
            blocks.push(block);
            const cols=width>138?2:1;
            const rows=depth>225?3:2;
            for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
              const a=block.width/cols,b=block.depth/rows;
              const lot=local(u+8.5+a*(i+.5),v-depth+10.5+b*(j+.5),a*(.66+.3*random()),b*(.64+.32*random()));
              if(terrain.sample(lot.x,lot.z)<10||park(lot.x,lot.z)||
                 Math.abs(lot.x+1730)<310&&Math.abs(lot.z+940)<385||
                 landmarks.some(t=>Math.hypot(t.x-lot.x,t.z-lot.z)<radius(t)+radius(lot)+14))continue;
              const core=Math.exp(-(((lot.x-700)/1500)**2+((lot.z+750)/950)**2));
              const west=Math.exp(-(((lot.x+1470)/900)**2+((lot.z+420)/870)**2));
              const height=26+random()*42+random()**2.4*(93+205*Math.max(core,west));
              const style=Math.floor(random()*4);
              const crown=height<80?'flat':style===0?'glass':style===1?'steps':style===2?'terrace':'flat';
              const safeHeight=clear(lot,streetLevel+height)?height:32+random()*36;
              if(clear(lot,streetLevel+safeHeight))buildings.push({...lot,height:safeHeight,style,crown,seed:index});
            }
          }
          u+=width;
        }
        z+=d;
      }
      x+=w;
    }
  }
  // Fill the wedges between differently oriented neighborhoods. Smaller
  // lots here break up the gaps without crossing the river or expressway.
  for(let i=0;i<12500;i++){
    const x=random()*7460-3730,z=random()*4570-3220;
    if(Math.abs(x+700)<310||Math.abs(z+930)<95||terrain.sample(x,z)<12||
       Math.abs(x+1730)<340&&Math.abs(z+940)<410)continue;
    const width=32+random()*45,depth=35+random()*50;
    const lot={x,z,width,depth,angle:(random()-.5)*.92};
    const r=radius(lot);
    if(Math.abs(z+930)<r+48||Math.abs(x+700)<r+265)continue;
    if(buildings.some(other=>Math.abs(x-other.x)<160&&Math.abs(z-other.z)<160&&
        Math.hypot(x-other.x,z-other.z)<r+radius(other)+10))continue;
    const height=23+random()*58;
    if(!clear(lot,streetLevel+height))continue;
    buildings.push({...lot,height,style:Math.floor(random()*4),seed:index,crown:'flat'});
    blocks.push({...lot,width:width+11,depth:depth+11});
  }
  return {buildings,blocks};
}
