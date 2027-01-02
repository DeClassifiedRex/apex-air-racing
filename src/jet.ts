import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addFulcrum } from './fulcrum';
import { fitDetails } from './jet-details';
import { landingGear } from './gear';
import { layouts, loft, wing, type Section, type Station } from './airframes';
import { paintedSkin, panelCoordinates } from './aircraft-skin';
import type { JetSpec } from './data';
import type { Aircraft, FlightInput } from './physics';

const {lerp,clamp,smoothstep}=T.MathUtils;
const metal=(color:number,roughness=.42,metalness=.45)=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide});
type Part = (geo:T.BufferGeometry,material:T.Material,x?:number,y?:number,z?:number)=>T.Mesh;
type Motion = (aircraft:Aircraft,input:FlightInput,time:number,dt:number)=>void;
function batch(group:T.Group,material:T.Material,paint=false){
  const pieces=group.children.filter((p):p is T.Mesh=>p instanceof T.Mesh && p.material===material && p.children.length===0);
  if(!pieces.length)return;
  const parts=pieces.map(piece=>{
    piece.updateMatrix();
    const geo=piece.geometry.index?piece.geometry.toNonIndexed():piece.geometry.clone();
    geo.applyMatrix4(piece.matrix);
    geo.deleteAttribute('uv');
    group.remove(piece);
    piece.geometry.dispose();
    return geo;
  });
  const merged=mergeGeometries(parts)!;
  parts.forEach(p=>p.dispose());
  if(paint)panelCoordinates(merged);
  const mesh=new T.Mesh(merged,material);
  mesh.castShadow=mesh.receiveShadow=true;
  group.add(mesh);
}

function cockpit(part:Part, spec:JetSpec, trim:T.Material, glass:T.Material) {
  const {cockpit:center} = layouts[spec.id];
  const fulcrum = spec.id === 'fulcrum';
  const leather = metal(0x313a30,.8,.04);
  const frame = metal(0x343a3f,.48,.35);
  const strap = metal(0x9a9274,.77,.04);
  const buckle = metal(0xacaeae,.29,.7);
  const caution = metal(0xd7a530,.53,.18);
  const screen = new T.MeshBasicMaterial({color:0x72e2b3});
  const hud = new T.MeshPhysicalMaterial({color:0x92e8b9,transparent:true,opacity:.3,depthWrite:false,side:T.DoubleSide});
  const lift = fulcrum ? -.14 : -.06;
  const box = (w:number,h:number,l:number,x:number,y:number,z:number,m:T.Material) =>
    part(new T.BoxGeometry(w,h,l),m,x,y+lift,z+center);
  box(.69,.14,1.94,0,.5,-.13,frame);
  box(.47,.59,.28,0,.63,.35,frame);
  box(.39,.45,.16,0,.8,.29,leather).rotation.x=.14;
  box(.29,.22,.16,0,1,.36,trim);
  box(.23,.13,.11,0,1,.305,leather);
  box(.31,.035,.17,0,1.11,.36,frame);
  for (const side of [-1,1]) {
    box(.068,.51,.16,side*.2,.81,.32,frame);
    box(.046,.42,.027,side*.12,.79,.2,strap).rotation.z=side*.2;
    box(.056,.065,.034,side*.09,.735,.182,buckle);
    box(.08,.11,1.41,side*.32,.59,-.05,trim);
    box(.045,.19,.05,side*.19,.71,-.81,frame);
    box(.083,.047,.13,side*.12,1.03,.34,frame);
    box(.025,.055,.044,side*.095,1.12,.33,caution);
    for (let i=0; i<6; i++) {
      box(.027,.016,.034,side*.32,.651,-.57+i*.074,i===1 ? caution : buckle);
    }
    box(.14,.16,.016,side*.147,.65,-.66,frame);
    box(.107,.115,.02,side*.147,.65,-.649,trim);
    for (let i=0; i<4; i++) {
      box(.083,.003,.021,side*.147,.61+i*.025,-.638,screen);
    }
  }
  box(.53,.28,.32,0,.62,-.82,trim);
  box(.46,.047,.3,0,.77,-.79,frame);
  box(.36,.18,.012,0,.86,-.81,hud).rotation.x=-.18;
  box(.16,.003,.014,0,.85,-.8,screen);
  box(.003,.07,.012,0,.85,-.8,screen);
  if (!fulcrum) {
    const bubble = spec.id==='falcon'||spec.id==='lightning'||spec.id==='raptor';
    const shape:Station[]=[
      [-1.65,.05,.06,.49],[-1.27,.28,.29,.56],[-.81,.418,.464,.61],
      [-.15,.49,.61,.65],[.46,.48,.58,.64],[1.08,.36,.39,.63],
      [1.6,.16,.15,.58],[1.85,.04,.05,.54]
    ];
    if (bubble) {
      shape[2]=[-.81,.44,.51,.62];
      shape[3]=[-.15,.52,.64,.65];
    }
    const canopy = part(loft(shape,64,1,6),glass,0,0,center);
    if (!bubble) {
      part(loft([[-.85,.421,.467,.61],[-.77,.44,.492,.61]],64),frame,0,0,center);
    }
    for (const side of [-1,1]) {
      const rail = part(loft(shape.map(([z]) => [z,.033,.038,.54] as Station),12,1,6),frame,0,0,center);
      const vertices = rail.geometry.attributes.position;
      for (let i=0; i<vertices.count; i++) {
        const row = Math.floor(i / 12);
        const edge = row * 64 + (side < 0 ? 32 : 0);
        vertices.setX(i,vertices.getX(i)+canopy.geometry.attributes.position.getX(edge));
        vertices.setY(i,vertices.getY(i)+canopy.geometry.attributes.position.getY(edge)-.57);
      }
      rail.geometry.computeVertexNormals();
    }
  }
  return [leather,frame,strap,buckle,caution,screen,hud];
}

function engine(part:Part,x:number,y:number,z:number,r:number,rectangular:boolean,motions:Motion[]){
  const turbine = metal(0x222326,.61,.44);
  const nickel = metal(0x9d9892,.38,.66);
  const heat = metal(0x56463d,.46,.68);
  const titanium = metal(0x53575d,.39,.75);
  const liner = metal(0x393534,.73,.36);
  const glow = new T.MeshBasicMaterial({color:0xffad64});
  const scale = rectangular ? .52 : 1;
  const nozzle = part(loft([[-.98,r*1.13,r*1.13*scale,0],[-.75,r*1.15,r*1.15*scale,0],
    [-.56,r*1.08,r*1.08*scale,0],[-.04,r*.86,r*.86*scale,0],[-.03,r*.78,r*.78*scale,0],
    [-.8,r*.85,r*.85*scale,0]],48,rectangular ? .19 : 1,1),heat,x,y,z);
  nozzle.castShadow = nozzle.receiveShadow = true;
  const core = part(new T.CircleGeometry(r*.98,48),turbine,x,y,z-.79);
  core.scale.y = scale;
  const burner = part(new T.RingGeometry(r*.49,r*.56,48),glow,x,y,z-.77);
  burner.scale.y = scale;
  const petals = new T.Group();
  nozzle.add(petals);
  const blades = new T.Group();
  nozzle.add(blades);
  const ring = (radius:number,width:number,depth:number,mat:T.Material) => {
    const band = new T.Mesh(new T.TorusGeometry(r*radius,width,5,48),mat);
    band.scale.y = scale;
    band.position.z = depth;
    blades.add(band);
  };
  ring(1.14,.024,-.79,nickel);
  ring(1.08,.018,-.55,titanium);
  ring(.6,.022,-.73,liner);
  ring(.39,.019,-.69,liner);
  if (!rectangular) ring(.9,.014,.024,nickel);
  for (let i=0; i<20; i++) {
    const a=i*Math.PI/10;
    const spoke = new T.Mesh(new T.BoxGeometry(r*.76,.016,.036),liner);
    spoke.rotation.z = a;
    spoke.position.set(Math.cos(a)*r*.48,Math.sin(a)*r*.48*scale,-.7);
    blades.add(spoke);
    if (rectangular) continue;
    const plate = (width:number,thickness:number,length:number,radius:number,depth:number,mat:T.Material) => {
      const piece = new T.Mesh(new T.BoxGeometry(width*r,thickness,length),mat);
      piece.position.set(-Math.sin(a)*r*radius,Math.cos(a)*r*radius,depth);
      piece.rotation.x = -.21;
      piece.rotation.z = a;
      petals.add(piece);
    };
    plate(.285,.026,.62,1.01,-.27,titanium);
    plate(.108,.024,.51,1.055,-.29,nickel);
    plate(.23,.029,.092,1.115,-.54,nickel);
    plate(.23,.021,.58,.83,-.27,liner);
    plate(.065,.025,.47,.796,-.27,heat);
  }
  if (rectangular) {
    for (const side of [-1,1]) {
      const plate = new T.Mesh(new T.BoxGeometry(r*1.94,.065,.62),titanium);
      plate.position.set(0,side*r*.52,-.3);
      petals.add(plate);
      for (let i=0; i<6; i++) {
        const ridge = new T.Mesh(new T.BoxGeometry(.045,.026,.6),nickel);
        ridge.position.set((i-2.5)*r*.29,side*r*.59,-.29);
        petals.add(ridge);
      }
    }
  }
  const mergeParts = (group:T.Group) => {
    for (const mat of [nickel,heat,titanium,liner]) batch(group,mat);
  };
  mergeParts(blades);
  mergeParts(petals);
  const exhaust=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    uniforms:{power:{value:.25},time:{value:0},boost:{value:0}},
    vertexShader:`varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 coord; uniform float power,time,boost;
      void main(){
        float t=coord.y;
        float rings=pow(.5+.5*cos(t*34.-time*11.),4.);
        float fade=pow(1.-t,2.2);
        float a=fade*(.07+.23*rings)*power;
        vec3 flame=mix(vec3(.47,.64,1.),vec3(1.,.42,.12),smoothstep(.12,.6,t));
        gl_FragColor=vec4(flame*(1.+boost*2.),a);
      }`
  });
  const plume=part(loft([[0,r*.78,r*.78*scale,0],[.8,r*.62,r*.62*scale,0],[1.6,r*.51,r*.51*scale,0],[2.5,r*.11,r*.11*scale,0]],32,rectangular ? .24 : 1),exhaust,x,y,z);
  motions.push((a,_,time,dt)=>{
    const power=a.boosting?1:a.throttle*.36;
    exhaust.uniforms.power.value=power;
    exhaust.uniforms.time.value=time;
    exhaust.uniforms.boost.value=Number(a.boosting);
    plume.scale.z=lerp(plume.scale.z,.12+power*1.38,1-Math.exp(-dt*10));
    const opening=1.+power*.06;
    petals.scale.x=petals.scale.y=lerp(petals.scale.x,opening,1-Math.exp(-dt*6));
    glow.color.setRGB(power*power*2.35,power*power*.57,power*power*.12);
  });
  return [turbine,nickel,heat,glow,titanium,liner];
}

export function makeJet(spec:JetSpec,accent=0xe7e9ed,withDetails=true){
  const root=new T.Group();
  root.name=spec.id;
  root.scale.setScalar(1.12);
  const layout=layouts[spec.id];
  const {nose,tail,body,engine:offset,cockpit:seat,wing:outline,span,tailSpan}=layout;
  const fulcrum=spec.id==='fulcrum',hornet=spec.id==='hornet';
  const twin=spec.engines===2,stealth=spec.shape==='stealth';
  const finPair=twin&&spec.shape!=='canard'||spec.id==='lightning';
  const skin=paintedSkin(spec);
  root.userData.wetness=skin.userData.wetness;
  root.userData.waterBounce=skin.userData.waterBounce;
  root.userData.waterLight=skin.userData.waterLight;
  const trim=metal(0x353d46,.48,.42);
  const enamel=metal(accent,.51,.21);
  const intake=metal(0x24272c,.84,.15);
  const glass=new T.MeshPhysicalMaterial({
    color:stealth?0x9a8060:0x596d79,roughness:.095,metalness:.06,ior:1.52,clearcoat:1,clearcoatRoughness:.064,
    opacity:.72,transparent:true,depthWrite:false,side:T.FrontSide,envMapIntensity:2.1
  });
  const motions:Motion[]=[];
  const detail=new T.Group(),mechanics=new T.Group();
  root.add(detail,mechanics);
  const part:Part=(geometry,material,x=0,y=0,z=0)=>{
    const mesh=new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    detail.add(mesh);
    return mesh;
  };
  const surface=(geometry:T.BufferGeometry,x:number,y:number,z:number,turn:Motion)=>{
    const piece=new T.Mesh(geometry,skin);
    piece.castShadow=piece.receiveShadow=true;
    piece.position.set(x,y,z);
    panelCoordinates(geometry, piece.position);
    mechanics.add(piece);
    motions.push((a,input,time,dt)=>{
      turn(a,input,time,dt);
      piece.rotation.x=lerp(piece.rotation.x,piece.userData.pitch??0,1-Math.exp(-dt*12));
      piece.rotation.y=lerp(piece.rotation.y,piece.userData.yaw??0,1-Math.exp(-dt*12));
    });
    return piece;
  };
  const engineY=fulcrum?-.53:twin?-.14:-.08;
  const radius=fulcrum?.41:twin?.48:spec.id==='tigershark'?.5:.59;
  const materials:T.Material[]=[trim,enamel,intake,glass];
  if(fulcrum){
    addFulcrum(detail,skin,trim,glass);
    for(const child of [...detail.children]){
      if(!(child instanceof T.Mesh)||!/^(Aileron|Flaps|Rudder|Stabilizer|AirBrake)/.test(child.name))continue;
      child.geometry.computeBoundingBox();
      const pivot=child.geometry.boundingBox!.getCenter(new T.Vector3());
      pivot.z=child.geometry.boundingBox!.min.z;
      child.geometry.translate(-pivot.x,-pivot.y,-pivot.z);
      child.position.copy(pivot);
      if (child.material === skin) panelCoordinates(child.geometry, pivot);
      mechanics.add(child);
      motions.push((a,input,_,dt)=>{
        const target=child.name.startsWith('Aileron')?input.roll*Math.sign(pivot.x)*.3:
          child.name.startsWith('AirBrake')?Number(input.brake)*.35:
          child.name.startsWith('Stabilizer')?input.pitch*.24:child.name.startsWith('Flaps')&&input.brake ? .16 : 0;
        child.rotation.x=lerp(child.rotation.x,target,dt*9);
        if(child.name.startsWith('Rudder'))child.rotation.y=input.yaw*.25;
      });
    }
  }else{
    const joint=nose+(seat-nose)*.52;
    const profile:Station[]=[
      [nose,.012,.014,-.12],[nose+.37,.135,.148,-.096],[nose+.9,.275,.29,-.064],
      [joint,.45,.425,-.026],[seat-1.2,.51,.5,.01],[seat,.63,.54,.04],
      [seat+1.4,body*.93,.65,.055],[-.38,body,.66,.02],[2,body,.64,.025],
      [tail-2,body*.86,.59,.01],[tail-.89,twin?.5:radius*1.12,.53,engineY]
    ];
    const bodyGeo=loft(profile.slice(3),48,stealth?.66:.87);
    part(bodyGeo,skin);
    const noseGeo=loft(profile.slice(0,4),48,stealth?.66:.87);

    const nosePaint=metal(stealth ? 0x868d90 : 0x686f73,.55,.085);
    part(noseGeo,nosePaint);
    materials.push(nosePaint);
    const fairing = stealth ? .66 : .87;
    part(loft([[-.041,.442,.418,0],[-.009,.454,.431,0],[.032,.456,.432,0]],48,fairing,1),trim,0,-.026,joint);
    if (!stealth) {
      for (const side of [-1,1]) {
        const sensor = part(loft([[-.31,.013,.013,0],[-.12,.034,.032,0],[.12,.039,.035,0]],12),trim,side*.394,.036,joint+.24);
        sensor.rotation.y = side*.09;
      }
    }
    if (hornet || spec.id==='eagle' || spec.id==='falcon') {
      for (const side of [-1,1]) {
        part(loft([[-.3,.034,.016,0],[-.22,.063,.034,0],[.23,.057,.032,0]],16),enamel,side*.33,.285,joint+.09);
      }
    }
    part(loft([[seat+1.34,.31,.26,.57],[seat+2.3,.43,.32,.56],[2,.35,.24,.53],[tail-1.6,.14,.15,.41],[tail-.85,.04,.05,.3]]),skin);
    if(spec.id==='flanker'||spec.id==='berkut')part(loft([[tail-2,.44,.44,0],[tail,.31,.35,0],[nose+layout.length-.04,.035,.04,0]]),skin);
    if(!stealth&&spec.id!=='eagle'&&!hornet)part(loft([[-.48,.01,.01,0],[-.3,.019,.019,0],[.14,.035,.035,0]],12),trim,0,-.12,nose);
    for(const side of [-1,1]){
      const rootWidth=outline[0][0];
      const rootFront=outline[0][1];
      const extension:Section[]=hornet?[[.42,-5.28,1.87,.12],[1.25,-3.53,2.34,.24],[2.25,-.76,1.62,.08]]:
        [[.43,seat-.15,1.6,.15],[rootWidth+.44,rootFront-.76,2.4,.2],[rootWidth+.88,rootFront+.46,1.72,.073]];
      if(spec.shape!=='delta')part(wing(extension,side),skin,0,.12);
      const flex=spec.id==='flanker'?-.04:-.015;
      const hinge=.79;
      const forward=outline.map(([x,a,b,t])=>[x,a,lerp(a,b,hinge),t] as Section);
      part(wing(forward,side,16,flex),skin,0,.08);
      const control=outline.map(([x,a,b,t])=>[x,lerp(a,b,hinge)+.012,b,t*.46] as Section);
      const pivot=control[0][1];
      const trailing=control.map(([x,a,b,t])=>[x,a-pivot,b-pivot,t] as Section);
      const flap=surface(wing(trailing,side,9,flex),0,.08,pivot,(a,input)=>{
        flap.userData.pitch=side*input.roll*.22+(spec.shape==='canard'||spec.shape==='delta'?input.pitch*.22:0)-Number(input.brake)*.22;
      });
      if(spec.shape==='canard'||spec.id==='berkut'){
        const canard=surface(wing([[.48,-.55,.48,.09],[2.5,.25,.93,.045]],side),0,.31,layout.intake-.81,(_,input)=>{
          canard.userData.pitch=input.pitch*.29;
        });
      }
      if(tailSpan){
        const stab=surface(wing([[.49,-1.8,1.43,.14],[tailSpan,.19,1.55,.049]],side,14,-.029),
          0,.15,tail-1.5,(_,input)=>{stab.userData.pitch=input.pitch*.26+side*input.roll*.09});
      }
      if(hornet||spec.id==='tigershark'||spec.id==='falcon'){
        const tip=outline.at(-1)!;
        part(loft([[tip[1]-.56,.01,.01,.08],[tip[1]-.2,.068,.065,.08],[tip[2]+.36,.065,.058,.08]],18),trim,side*span*.5);
      }
      if(layout.inlet==='chin'&&side===1)continue;
      const chin=layout.inlet==='chin';
      const square=layout.inlet==='box';
      const x=chin?0:side*(layout.inlet==='side'?body*.96:body*1.04);
      const y=chin?-.58:layout.inlet==='under'?-.43:-.13;
      const width=chin?body*.86:square?.66:.49;
      const depth=chin?.41:square?.49:.46;
      const start=layout.intake;
      const endX=twin?side*offset:0;
      const duct=loft([[start,width,depth,0],[start+.19,width*1.09,depth*1.06,.02],
        [start+1.15,width*1.16,depth*1.2,.11],[2.9,width*1.18,depth*1.18,.16],[tail-.86,radius*1.15,radius*1.14,engineY-y]],36,square?.31:.66);
      const vertex=duct.attributes.position;
      for(let i=0;i<vertex.count;i++){
        const z=vertex.getZ(i);
        vertex.setX(i,vertex.getX(i)+lerp(x,endX,smoothstep(z,1,tail-1)));
      }
      duct.computeVertexNormals();
      part(duct,skin,0,y);
      const lip = loft([[-.064,width*.978,depth*.982,0],[-.016,width*1.008,depth*1.009,0],
        [.052,width*1.032,depth*1.027,0]],36,square ? .31 : .66,2);
      part(lip,nosePaint,x,y,start);
      if (chin && twin) {
        part(new T.BoxGeometry(.046,depth*1.82,.62),trim,x,y,start+.24);
      }
      if (hornet || layout.inlet==='side') {
        const divider = part(new T.BoxGeometry(.042,depth*1.69,.58),trim,x-side*width*.89,y+.06,start+.12);
        divider.rotation.y = side*.13;
      }
      part(loft([[0,width,depth,0],[.05,width*.9,depth*.86,0],[.55,width*.81,depth*.76,0]],36,square?.31:.66),intake,x,y,start);
      const back=part(new T.CircleGeometry(width,36),intake,x,y,start+.52);
      back.scale.y=depth/width;
      if(square)part(new T.BoxGeometry(width*2,.05,.41),trim,x,y+depth*.8,start+.12);
    }
    for(const side of finPair?[-1,1]:[0]){
      const x=side*((offset||.95)+.35),y=.27;
      const angle=Math.PI/2-side*layout.cant;
      const height=layout.fin;
      const fin=part(wing([[0,tail-4.82,tail-.56,.139],[height,tail-2.27,tail-.83,.054]],1),skin,x,y);
      fin.rotation.z=angle;
      const rudder=surface(wing([[0,-.69,.18,.064],[height-.19,-.31,-.055,.032]],1),x,y,tail-.75,(_,input)=>{rudder.userData.yaw=input.yaw*.22});
      rudder.rotation.z=angle;
      const stripe=part(wing([[height-.21,tail-2.45,tail-.81,.06],[height+.012,tail-2.27,tail-.83,.051]],1),enamel,x,y);
      stripe.rotation.z=angle;
      part(loft([[-.36,.023,.026,0],[-.17,.055,.062,0],[.4,.045,.046,0]],16),trim,x+Math.cos(angle)*height,y+Math.sin(angle)*height,tail-1.45);
    }
    const brake=surface(wing([[-.29,0,1.18,.03],[.29,0,1.18,.03]],1),0,.735,.48,(_,input)=>{brake.userData.pitch=input.brake?-.69:0});
    brake.castShadow=true;
    if (!stealth) {
      const aerial = part(wing([[0,-.14,.17,.023],[.21,.068,.14,.012]],1),trim,0,.755,seat+2.19);
      aerial.rotation.z = Math.PI/2;
      for (const side of [-1,1]) {
        const tip = outline.at(-1)!;
        const wingLight = part(loft([[tip[1]-.043,.021,.024,0],[tip[1]+.037,.074,.052,0],[tip[1]+.18,.06,.032,0]],12),enamel,side*tip[0],.08);
        wingLight.rotation.z = side*.1;
      }
    }
  }
  materials.push(...cockpit(part,spec,trim,glass));
  for(const x of twin?[-offset,offset]:[0]){
    materials.push(...engine(part,x,engineY,tail,radius,spec.id==='raptor',motions));
  }
  for(const side of [-1,1]){
    const last=outline.at(-1)!;
    const light=part(new T.SphereGeometry(.056,12,8),new T.MeshBasicMaterial({color:side<0?0xff3019:0x34ff98}),
      side*(fulcrum?5.54:last[0]-.04),fulcrum?-.21:.08,fulcrum?3.93:(last[1]+last[2])*.5);
    light.name='navigation';
    (light.material as T.MeshBasicMaterial).color.multiplyScalar(3);
  }
  const beacon=part(new T.SphereGeometry(.063,10,6),new T.MeshBasicMaterial({color:0xff5544}),0,.71,1.5);
  const strobe=part(new T.SphereGeometry(.055,10,6),new T.MeshBasicMaterial({color:0xffffff}),0,.24,tail-.75);
  (beacon.material as T.MeshBasicMaterial).color.multiplyScalar(4);
  (strobe.material as T.MeshBasicMaterial).color.multiplyScalar(6);
  motions.push((_,__,time)=>{
    beacon.visible=time%1.1<.095;
    strobe.visible=time%1.3<.06;
  });
  for(const mat of new Set(materials))batch(detail,mat);
  batch(detail,skin,true);
  if(withDetails)root.userData.detailReady=fitDetails(detail,spec.id);
  const gear=landingGear(spec,trim);
  gear.group.visible=false;
  mechanics.add(gear.group);
  root.userData.gear=gear.update;
  const proxies=[8,5,3].map((resolution,index)=>{
    const proxy=new T.Group();
    const simple=index===2;
    const shape=loft([[nose,.01,.01,-.12],[seat,.65,.63,.02],[0,body,.7,.04],[tail-1,body*.8,.5,0],[tail,.47,.45,0]],resolution*2,.86,1);
    proxy.add(new T.Mesh(shape,skin));
    for(const side of [-1,1]){
      const main=new T.Mesh(wing(outline,side,resolution),skin);
      proxy.add(main);
      if(tailSpan)proxy.add(new T.Mesh(wing([[.41,tail-3.4,tail-.14,.13],[tailSpan,tail-1.24,tail+.1,.05]],side,resolution),skin));
      if(spec.shape==='canard'||spec.id==='berkut')proxy.add(new T.Mesh(wing([[.42,layout.intake-1.5,layout.intake,.09],[2.5,layout.intake-.35,layout.intake+.25,.05]],side,resolution),skin));
      if(finPair||side===1){
        const fin=new T.Mesh(wing([[0,tail-4.82,tail-.56,.14],[layout.fin,tail-2.27,tail-.83,.05]],1,resolution),skin);
        fin.rotation.z=Math.PI/2-(finPair?side*layout.cant:0);
        fin.position.set(finPair?side*(offset+.35):0,.24,0);
        proxy.add(fin);
      }
      if(twin){
        const exhaust=new T.Mesh(loft([[0,.61,.6,0],[tail,.49,.49,0]],resolution*2,1,1),skin);
        exhaust.position.set(side*offset,engineY,0);
        proxy.add(exhaust);
      }
    }
    if(!simple)proxy.add(new T.Mesh(loft([[seat-1.5,.12,.11,.51],[seat,.47,.53,.68],[seat+1.55,.11,.1,.55]],resolution*2,1,1),trim));
    batch(proxy,skin,true);
    batch(proxy,trim);
    root.add(proxy);
    proxy.visible=false;
    return proxy;
  });
  let level=0;
  root.userData.lod=(camera:T.PerspectiveCamera,height:number)=>{
    const distance=camera.position.distanceTo(root.position);
    const pixels=layout.length*root.scale.x*height/(2*distance*Math.tan(camera.fov*Math.PI/360));
    const limits=[142,65,23];
    while(level<3&&pixels<limits[level]*.9)level++;
    while(level>0&&pixels>limits[level-1]*1.1)level--;
    mechanics.visible=detail.visible=level===0;
    proxies.forEach((proxy,i)=>{proxy.visible=level===i+1});
  };
  root.userData.animate=(aircraft:Aircraft,input:FlightInput,time:number,dt:number)=>{
    for(const move of motions)move(aircraft,input,time,dt);
  };
  return root;
}
