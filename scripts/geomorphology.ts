// Shared by the regional survey and the high-resolution visual bake.
// Coordinates and erosion distances are in metres. No tile-local seeds.
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(t:number)=>t*t*(3-2*t);

function lattice(x:number,y:number,z:number,seed:number){
  let n=Math.imul(x,0x1f123bb5)^Math.imul(y,0x159a55e5)^Math.imul(z,0x5f356495)^seed;
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/2147483648-1;
}

function slice(x:number,y:number,z:number,seed:number){
  const a=Math.floor(x),b=Math.floor(y);
  const u=smooth(x-a),v=smooth(y-b);
  return lerp(lerp(lattice(a,b,z,seed),lattice(a+1,b,z,seed),u),
              lerp(lattice(a,b+1,z,seed),lattice(a+1,b+1,z,seed),u),v);
}

export function volume(x:number,y:number,z:number,seed:number){
  const k=Math.floor(z);
  return lerp(slice(x,y,k,seed),slice(x,y,k+1,seed),smooth(z-k));
}

// Derivatives of the same interpolant used for the height. A Swiss-style
// feedback displacement bends younger fractures around older ridges.
// Jordan-style damping suppresses short wavelengths in concave basins.
export function ridges(x:number,z:number,seed:number,octaves:number,basin:number){
  let sum=0,weight=1,dx=0,dz=0,energy=0;
  for(let o=0;o<octaves;o++){
    const u=x+dx*.27,v=z+dz*.27;
    const a=Math.floor(u),b=Math.floor(v),f=u-a,g=v-b;
    const t=smooth(f),s=smooth(g);
    const key=seed+o*7919;
    const p=lattice(a,b,0,key),q=lattice(a+1,b,0,key);
    const r=lattice(a,b+1,0,key),h=lattice(a+1,b+1,0,key);
    const n=lerp(lerp(p,q,t),lerp(r,h,t),s);
    const ridge=(1-Math.abs(n))**2;
    const gx=lerp(q-p,h-r,s)*6*f*(1-f);
    const gz=lerp(r-p,h-q,t)*6*g*(1-g);
    const feedback=-Math.sign(n)*weight*(1-Math.abs(n));
    dx+=gx*feedback;
    dz+=gz*feedback;
    energy+=feedback*feedback*(gx*gx+gz*gz);
    sum+=(ridge-.43)*weight;
    weight*=.53*clamp(.45+ridge*.65)*(1-.72*basin)/(1+.15*energy);
    x=x*2.04+3.4;
    z=z*2.04-1.9;
  }
  return sum;
}

export function warped(x:number,z:number,seed:number,scale:number){
  const u=x/scale,v=z/scale;
  const a=slice(u,v,0,seed),b=slice(u,v,1,seed);
  const c=slice(u*2.6+a,v*2.6+b,2,seed);
  return {x:x+scale*(a*.24+c*.09),z:z+scale*(b*.26-c*.07)};
}

export function terrace(x:number,y:number,z:number,seed:number,period:number){
  const rock=volume(x/184,y/87,z/242,seed);
  const fracture=volume(x/57,y/41,z/76,seed+15);
  const phase=(y+x*.016+z*.008+rock*12+fracture*4)/period;
  const u=phase-Math.floor(phase);
  // Round the step lips while retaining the steeper, resistant bed edges.
  return (smooth(clamp((u-.28)/.44))-u)*period;
}

interface Erosion {
  heights:Float32Array;
  size:number;
  spacing:number;
  seed:number;
  droplets:number;
  flow:Float32Array;
  hardness?:Float32Array;
  talus:number;
}

export function weather({heights:h,size,spacing,seed,droplets,flow,hardness,talus}:Erosion){
  const sediment=new Float32Array(h.length);
  const transfer=new Float32Array(h.length);
  let state=seed;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
  const sample=(i:number,u:number,v:number)=>lerp(lerp(h[i],h[i+1],u),lerp(h[i+size],h[i+size+1],u),v);
  const deposit=(i:number,u:number,v:number,amount:number)=>{
    h[i]+=amount*(1-u)*(1-v);
    h[i+1]+=amount*u*(1-v);
    h[i+size]+=amount*(1-u)*v;
    h[i+size+1]+=amount*u*v;
    sediment[i]+=amount;
  };
  const passes=3;
  const brush=[0,-1,1,-size,size,-size-1,-size+1,size-1,size+1];
  for(let pass=0;pass<passes;pass++){
    // Successive storms use smaller volumes and shorter transport distances.
    for(let k=0;k<droplets/passes;k++){
      let x=2+random()*(size-5),z=2+random()*(size-5);
      let dx=0,dz=0,water=1-pass*.15,speed=1,load=0;
      for(let age=0;age<38;age++){
        const ix=x|0,iz=z|0,i=ix+iz*size,u=x-ix,v=z-iz;
        const here=sample(i,u,v);
        if(here<3||age===37){deposit(i,u,v,load);break;}
        flow[i]+=water;
        dx=dx*.27-lerp(h[i+1]-h[i],h[i+size+1]-h[i+size],v)*.73;
        dz=dz*.27-lerp(h[i+size]-h[i],h[i+size+1]-h[i+1],u)*.73;
        const length=Math.sqrt(dx*dx+dz*dz);
        if(length<.001){deposit(i,u,v,load);break;}
        dx/=length;dz/=length;
        x+=dx;z+=dz;
        if(x<2||z<2||x>=size-2||z>=size-2){deposit(i,u,v,load);break;}
        const drop=here-sample((x|0)+(z|0)*size,x%1,z%1);
        const capacity=Math.max(.04,drop)*speed*water*.37;
        if(drop<0||load>capacity){
          const amount=drop<0?Math.min(-drop,load):(load-capacity)*.38;
          deposit(i,u,v,amount);
          load-=amount;
        }else{
          const resistance=hardness?hardness[i]:.45;
          const amount=Math.min(drop*.34,(capacity-load)*.28,spacing*.15)*(1.25-.8*resistance);
          for(let j=0;j<brush.length;j++){
            const weight=j===0?.32:j<5?.12:.05;
            h[i+brush[j]]-=weight*amount;
          }
          load+=amount;
        }
        speed=Math.sqrt(Math.max(.05,speed*speed+drop*9.81/spacing));
        water*=.952;
      }
    }
    // Synchronous talus transport keeps the result independent of sweep order.
    for(let iter=0;iter<2;iter++){
      transfer.fill(0);
      for(let i=size+1;i<h.length-size-1;i++){
        if(i%size===0||i%size===size-1||h[i]<3)continue;
        let target=i;
        for(let j=1;j<5;j++)if(h[i+brush[j]]<h[target])target=i+brush[j];
        const threshold=spacing*talus*(.77+.5*(hardness?hardness[i]:.45));
        const amount=Math.max(0,h[i]-h[target]-threshold)*.14;
        transfer[i]-=amount;
        transfer[target]+=amount;
        sediment[target]+=amount;
      }
      for(let i=0;i<h.length;i++)h[i]+=transfer[i];
    }
  }
  return sediment;
}
