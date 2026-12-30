import * as T from 'three'
import {FlightWorld} from '../src/scene'
import {COURSES,DEFAULT_SETTINGS} from '../src/data'
import {EMPTY_INPUT} from '../src/physics'
const status=document.querySelector('#status')
const canvas=document.querySelector('#game')
const tag=location.search.slice(1)||'before'
const baseline=tag==='before'
const mark=performance.now()
const world=await FlightWorld.create?.(canvas) ?? new FlightWorld(canvas)
const {camera,renderer,composer,scene}=world
world.setQuality('high')
renderer.setPixelRatio(1)
renderer.setSize(1920,1080)
composer.setPixelRatio(1)
composer.setSize(1920,1080)
camera.aspect=16/9
camera.updateProjectionMatrix()
const gl=renderer.getContext()
const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
const info=renderer.info
info.autoReset=false
const next=()=>new Promise(requestAnimationFrame)
const save=async(name,data)=>{
  const res=await fetch('/capture/'+name,{method:'POST',body:data})
  if(!res.ok)throw Error('Saving '+name)
}
const capture=async(name,w=960,h=540,preview=false)=>{
  const copy=document.createElement('canvas')
  copy.width=w;copy.height=h
  copy.getContext('2d').drawImage(canvas,0,0,w,h)
  const blob=await new Promise(resolve=>copy.toBlob(resolve,preview?'image/webp':'image/jpeg',.93))
  await save(preview?'preview-'+name+'.webp':tag+'-'+name+'.jpg',blob)
}
const v=(x,y,z)=>new T.Vector3(x,y,z)
function view(position,focus,fov=55){
  camera.position.copy(position)
  camera.up.set(0,1,0)
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.lookAt(focus)
  world.sky.position.copy(position)
  world.sun.target.position.copy(world.jet.position)
  world.sun.position.copy(world.jet.position).addScaledVector(world.sky.material.uniforms.sunDir.value,32)
  camera.updateMatrixWorld()
  world.ground.root.userData.update?.(camera)
  world.updateVisuals(1/60,EMPTY_INPUT)
  if(world.draw)world.draw(1/60)
  else composer.render(1/60)
  if(gl.isContextLost())throw Error('Context lost')
}
function summary(values){
  const sorted=values.slice().sort((a,b)=>a-b)
  const mean=values.reduce((a,b)=>a+b,0)/values.length
  const percentile=p=>sorted[Math.ceil(values.length*p)-1]
  return {mean,median:percentile(.5),p95:percentile(.95),p99:percentile(.99)}
}
const report={gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||gl.RENDERER),resolution:'1920x1080',timer:!!timer}
const settings={...DEFAULT_SETTINGS,bots:0,time:baseline?'afternoon':1050}
if(location.hash==='#shutter'){
  const samples=12,shutter=1/120
  const route=world.terrain.route
  world.settings=settings
  world.mode='race'
  world.motionBlur=false
  world.setLighting(settings)
  const output=document.createElement('canvas')
  output.width=canvas.width;output.height=canvas.height
  const ctx=output.getContext('2d')
  for(let i=0;i<samples;i++){
    const t=shutter*(i+.5)/samples
    const u=.06+165*t/route.getLength()
    const p=route.getPointAt(u)
    world.jet.position.copy(p)
    world.jet.quaternion.setFromUnitVectors(v(0,0,-1),route.getTangentAt(u))
    world.sky.material.uniforms.time.value=t
    world.water.material.uniforms.time.value=t
    view(p.clone().add(v(0,5.7,27).applyQuaternion(world.jet.quaternion)),p.clone().add(v(0,2,-100).applyQuaternion(world.jet.quaternion)),58)
    ctx.globalAlpha=1/(i+1)
    ctx.drawImage(canvas,0,0)
  }
  await save(tag+'-shutter.jpg',await new Promise(resolve=>output.toBlob(resolve,'image/jpeg',.95)))
  status.textContent='Complete'
} else if(location.hash==='#profile'){
  await world.startRace(settings,'hornet','Benchmark',Date.now()+1e6)
  world.frameStep(EMPTY_INPUT)
  const origin=world.jet.position.clone()
  const eye=camera.position.clone()
  const focus=origin.clone().add(v(0,2,-100).applyQuaternion(world.jet.quaternion))
  const stages={}
  let pending=[]
  const original=renderer.render.bind(renderer)
  renderer.render=(object,cam)=>{
    let name=object===scene?(cam===camera?'scene':'reflection'):'finish'
    if(object.material?.fragmentShader?.includes('uniform vec4 waves[64]'))name='waves'
    if(object.material?.fragmentShader?.includes('sampler3D noiseVolume'))name='atmosphere'
    if(object.material?.fragmentShader?.includes('uniform sampler2D color,air'))name='composite'
    if(object.material?.fragmentShader?.includes('uniform mat4 inverseViewProjection'))name='velocity'
    if(object.material?.fragmentShader?.includes('uniform sampler2D image'))name='bloom'
    if(object.material?.fragmentShader?.includes('TONE_MAPPING'))name='output'
    const q=timer&&gl.createQuery()
    if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
    original(object,cam)
    if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push({name,q})}
  }
  for(let i=0;i<40;i++){
    view(eye,focus,56)
    if(i===10)await capture('chase')
    if(i%5===0)await next()
    if(i===12){pending.forEach(({q})=>gl.deleteQuery(q));pending=[]}
    status.textContent='Profiling passes '+i
  }
  for(let i=0;i<100&&pending.length;i++){
    await next()
    pending=pending.filter(({name,q})=>{
      if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))return true
      if(!gl.getParameter(timer.GPU_DISJOINT_EXT)){
        stages[name]??=[]
        stages[name].push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
      }
      gl.deleteQuery(q)
      return false
    })
  }
  const results=Object.fromEntries(Object.entries(stages).map(([name,values])=>[name,summary(values)]))
  await save(tag+'-passes.json',JSON.stringify(results))
  status.textContent='Complete'
} else if(location.hash==='#cloud'){
  world.setLighting(settings)
  world.settings=settings
  world.mode='race'
  const route=world.terrain.route
  for(let i=0;i<120;i++){
    const t=.31+(i-60)*11/route.getLength()
    world.jet.position.copy(route.getPointAt(t))
    world.jet.quaternion.setFromUnitVectors(v(0,0,-1),route.getTangentAt(t))
    world.time=i/30
    world.sky.material.uniforms.time.value=i/30
    view(world.jet.position.clone().add(v(0,5.7,27).applyQuaternion(world.jet.quaternion)),world.jet.position.clone().add(v(0,2,-100).applyQuaternion(world.jet.quaternion)),58)
    if(i%20===0)await capture('cloud'+i)
    if(i%10===0)await next()
  }
  status.textContent='Complete'
} else if(location.hash==='#water'){
  await world.loadCourse(COURSES[2])
  world.setLighting(settings)
  world.settings=settings
  world.mode='race'
  world.aircraft.speed=200
  world.jet.rotation.set(0,0,0)
  for(let i=0;i<100;i++){
    world.jet.position.set(-300,8,-2100-i*3.3)
    world.time=i/60
    world.water.material.uniforms.time.value=i/60
    const pos=world.jet.position.clone()
    view(pos.clone().add(v(0,5.7,27)),pos.clone().add(v(0,2,-100)),58)
    if(i===40||i===90)await capture('wake'+i)
    if(i===99){
      world.motionBlur=false
      view(pos.clone().add(v(40,30,60)),pos.clone().add(v(0,-5,15)),55)
      await capture('wake-side')
    }
    if(i%10===0)await next()
  }
  world.mode='menu'
  world.jet.visible=false
  view(v(6600,32,600),v(4000,22,0),67)
  await capture('water')
  view(v(0,80,-2200),v(900,0,-300),60)
  await capture('coast')
  status.textContent='Complete'
} else if(location.hash==='#maps'){
  world.jet.visible=false
  for(const course of COURSES){
    status.textContent='Capturing '+course.name
    await world.loadCourse(course)
    world.setLighting(settings)
    const p=world.terrain.gates[0],d=world.terrain.gateDirections[0]
    view(p.clone().addScaledVector(d,-220).add(v(0,118,0)),p.clone().addScaledVector(d,900),66)
    if(tag==='final'){
      await Promise.all([capture(course.id),capture(course.id,640,360,true)])
      for(const time of [480,720,1110,0]){
        world.setLighting({...settings,time})
        view(p.clone().addScaledVector(d,-220).add(v(0,118,0)),p.clone().addScaledVector(d,900),66)
        await capture(course.id+'-'+time)
      }
    }else await capture(course.id)
    if(tag==='check'){
      world.setLighting({...settings,time:0})
      view(p.clone().addScaledVector(d,-220).add(v(0,118,0)),p.clone().addScaledVector(d,900),66)
      await capture(course.id+'-night')
    }
    await next()
  }
  status.textContent='Complete'
} else if (location.hash==='#last'){
  await world.loadCourse(COURSES.at(-1))
  world.setLighting(settings)
  world.jet.visible=false
  const p=world.terrain.gates[0],d=world.terrain.gateDirections[0]
  view(p.clone().addScaledVector(d,-220).add(v(0,118,0)),p.clone().addScaledVector(d,900),66)
  await capture(COURSES.at(-1).id)
  status.textContent='Captured last course'
} else {
await world.startRace(settings,'hornet','Benchmark',Date.now()+1e6)
world.frameStep(EMPTY_INPUT)
await capture('flight')
report.initialMs=performance.now()-mark
const origin=world.jet.position.clone()
const eye=camera.position.clone()
const focus=origin.clone().add(v(0,2,-100).applyQuaternion(world.jet.quaternion))
const frames=[],cpu=[],gpu=[],queries=[],calls=[],triangles=[]
for(let i=0;i<150;i++){
  const stamp=await next()
  if(i>30)frames.push(stamp-report.last)
  report.last=stamp
  info.reset()
  const q=timer&&gl.createQuery()
  if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
  const t=performance.now()
  view(eye,focus,56)
  if(i>=30){cpu.push(performance.now()-t);calls.push(info.render.calls);triangles.push(info.render.triangles)}
  if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push({q,frame:i})}
  if(i%20===0)status.textContent='Profiling '+i
  while(queries.length&&gl.getQueryParameter(queries[0].q,gl.QUERY_RESULT_AVAILABLE)){
    const {q:request,frame}=queries.shift()
    if(!gl.getParameter(timer.GPU_DISJOINT_EXT)&&frame>=30)gpu.push(gl.getQueryParameter(request,gl.QUERY_RESULT)/1e6)
    gl.deleteQuery(request)
  }
}
for(let i=0;i<25&&queries.length;i++){
  await next()
  while(queries.length&&gl.getQueryParameter(queries[0].q,gl.QUERY_RESULT_AVAILABLE)){
    const {q,frame}=queries.shift()
    if(!gl.getParameter(timer.GPU_DISJOINT_EXT)&&frame>=30)gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
    gl.deleteQuery(q)
  }
}
report.gpuSamples=gpu.length
delete report.last
Object.assign(report,{frames:summary(frames),fps:1000/summary(frames).mean,low:1000/summary(frames).p99,cpu:summary(cpu),gpuTime:gpu.length?summary(gpu):null,calls:summary(calls),triangles:summary(triangles),textures:info.memory.textures})
await save(tag+'-stats.json',JSON.stringify(report))
world.returnToMenu()
world.jet.position.set(0,2300,0)
world.jet.rotation.set(0,0,0)
view(v(-9,2303,-9),v(0,2300,-3),38)
await capture('aircraft')
world.jet.visible=false
for(const [name,position,target] of [
 ['low',v(1000,Math.max(0,world.terrain.sample(1000,400))+87,400),v(-800,400,100)],
 ['high',v(1000,3250,1300),v(-1900,1100,-3600)],

 ['water',v(7350,32,600),v(8800,22,0)],
 ['sky',v(0,1500,0),v(-2000,2100,-1500)]
]){view(position,target,67);await capture(name)}
for(const course of COURSES){
  status.textContent='Capturing '+course.name
  await world.loadCourse(course)
  world.setLighting(settings)
  const p=world.terrain.gates[0],d=world.terrain.gateDirections[0]
  view(p.clone().addScaledVector(d,-220).add(v(0,118,0)),p.clone().addScaledVector(d,900),66)
  if(tag!=='final')await capture(course.id)
  await next()
}
status.textContent='Complete '+JSON.stringify(report)
}

