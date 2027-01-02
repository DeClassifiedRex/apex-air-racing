import * as T from 'three';
import type { TerrainData } from './terrain';
import { cityPlan, streetLevel, type Building } from './city-plan';
import { roofSurvey, streets } from './city-streets';

const vertex=`
  attribute vec4 building;
  varying vec3 world,face,tint,local;
  varying vec4 info;
  void main(){
    info=building;
    local=position;
    world=(instanceMatrix*vec4(position,1.)).xyz;
    face=normalize(mat3(instanceMatrix)*normal);
    tint=instanceColor;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`;

const facade=`
  varying vec3 world,face,tint,local;
  varying vec4 info;
  uniform vec3 skyColor,hazeColor,sunDir,sunlight;
  uniform float night,time;
  float random(vec2 coord){
    vec3 p=fract(vec3(coord.xyx)*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  void main(){
    vec3 n=normalize(face),view=normalize(cameraPosition-world);
    float distanceToEye=length(cameraPosition-world);
    float sun=max(0.,dot(n,sunDir));
    float brightness=.26+.74*smoothstep(0.,70.,world.y);
    vec3 fill=(skyColor*.44+hazeColor*.23)*brightness;
    vec3 diffuse=tint*(fill+sunlight*(.035+.21*sun));
    float style=info.z;
    float seed=info.w;
    float glazing=style==0.?.94:style==1.?.49:style==2.?.72:.58;
    vec3 color=diffuse;
    if(n.y<.5){
      vec2 coord=vec2((abs(local.x)>.499?local.z*info.y:local.x*info.x)/(style==1.?3.1:4.7),world.y/4.15);
      vec2 pane=fract(coord);
      vec2 cell=floor(coord);
      float fade=smoothstep(.25,.95,length(fwidth(coord)));
      float sill=style==2.?.36:style==0.?.09:.23;
      float frame=style==1.?.22:.09;
      float glass=smoothstep(frame*.5,frame,pane.x)*(1.-smoothstep(1.-frame,1.-frame*.5,pane.x));
      glass*=smoothstep(sill,sill+.08,pane.y)*(1.-smoothstep(.89,.97,pane.y));
      glass=mix(glass,glazing,fade);
      float floorLight=random(vec2(cell.y,seed));
      float unit=random(floor(cell/vec2(3.,1.))+seed);
      float lit=smoothstep(.48,.81,unit*.65+floorLight*.35);
      float warmth=random(vec2(seed,cell.y*.14));
      vec3 office=mix(vec3(.52,.78,1.),vec3(1.,.57,.23),warmth);
      vec3 reflected=reflect(-view,n);
      float horizon=clamp(reflected.y*.6+.4,0.,1.);
      vec3 sky=mix(hazeColor,skyColor,horizon);
      float glint=pow(max(0.,dot(reflected,sunDir)),46.);
      float band=.83+.16*sin(world.y*.035+seed)*sin(world.x*.024+world.z*.016);
      vec3 paneColor=sky*band*(.24+glazing*.49)+sunlight*(.01+.65*glint);
      paneColor*=.66+.34*unit;
      paneColor+=office*mix(lit,.18,fade)*(.016+night*.91);
      color=mix(diffuse,paneColor,glass);
      if(style==1.||style==2.){
        float rib=1.-smoothstep(.03,.14,abs(fract(coord.x*.5)-.5));
        color+=rib*(1.-fade)*diffuse*.32;
      }
      if(world.y<23.)color+=vec3(.92,.55,.23)*night*.6*glass;
    }else{
      color+=vec3(.028,.033,.04)*(1.-night);
    }
    if(style==4.)color=diffuse+tint*(.06+night*1.65);
    if(style==5.){
      float pulse=1.-smoothstep(.1,.34,fract(time*.68+seed));
      color=vec3(.4,.006,.003)+vec3(6.,.05,.01)*pulse;
    }
    if(style==6.){
      float pulse=.65+.35*smoothstep(.2,.8,.5+.5*sin(time*1.7+seed));
      color=tint*(.8+night*1.8)*pulse;
    }
    float fog=1.-exp(-distanceToEye*.000055);
    gl_FragColor=vec4(mix(color,hazeColor*.6,fog),1.);
  }`;

const signs=`
  varying vec3 world,face,tint,local;
  varying vec4 info;
  uniform float night,time;
  void main(){
    vec2 uv=vec2(abs(local.x)>.499?local.z:local.x,local.y)+.5;
    float phase=time*.46+info.w;
    float sweep=fract(uv.x-uv.y*.42+phase);
    float bands=smoothstep(.15,.18,sweep)*(1.-smoothstep(.42,.48,sweep));
    float ring=1.-smoothstep(.018,.05,abs(length(uv-.5)-(.25+.07*sin(phase*4.))));
    float stripes=smoothstep(.38,.48,fract(uv.y*4.+phase));
    float columns=smoothstep(.2,.33,fract(uv.x*5.-phase));
    float pattern=mod(info.w,3.);
    if(pattern<1.)ring=stripes*.7;
    else if(pattern<2.)ring=columns*.55;
    float pulse=.65+.35*sin(phase*3.);
    vec3 ink=mix(tint,vec3(.9,.94,1.),bands*.29+ring*.36);
    ink*=.58+night*.93+pulse*.36;
    ink*=.85+.15*cos(uv.y*95.);
    gl_FragColor=vec4(ink,1.);
  }`;

type Part={matrix:T.Matrix4,color:T.Color,info:T.Vector4};

export function metropolitan(terrain:TerrainData,sky:Record<string,T.IUniform>,ground:T.MeshStandardMaterial){
  const group=new T.Group();
  const plan=cityPlan(terrain);
  const map=streets(plan);
  ground.userData.streets=map;
  ground.userData.cityNight=sky.night;
  group.userData.roofs=roofSurvey(plan);
  const cube=new T.BoxGeometry();
  const taper=new T.CylinderGeometry(.24,.5,1,4);
  taper.rotateY(Math.PI/4);
  const needle=new T.CylinderGeometry(.1,.5,1,8);
  const buildings:Part[]=[],peaks:Part[]=[],masts:Part[]=[],screens:Part[]=[];
  const pose=new T.Object3D();
  function part(batch:Part[],x:number,y:number,z:number,w:number,h:number,d:number,angle:number,color:number,style:number,seed:number,roll=0){
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.rotation.set(0,angle,roll);
    pose.updateMatrix();
    batch.push({matrix:pose.matrix.clone(),color:new T.Color(color),info:new T.Vector4(w,d,style,seed)});
  }
  const palette=[0x667f93,0xdfc199,0x919aa8,0xa8684b];
  const trim=0x909ba3;
  function tower(b:Building){
    const {x,z,width:w,depth:d,height:h,angle:a,style,seed,crown}=b;
    const tint=palette[style];
    function tier(from:number,to:number,scale:number,color=tint,kind=style,batch=buildings){
      part(batch,x,streetLevel+h*(from+to)/2,z,w*scale,h*(to-from),d*scale,a,color,kind,seed);
    }
    tier(-.08,.18,1,style===3?0xa8664c:0xb9ada0,3);
    tier(.18,.68,.91);
    if(crown==='spire'){
      tier(.68,.76,.77);
      tier(.76,.81,.56);
      tier(.81,.84,.41,0xffe5b5,4);
      tier(.84,.88,.29,0xe6ded1,1,peaks);
      tier(.88,.91,.16,0xffe5b5,4);
      tier(.91,1,.065,0xf0f0eb,4,masts);
    }else if(crown==='steps'){
      tier(.68,.8,.73);
      tier(.8,.88,.53);
      tier(.88,.93,.36,0xffe5b5,4);
      tier(.93,.97,.23,0xe6ded1,1,peaks);
      tier(.97,1,.055,0xe6ded1,1,masts);
    }else if(crown==='glass'){
      tier(.68,.88,.91,tint,0,peaks);
      tier(.88,.90,.32,0xb4d6e5,4);
      tier(.90,1,.065,0xb4d6e5,4,masts);
    }else if(crown==='terrace'){
      tier(.68,.78,.78);
      tier(.78,.9,.61);
      tier(.9,.96,.4,0xdae1e6,4,peaks);
      tier(.96,1,.12,trim,2,masts);
    }else{
      tier(.68,.92,.91);
      tier(.92,.95,.93,trim,2);
      tier(.95,1,.34,0x727a83,3);
      for(const side of [-1,1]){
        part(buildings,x+side*w*.29*Math.cos(a),streetLevel+h*.96,z-side*w*.29*Math.sin(a),
          w*.13,h*.02,d*.45,a,0x65717e,3,seed);
      }
    }
    if(h>85){
      const lamp=h>190?5:2.1;
      part(buildings,x,streetLevel+h-lamp/2,z,lamp,lamp,lamp,a,0xff211d,5,seed*.17);
    }
    if(h>120&&crown!=='flat'){
      for(const side of [-1,1]){
        const edge=w*.45*side;
        part(buildings,x+Math.cos(a)*edge,streetLevel+h*.425,z-Math.sin(a)*edge,
          1.4,h*.49,d*.91,a,0xe3d1b1,1,seed);
        if(h>200){
          const light=style===0?0x59bfff:style===1?0xffc875:0xa7d7ff;
          part(buildings,x+Math.cos(a)*edge,streetLevel+h*.425,z-Math.sin(a)*edge,
            1.8,h*.49,1.3,a,light,4,seed);
        }
      }
    }
    const commercial=Math.abs(x-360)<460&&Math.abs(z+670)<390;
    if(commercial&&h>54){
      const advertising=[0xff2246,0x03bbff,0xff9c24,0x8e49ff,0x23e8ad];
      for(const side of [-1,1]){
        const distance=side*(d*.5+1.1);
        const mx=x+Math.sin(a)*distance,mz=z+Math.cos(a)*distance;
        part(screens,mx,streetLevel+31,mz,w*.76,31,2,a,advertising[seed%5],0,seed);
        part(buildings,mx,streetLevel+47,mz,w*.8,1.5,2.4,a,0xffdab0,6,seed);
        if(h>110)part(screens,mx,streetLevel+66,mz,w*.56,34,2,a,advertising[(seed+2)%5],0,seed+1);
      }
    }
  }
  plan.buildings.forEach(tower);

  // Elevated expressway, suspension bridge and low amber runway lights.
  const bridge=(x:number,y:number,z:number,w:number,h:number,d:number,color=0x818794,style=3,angle=0)=>
    part(buildings,x,y,z,w,h,d,angle,color,style,x+z);
  for(let i=-25;i<=25;i++){
    const x=i*130;
    bridge(x,54,-930,130,8,84,0x565f68);
    bridge(x,24,-930,14,62,20);
    for(let lane=-2;lane<=2;lane++){
      bridge(x,58.2,-930+lane*13,130,.45,1,0xe9d8b6,4);
    }
    for(const side of [-1,1]){
      bridge(x,59,-930+side*40,130,2,2,0xffcf73,6);
    }
  }
  for(const side of [-1,1]){
    const z=-930+side*37;
    const suspension=(x:number)=>68+76*((x+700)/350)**2;
    for(let x=-1050;x<-350;x+=25){
      const y=suspension(x),next=suspension(x+25);
      bridge(x,(y+60)/2,z,1.6,y-60,1.6,0xb6b2ab);
      part(buildings,x+12.5,(y+next)/2,z,Math.hypot(25,next-y),3,3,0,0xb6b2ab,6,x,Math.atan2(next-y,25));
    }
  }
  for(const x of [-1050,-350]){
    for(const side of [-1,1])bridge(x,67,-930+side*37,22,163,18,0xbda487,1);
    bridge(x,136,-930,20,16,87,0xbda487,1);
    bridge(x,148,-930,18,8,86,0xffd69a,4);
  }
  for(let i=-12;i<14;i++){
    const z=i*130;
    bridge(-700,32,z,74,7,130,0x565f68);
    bridge(-700,5,z,14,55,12);
    for(let lane=-2;lane<=2;lane++)bridge(-700+lane*12,35.6,z,1,.45,130,0xe9d8b6,4);
    for(const side of [-1,1])bridge(-700+side*35,36,z,2,1.6,130,0xffcf73,6);
  }
  const resources:T.BufferGeometry[]=[];
  const materials:T.Material[]=[];
  function batch(items:Part[],geo:T.BufferGeometry,shader:string){
    const material=new T.ShaderMaterial({uniforms:sky,vertexShader:vertex,fragmentShader:shader});
    const mesh=new T.InstancedMesh(geo,material,items.length);
    const attrs=new T.InstancedBufferAttribute(new Float32Array(items.length*4),4);
    items.forEach(({matrix,color,info},i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,color);
      attrs.setXYZW(i,info.x,info.y,info.z,info.w);
    });
    geo.setAttribute('building',attrs);
    mesh.computeBoundingSphere();
    group.add(mesh);
    resources.push(geo);
    materials.push(material);
  }
  batch(buildings,cube,facade);
  batch(peaks,taper,facade);
  batch(masts,needle,facade);
  batch(screens,new T.BoxGeometry(),signs);
  group.userData.update=()=>{};
  group.userData.dispose=()=>{
    map.dispose();
    resources.forEach(g=>g.dispose());
    materials.forEach(m=>m.dispose());
  };
  return group;
}
