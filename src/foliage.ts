import * as T from 'three';
import type { Kind } from './placements';

// Branch cards are cut out of the atlas. Each card has its own branch-space
// orientation, and canopy normals point outwards from the crown.
const up=new T.Vector3(0,1,0);
const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
export function plant(kind:Kind,near:boolean,variation=0){
  const points:number[]=[],uv:number[]=[],faces:number[]=[],normals:number[]=[];
  const conifer=kind==='pine'||kind==='fir';
  const palm=kind==='palm';
  const crown=kind==='pine'?0:kind==='fir'?3:6;
  const card=(id:number,origin:T.Vector3,right:T.Vector3,height:T.Vector3)=>{
    const start=points.length/3;
    const a=id%4,b=3-Math.floor(id/4);
    for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]]){
      const p=origin.clone().addScaledVector(right,x-.5).addScaledVector(height,y);
      points.push(p.x,p.y,p.z);
      const n=vec(p.x*2.6,.65+p.y*.45,p.z*2.6).normalize();
      normals.push(n.x,n.y,n.z);
      uv.push((a+.006+x*.988)/4,(b+.006+y*.988)/4);
    }
    faces.push(start,start+1,start+2,start,start+2,start+3);
  };
  const branch=(a:T.Vector3,b:T.Vector3,base:number,tip:number,sides:number)=>{
    const axis=b.clone().sub(a).normalize();
    const x=vec(1,0,0).cross(axis).normalize(),z=axis.clone().cross(x);
    const start=points.length/3;
    for(let j=0;j<=sides;j++){
      const angle=j*Math.PI*2/sides;
      const radial=x.clone().multiplyScalar(Math.sin(angle)).addScaledVector(z,Math.cos(angle));
      const bottom=a.clone().addScaledVector(radial,base*(1+.12*Math.sin(angle*3)));
      const top=b.clone().addScaledVector(radial,tip);
      points.push(...bottom.toArray(),...top.toArray());
      normals.push(...radial.toArray(),...radial.toArray());
      uv.push(j/sides,-1,j/sides,-.02);
      if(j<sides){
        const k=start+j*2;
        faces.push(k,k+2,k+1,k+1,k+2,k+3);
      }
    }
  };
  if(kind==='fallen'){
    branch(vec(-.5,-.12,0),vec(.5,.14,0),.42,.25,7);
    for(let j=0;j<5;j++)branch(vec(j*.18-.4,0,0),vec(j*.18-.25,.65,Math.cos(j*5)*.7),.09,.01,4);
  }else if(kind==='shrub'){
    // Extend crooked woody stems into the crown. Each branch has its own
    // spread and a secondary spray, with an extra upper tier for close views.
    const count=near?17:8;
    for(let j=0;j<count;j++){
      const a=j*2.4+variation*.64;
      const radii=.28+.13*Math.sin(j*5.1+variation);
      const start=vec(Math.sin(a)*.05,-.06,Math.cos(a)*.05);
      const tip=vec(Math.cos(a)*radii,.45+.28*Math.sin(j*3.7+variation),Math.sin(a)*radii);
      const branchPoint=start.clone().lerp(tip,.63);
      const side=vec(-Math.sin(a),0,Math.cos(a));
      if(near)branch(start,tip,.026,.009,5);
      const height=tip.clone().sub(start);
      card(10,branchPoint,side.clone().multiplyScalar(.41),height.clone().multiplyScalar(.55));
      card(10,start.clone().lerp(tip,.35),side.clone().multiplyScalar(.45),height.clone().multiplyScalar(.65).addScaledVector(side,.12));
      if(near){
        const twig=tip.clone().addScaledVector(side,.15).addScaledVector(up,.14);
        branch(branchPoint,twig,.012,.003,3);
        card(10,tip,side.clone().multiplyScalar(.31),vec(-Math.cos(a)*.1,.25,-Math.sin(a)*.1));
        card(10,twig,vec(.27,0,.14),vec(.05,.14,.09));
      }
    }
  }else if(kind==='grass'){
    for(let j=0;j<3;j++){
      const a=j*2.4;
      card(12+variation*2+j%2,vec(Math.sin(a)*.14,-.09,Math.cos(a)*.14),
        vec(Math.cos(a)*.8,0,Math.sin(a)*.8),vec(Math.sin(a)*.16,.87+.21*Math.sin(a*4),Math.cos(a)*.16));
    }
    if(near){
      for(let j=0;j<24;j++){
        const a=j*2.4;
        const base=vec(Math.sin(a)*.3,-.1,Math.cos(a)*.3);
        const start=points.length/3;
        const h=.25+.45*Math.abs(Math.cos(j*7));
        for(let k=0;k<3;k++){
          const p=base.clone().add(vec(.08*k*k*Math.sin(a),h*k*.5,.08*k*k*Math.cos(a)));
          for(const side of [-1,1]){
            points.push(p.x+side*.012*(3-k)*Math.cos(a),p.y,p.z+side*.012*(3-k)*Math.sin(a));
            normals.push(0,1,0);
            uv.push(.3,-2);
          }
        }
        faces.push(start,start+1,start+2,start+2,start+1,start+3,start+2,start+3,start+4,start+4,start+3,start+5);
      }
    }
  }else if(!near&&!palm){
    card(crown,vec(0,-.04,0),vec(1,0,0),vec(0,1.06,0));
    card(crown+1,vec(0,-.04,0),vec(0,0,1),vec(0,1.06,0));
    card(crown+2,vec(0,.68,-.5),vec(1,0,0),vec(0,0,1));
  }else {
    const trunkHeight=palm?.8:.91;
    const bend=palm?.16:.04;
    const stem=(t:number)=>vec(bend*t*t,t,Math.sin(t*4)*.035);
    const segments=near?6:3;
    for(let j=0;j<segments;j++){
      const a=j/segments,b=(j+1)/segments;
      const radius=(t:number)=>palm?.033-.013*t:.045*(1-t)+.008;
      branch(stem(a*trunkHeight),stem(b*trunkHeight),radius(a),radius(b),near?7:4);
    }
    if(near)for(let j=0;j<5;j++){
      branch(stem(.06),vec(Math.cos(j*2.4)*.17,-.065,Math.sin(j*2.4)*.17),.04,.009,5);
    }
    const count=palm?14:conifer?30:18;
    for(let j=0;j<count;j++){
      const a=j*2.4;
      const t=j/count;
      const h=palm?.78:conifer?.22+.65*t:.25+.43*t;
      const spread=palm?.48:conifer?.45*(1-t*.77):.24+.23*Math.sin(t*3);
      const start=stem(h);
      const reach=vec(Math.cos(a)*spread,palm?.2-.34*t:conifer?.08+.09*t:.12+.17*Math.sin(11*t),Math.sin(a)*spread);
      const side=vec(-Math.sin(a),0,Math.cos(a));
      const tip=start.clone().add(reach);
      if(!palm){
        branch(start,tip,.015,.002,4);
        if(near)branch(start.clone().lerp(tip,.58),tip.clone().addScaledVector(side,.085),.008,.001,3);
      }
      card(palm?11:conifer?9:10,start,side.clone().multiplyScalar(palm?.29:spread*1.18),reach);
      if(!palm)card(conifer?9:10,start.clone().lerp(tip,.45),side.clone().multiplyScalar(spread*.97),
        reach.clone().multiplyScalar(.62).addScaledVector(up,.12));
      if(palm)card(11,tip,side.clone().multiplyScalar(.31),reach.clone().multiplyScalar(.32).addScaledVector(up,-.18));
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);
  return geo;
}

export function foliageMaterial(atlas:T.Texture,bark:T.Texture,detail:T.Texture,land:T.MeshStandardMaterial){
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.91,metalness:0,alphaTest:.34});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{canopy:{value:atlas},bark:{value:bark},barkNormal:{value:detail},
      windTime:land.userData.cloudTime,horizon:{value:land.userData.shade},wetness:land.userData.wetness});
    shader.vertexShader=`
      varying vec2 leafUV;
      varying vec3 leafPos;
      uniform float windTime;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      leafUV=uv;
      leafPos=(instanceMatrix*vec4(position,1.)).xyz;
      float phase=dot(leafPos.xz,vec2(.021,.014))+windTime*1.26;
      float sway=sin(phase)*.008+sin(phase*1.78+leafPos.x*.019)*.004;
      float flutter=sin(windTime*6.+leafPos.x*.7+leafPos.z*.8)*.002;
      transformed.x+=max(0.,position.y)*(sway+flutter);
      transformed.z+=max(0.,position.y)*sway*.42;
    `);
    shader.fragmentShader=`
      varying vec2 leafUV;
      varying vec3 leafPos;
      uniform sampler2D canopy,bark,barkNormal;
      uniform sampler2D horizon;
      uniform float wetness;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      bool woody=leafUV.y<0.&&leafUV.y>-1.2;
      bool blade=leafUV.y<=-1.2;
      vec4 leaf=woody?texture2D(bark,leafUV):blade?vec4(.12,.17,.055,1.):texture2D(canopy,leafUV);
      diffuseColor.rgb*=leaf.rgb*(woody?1.:.74+.26*smoothstep(0.,.72,leafUV.y));
      diffuseColor.a*=woody?1.:leaf.a;
      float sunlight=texture2D(horizon,(leafPos.xz/15000.+.5)*960./961.+.5/961.).a;
      diffuseColor.rgb*=1.-wetness*.15;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor-=wetness*.27;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(woody)normal=normalize(normal+vec3(texture2D(barkNormal,leafUV).rg-.5,0.)*.45);
      else normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),.32));
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      reflectedLight.directDiffuse*=sunlight;
      reflectedLight.directSpecular*=sunlight;
      if(!woody){
        float trans=max(0.,dot(-normal,directionalLights[0].direction));
        reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*(.06+.16*trans)*sunlight;
      }
    `);
  };
  return mat;
}
