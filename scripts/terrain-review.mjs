// Run with node scripts/terrain-review.mjs before|after [--surface] [course ...].
// Isolated inspection cameras, using the same renderer, passes and assets as the game.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';

const [tag='after', ...options]=process.argv.slice(2);
const surfaceOnly=options.includes('--surface');
const maps=options.filter(option=>option!=='--surface');
if(!/^[a-z0-9-]+$/.test(tag)) throw Error('Invalid output name');
const dir='test-results/terrain/'+tag;
mkdirSync(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
let browser;
try {
  const args=['--ignore-gpu-blocklist','--enable-unsafe-swiftshader'];
  browser=await chromium.launch({channel:'chrome',args}).catch(()=>chromium.launch({channel:'msedge',args}));
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  page.on('pageerror',console.error);
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,400))});
  await page.exposeFunction('save',(name,uri)=>writeFileSync(dir+'/'+name+'.jpg',Buffer.from(uri.split(',')[1],'base64')));
  await page.exposeFunction('video',(name,uri)=>writeFileSync(dir+'/'+name+'.webm',Buffer.from(uri.split(',')[1],'base64')));
  await page.route('**/inspection',route=>route.fulfill({contentType:'text/html',body:'<canvas></canvas>'}));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/inspection');
  const report=await page.evaluate(async ({maps,surfaceOnly})=>{
    const {FlightWorld}=await import('/src/scene.ts');
    const {COURSES,DEFAULT_SETTINGS}=await import('/src/data.ts');
    const {EMPTY_INPUT}=await import('/src/physics.ts');
    const {elevation}=await import('/src/relief.ts');
    const canvas=document.querySelector('canvas');
    const world=await FlightWorld.create(canvas);
    const v=(...a)=>world.camera.position.clone().set(...a);
    world.setQuality('high');
    const {renderer,camera}=world;
    const gl=renderer.getContext();
    const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const gpu=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||gl.RENDERER);
    const report={gpu,timer:!!timer,worlds:{}};
    const next=()=>new Promise(requestAnimationFrame);
    const summary=values=>{
      const a=values.sort((a,b)=>a-b);
      return {median:a[Math.floor(a.length/2)],p95:a[Math.floor(a.length*.95)]};
    };
    const draw=()=>{
      world.sky.position.copy(camera.position);
      camera.updateMatrixWorld();
      world.ground.root.userData.update(camera);
      world.draw(1/60);
      if(gl.isContextLost())throw Error('Context lost');
    };
    async function shot(id,pos,dir){
      camera.position.copy(pos);
      camera.lookAt(pos.clone().add(dir));
      for(let i=0;i<8;i++){draw();await next()}
      draw();
      await save(id,canvas.toDataURL('image/jpeg',.94));
    }
    async function measure(moving=false){
      const pending=[],cpu=[],update=[],frame=[];
      renderer.info.autoReset=false;
      for(let i=0;i<90;i++){
        const t=await next();
        const start=performance.now();
        renderer.info.reset();
        const q=timer&&gl.createQuery();
        if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
        if(moving){
          world.frameStep({...EMPTY_INPUT,boost:true,roll:i>46?.27:0});
        }else world.ground.root.userData.update(camera);
        const mid=performance.now();
        if(!moving)world.draw(1/60);
        if(q)gl.endQuery(timer.TIME_ELAPSED_EXT);
        if(i>=15){
          if(q)pending.push(q);
          if(!moving)update.push(mid-start);
          cpu.push(performance.now()-start);
          frame.push(t-last);
        }else if(q)gl.deleteQuery(q);
        last=t;
      }
      const times=[];
      for(let i=0;i<90&&pending.length;i++){
        await next();
        while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
          const q=pending.shift();
          if(!gl.getParameter(timer.GPU_DISJOINT_EXT))times.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
          gl.deleteQuery(q);
        }
      }
      return {cpu:summary(cpu),update:moving?undefined:summary(update),frame:summary(frame),gpu:summary(times),memory:{...renderer.info.memory},triangles:renderer.info.render.triangles,draws:renderer.info.render.calls};
    }
    let last;
    async function breakdown(){
      const root=world.ground.root;
      const objects=world.ground.objects.group;
      const hidden=[];
      const results={};
      const full=await measure();
      results.full=full.gpu;
      const groups=new Map();
      const shadow=world.ground.objects.shadow;
      const contacts=shadow.contacts;
      groups.set('contact',[contacts]);
      for(const child of objects.children){
        const key=child.name||'contact';
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(child);
      }
      for(const [name,list] of groups){
        for(const child of list)child.visible=false;
        if(name==='contact')shadow.update(camera.position);
        results['without-'+name]=(await measure()).gpu;
        for(const child of list)child.visible=true;
        if(name==='contact')shadow.update(camera.position);
      }
      objects.visible=false;
      results.terrainOnly=(await measure()).gpu;
      const ground=world.ground.material;
      const simple=new ground.constructor({roughness:ground.roughness});
      simple.onBeforeCompile=(shader,renderer)=>{
        ground.onBeforeCompile(shader,renderer);
        shader.fragmentShader='void main(){gl_FragColor=vec4(.45,.5,.4,1.);}';
      };
      for(const child of root.children)if(child.isMesh){child.material=simple;hidden.push(child)}
      results.simpleMaterial=(await measure()).gpu;
      for(const child of hidden)child.material=ground;
      simple.dispose();
      root.visible=false;
      results.noTerrain=(await measure()).gpu;
      root.visible=true;
      objects.visible=true;
      return results;
    }
    async function record(id){
      const track=canvas.captureStream(30);
      const recorder=new MediaRecorder(track,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:10000000});
      const chunks=[];
      recorder.ondataavailable=e=>chunks.push(e.data);
      const stopped=new Promise(resolve=>recorder.onstop=resolve);
      world.startsAt=Date.now()-1;
      recorder.start();
      const start=performance.now();
      const frames=[];
      let lastFrame=start;
      while(performance.now()-start<6500){
        const now=await next();
        const time=now-start;
        world.frameStep({...EMPTY_INPUT,boost:true,roll:time>2300&&time<3000?.24:0});
        frames.push(now-lastFrame);
        lastFrame=now;
      }
      recorder.stop();
      await stopped;
      track.getTracks().forEach(t=>t.stop());
      const reader=new FileReader();
      const uri=await new Promise(resolve=>{
        reader.onload=()=>resolve(reader.result);
        reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));
      });
      await video(id,uri);
      return summary(frames);
    }
    for(const course of COURSES){
      const id=course.id;
      if(maps.length&&!maps.includes(id))continue;
      const settings={...DEFAULT_SETTINGS,bots:0,time:720,map:id};
      const start=performance.now();
      await world.startRace(settings,'hornet','Benchmark',Date.now()+1e6);
      world.frameStep(EMPTY_INPUT);
      const loadMs=performance.now()-start;
      const {route,sample}=world.terrain;
      const origin=camera.position.clone(),direction=camera.getWorldDirection(v());
      const stats=report.worlds[id]={loadMs};
      await shot(id+'-race',origin,direction);
      stats.profile=await measure();
      stats.instances={...world.ground.root.userData.stats};
      if(!surfaceOnly&&id==='alpine'&&world.ground.objects)stats.breakdown=await breakdown();
      const p=route.getPointAt(.08);
      const dir=route.getTangentAt(.08).setY(-.35).normalize();
      world.jet.visible=false;
      let site,score=-1e9,cliff,steep=-1;
      const sun=world.sky.material.uniforms.sunDir.value;
      const height=(x,z)=>world.ground.heights?elevation(world.ground.heights,x,z):sample(x,z);
      for(let i=0;i<240;i++){
        const a=route.getPointAt(i/240);
        for(const offset of [-720,720,-2150,2150,-3700,3700]){
          const n=route.getTangentAt(i/240).cross(v(0,1,0)).normalize();
          const b=a.clone().addScaledVector(n,offset);
          const {x,z}=b;
          const h=height(x,z);
          if(h<10||Math.max(Math.abs(x),Math.abs(z))>6500)continue;
          const dx=height(x+15,z)-height(x-15,z),dz=height(x,z+15)-height(x,z-15);
          const slope=Math.hypot(dx,dz)/30;
          const rank=-Math.abs(h-course.terrain*.26)-slope*400+40*Math.sin(i)-Math.abs(offset)*.05;
          if(rank>score){site=v(x,h,z);score=rank}
          const out=v(-dx,0,-dz).normalize();
          const visible=slope*(1+Math.max(0,out.dot(sun))*3);
          if(visible>steep){cliff={point:v(x,h,z),out};steep=visible}
        }
      }
      // Keep the inspection camera off tree trunks and away from tower footprints.
      if(id==='metro')site=v(-1260,height(-1260,-1650),-1650);
      if(id==='pacific')site=v(2300,height(2300,215),215);
      if(id==='midnight'){
        site.x+=10;
        site.z+=8;
        site.y=height(site.x,site.z);
      }
      stats.site=site;
      const eye=site.clone();
      const forward=dir.clone().setY(-.3);
      if(id==='pacific')forward.set(-1,-.42,.15);
      for(const h of surfaceOnly?[5,100,1000]:[5,25,100,500,1000]){
        eye.y=site.y+h;
        await shot(id+'-'+h,eye,h>=500?dir.clone().setY(-.8):forward);
        if(!surfaceOnly&&h===5&&id==='fjord'&&world.ground.objects){
          stats.closeInstances={...world.ground.root.userData.stats};
          stats.closeBreakdown=await breakdown();
        }
      }
      const face=cliff.point.clone().addScaledVector(cliff.out,85);
      face.y=Math.max(face.y,height(face.x,face.z)+12);
      await shot(id+'-face',face,cliff.out.clone().negate().setY(.15));
      if(id==='fjord'||id==='alpine'||id==='pacific'){
        await shot(id+'-canopy',site.clone().add(v(0,65,0)),v(0,-1,.001));
      }
      await shot(id+'-aerial',p.clone().add(v(0,1200,0)),dir.clone().setY(-.7));
      if(id==='alpine'){
        // Exercise the displaced depth shader within the aircraft light's
        // range with the existing game camera and the existing jet model.
        world.jet.visible=true;
        world.jet.position.copy(site).add(v(0,18,0));
        world.sun.target.position.copy(world.jet.position);
        world.sun.position.copy(world.jet.position).addScaledVector(sun,32);
        world.ground.root.userData.update(camera,undefined,0,world.jet.position);
        world.draw(1/60);
        if(gl.isContextLost())throw Error('Context lost during near shadow test');
        world.jet.visible=false;
      }
      if(surfaceOnly)continue;
      await shot(id+'-sun',site.clone().add(v(0,185,0)),sun.clone().setY(-.2));
      await shot(id+'-shade',site.clone().add(v(0,185,0)),sun.clone().negate().setY(-.2));
      for(const time of [360,1050,0]){
        world.setLighting(settings,time);
        await shot(id+'-time-'+time,origin,direction);
      }
      world.jet.visible=true;
      if(['alpine','canyon','fjord'].includes(id)){
        await world.startRace(settings,'hornet','Benchmark',Date.now()-1);
        world.frameStep(EMPTY_INPUT);
        stats.motion=await measure(true);
        stats.recording=await record(id);
      }
    }
    return report;
  },{maps,surfaceOnly});
  writeFileSync(dir+'/profile.json',JSON.stringify(report,null,2));
  console.log(report.gpu,report.timer,Object.keys(report.worlds));
}finally{
  await browser?.close();
  await server.close();
}
