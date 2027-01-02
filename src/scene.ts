import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { FinishPass } from './finish';
import { makeJet } from './jet';
import { layouts } from './airframes';
import { makeVapor } from './vapor';
import { loadTerrain, updateTerrainShadows, WORLD_SIZE, type TerrainData } from './terrain';
import { recoveryPoint, spawnPoint, routeInfo } from './routes';
import { Approach } from './approach';
import { Rival } from './rival';
import { landscapeMesh } from './landscape';
import { elevation, loadRelief } from './relief';
import { loadSurfaces } from './terrain-material';
import { loadScenery } from './scenery';
import { AtmospherePass } from './atmosphere';
import { Ocean } from './ocean';
import { atmosphere, worldMinutes } from './environment';
import { landmarks } from './landmarks';
import { metropolitan } from './city';
import { courseById, jetById, timeOfDay, type Course, type RaceSettings } from './data';
import { Aircraft, crossedGate, type FlightInput } from './physics';
import type { Pilot } from './network';

const skyVertex=`varying vec3 vWorld; void main(){vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const skyFragment=`
  uniform float night,mirrorView;
  uniform vec3 solar,lunar;
  uniform vec3 sunlight;
  varying vec3 vWorld; uniform vec3 sunDir;uniform vec3 skyColor;uniform vec3 hazeColor;uniform float time;uniform float cloudCover;uniform float cloudSteps;
  float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
  float density(vec3 p){vec3 q=p*.0012+vec3(time*.003,0.,0.);float f=n(q)*.57+n(q*2.02)*.28+n(q*4.1)*.15;float layer=smoothstep(1800.,2050.,p.y)*(1.-smoothstep(2450.,2850.,p.y));return smoothstep(.56-cloudCover*.13,.79,f)*layer;}
  void main(){
    vec3 ray=normalize(vWorld-cameraPosition);float mu=max(0.,dot(ray,sunDir));float h=max(0.,ray.y);
    // Rayleigh phase and a forward Mie lobe produce a hazy, sunlit atmosphere.
    float rayleigh=.75*(1.+mu*mu);
    float mie=.004/pow(max(.002,1.0+.94*.94-2.*.94*mu),1.5);
    float thickness=exp(-max(0.,cameraPosition.y)/8300.);
    vec3 extinction=exp(-vec3(.045,.087,.18)*thickness/max(.09,h));
    vec3 col=mix(hazeColor,skyColor,pow(h,.38))*mix(vec3(1.),extinction,.33);
    col+=sunlight*(rayleigh*h*.038+mie*.26+pow(mu,26.)*.18);
    float disc=smoothstep(.99993,.99997,dot(ray,solar));
    col+=sunlight*disc*6.;
    if(night>.001){
      vec3 cell=ray*390.;
      float stars=step(.994,hash(floor(cell)))*(1.-smoothstep(.06,.36,length(fract(cell)-.5)));
      col+=stars*smoothstep(.02,.23,h)*1.7*night;
      col+=vec3(.56,.69,.86)*smoothstep(.99983,.9999,dot(ray,lunar))*3.*night;
    }
    if(mirrorView>.5&&abs(ray.y)>.012&&cloudCover>0.){
      float a=(1800.-cameraPosition.y)/ray.y,b=(2850.-cameraPosition.y)/ray.y;
      float enter=max(0.,min(a,b)),exit=max(enter,max(a,b));
      float stepSize=min(680.,(exit-enter)/7.);float trans=1.;vec3 clouds=vec3(0.);
      enter+=stepSize*(hash(floor(ray*1570.))-.5);
      for(int i=0;i<20;i++){if(i>=7)break;vec3 p=cameraPosition+ray*(enter+(float(i)+.5)*stepSize);float d=density(p);float shadow=density(p+sunDir*220.);float a=1.-exp(-d*stepSize*.0035);vec3 light=mix(skyColor*.55+hazeColor*.28,sunlight*1.18,exp(-shadow*3.));clouds+=trans*a*light;trans*=1.-a;if(trans<.04)break;}
      col=mix(col,col*trans+clouds,smoothstep(.012,.18,abs(ray.y)));
    }
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
interface Bot { name:string; mesh:THREE.Group; pilot:Rival; finishedAt:number|null; }
export interface RaceSnapshot { speed:number; altitude:number; stamina:number; boosting:boolean; gForce:number; throttle:number; stalled:boolean; progress:number; lap:number; gateDistance:number; elapsed:number; countdown:number; finished:boolean; place:number; total:number; pilots:{name:string;progress:number;time:number|null;self:boolean}[]; wrongWay:boolean; }

export class FlightWorld {
  renderer:THREE.WebGLRenderer;scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.14,65000);
  composer:EffectComposer;motion:FinishPass;
  private reflections:THREE.PMREMGenerator;
  private environment?:THREE.WebGLRenderTarget;
  group=new THREE.Group();jet:THREE.Group;terrain!:TerrainData;course:Course=courseById('alpine');
  aircraft=new Aircraft(jetById('falcon'));mode:'menu'|'hangar'|'race'='menu';settings!:RaceSettings;
  private ocean!:Ocean;
  private air!:AtmospherePass;
  sky!:THREE.Mesh<THREE.SphereGeometry,THREE.ShaderMaterial>;water!:THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  gates:THREE.Group[]=[];bots:Bot[]=[];remotes=new Map<string,THREE.Group>();remoteData:Pilot[]=[];
  progress=0;startsAt=0;finishedAt=0;lapTimes:number[]=[];lapStart=0;paused=false;cameraMode=0;motionBlur=true;clouds=true;
  onGate?:()=>void;onFinish?:()=>void;onRespawn?:()=>void;

  private time=0;private last=performance.now();private menuOrigin=new THREE.Vector3();private prev=new THREE.Vector3();private crashCooldown=0;
  private online=false;private playerId='';private playerName='Maverick';private gatePassedAt=0;private frame=0;

  private pauseTimestamp=0;
  private approach:Approach|null=null;
  get recovering(){return this.approach!==null;}
  dynamicFov=true;
  private sun=new THREE.DirectionalLight();
  private ambient=new THREE.HemisphereLight();
  private ground!:ReturnType<typeof landscapeMesh>;
  private shadowKey='';
  private cloudSteps=12;
  private quality='medium';
  private visualTime=0;
  private vapor=makeVapor(this.scene);
  updateVisuals(dt:number,input:FlightInput) {
    this.visualTime+=dt;
    const height=this.renderer.domElement.height;
    this.jet.userData.lod(this.camera,height);
    this.jet.userData.gear(this.mode==='hangar',this.mode==='race'?this.aircraft.speed:0,dt);

    this.jet.userData.animate(this.aircraft,input,this.visualTime,dt);
    if(this.mode==='race'&&!this.paused)this.vapor.update(this.aircraft,this.camera,dt,this.settings.weather==='cloudy'||this.settings.weather==='rain');
    else if(this.mode!=='race')this.vapor.reset();
    for(const mesh of this.remotes.values())mesh.userData.lod(this.camera,height);
    for(const bot of this.bots)bot.mesh.userData.lod(this.camera,height);
  }
  private routePreview!:ReturnType<typeof routeInfo>;
  private loadVersion=0;
  static async create(canvas:HTMLCanvasElement) {
    const world=new FlightWorld(canvas);
    const noise=await fetch('/world/clouds.bin').then(r=>r.arrayBuffer());
    world.air=new AtmospherePass(world.camera,new Uint8Array(noise));
    world.composer.addPass(world.air);
    world.composer.addPass(world.motion);
    await world.loadCourse(world.course);
    world.setJet('falcon');
    await world.jet.userData.detailReady;
    world.camera.position.copy(world.menuOrigin).add(new THREE.Vector3(17,6,21));
    return world;
  }
  private constructor(canvas:HTMLCanvasElement) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));this.renderer.setSize(innerWidth,innerHeight);
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=0.95;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.reflections=new THREE.PMREMGenerator(this.renderer);
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(1024,1024);
    Object.assign(this.sun.shadow.camera,{left:-13,right:13,bottom:-13,top:13,near:2,far:65});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias=.028;
    this.sun.shadow.bias=-.00025;
    this.sun.shadow.radius=2.5;
    this.scene.add(this.ambient,this.sun,this.sun.target);
    this.scene.add(this.group);
    this.jet=makeJet(jetById('falcon'));this.scene.add(this.jet);
    this.composer=new EffectComposer(this.renderer);
    for(const target of [this.composer.renderTarget1,this.composer.renderTarget2]){
      target.depthTexture=new THREE.DepthTexture(target.width,target.height,THREE.UnsignedIntType);
    }
    this.composer.addPass(new RenderPass(this.scene,this.camera));
    this.motion=new FinishPass(this.camera);
    addEventListener('resize',()=>this.resize());
  }
  setQuality(quality:string) {
    this.quality=quality;
    this.renderer.setPixelRatio(quality==='high'?Math.min(devicePixelRatio,1.75):quality==='medium'?1:0.7);
    this.cloudSteps=quality==='high'?18:quality==='medium'?12:7;
    this.sky.material.uniforms.cloudSteps.value=this.cloudSteps;
    this.resize();
  }
  resize(){this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);this.composer.setPixelRatio(this.renderer.getPixelRatio());this.composer.setSize(innerWidth,innerHeight);}
  async loadCourse(course:Course) {
    const version=++this.loadVersion;
    const [terrain,relief,surfaces,library]=await Promise.all([loadTerrain(course),loadRelief(course.id),loadSurfaces(course),loadScenery(course)]);
    if(version!==this.loadVersion){surfaces.dispose();library.dispose();return;}
    this.routePreview=routeInfo(course);
    this.disposeGroup(this.group);this.group.clear();this.remotes.clear();this.course=course;
    this.terrain=terrain;
    this.ground=landscapeMesh(course,this.terrain,relief,surfaces,library);
    this.group.add(this.ground.root);
    this.shadowKey='';
    this.scene.fog=new THREE.FogExp2(course.fog,0.000115);
    const sunDir=new THREE.Vector3(-0.7,course.sun,-0.6).normalize();
    this.sky=new THREE.Mesh(new THREE.SphereGeometry(42000,28,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{mirrorView:{value:0},solar:{value:sunDir.clone()},lunar:{value:sunDir.clone()},sunDir:{value:sunDir},night:{value:0},sunlight:{value:new THREE.Color()},skyColor:{value:new THREE.Color(course.sky)},hazeColor:{value:new THREE.Color(course.fog)},time:{value:0},cloudCover:{value:0.65},cloudSteps:{value:12}},vertexShader:skyVertex,fragmentShader:skyFragment}));
    this.sky.frustumCulled=false;this.group.add(this.sky);
    const structures=course.id==='metro'
      ?metropolitan(terrain,this.sky.material.uniforms,this.ground.material)
      :landmarks(course,terrain,this.sky.material.uniforms.night,this.ground.objects);
    this.group.add(structures);
    this.ground.root.userData.structures=structures;
    this.air.setCourse(terrain,this.sky.material.uniforms);
    const bed=course.biome==='island'||course.biome==='coastal'?4:course.biome==='arctic'?0:2;
    this.ocean=new Ocean(course,terrain,this.sky.material.uniforms,this.ground.material,surfaces.layers[bed].color);
    this.water=this.ocean.mesh;
    this.group.add(this.water);
    this.gates=this.terrain.gates.map((p,i)=>{
      const g=new THREE.Group();g.position.copy(p);g.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),this.terrain.gateDirections[i]);
      const ring=new THREE.Mesh(new THREE.TorusGeometry(142,2.7,8,80),new THREE.MeshBasicMaterial({color:i===0?0xc6f35a:0xe9eee2,transparent:true,opacity:0.6}));g.add(ring);
      const inner=new THREE.Mesh(new THREE.TorusGeometry(149,0.65,4,80),new THREE.MeshBasicMaterial({color:0xc6f35a,transparent:true,opacity:0.18}));g.add(inner);
      for(let j=0;j<4;j++){const block=new THREE.Mesh(new THREE.BoxGeometry(10,24,5),new THREE.MeshBasicMaterial({color:i===0?0xc6f35a:0xe0e9df}));block.position.set(Math.sin(j*Math.PI/2)*142,Math.cos(j*Math.PI/2)*142,0);block.rotation.z=-j*Math.PI/2;g.add(block);}

      const label=document.createElement('canvas');label.width=256;label.height=96;const ctx=label.getContext('2d')!;ctx.font='600 60px sans-serif';ctx.textAlign='center';ctx.fillStyle='#deefd4';ctx.fillText(i===0?'START':String(i).padStart(2,'0'),128,70);
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(label),transparent:true,depthTest:false,opacity:0.85}));sprite.scale.set(80,30,1);sprite.position.y=182;g.add(sprite);
      this.group.add(g);return g;
    });
    this.menuOrigin.set(0,Math.max(1600,course.terrain*1.95),0);
    this.updateGateColors();
  }
  private updateReflections(){

    // Bake a small linear sky and ground probe only when the light changes.

    const sky=this.sky.material.uniforms;
    const width=128,height=64;
    const pixels=new Uint16Array(width*height*4);
    const color=new THREE.Color(),direction=new THREE.Vector3(),glint=new THREE.Color();
    const ground=new THREE.Color(this.course.rock).multiplyScalar((.15+.5*(1-sky.night.value)));
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const latitude=(y+.5)/height*Math.PI-Math.PI/2;
      const lon=(x+.5)/width*Math.PI*2-Math.PI;
      direction.set(Math.cos(lon)*Math.cos(latitude),Math.sin(latitude),Math.sin(lon)*Math.cos(latitude));
      const altitude=direction.y;
      color.copy(sky.hazeColor.value).lerp(altitude>0?sky.skyColor.value:ground,Math.min(1,Math.sqrt(Math.abs(altitude))));
      const dot=Math.max(0,direction.dot(sky.sunDir.value));
      color.add(glint.copy(sky.sunlight.value).multiplyScalar(Math.pow(dot,140)*3.5));
      const i=(y*width+x)*4;
      pixels[i]=THREE.DataUtils.toHalfFloat(color.r);
      pixels[i+1]=THREE.DataUtils.toHalfFloat(color.g);
      pixels[i+2]=THREE.DataUtils.toHalfFloat(color.b);
      pixels[i+3]=THREE.DataUtils.toHalfFloat(1);
    }
    const panorama=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat,THREE.HalfFloatType);
    panorama.mapping=THREE.EquirectangularReflectionMapping;
    panorama.needsUpdate=true;
    this.environment=this.reflections.fromEquirectangular(panorama,this.environment);
    this.scene.environment=this.environment.texture;
    panorama.dispose();
  }
  private lightMinute=-1;
  private lightWeather='';
  private cycleSeconds=0;
  setLighting(settings:RaceSettings,minutes=timeOfDay(settings.time)) {
    const state=atmosphere(minutes,settings.weather);
    const sky=this.sky.material.uniforms;
    sky.cloudSteps.value=this.cloudSteps;
    sky.sunDir.value.copy(state.lightDirection);
    this.ground.material.userData.lightDirection.copy(state.lightDirection);
    sky.solar.value.copy(state.direction);
    sky.lunar.value.copy(state.moon);
    sky.night.value=state.night;
    sky.sunlight.value.copy(state.light);
    sky.skyColor.value.copy(state.sky);
    sky.hazeColor.value.copy(state.haze);
    sky.cloudCover.value=this.clouds?state.cover:0;
    this.ground.material.userData.coverage.value=Math.min(1,sky.cloudCover.value);
    this.ground.material.userData.wetness.value=state.wetness;
    this.air.weatherFog.value=state.visibility;
    this.motion.uniforms.rain.value=settings.weather==='rain'?1:0;
    this.ground.root.userData.structures.userData.update();
    this.sun.color.copy(state.light);
    this.sun.intensity=1;
    this.sun.shadow.radius=2.1+state.night*1.5+state.wetness*1.8;
    this.ambient.color.copy(state.sky).lerp(state.haze,.5).addScalar(.046*state.night);
    this.ambient.groundColor.set(this.course.rock).multiplyScalar(.2+state.day*.82);
    this.ambient.intensity=.89+state.day*.43;
    this.scene.environmentIntensity=.36+state.day*.27;
    const fog=this.scene.fog as THREE.FogExp2;
    fog.color.copy(state.haze).multiplyScalar(.52+.18*state.day);
    fog.density=settings.weather==='cloudy'?.00015:.000092+state.visibility*.45;
    this.water.material.uniforms.waterColor.value.set(this.course.water).multiplyScalar(.09+state.day*.86);
    this.renderer.toneMappingExposure=state.exposure;
    // The direct light moves every frame. Rebuild the filtered probe only
    // when its angular displacement is significant.
    const delta=Math.abs(this.lightMinute-minutes);
    if(!this.shadowKey||this.lightWeather!==settings.weather||Math.min(delta,1440-delta)>=5){
      this.updateReflections();
      updateTerrainShadows(this.ground.heights,this.ground.material.userData.shade,state.lightDirection,
        this.ground.root.userData.structures.userData.roofs);
      this.shadowKey=this.course.id;
      this.lightWeather=settings.weather;
      this.lightMinute=minutes;
    }
  }
  setJet(id:string) {
    this.scene.remove(this.jet);this.disposeGroup(this.jet);
    this.jet=makeJet(jetById(id));this.scene.add(this.jet);this.aircraft.spec=jetById(id);
  }
  async startRace(settings:RaceSettings,jetId:string,name:string,startsAt=Date.now()+4000,online=false,playerId='') {
    if(this.course.id!==settings.map||this.mode==='race')await this.loadCourse(courseById(settings.map));
    this.settings={...settings};this.setJet(jetId);
    await this.jet.userData.detailReady;
    this.mode='race';this.progress=0;this.finishedAt=0;this.lapTimes=[];this.lapStart=startsAt;this.startsAt=startsAt;
    this.online=online;this.playerId=playerId;this.playerName=name;this.paused=false;this.cameraMode=0;
    this.bots=[];this.remoteData=[];this.crashCooldown=0;
    this.setLighting(settings);
    this.aircraft.crashes=0;
    this.cycleSeconds=0;

    this.spawn(false,true);
    const names=['VESPER','GHOST','NOVA','ICARUS','KITE','SPECTRE','RAVEN'];
    const accents=[0xf5ba74,0xa3c8ed,0xe19ab1,0xe7ddb2];
    const count=online?0:Math.min(settings.bots,names.length);
    for(let i=0;i<count;i++){
      const pilot=new Rival(this.terrain.route,this.aircraft.spec,i,settings.botDifficulty);
      const mesh=makeJet(pilot.spec,accents[i%accents.length]);
      mesh.position.copy(pilot.position);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),pilot.direction);
      this.group.add(mesh);
      this.bots.push({name:names[i],mesh,pilot,finishedAt:null});
    }
    this.camera.position.copy(this.aircraft.position).add(new THREE.Vector3(0,7,35).applyQuaternion(this.aircraft.quaternion));this.updateGateColors();
  }
  returnToMenu() {this.mode='menu';this.paused=false;this.jet.visible=true;this.bots.forEach(b=>{this.group.remove(b.mesh);this.disposeGroup(b.mesh);});this.bots=[];for(const m of this.remotes.values()){this.group.remove(m);this.disposeGroup(m);}this.remotes.clear();this.remoteData=[];this.updateGateColors();}

  spawn(notify=true,launch=false) {
    if(notify&&(this.crashCooldown>0||Date.now()<this.startsAt||this.finishedAt))return;
    this.vapor.reset();
    const route=this.terrain.route;
    const recovery=launch?null:recoveryPoint(route,this.progress);
    const {position,direction}=recovery??spawnPoint(route,0);
    this.approach=recovery?new Approach(route,recovery.distance):null;
    const reserve=this.aircraft.stamina;
    this.aircraft.reset(position,direction);
    if(recovery)this.aircraft.throttle=.72;
    this.aircraft.gForce=1;
    this.aircraft.boosting=false;
    this.crashCooldown=launch?0:3;
    this.prev.copy(position);
    this.camera.up.set(0,1,0);
    this.camera.position.copy(position).addScaledVector(direction,-27).add(new THREE.Vector3(0,5.7,0));
    this.camera.lookAt(position.clone().addScaledVector(direction,100));
    this.motion.resetHistory();
    this.updateGateColors();
    if(!launch)this.aircraft.stamina=Math.min(reserve,45);
    if(notify){this.aircraft.crashes++;this.onRespawn?.();}
  }
  setRemotes(pilots:Pilot[],id:string){this.remoteData=pilots.filter(p=>p.id!==id);}
  private updateGateColors() {

    for(let i=0;i<this.gates.length;i++) {
      const g=this.gates[i],mat=(g.children[0] as THREE.Mesh<THREE.TorusGeometry,THREE.MeshBasicMaterial>).material;

      mat.color.setHex(i===this.progress%20?0xc6f35a:0xe4eddf);mat.opacity=i===this.progress%20?1:0.3;
      g.visible=this.mode==='race';
    }
  }
  frameStep(input:FlightInput):RaceSnapshot|null {
    const now=performance.now(),dt=Math.min(0.05,(now-this.last)/1000);this.last=now;this.time+=dt;this.frame++;
    this.water.material.uniforms.time.value=this.time;this.sky.material.uniforms.time.value=this.time;
    this.ground.material.userData.cloudTime.value=this.time;
    const wetness=this.ground.material.userData.wetness.value;
    this.ocean.lightAircraft(this.jet,wetness);
    for(const bot of this.bots)this.ocean.lightAircraft(bot.mesh,wetness);
    for(const mesh of this.remotes.values())this.ocean.lightAircraft(mesh,wetness);
    if(!this.paused)this.motion.uniforms.rainTime.value=this.time;
    this.motion.uniforms.rainDirection.value.x=.12+.18*Math.sin(this.time*.8)+this.camera.matrixWorld.elements[1]*.6;
    let snapshot:RaceSnapshot|null=null;
    if(this.mode!=='race') {
      this.jet.position.copy(this.menuOrigin);this.jet.position.y+=Math.sin(this.time*0.65)*1.1;
      this.jet.rotation.set(0.08+Math.sin(this.time*0.3)*0.025,this.mode==='hangar'?this.time*0.11:-0.52,-0.12);
      this.camera.fov=42;this.camera.updateProjectionMatrix();
      const offset=this.mode==='hangar'?new THREE.Vector3(16,8,24):new THREE.Vector3(17,8,25);
      const target=this.menuOrigin.clone().add(this.mode==='hangar'?new THREE.Vector3(-4,-.6,0):new THREE.Vector3(-7,-2.5,0));
      this.camera.position.lerp(this.menuOrigin.clone().add(offset),1-Math.exp(-dt*3));this.camera.lookAt(target);this.jet.visible=true;
    } else {
      let timeNow=Date.now();
      if(this.paused){this.pauseTimestamp||=timeNow;timeNow=this.pauseTimestamp;}else this.pauseTimestamp=0;
      const live=timeNow>=this.startsAt&&!this.paused&&!this.finishedAt;
      if(live) {
        if(this.settings.dynamicTime){
          this.cycleSeconds=this.online?(timeNow-this.startsAt)/1000:this.cycleSeconds+dt;
          this.setLighting(this.settings,worldMinutes(this.settings,this.cycleSeconds));
        }
        this.prev.copy(this.aircraft.position);
        const steps=3;
        if(input.pitch||input.yaw||input.roll)this.approach=null;
        if(this.approach)input=this.approach.controls(this.aircraft,input);
        for(let i=0;i<steps;i++)this.aircraft.step(dt/steps,input,!!this.approach||this.settings.assist,this.settings.weather==='windy'?Math.sin(this.time*0.19)*16:0);
        this.crashCooldown-=dt;
        const p=this.aircraft.position,ground=Math.max(3,elevation(this.ground.heights,p.x,p.z));
        if(this.crashCooldown<=0&&((this.settings.collisions&&p.y<ground+5)||Math.abs(p.x)>7200||Math.abs(p.z)>7200||p.y>12000||p.y<-100)) {this.spawn();}
        else if(crossedGate(this.prev,p,this.terrain.gates[this.progress%20],this.terrain.gateDirections[this.progress%20])) {
          this.approach=null;
          this.progress++;this.gatePassedAt=timeNow;this.onGate?.();this.updateGateColors();
          if(this.progress%20===0){this.lapTimes.push((timeNow-this.lapStart)/1000);this.lapStart=timeNow;}
          if(this.progress>=this.settings.laps*20){this.finishedAt=timeNow;this.onFinish?.();}
        }
      }
      if(live)for(const bot of this.bots) {
        if(bot.finishedAt)continue;
        bot.pilot.step(dt);
        bot.mesh.position.copy(bot.pilot.position);
        bot.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),bot.pilot.direction);
        if(bot.pilot.progress>=this.settings.laps*20)bot.finishedAt=timeNow;
      }
      const alive=new Set(this.remoteData.map(p=>p.id));
      for(const [id,mesh] of this.remotes)if(!alive.has(id)){this.group.remove(mesh);this.disposeGroup(mesh);this.remotes.delete(id);}
      for(const p of this.remoteData) {
        let mesh=this.remotes.get(p.id);
        if(!mesh){mesh=makeJet(jetById(p.jet),0xf6c885);mesh.position.fromArray(p.position);this.remotes.set(p.id,mesh);this.group.add(mesh);}
        const predicted=new THREE.Vector3().fromArray(p.position);
        if(Date.now()>this.startsAt&&!p.finishedAt)predicted.addScaledVector(new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion().fromArray(p.quaternion)),Math.min(0.18,Math.max(0,(Date.now()-p.seen)/1000))*p.speed);
        mesh.position.lerp(predicted,1-Math.exp(-dt*11));mesh.quaternion.slerp(new THREE.Quaternion().fromArray(p.quaternion),1-Math.exp(-dt*8));

      }
      this.jet.position.copy(this.aircraft.position);this.jet.quaternion.copy(this.aircraft.quaternion);this.jet.visible=true;
      const cockpit=layouts[this.aircraft.spec.id].cockpit;
      const offset=new THREE.Vector3(0,this.cameraMode===1?1.14:5.7,this.cameraMode===1?cockpit*1.12-.14:27).applyQuaternion(this.aircraft.quaternion);
      const cameraTarget=this.aircraft.position.clone().add(offset);
      // Follow translation immediately so fast flight does not push the jet off screen.
      if(live)this.camera.position.add(this.aircraft.position.clone().sub(this.prev));
      if(this.cameraMode===1)this.camera.position.copy(cameraTarget);
      else this.camera.position.lerp(cameraTarget,1-Math.exp(-dt*6));
      if(this.cameraMode===1){
        this.camera.quaternion.copy(this.aircraft.quaternion);
        this.camera.up.set(0,1,0).applyQuaternion(this.aircraft.quaternion);
      }else{
        this.camera.up.lerp(this.settings.assist?new THREE.Vector3(0,1,0):new THREE.Vector3(0,1,0).applyQuaternion(this.aircraft.quaternion),dt*3).normalize();

        this.camera.lookAt(this.aircraft.position.clone().add(new THREE.Vector3(0,2,-100).applyQuaternion(this.aircraft.quaternion)));
      }
      const baseFov=this.cameraMode===1?66:54;
      const speedFactor=THREE.MathUtils.smoothstep(this.aircraft.speed,105,285);
      const targetFov=baseFov+(this.dynamicFov?speedFactor*13+(this.aircraft.boosting?8:0):0);
      this.camera.near=this.cameraMode===1?.08:1;
      this.camera.fov=THREE.MathUtils.lerp(this.camera.fov,targetFov,1-Math.exp(-dt*3.8));this.camera.updateProjectionMatrix();

      
      const pilots=[{name:this.playerName,progress:this.progress,time:this.finishedAt||null,self:true},...this.bots.map(b=>({name:`${b.name} · AI`,progress:b.pilot.progress,time:b.finishedAt,self:false})),...this.remoteData.map(p=>({name:p.name,progress:p.progress,time:p.finishedAt,self:false}))].sort((a,b)=>b.progress-a.progress||(a.time&&b.time?a.time-b.time:0));

      const gate=this.terrain.gates[this.progress%20];
      const forward=new THREE.Vector3(0,0,-1).applyQuaternion(this.aircraft.quaternion);
      snapshot={speed:this.aircraft.speed,altitude:this.aircraft.position.y,stamina:this.aircraft.stamina,boosting:this.aircraft.boosting,gForce:this.aircraft.gForce,throttle:this.aircraft.throttle,stalled:this.aircraft.stalled,progress:this.progress,lap:Math.min(this.settings.laps,Math.floor(this.progress/20)+1),gateDistance:this.aircraft.position.distanceTo(gate),elapsed:Math.max(0,((this.finishedAt||timeNow)-this.startsAt)/1000),countdown:Math.max(0,Math.ceil((this.startsAt-timeNow)/1000)),finished:!!this.finishedAt,place:pilots.findIndex(p=>p.self)+1,total:pilots.length,pilots,wrongWay:!this.approach&&forward.dot(gate.clone().sub(this.aircraft.position).normalize())<-0.1&&timeNow-this.gatePassedAt>3000};
      const activeGate=this.gates[this.progress%20];activeGate.scale.setScalar(1+Math.sin(this.time*3)*0.008);
    }
    this.updateVisuals(dt,input);
    this.sky.position.copy(this.camera.position);
    this.sun.target.position.copy(this.jet.position);
    this.sun.position.copy(this.jet.position).addScaledVector(this.sky.material.uniforms.sunDir.value,32);
    const heat=this.motion.uniforms;
    heat.heat.value=0;
    if(this.mode==='race'&&this.cameraMode===0){
      this.camera.updateMatrixWorld();
      const tail=layouts[this.aircraft.spec.id].tail;
      const exhaust=this.jet.localToWorld(new THREE.Vector3(0,-.16,tail+1.4)).project(this.camera);
      heat.nozzle.value.set(.5+.5*exhaust.x,.5+.5*exhaust.y);
      heat.heat.value=this.aircraft.boosting?1:this.aircraft.throttle*.55;
      heat.heatTime.value=this.visualTime;
    }
    this.ground.root.userData.update(this.camera,this.mode==='race'?this.aircraft.velocity:undefined,this.progress,this.jet.position);
    this.draw(dt);
    return snapshot;
  }
  draw(dt:number) {
    this.ground.objects.shadow.draw(this.renderer);
    if(this.mode==='race'&&!this.paused)this.ocean.disturb(this.jet.position,this.aircraft.speed,this.time,dt);
    if(this.mode==='race'&&!this.paused)this.air.disturb(this.jet.position,dt);
    this.sky.material.uniforms.mirrorView.value=1;
    this.ocean.draw(this.renderer,this.scene,this.camera,this.sky,this.quality);
    this.sky.material.uniforms.mirrorView.value=0;
    this.motion.update(this.jet.position,this.mode==='race'&&!this.paused&&this.motionBlur);
    this.composer.render(dt);
  }
  nextGateScreen() {
    const p=this.terrain.gates[this.progress%20].clone().project(this.camera);
    return {x:(p.x*0.5+0.5)*innerWidth,y:(-p.y*0.5+0.5)*innerHeight,behind:p.z>1};
  }
  drawMinimap(ctx:CanvasRenderingContext2D,width:number,height:number) {
    ctx.clearRect(0,0,width,height);const {center,extent,points}=this.routePreview;
    const scale=Math.min(width/(extent.x+480),height/(extent.z+480));
    const point=(p:THREE.Vector3)=>[width/2+(p.x-center.x)*scale,height/2+(p.z-center.z)*scale];
    ctx.beginPath();points.forEach((p,i)=>{const [x,y]=point(p);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();ctx.strokeStyle='rgba(207,226,209,.3)';ctx.lineWidth=2;ctx.stroke();
    const [gx,gy]=point(this.terrain.gates[this.progress%20]);ctx.beginPath();ctx.arc(gx,gy,5,0,Math.PI*2);ctx.strokeStyle='#c6f35a';ctx.stroke();
    for(const bot of this.bots){const [x,y]=point(bot.mesh.position);ctx.fillStyle='#d4d4c4';ctx.fillRect(x-1.5,y-1.5,3,3);}
    for(const mesh of this.remotes.values()){const [x,y]=point(mesh.position);ctx.fillStyle='#ffc89b';ctx.fillRect(x-2,y-2,4,4);}
    const [x,y]=point(this.aircraft.position);ctx.save();ctx.translate(x,y);const direction=new THREE.Vector3(0,0,-1).applyQuaternion(this.aircraft.quaternion);ctx.rotate(Math.atan2(direction.x,-direction.z));ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(4,5);ctx.lineTo(0,3);ctx.lineTo(-4,5);ctx.closePath();ctx.fillStyle='#c6f35a';ctx.fill();ctx.restore();
  }
  private disposeGroup(group:THREE.Object3D) {
    group.traverse(o=>{
      o.userData.dispose?.();
      if(o instanceof THREE.InstancedMesh)o.dispose();
    });
    const materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>();
    group.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Sprite){if(o instanceof THREE.Mesh)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
    for(const geo of geometries)geo.dispose();
    for(const m of materials){const mat=m as THREE.MeshStandardMaterial;if(mat.map)mat.map.dispose();m.dispose();}
  }
}
