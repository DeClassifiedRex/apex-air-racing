import './styles.css';
import { FlightWorld, type RaceSnapshot } from './scene';
import { COURSES, JETS, TIMES, CYCLE_SPEEDS, WEATHER, weatherOf, AI_LEVELS, difficultyOf, clock, cycleSpeed, timeOfDay, DEFAULT_SETTINGS, jetById, courseById, type RaceSettings } from './data';
import { routeInfo } from './routes';
import lapTimes from './lap-times.json';
import { RoomClient } from './network';
import { EMPTY_INPUT, type FlightInput } from './physics';

const app=document.querySelector<HTMLDivElement>('#app')!;
const icons:Record<string,string>={arrow:'<path d="M5 12h14M12 5l7 7-7 7"/>',arrowUp:'<path d="M7 17 17 7M7 7h10v10"/>',users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',globe:'<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a18 18 0 0 1 0 20 18 18 0 0 1 0-20"/>',plane:'<path d="m22 2-7 20-4-9-9-4Z M22 2 11 13"/>',flag:'<path d="M4 22V3m0 1c5-4 10 4 16 0v12c-6 4-11-4-16 0"/>',mountain:'<path d="m3 20 7-16 11 16H3Zm4-9 3 2 3-2"/>',chevron:'<path d="m9 5 7 7-7 7"/>',settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',check:'<path d="m5 12 4 4L19 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h4"/>',volume:'<path d="m11 5-6 4H2v6h3l6 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 13h.1M10 13h.1M14 13h.1M18 13h.1M8 16h8"/>',wind:'<path d="M3 8h12a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M4 16h5a3 3 0 1 1-3 3"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',bolt:'<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',trophy:'<path d="M8 3h8v7a4 4 0 0 1-8 0V3Zm0 2H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 2v7m-5 0h10"/>',pause:'<path d="M8 5v14M16 5v14"/>',back:'<path d="M19 12H5m7-7-7 7 7 7"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',signal:'<path d="M4 20v-4m5 4v-8m5 8V8m5 12V4"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/>'};
const icon=(name:string,cls='')=>`<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.plane}</svg>`;
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const saved=<T,>(key:string,fallback:T):T=>{try{return JSON.parse(localStorage.getItem(`apex-${key}`)||'null')??fallback;}catch{return fallback;}};
const save=(key:string,value:unknown)=>{try{localStorage.setItem(`apex-${key}`,JSON.stringify(value));}catch{/* Storage is optional. */}};
let screen:'home'|'maps'|'hangar'|'room'|'race'='home';
let selectedJet=saved('jet','hornet'),settings:RaceSettings={...DEFAULT_SETTINGS,...saved('settings',{})},pilotName=saved('name','Maverick');
settings.time=timeOfDay(settings.time);
settings.map=courseById(settings.map).id;
settings.cycleSpeed=cycleSpeed(settings.cycleSpeed);
settings.dynamicTime=settings.dynamicTime===true;
settings.weather=weatherOf(settings.weather);
let practiceDifficulty=difficultyOf(settings.botDifficulty);
selectedJet=jetById(selectedJet).id;
let dynamicFov=saved('dynamicFov',true);
let quality=saved('quality','medium'),motionBlur=saved('motionBlur',true),clouds=saved('clouds',true);
let world:FlightWorld;const network=new RoomClient();
const thumb=(id:string)=>'/world/preview-'+id+'.webp';
const routes=new Map(COURSES.map(c=>[c.id,routeInfo(c)]));
let toastTimer=0,modalOpen=false,online=false,busy=false,lastUi=0,lastNetwork=0,networkPending=false,resultsShown=false;
let respawnPending:{position:number[],quaternion:number[],progress:number}|null=null;
let currentSnapshot:RaceSnapshot|null=null;
let lastLobbySignature='';
const lobbySignature=()=>network.room?JSON.stringify({host:network.room.host,settings:network.room.settings,status:network.room.status,players:network.room.players.map(p=>({id:p.id,name:p.name,jet:p.jet,ready:p.ready}))}):'';
const keys=new Set<string>();
let mouseFlight=false,mouseX=0,mouseY=0;
let audioContext:AudioContext|undefined,engineOsc:OscillatorNode|undefined,engineGain:GainNode|undefined,soundEnabled=saved('sound',false);
const formatTime=(s:number)=>`${String(Math.floor(s/60)).padStart(2,'0')}:${(s%60).toFixed(2).padStart(5,'0')}`;
function toast(message:string){const el=document.querySelector<HTMLDivElement>('#toast')!;el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>el.classList.remove('visible'),4500);}
function soundInit(){if(!soundEnabled)return;try{if(!audioContext){audioContext=new AudioContext();engineOsc=audioContext.createOscillator();engineOsc.type='sawtooth';const filter=audioContext.createBiquadFilter();filter.type='lowpass';filter.frequency.value=180;engineGain=audioContext.createGain();engineGain.gain.value=0;engineOsc.connect(filter);filter.connect(engineGain);engineGain.connect(audioContext.destination);engineOsc.start();}void audioContext.resume();}catch{/* Audio is optional. */}}
function header(){return `<header class="site-header"><button class="brand" data-action="home" aria-label="APEX home"><span class="brand-mark">▲</span><span>APEX<span class="brand-sub">AIR RACING</span></span></button><nav aria-label="Main navigation"><button data-action="home" class="${screen==='home'?'active':''}">FLIGHT LOUNGE</button><button data-action="hangar" class="${screen==='hangar'?'active':''}">THE HANGAR <span>${JETS.length}</span></button><button data-action="maps" class="${screen==='maps'?'active':''}">WORLD CIRCUITS <span>10</span></button></nav><div class="header-right"><span class="status"><i></i> READY TO FLY</span><button class="pilot-profile" data-action="profile"><span class="avatar">${escape(pilotName.slice(0,1).toUpperCase())}</span><span>${escape(pilotName)}<small>ROOKIE PILOT</small></span>${icon('chevron')}</button><button class="icon-button" data-action="preferences" aria-label="Preferences">${icon('settings')}</button></div></header>`;}


function footer(){return `<footer class="site-footer"><span><i class="small-dot"></i> THE SKY IS YOUR STARTING LINE.</span><div><button data-action="controls">${icon('keyboard')} FLIGHT CONTROLS</button><span class="footer-divider"></span><button data-action="sound">${icon('volume')} SOUND ${soundEnabled?'ON':'OFF'}</button><span class="version">V.1.0 / FLIGHT BUILD</span></div></footer>`;}

function routePreview(id:string) {
  const {points,extent,center}=routes.get(id)!;
  const scale=78/Math.max(extent.x,extent.z);
  const coords=points.map(p=>[50+(p.x-center.x)*scale,50+(p.z-center.z)*scale]);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=200;
  const ctx=canvas.getContext('2d')!;
  ctx.scale(2,2);
  ctx.lineWidth=1.7;
  ctx.strokeStyle='#d8f992';
  ctx.beginPath();
  for(const [x,y] of coords)ctx.lineTo(x,y);
  ctx.stroke();
  ctx.fillStyle='#fff';
  ctx.beginPath();
  ctx.arc(coords[0][0],coords[0][1],2.7,0,Math.PI*2);
  ctx.fill();
  return canvas.toDataURL();
}
const previews=new Map<string,string>();
function courseCard(id:string,index:number,compact=true){
  const c=courseById(id),route=routes.get(c.id)!;
  const seconds=lapTimes[id as keyof typeof lapTimes];
  const estimate=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  if(!previews.has(id))previews.set(id,routePreview(id));
  return `<button class="course-card ${settings.map===id?'selected':''} ${compact?'compact':''}" data-action="select-map" data-id="${id}" style="--course-color:${c.rock}">
    <div class="course-image" style="background-image:url('${thumb(id)}')">
      <span class="map-index">${String(index+1).padStart(2,'0')} / CIRCUIT</span>
      ${settings.map===id?`<span class="selected-check">${icon('check')}</span>`:''}
      <span class="map-badge">${c.tag}</span>
      <img class="route-preview" src="${previews.get(id)}" alt="Top-down flight path">
    </div>
    <div class="course-info"><div><h3>${c.name}</h3><p>${c.region}</p></div>${icon('arrowUp')}</div>
    ${compact?'':`<div class="course-extra"><span>${c.difficulty}</span><span>${(route.length/1000).toFixed(1)} KM</span></div>
      <div class="course-extra"><span>${Math.round(route.min)}–${Math.round(route.max)} M</span><span>~${estimate} / LAP</span></div>
      <p class="course-description">${c.description}</p>`}
  </button>`;
}
function render(){
  if(screen==='race'){renderHud();return;}
  app.className=`screen-${screen}`;
  let body='';
  if(screen==='home') {
    const c=courseById(settings.map),j=jetById(selectedJet);
    body=`<main class="home-content"><section class="hero"><div class="eyebrow"><span class="live-dot"></span> MULTIPLAYER AIR RACING <span class="line"></span> NO LIMITS.</div><h1>RACE ABOVE.<br><span>FLY BEYOND.</span></h1><p class="hero-description">The world looks different at 900 km/h.<br>Pick your fighter. Find your line. Own the sky.</p><div class="hero-actions"><button class="button primary large" data-action="create">${icon('users')} CREATE A ROOM ${icon('arrow')}</button><button class="button secondary large" data-action="join">JOIN A ROOM ${icon('arrowUp')}</button></div><button class="practice-link" data-action="practice">${icon('plane')} JUST YOU AND THE SKY <span>QUICK FLIGHT</span> ${icon('arrow')}</button><div class="hero-facts"><span><strong>${JETS.length}</strong> ICONIC JETS</span><span><strong>10</strong> WORLD CIRCUITS</span><span>${icon('users')} UP TO <strong>8</strong> PILOTS</span></div></section><div class="aircraft-annotation"><span class="annotation-line"></span><div><small>YOUR AIRCRAFT / ${j.generation}</small><strong>${j.name}</strong><button data-action="hangar">VISIT HANGAR ${icon('arrowUp')}</button></div></div><div class="world-caption"><span>${icon('mountain')} ${c.region}</span><span>${c.name} <i>↗</i></span></div><section class="featured"><div class="section-heading"><div><span class="section-kicker">FIND YOUR NEXT HORIZON</span><h2>THE WORLD IS YOUR RACETRACK.</h2></div><button data-action="maps" class="text-link">EXPLORE ALL CIRCUITS ${icon('arrowUp')}</button></div><div class="featured-grid">${['alpine','canyon','pacific','arctic'].map((id,i)=>courseCard(id,i)).join('')}</div></section></main>`;
  }
  if(screen==='maps')body=`<main class="page-content maps-page"><div class="page-heading"><div class="eyebrow">THE RACE STARTS HERE <span class="line"></span> 10 DESTINATIONS</div><h1>CHOOSE YOUR <span>HORIZON.</span></h1><p>From alpine ridgelines to open ocean. Every circuit is a different kind of freedom.</p></div><div class="maps-toolbar"><span>${icon('globe')} ALL CIRCUITS <b>10</b></span><span>LAP ESTIMATES / ASSISTED F/A-18C</span></div><div class="maps-grid">${COURSES.map((c,i)=>courseCard(c.id,i,false)).join('')}</div><div class="selection-dock"><div>${icon('flag')}<span>SELECTED CIRCUIT<strong>${courseById(settings.map).name}</strong></span></div><button class="button secondary" data-action="choose-aircraft">${icon('plane')} ${jetById(selectedJet).name}</button><button class="button secondary" data-action="race-options">${icon('settings')} ${settings.laps} LAPS · RACE OPTIONS</button><button class="button primary" data-action="practice">FLY THIS CIRCUIT ${icon('arrow')}</button></div></main>`;
  if(screen==='hangar') {
    const j=jetById(selectedJet);
    body=`<main class="hangar-page"><div class="hangar-left"><div class="eyebrow">YOUR AIRCRAFT. YOUR ADVANTAGE.</div><h1>BUILT TO <span>FLY.</span></h1><p>Find the fighter that fits your flying style.</p><div class="jet-list">${JETS.map((s,i)=>`<button class="jet-option ${s.id===selectedJet?'selected':''}" data-action="select-jet" data-id="${s.id}"><span class="jet-number">${String(i+1).padStart(2,'0')}</span>${icon('plane')}<span><strong>${s.name}</strong><small>${s.role}</small></span>${s.id===selectedJet?icon('check'):icon('chevron')}</button>`).join('')}</div></div><div class="jet-detail"><span class="jet-origin">${j.origin} <i> / </i> ${j.generation}</span><h2>${j.name}</h2><p>${j.description}</p><div class="jet-stats">${[['TOP SPEED',j.speed],['HANDLING',j.agility],['ACCELERATION',j.acceleration],['BOOST RESERVE',j.stamina]].map(([label,value])=>`<div class="stat-row"><span>${label}</span><div class="stat-bars">${Array.from({length:10},(_,i)=>`<i class="${i<Number(value)?'filled':''}"></i>`).join('')}</div><b>${value}<small>/10</small></b></div>`).join('')}</div><div class="balance-note">${icon('check')} ALL AIRFRAMES SHARE A 28-POINT STAT BUDGET</div><button class="button primary" data-action="practice">TAKE IT FOR A FLIGHT ${icon('arrow')}</button></div><span class="hangar-caption">${icon('eye')} LIVE AIRCRAFT PREVIEW <span> / </span> RACE-TUNED FLIGHT MODEL</span></main>`;

  }
  if(screen==='room'&&network.room) {
    const r=network.room,host=r.host===network.playerId,me=r.players.find(p=>p.id===network.playerId)!;
    body=`<main class="lobby-page"><div class="page-heading"><div class="eyebrow"><span class="live-dot"></span> PRIVATE FLIGHT ROOM</div><h1>YOUR CREW.<br><span>YOUR AIRSPACE.</span></h1><p>Share your code. Get your crew in the sky.</p></div><div class="lobby-grid"><section class="lobby-panel"><div class="room-code"><span>ROOM CODE<button data-action="copy-room" aria-label="Copy invite link">${icon('copy')}</button></span><strong>${r.code}</strong><small>${r.players.length} / ${r.settings.maxPlayers} PILOTS CONNECTED</small></div><div class="pilot-rows">${r.players.map((p,i)=>`<div class="pilot-row"><span class="avatar">${String(i+1).padStart(2,'0')}</span><span><strong>${escape(p.name)} ${p.id===network.playerId?'<em>YOU</em>':''}</strong><small>${jetById(p.jet).name}</small></span><span class="pilot-ready ${p.ready||p.id===r.host?'ready':''}">${p.id===r.host?'HOST':p.ready?'READY':'PREPARING'}</span></div>`).join('')}<div class="empty-pilot">${icon('users')} Waiting for your wingmates…</div></div><div class="lobby-actions">${host?`<button class="button primary" data-action="start-online">START THE RACE ${icon('arrow')}</button>`:`<button class="button ${me?.ready?'secondary':'primary'}" data-action="ready">${icon('check')} ${me?.ready?'CANCEL READY':'READY TO RACE'}</button>`}<button class="button secondary" data-action="leave-room">LEAVE ROOM</button></div></section><section class="lobby-course"><img src="${thumb(r.settings.map)}" alt="${courseById(r.settings.map).name} terrain preview"/><div><span class="eyebrow">RACE BRIEFING</span><h2>${courseById(r.settings.map).name}</h2><p>${courseById(r.settings.map).description}</p><div class="briefing-stats"><span>LAPS<strong>${r.settings.laps}</strong></span><span>TIME<strong>${clock(timeOfDay(r.settings.time))}</strong></span><span>WEATHER<strong>${r.settings.weather.toUpperCase()}</strong></span><span>ASSIST<strong>${r.settings.assist?'ON':'OFF'}</strong></span></div><p class="room-aircraft">${icon('plane')} YOUR AIRCRAFT <b>${jetById(selectedJet).name}</b><button class="text-link" data-action="room-jet">CHANGE</button></p>${host?`<button class="button secondary" data-action="race-options">${icon('settings')} CUSTOMIZE RACE</button>`:''}</div></section></div></main>`;


  }
  app.innerHTML=`${header()}${body}${footer()}`;
  if(screen==='room')lastLobbySignature=lobbySignature();
}
function navigate(next:typeof screen){
  if(screen==='race')return;
  screen=next;world.mode=next==='hangar'?'hangar':'menu';world.camera.up.set(0,1,0);render();window.scrollTo({top:0});
}
function modal(title:string,content:string,wide=false){
  closeModal();keys.clear();modalOpen=true;
  const el=document.createElement('div');el.className='modal-backdrop';el.id='modal';el.innerHTML=`<section class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-heading"><span class="eyebrow">APEX / FLIGHT OPERATIONS</span><button class="icon-button" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button></div><h2 id="modal-title">${title}</h2>${content}</section>`;
  el.addEventListener('click',e=>{if(e.target===el&&!busy)closeModal();});document.body.append(el);
  requestAnimationFrame(()=>el.querySelector<HTMLInputElement>('input,button,select')?.focus());
}
function closeModal(){if(document.querySelector('#options-form'))world.setLighting(settings);document.querySelector('#modal')?.remove();modalOpen=false;}
function aircraftField(){
  return `<label>AIRCRAFT<select name="jet">${JETS.map(j=>`<option value="${j.id}" ${j.id===selectedJet?'selected':''}>${j.name}</option>`).join('')}</select></label>`;
}
function selectAircraft(id:string){
  if(id===selectedJet)return;
  selectedJet=jetById(id).id;
  save('jet',selectedJet);
  world.setJet(selectedJet);
}
function connectionModal(join=false){
  modal(join?'JOIN THE FORMATION.':'MAKE SOME AIRSPACE.',`<p>${join?'Get a room code from your host and meet them on the starting grid.':'Create a private race and invite up to seven wingmates.'}</p><form id="connection-form"><label>YOUR CALLSIGN<input name="name" value="${escape(pilotName)}" maxlength="18" required autocomplete="nickname"/></label>${join?`<label>ROOM CODE<input class="code-input" name="code" placeholder="A1B2C3" minlength="6" maxlength="6" pattern="[a-fA-F0-9]{6}" required autocomplete="off" value="${escape(new URLSearchParams(location.search).get('room')||'')}"/></label>`:`<div class="connection-summary">${icon('flag')}<span>${courseById(settings.map).name}<small>${settings.laps} LAPS · ${settings.maxPlayers} PILOTS</small></span></div>`}${aircraftField()}<p id="form-error" class="form-error" role="alert"></p><button type="submit" class="button primary full">${join?'JOIN ROOM':'CREATE ROOM'} ${icon('arrow')}</button><p class="form-footnote">Practice races work immediately. Online rooms require the shared room service.</p></form>`);
  document.querySelector<HTMLFormElement>('#connection-form')!.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    const form=e.currentTarget as HTMLFormElement,data=new FormData(form);pilotName=String(data.get('name')).trim()||'Maverick';save('name',pilotName);
    const btn=form.querySelector<HTMLButtonElement>('button[type=submit]')!;busy=true;btn.disabled=true;btn.textContent='CONNECTING…';
    const jet=jetById(String(data.get('jet'))).id;
    try{if(join)await network.join(pilotName,jet,String(data.get('code')).toUpperCase());else await network.create(pilotName,jet,{...settings,bots:0});selectAircraft(jet);settings={...network.room!.settings};settings.time=timeOfDay(settings.time);await world.loadCourse(courseById(settings.map));world.setLighting(settings);closeModal();navigate('room');}
    catch(err){document.querySelector('#form-error')!.textContent=(err as Error).message;}finally{busy=false;btn.disabled=false;btn.innerHTML=`${join?'JOIN ROOM':'CREATE ROOM'} ${icon('arrow')}`;}
  };
}
function worldSettings(s:RaceSettings) {
  return `<fieldset class="world-settings"><legend>WORLD SETTINGS</legend>
    <label>TIME OF DAY<select name="preset">${TIMES.map(([label,time])=>`<option value="${time}">${label} · ${clock(time)}</option>`).join('')}<option value="random">Random</option><option value="custom">Custom</option></select></label>

    <label class="clock-label"><span>LOCAL TIME <output for="time">${clock(s.time)}</output></span>
      <input id="time" type="range" name="time" min="0" max="1439" step="1" value="${s.time}" aria-label="Local time" /></label>
    <label class="toggle-row"><input type="checkbox" name="dynamicTime" ${s.dynamicTime?'checked':''}/><span>Dynamic Time Cycle</span></label>
    <label>TIME SPEED<select name="cycleSpeed">${CYCLE_SPEEDS.map(speed=>`<option value="${speed}" ${s.cycleSpeed===speed?'selected':''}>${speed}×${speed===1?' · Real time':''}</option>`).join('')}</select></label>
    <button type="button" class="text-link" id="reset-time">${icon('refresh')} RESET TO DEFAULT</button>
  </fieldset>`;
}
function bindClock(form:HTMLFormElement,s:RaceSettings) {
  const preset=form.querySelector<HTMLSelectElement>('[name=preset]')!;
  const slider=form.querySelector<HTMLInputElement>('#time')!;
  const dynamic=form.querySelector<HTMLInputElement>('[name=dynamicTime]')!;
  const speed=form.querySelector<HTMLSelectElement>('[name=cycleSpeed]')!;
  const output=form.querySelector<HTMLOutputElement>('output[for=time]')!;
  const update=(preview=true,random=false)=>{
    const time=Number(slider.value);
    output.value=clock(time);
    slider.setAttribute('aria-valuetext',clock(time));
    preset.value=random?'random':TIMES.some(([,m])=>m===time)?slider.value:'custom';
    speed.disabled=!dynamic.checked;
    if(preview)world.setLighting({...s,time,weather:weatherOf(new FormData(form).get('weather'))});
  };
  preset.onchange=()=>{
    const random=preset.value==='random';
    if(preset.value==='custom'){slider.focus();return;}
    slider.value=random?String(Math.floor(Math.random()*1440)):preset.value;
    update(true,random);
  };
  slider.oninput=()=>update();
  dynamic.onchange=()=>update(false,preset.value==='random');
  form.querySelector<HTMLButtonElement>('#reset-time')!.onclick=()=>{
    slider.value=String(DEFAULT_SETTINGS.time);
    dynamic.checked=false;
    speed.value='1';
    update();
  };
  update(false);
}

function optionsModal(){
  const s=screen==='room'?network.room!.settings:settings;
  const difficulty=screen==='room'?'':`<label class="difficulty-label">
    <span>AI DIFFICULTY <output for="bot-difficulty"></output></span>
    <input id="bot-difficulty" name="botDifficulty" type="range" min="1" max="${AI_LEVELS.length}" step="1" value="${practiceDifficulty}" aria-label="AI difficulty">
  </label>`;
  modal('YOUR RACE. YOUR RULES.',`<form id="options-form"><div class="options-grid"><label>CIRCUIT<select name="map">${COURSES.map(c=>`<option value="${c.id}" ${s.map===c.id?'selected':''}>${c.name} / ${c.region}</option>`).join('')}</select></label>${aircraftField()}<label>LAPS<select name="laps">${Array.from({length:10},(_,i)=>`<option ${s.laps===i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><label>${screen==='room'?'ROOM CAPACITY':'AI RIVALS'}<select name="${screen==='room'?'maxPlayers':'bots'}">${Array.from({length:screen==='room'?7:8},(_,i)=>{const n=i+(screen==='room'?2:0);return `<option ${n===(screen==='room'?s.maxPlayers:s.bots)?'selected':''}>${n}</option>`;}).join('')}</select></label>${difficulty}<label>WEATHER<select name="weather">${WEATHER.map(v=>`<option value="${v}" ${s.weather===v?'selected':''}>${v.toUpperCase()}</option>`).join('')}</select></label>${worldSettings(s)}<label>FLIGHT ASSIST<select name="assist"><option value="true" ${s.assist?'selected':''}>ON / STABILITY + AUTO RUDDER</option><option value="false" ${!s.assist?'selected':''}>OFF / MANUAL FLIGHT</option></select></label><label class="toggle-row"><input type="checkbox" name="collisions" ${s.collisions?'checked':''}/><span>TERRAIN COLLISIONS<small>Restart on the approach to your next gate</small></span></label></div><p id="form-error" class="form-error" role="alert"></p><button class="button primary full" type="submit">SAVE RACE SETTINGS ${icon('check')}</button></form>`,true);

  const options=document.querySelector<HTMLFormElement>('#options-form')!;
  bindClock(options,s);
  const slider=options.querySelector<HTMLInputElement>('#bot-difficulty');
  if(slider){
    const count=options.querySelector<HTMLSelectElement>('[name=bots]')!;
    const label=options.querySelector<HTMLOutputElement>('.difficulty-label output')!;
    const update=()=>{
      slider.disabled=count.value==='0';
      const level=AI_LEVELS[Number(slider.value)-1];
      label.value=slider.disabled?'No rivals':level;
      slider.setAttribute('aria-valuetext',level);
    };
    count.onchange=slider.oninput=update;
    update();
  }
  options.querySelector<HTMLSelectElement>('[name=weather]')!.onchange=()=>{
    const data=new FormData(options);
    world.setLighting({...s,weather:weatherOf(data.get('weather')),time:Number(data.get('time'))});
  };
  options.onsubmit=async e=>{
    e.preventDefault();if(busy)return;const data=new FormData(e.currentTarget as HTMLFormElement);
    const updated:RaceSettings={...s,map:String(data.get('map')),laps:Number(data.get('laps')),weather:weatherOf(data.get('weather')),time:Number(data.get('time')),dynamicTime:data.has('dynamicTime'),cycleSpeed:Number(options.querySelector<HTMLSelectElement>('[name=cycleSpeed]')!.value),assist:data.get('assist')==='true',collisions:data.has('collisions'),botDifficulty:slider?difficultyOf(Number(slider.value)):practiceDifficulty,bots:screen==='room'?0:Number(data.get('bots')),maxPlayers:screen==='room'?Number(data.get('maxPlayers')):s.maxPlayers};
    const jet=jetById(String(data.get('jet'))).id;
    try{busy=true;if(screen==='room')await network.request('settings',{settings:updated,jet});selectAircraft(jet);practiceDifficulty=updated.botDifficulty;settings=updated;save('settings',settings);if(world.course.id!==settings.map)await world.loadCourse(courseById(settings.map));world.setLighting(settings);closeModal();render();toast('Race settings saved.');}catch(err){document.querySelector('#form-error')!.textContent=(err as Error).message;}finally{busy=false;}
  };
}
function controlsModal(){modal('KNOW YOUR AIRCRAFT.',`<p>Fly through the illuminated gates in order. Bank into a turn, manage your energy, and save boost for the right moment.</p><div class="controls-grid">${[['W / S','Pitch down / pull up'],['A / D','Roll left / right'],['Q / E','Yaw left / right'],['↑ / ↓','Increase / decrease throttle'],['SHIFT','Afterburner / stamina boost'],['SPACE','Airbrake'],['R','Return to the line. Steer to take over.'],['C','Chase / cockpit camera'],['M','Toggle mouse steering'],['ESC','Pause / race menu']].map(([key,label])=>`<div><kbd>${key}</kbd><span>${label}</span></div>`).join('')}</div><div class="info-note">${icon('plane')} With flight assist enabled, banking automatically coordinates a turn. Keep your nose above the terrain. Your boost recharges when released.</div><button class="button primary full" data-action="close-modal">READY TO FLY ${icon('arrow')}</button>`,true);}

function preferencesModal(){modal('TUNE YOUR FLIGHT.',`<form id="preferences-form"><label>GRAPHICS QUALITY<select name="quality"><option value="high" ${quality==='high'?'selected':''}>HIGH / FULL RESOLUTION</option><option value="medium" ${quality==='medium'?'selected':''}>MEDIUM / BALANCED</option><option value="low" ${quality==='low'?'selected':''}>LOW / PERFORMANCE</option></select></label><label class="toggle-row"><input name="fov" type="checkbox" ${dynamicFov?'checked':''}/><span>DYNAMIC FIELD OF VIEW<small>Widen the view with speed and boost</small></span></label><label class="toggle-row"><input name="blur" type="checkbox" ${motionBlur?'checked':''}/><span>SPEED MOTION BLUR<small>Radial blur while flying and boosting</small></span></label><label class="toggle-row"><input name="clouds" type="checkbox" ${clouds?'checked':''}/><span>VOLUMETRIC CLOUDS<small>Raymarched cloud layers with sunlight scattering</small></span></label><label class="toggle-row"><input name="sound" type="checkbox" ${soundEnabled?'checked':''}/><span>ENGINE AUDIO<small>Procedural engine sound, no music</small></span></label><button class="button primary full" type="submit">APPLY PREFERENCES ${icon('check')}</button></form>`);

  document.querySelector<HTMLFormElement>('#preferences-form')!.onsubmit=e=>{e.preventDefault();const d=new FormData(e.currentTarget as HTMLFormElement);quality=String(d.get('quality'));dynamicFov=d.has('fov');save('dynamicFov',dynamicFov);motionBlur=d.has('blur');clouds=d.has('clouds');soundEnabled=d.has('sound');save('quality',quality);save('motionBlur',motionBlur);save('clouds',clouds);save('sound',soundEnabled);world.setQuality(quality);world.dynamicFov=dynamicFov;world.motionBlur=motionBlur;world.clouds=clouds;world.setLighting(settings);soundInit();closeModal();if(screen==='race')resumeRace();else render();};
}
function renderHud(){
  app.className='screen-race';app.innerHTML=`<div class="race-hud"><div class="hud-top"><button class="race-brand" data-action="pause"><span class="brand-mark">▲</span> APEX <span>AIR RACING</span></button><div class="race-course"><strong>${courseById(settings.map).name}</strong><span>${online?`ROOM ${network.room?.code}`:'PRACTICE RACE'} / ${jetById(selectedJet).name}</span></div><div class="race-clock"><small>RACE TIME</small><strong id="hud-time">00:00.00</strong></div><button class="hud-button" data-action="pause" aria-label="Pause">${icon('pause')}</button></div><div class="race-left"><div class="position-card"><span>POSITION</span><strong><b id="hud-place">01</b><small>/ <i id="hud-total">6</i></small></strong></div><div id="leaderboard" class="leaderboard"></div></div><div class="race-right"><div class="lap-card"><span>LAP</span><strong><b id="hud-lap">1</b> <small>/ ${settings.laps}</small></strong><p id="hud-checkpoint">CHECKPOINT 01 / 20</p></div><canvas id="minimap" width="190" height="170" aria-label="Race minimap"></canvas></div><div class="flight-reticle"><i></i><span></span><i></i></div><div class="gate-pointer" id="gate-pointer">${icon('chevron')}<span id="gate-distance"></span></div><div id="race-countdown" class="race-countdown"></div><div id="flight-warning" class="flight-warning"></div><div class="hud-bottom"><div class="telemetry"><div><span>ALTITUDE</span><strong id="hud-altitude">680<small>M</small></strong></div><div><span>G-FORCE</span><strong id="hud-gforce">1.0<small>G</small></strong></div><div><span>THROTTLE</span><strong id="hud-throttle">72<small>%</small></strong></div></div><div class="speed-assembly"><div class="speed-value"><strong id="hud-speed">594</strong><span>KM/H</span></div><div class="speed-line"><i id="speed-fill"></i></div><div class="boost-label"><span>${icon('bolt')} AFTERBURNER</span><span id="boost-state"><kbd>SHIFT</kbd> TO BOOST</span></div><div class="boost-bar"><i id="boost-fill"></i></div></div><div class="race-hints"><span><kbd>W S</kbd> PITCH <kbd>A D</kbd> ROLL</span><span><kbd>R</kbd> RESPAWN <kbd>ESC</kbd> MENU</span><small id="network-status">${online?'CONNECTING':'LOCAL PRACTICE'} · ${settings.assist?'ASSIST ON':'MANUAL FLIGHT'}</small></div></div><div class="lap-notice" id="lap-notice"></div></div>`;

}
async function startRace(isOnline=false){
  closeModal();online=isOnline;resultsShown=false;respawnPending=null;keys.clear();screen='race';
  if(isOnline)settings={...network.room!.settings,time:timeOfDay(network.room!.settings.time)};
  const start=isOnline?network.room!.startsAt-network.clockOffset:Date.now()+4500;
  const jet=isOnline?network.room!.players.find(p=>p.id===network.playerId)?.jet??selectedJet:selectedJet;
  await world.startRace({...settings,botDifficulty:practiceDifficulty},jet,pilotName,start,isOnline,network.playerId);
  if(isOnline){world.setRemotes(network.room!.players,network.playerId);const me=network.room!.players.find(p=>p.id===network.playerId);if(me){world.aircraft.position.fromArray(me.position);world.aircraft.quaternion.fromArray(me.quaternion);world.aircraft.velocity.set(0,0,-165).applyQuaternion(world.aircraft.quaternion);}}
  render();soundInit();
  if(!saved('seen-controls',false)&&!isOnline){world.paused=true;pauseBegan=Date.now();modal('YOUR FIRST FLIGHT.',`<p>Follow the green gates in order. Your aircraft is already airborne, with stability assistance ${settings.assist?'enabled':'disabled'}.</p><div class="first-flight"><div><kbd>W S</kbd><span>PITCH DOWN / UP</span></div><div><kbd>A D</kbd><span>BANK TO TURN</span></div><div><kbd>SHIFT</kbd><span>HOLD TO BOOST</span></div></div><p>Use <b>R</b> to reset if you miss a gate, and <b>ESC</b> for all controls. Your boost bar recharges when you release Shift.</p><button class="button primary full" data-action="first-flight">LET’S FLY ${icon('arrow')}</button>`);}
}
function pauseMenu(){
  if(modalOpen){if(document.querySelector('#modal [data-action="resume"]'))resumeRace();return;}
  keys.clear();world.paused=!online;
  modal(online?'YOU’RE STILL AIRBORNE.':'TAKE A BREATHER.',`<p>${online?'Online races keep running while this menu is open.':'Your practice flight is paused. The horizon can wait.'}</p><div class="menu-buttons"><button class="button primary" data-action="resume">RESUME FLIGHT ${icon('arrow')}</button><button class="button secondary" data-action="race-controls">${icon('keyboard')} FLIGHT CONTROLS</button><button class="button secondary" data-action="preferences">${icon('settings')} PREFERENCES</button><button class="button secondary" data-action="quit-race">RETURN TO LOUNGE</button></div>`);

}
function resumeRace(){closeModal();if(world.paused){world.startsAt+=Date.now()-(pauseBegan||Date.now());world.lapStart+=Date.now()-(pauseBegan||Date.now());}world.paused=false;pauseBegan=0;keys.clear();}
let pauseBegan=0;
function showResults(){
  if(resultsShown||!currentSnapshot)return;resultsShown=true;keys.clear();const s=currentSnapshot;
  const best=world.lapTimes.length?Math.min(...world.lapTimes):0;
  const records=saved<Record<string,number>>('records',{}),old=records[settings.map];if(!old||s.elapsed<old){records[settings.map]=s.elapsed;save('records',records);}
  modal('HORIZON. CONQUERED.',`<div class="results-hero">${icon('trophy')}<strong>${String(s.place).padStart(2,'0')}<span> / ${s.total}</span></strong><span>${courseById(settings.map).name} · ${settings.laps} LAPS</span></div><div class="result-stats"><div><span>RACE TIME</span><strong>${formatTime(s.elapsed)}</strong></div><div><span>BEST LAP</span><strong>${formatTime(best)}</strong></div><div><span>RESPAWNS</span><strong>${world.aircraft.crashes}</strong></div></div><div class="results-list">${s.pilots.map((p,i)=>`<div class="${p.self?'self':''}"><span>${String(i+1).padStart(2,'0')}</span><strong>${escape(p.name)}</strong><small>${p.time?formatTime((p.time-world.startsAt)/1000):'IN FLIGHT'}</small></div>`).join('')}</div><div class="menu-buttons">${online?(network.room?.host===network.playerId?'<button class="button primary" data-action="rematch">OPEN REMATCH '+icon('refresh')+'</button>':'<p>Waiting for the host to open a rematch.</p>'):'<button class="button primary" data-action="race-again">RACE AGAIN '+icon('refresh')+'</button>'}<button class="button secondary" data-action="quit-race">RETURN TO LOUNGE ${icon('arrow')}</button></div>`,true);

}
async function quitRace(){closeModal();keys.clear();if(network.room)await network.leave();world.returnToMenu();world.setLighting(settings);online=false;screen='home';render();}
function updateHud(s:RaceSnapshot){
  const text=(id:string,value:string)=>{const el=document.getElementById(id);if(el&&el.textContent!==value)el.textContent=value;};
  text('hud-speed',String(Math.round(s.speed*3.6)));text('hud-place',String(s.place).padStart(2,'0'));text('hud-total',String(s.total));text('hud-lap',String(s.lap));text('hud-time',formatTime(s.elapsed));text('hud-checkpoint',`CHECKPOINT ${String(s.progress%20+1).padStart(2,'0')} / 20`);
  const html=(id:string,value:string)=>{const el=document.getElementById(id);if(el)el.innerHTML=value;};
  html('hud-altitude',`${Math.round(s.altitude)}<small>M</small>`);html('hud-gforce',`${s.gForce.toFixed(1)}<small>G</small>`);html('hud-throttle',`${Math.round(s.throttle*100)}<small>%</small>`);
  document.getElementById('boost-fill')!.style.width=`${s.stamina}%`;document.getElementById('speed-fill')!.style.width=`${Math.min(100,s.speed/300*100)}%`;
  document.querySelector('.speed-assembly')?.classList.toggle('boosting',s.boosting);
  html('boost-state',s.boosting?'BOOST ENGAGED':s.stamina<22?'RECHARGING':'<kbd>SHIFT</kbd> TO BOOST');
  text('race-countdown',s.countdown>0?String(s.countdown):s.elapsed<1?'FLY.':'');
  text('flight-warning',world.recovering?'REJOINING THE LINE — STEER TO TAKE OVER':s.stalled?'STALL WARNING — LOWER YOUR NOSE':s.wrongWay?'MISSED YOUR LINE? PRESS R TO RESET':world.aircraft.position.y-Math.max(0,world.terrain.sample(world.aircraft.position.x,world.aircraft.position.z))<70?'TERRAIN — PULL UP':'');
  html('leaderboard',s.pilots.slice(0,8).map((p,i)=>`<div class="${p.self?'self':''}"><b>${String(i+1).padStart(2,'0')}</b><span>${escape(p.name)}</span>${p.self?'<i>YOU</i>':''}</div>`).join(''));
  const pos=world.nextGateScreen(),pointer=document.getElementById('gate-pointer')!;
  pointer.style.left=`${Math.max(70,Math.min(innerWidth-70,pos.x))}px`;pointer.style.top=`${Math.max(130,Math.min(innerHeight-190,pos.y))}px`;pointer.classList.toggle('behind',pos.behind);text('gate-distance',`${(s.gateDistance/1000).toFixed(2)} KM`);

  const minimap=document.querySelector<HTMLCanvasElement>('#minimap');if(minimap)world.drawMinimap(minimap.getContext('2d')!,190,170);
  text('network-status',online?`${network.failures?'RECONNECTING':`${network.latency} MS`} · ${settings.assist?'ASSIST ON':'MANUAL'}`:`LOCAL PRACTICE · ${settings.assist?'ASSIST ON':'MANUAL'}`);
}
function getInput():FlightInput {
  if(modalOpen)return {...EMPTY_INPUT};
  const has=(...k:string[])=>k.some(v=>keys.has(v))?1:0;
  return {pitch:has('KeyS')-has('KeyW')+(mouseFlight?-mouseY:0),roll:has('KeyD')-has('KeyA')+(mouseFlight?mouseX:0),yaw:has('KeyE')-has('KeyQ'),throttle:has('ArrowUp')-has('ArrowDown'),boost:!!has('ShiftLeft','ShiftRight'),brake:!!has('Space')};
}
// Keep the exact restart pose across delayed room polls. A moving jet
// can be outside the server's recovery radius by the time a poll returns.
function queueRecovery(){
  respawnPending={
    position:world.aircraft.position.toArray(),
    quaternion:world.aircraft.quaternion.toArray(),
    progress:world.progress
  };
}
async function networkTick(){
  if(networkPending||!network.room)return;networkPending=true;
  try{
    const sentRespawn=respawnPending;
    const room=await network.tick(screen==='race'?'sync':'poll',screen==='race'?{
      position:sentRespawn?.position??world.aircraft.position.toArray(),
      quaternion:sentRespawn?.quaternion??world.aircraft.quaternion.toArray(),
      speed:world.aircraft.speed,stamina:world.aircraft.stamina,respawn:!!sentRespawn
    }:{});
    if(!room)return;
    if(sentRespawn===respawnPending)respawnPending=null;
    if(screen==='room'){if(room.status==='racing'){closeModal();await startRace(true);}else if(!modalOpen&&lobbySignature()!==lastLobbySignature){settings={...room.settings,time:timeOfDay(room.settings.time)};if(world.course.id!==settings.map)await world.loadCourse(courseById(settings.map));world.setLighting(settings);render();}}
    else if(screen==='race'){
      world.setRemotes(room.players,network.playerId);
      if(room.status==='lobby'){closeModal();world.returnToMenu();screen='room';resultsShown=false;render();}
      else {
        const me=room.players.find(p=>p.id===network.playerId);
        if(me&&sentRespawn&&me.progress!==sentRespawn.progress&&!me.finishedAt&&!respawnPending){
          world.progress=me.progress;
          world.spawn(false);
          queueRecovery();
        }else if(me&&me.progress>world.progress){world.progress=me.progress;}
        if(me?.finishedAt&&!resultsShown){world.finishedAt=me.finishedAt-network.clockOffset;showResults();}
      }
    }
  }catch(err){toast((err as Error).message);if(screen==='race')pauseMenu();}finally{networkPending=false;}
}

document.addEventListener('click',async e=>{
  const button=(e.target as HTMLElement).closest<HTMLElement>('[data-action]');if(!button||button.hasAttribute('disabled'))return;

  const action=button.dataset.action,id=button.dataset.id;
  try{
    switch(action){
      case 'home':case 'hangar':case 'maps': if(network.room&&screen==='room'){toast('Leave your room before navigating.');return;}navigate(action);break;
      case 'create':connectionModal();break;case 'join':connectionModal(true);break;
      case 'practice':await startRace();break;
      case 'select-map':
        settings.map=id!;
        save('settings',settings);
        await world.loadCourse(courseById(id!));
        world.setLighting(settings);
        render();
        if(screen==='home')toast(`${courseById(id!).name} selected. Ready for quick flight.`);
        break;
      case 'select-jet':selectAircraft(id!);render();break;
      case 'race-options':optionsModal();break;
      case 'controls':controlsModal();break;case 'race-controls':controlsModal();break;
      case 'preferences':preferencesModal();break;
      case 'close-modal':if(busy)return;closeModal();if(screen==='race'&&world.paused)resumeRace();break;
      case 'sound':soundEnabled=!soundEnabled;save('sound',soundEnabled);soundInit();render();toast(`Engine audio ${soundEnabled?'enabled':'muted'}.`);break;
      case 'profile':modal('WHAT’S YOUR CALLSIGN?',`<form id="profile-form"><label>PILOT NAME<input name="name" value="${escape(pilotName)}" maxlength="18" required autocomplete="nickname"/></label><button class="button primary full">SAVE CALLSIGN ${icon('check')}</button></form>`);document.querySelector<HTMLFormElement>('#profile-form')!.onsubmit=ev=>{ev.preventDefault();pilotName=String(new FormData(ev.currentTarget as HTMLFormElement).get('name')).trim()||'Maverick';save('name',pilotName);closeModal();render();};break;

      case 'copy-room':try{await navigator.clipboard.writeText(`${location.origin}/?room=${network.room!.code}`);toast('Invite link copied. Send it to your wingmates.');}catch{toast(`Room code: ${network.room!.code}`);}break;
      case 'leave-room':await network.leave();navigate('home');break;
      case 'ready':await network.request('ready',{ready:!network.room?.players.find(p=>p.id===network.playerId)?.ready,jet:selectedJet});render();break;
      case 'start-online':await network.request('start');await startRace(true);break;
      case 'choose-aircraft':case 'room-jet':modal('CHOOSE YOUR AIRFRAME.',`<div class="room-jet-grid">${JETS.map(j=>`<button class="button ${j.id===selectedJet?'primary':'secondary'}" data-action="set-room-jet" data-id="${j.id}">${icon('plane')} ${j.name}</button>`).join('')}</div>`,true);break;
      case 'set-room-jet':
        if(screen==='room')await network.request('ready',{ready:false,jet:id});
        selectAircraft(id!);closeModal();render();break;
      case 'pause':pauseBegan=Date.now();pauseMenu();break;case 'resume':resumeRace();break;
      case 'first-flight':save('seen-controls',true);world.startsAt=Date.now()+4000;world.lapStart=world.startsAt;world.paused=false;closeModal();break;
      case 'quit-race':await quitRace();break;case 'race-again':await startRace();break;
      case 'rematch':await network.request('rematch');closeModal();world.returnToMenu();screen='room';render();break;
    }
  }catch(err){toast((err as Error).message);}
});
addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(screen==='race'){if(modalOpen)resumeRace();else{pauseBegan=Date.now();pauseMenu();}}else if(!busy)closeModal();return;
  }
  if(modalOpen){if(e.key==='Tab'){const controls=[...document.querySelectorAll<HTMLElement>('#modal button:not([disabled]),#modal input,#modal select')];const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}return;}
  if(screen!=='race')return;

  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault();
  if(!e.repeat)keys.add(e.code);
  if(!e.repeat){if(e.code==='KeyR')world.spawn();if(e.code==='KeyC')world.cameraMode=1-world.cameraMode;if(e.code==='KeyM'){mouseFlight=!mouseFlight;toast(`Mouse steering ${mouseFlight?'enabled':'disabled'}.`);}}
});
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',()=>{keys.clear();if(screen==='race'&&!online&&!modalOpen){pauseBegan=Date.now();pauseMenu();}});
addEventListener('mousemove',e=>{mouseX=Math.max(-1,Math.min(1,(e.clientX/innerWidth-0.5)*3));mouseY=Math.max(-1,Math.min(1,(e.clientY/innerHeight-0.5)*3));});
function frame(now:number){
  requestAnimationFrame(frame);
  if(!world)return;
  currentSnapshot=world.frameStep(getInput());
  if(currentSnapshot&&now-lastUi>65){updateHud(currentSnapshot);lastUi=now;if(currentSnapshot.finished&&!online&&!resultsShown)showResults();}
  if(engineGain&&audioContext){engineGain.gain.setTargetAtTime(soundEnabled&&screen==='race'&&!world.paused?0.025:0,audioContext.currentTime,0.15);engineOsc!.frequency.setTargetAtTime(45+(world.aircraft.speed/300)*50+(world.aircraft.boosting?30:0),audioContext.currentTime,0.1);}
}
app.innerHTML=`<div class="loading-screen"><span class="brand-mark">▲</span><strong>APEX</strong><span>PREPARING YOUR AIRSPACE</span><i></i></div>`;
setTimeout(async()=>{
  try{
    world=await FlightWorld.create(document.querySelector<HTMLCanvasElement>('#world')!);
    world.setJet(selectedJet);
    world.dynamicFov=dynamicFov;
    world.motionBlur=motionBlur;
    world.clouds=clouds;
    if(settings.map!=='alpine')await world.loadCourse(courseById(settings.map));
    world.setQuality(quality);
    world.setLighting(settings);
    world.onGate=()=>{const el=document.getElementById('lap-notice');if(el){el.textContent=world.progress%20===0?'LAP COMPLETE':'CHECKPOINT';el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}};
    world.onRespawn=()=>{
      keys.clear();mouseX=mouseY=0;
      if(!online)return;
      const me=network.room?.players.find(p=>p.id===network.playerId);
      if(me&&me.progress!==world.progress){
        world.progress=me.progress;
        world.spawn(false);
      }
      queueRecovery();
    };
    render();requestAnimationFrame(frame);
    if(new URLSearchParams(location.search).has('room'))connectionModal(true);
  }catch(err){console.error(err);app.innerHTML=`<div class="webgl-error"><h1>AIRSPACE UNAVAILABLE.</h1><p>Your browser could not initialize WebGL 2. Enable hardware acceleration and reload in a current desktop browser.</p><button class="button primary" onclick="location.reload()">TRY AGAIN</button></div>`;}
},50);
// Heartbeats continue when a room tab is in the background; animation frames may pause.
setInterval(()=>{const now=performance.now();if(network.room&&now-lastNetwork>(screen==='race'?200:950)){lastNetwork=now;void networkTick();}},100);

