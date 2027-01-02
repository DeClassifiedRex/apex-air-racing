export interface JetSpec {
  id: string; name: string; role: string; origin: string; generation: string; description: string;
  speed: number; agility: number; acceleration: number; stamina: number; color: number;
  shape: 'delta' | 'swept' | 'stealth' | 'canard' | 'forward'; engines: number;
}

// Each airframe has an identical 28-point performance budget. Speeds are race-tuned,
// not military specifications. Flight model derives every advantage from this budget.
export const JETS: JetSpec[] = [
  { id:'hornet', name:'F/A-18C HORNET', role:'CARRIER FIGHTER', origin:'UNITED STATES', generation:'4TH GEN', description:'Twin engines, canted fins and broad leading edge extensions. Holds a tight line through the gates.', speed:6, agility:8, acceleration:7, stamina:7, color:0x929ca3, shape:'swept', engines:2 },
  { id:'fulcrum', name:'MiG-29 FULCRUM', role:'TWIN ENGINE INTERCEPTOR', origin:'SOVIET UNION', generation:'4TH GEN', description:'Widely spaced engines and a lifting fuselage. Quick acceleration rewards precise boost timing.', speed:7, agility:7, acceleration:8, stamina:6, color:0x859699, shape:'swept', engines:2 },
  { id:'tigershark', name:'F-20 TIGERSHARK', role:'LIGHT INTERCEPTOR', origin:'UNITED STATES', generation:'PROTOTYPE', description:'A slender nose, small wings and a single engine. Strong acceleration with a shorter boost window.', speed:7, agility:8, acceleration:8, stamina:5, color:0x697781, shape:'swept', engines:1 },
  { id:'falcon', name:'F-16 FALCON', role:'THE ALL-ROUNDER', origin:'UNITED STATES', generation:'4TH GEN', description:'A light frame. A clean line. The benchmark for every pilot finding their edge.', speed:7, agility:8, acceleration:7, stamina:6, color:0x9caeae, shape:'swept', engines:1 },
  { id:'raptor', name:'F-22 RAPTOR', role:'THE PRECISION MACHINE', origin:'UNITED STATES', generation:'5TH GEN', description:'Stealth geometry meets effortless control. Made for threading the impossible gap.', speed:8, agility:7, acceleration:6, stamina:7, color:0x849496, shape:'stealth', engines:2 },
  { id:'flanker', name:'SU-27 FLANKER', role:'THE ENDURANCE SPECIALIST', origin:'RUSSIA', generation:'4TH GEN', description:'A long-range heavyweight with reserves to spare. Save your boost. Make it count.', speed:7, agility:6, acceleration:6, stamina:9, color:0xa4b9c7, shape:'swept', engines:2 },
  { id:'typhoon', name:'EF TYPHOON', role:'THE CORNER CARVER', origin:'EUROPE', generation:'4.5 GEN', description:'A delta wing and canard layout that comes alive when the course gets technical.', speed:6, agility:9, acceleration:7, stamina:6, color:0xa8b1ab, shape:'canard', engines:2 },
  { id:'rafale', name:'DASSAULT RAFALE', role:'THE QUICK RESPONSE', origin:'FRANCE', generation:'4.5 GEN', description:'Sharp acceleration and a confident roll. A nimble contender on winding coastlines.', speed:6, agility:8, acceleration:8, stamina:6, color:0xb8b4a1, shape:'canard', engines:2 },
  { id:'eagle', name:'F-15 EAGLE', role:'THE STRAIGHT-LINE ACE', origin:'UNITED STATES', generation:'4TH GEN', description:'Two engines, one purpose. Trade a little turn rate for breathtaking open-sky pace.', speed:9, agility:5, acceleration:7, stamina:7, color:0x889b9e, shape:'swept', engines:2 },
  { id:'gripen', name:'JAS 39 GRIPEN', role:'THE LIGHTWEIGHT', origin:'SWEDEN', generation:'4.5 GEN', description:'Small silhouette. Immediate response. Built to punish hesitation on tight circuits.', speed:5, agility:9, acceleration:8, stamina:6, color:0x9aaba6, shape:'canard', engines:1 },
  { id:'lightning', name:'F-35 LIGHTNING', role:'THE CONSISTENT CONTENDER', origin:'UNITED STATES', generation:'5TH GEN', description:'Steady through turbulence with a generous boost reserve for the final approach.', speed:7, agility:6, acceleration:7, stamina:8, color:0x7e8a89, shape:'stealth', engines:1 },
  { id:'berkut', name:'SU-47 BERKUT', role:'THE EXPERIMENTAL', origin:'RUSSIA', generation:'EXPERIMENTAL', description:'Forward-swept wings. Fearless handling. A distinctive airframe for a different line.', speed:6, agility:9, acceleration:6, stamina:7, color:0x414e51, shape:'forward', engines:2 },
  { id:'mirage', name:'MIRAGE 2000', role:'THE INTERCEPTOR', origin:'FRANCE', generation:'4TH GEN', description:'The pure delta. A rapid climb and explosive exits balanced by a shorter boost window.', speed:8, agility:6, acceleration:9, stamina:5, color:0xb2b8af, shape:'delta', engines:1 },
];

export interface Course {
  id: string; name: string; region: string; tag: string; difficulty: string; seed: number;
  biome: 'alpine'|'desert'|'island'|'arctic'|'volcanic'|'forest'|'city'|'coastal';
  terrain: number; corridor: number; clearance: number;
  sky: string; fog: string; rock: string; high: string; water: string; sun: number;
  description: string;
}
export const COURSES: Course[] = [
  { id:'alpine', name:'ALPINE PASSAGE', region:'SWISS ALPS', tag:'RIDGE CROSSING', difficulty:'INTERMEDIATE', seed:42, biome:'alpine', terrain:1750,corridor:650,clearance:245,sky:'#a3bec0',fog:'#a6b5b1',rock:'#52645c',high:'#cbd1c8',water:'#345e66',sun:0.35,description:'Follow the glacial valley up to a snowy saddle, then dive past the lake.' },
  { id:'canyon',name:'RED ROCK CANYON',region:'ARIZONA, USA',tag:'HAIRPINS',difficulty:'ADVANCED',seed:129,biome:'desert',terrain:950,corridor:310,clearance:175,sky:'#c4aaa0',fog:'#c4a68e',rock:'#875644',high:'#b78d6c',water:'#4b7779',sun:0.18,description:'Two tight reversals through sandstone open into a broad dry basin.' },
  { id:'pacific',name:'PACIFIC ARCHIPELAGO',region:'SOUTH PACIFIC',tag:'HIGH SPEED',difficulty:'BEGINNER',seed:251,biome:'island',terrain:550,corridor:740,clearance:210,sky:'#a7ced1',fog:'#b1d3cd',rock:'#426d53',high:'#879577',water:'#267b86',sun:0.6,description:'Fly the ocean straight, then bank around the islands and thread a reef channel.' },
  { id:'arctic',name:'ARCTIC FJORDS',region:'SVALBARD, NORWAY',tag:'GLACIAL',difficulty:'INTERMEDIATE',seed:337,biome:'arctic',terrain:1600,corridor:480,clearance:215,sky:'#a8c2d0',fog:'#bacdd3',rock:'#a3bdc7',high:'#eef3ed',water:'#426c81',sun:0.22,description:'Climb the long inlet and descend through a second fjord between ice shelves.' },

  { id:'metro',name:'METROPOLITAN CIRCUIT',region:'NEW YORK, USA',tag:'URBAN',difficulty:'ADVANCED',seed:554,biome:'city',terrain:550,corridor:420,clearance:210,sky:'#b8b7bd',fog:'#bcb5ae',rock:'#716b60',high:'#dfd1bc',water:'#527c79',sun:0.26,description:'Fly past the spires of Midtown, cross the river bridge and sweep back along the waterfront.' },
  { id:'volcano',name:'VOLCANIC CALDERA',region:'ICELAND',tag:'SPIRAL CLIMB',difficulty:'EXPERT',seed:413,biome:'volcanic',terrain:1850,corridor:520,clearance:270,sky:'#8d9296',fog:'#a09b95',rock:'#353f3b',high:'#726c5c',water:'#344c51',sun:0.15,description:'Spiral up the volcano, cross its crater and escape through the western lava valley.' },
  { id:'fjord',name:'EMERALD HIGHLANDS',region:'SCOTTISH HIGHLANDS',tag:'LOW ALTITUDE',difficulty:'INTERMEDIATE',seed:661,biome:'forest',terrain:650,corridor:600,clearance:180,sky:'#9eb7ba',fog:'#acbeb7',rock:'#3c5a49',high:'#94a095',water:'#345f68',sun:0.4,description:'Ride the river bends through forest clearings and rolling limestone hills.' },
  { id:'dunes',name:'DESERT BADLANDS',region:'NAMIB DESERT',tag:'ENDURANCE',difficulty:'BEGINNER',seed:773,biome:'desert',terrain:500,corridor:700,clearance:190,sky:'#ceba9f',fog:'#cbb294',rock:'#a97952',high:'#d9bc88',water:'#476b71',sun:0.19,description:'Build speed over salt flats before a short slalom through mesas.' },
  { id:'monsoon',name:'COASTAL ESCARPMENT',region:'ATLANTIC COAST',tag:'HEADLANDS',difficulty:'ADVANCED',seed:882,biome:'coastal',terrain:950,corridor:480,clearance:210,sky:'#94b9b1',fog:'#a0b9a7',rock:'#385844',high:'#91a083',water:'#3f7570',sun:0.5,description:'Skim the surf, climb over two headlands and sweep back through the bay.' },
  { id:'midnight',name:'EXTREME MOUNTAIN RUN',region:'HIMALAYAS',tag:'SWITCHBACKS',difficulty:'EXPERT',seed:999,biome:'alpine',terrain:2300,corridor:350,clearance:200,sky:'#c4abb2',fog:'#c9b1a6',rock:'#65777b',high:'#d9d8ce',water:'#536b7a',sun:0.12,description:'Cross two mountain ranges through steep switchbacks and a narrow final descent.' },
];
export const TIMES = [
  ['Dawn',330],['Sunrise',390],['Morning',480],['Late Morning',600],
  ['Noon',720],['Afternoon',900],['Golden Hour',1050],['Sunset',1110],
  ['Dusk',1140],['Night',1260],['Midnight',0]
] as const;
export const CYCLE_SPEEDS = [1,5,10,30,60,120] as const;
export function timeOfDay(value:unknown):number {
  if(typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<1440)return value;
  if(value==='day')return 720;
  if(value==='afternoon')return 900;
  if(value==='evening'||value==='dusk')return 1110;
  if(value==='night')return 1260;
  return 1050;
}
export function clock(minutes:number) {
  const m=Math.floor((minutes%1440+1440)%1440);
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
}
export function cycleSpeed(value:unknown) {
  return CYCLE_SPEEDS.find(s=>s===value)??1;
}
export const WEATHER=['clear','cloudy','windy','rain','fog'] as const;
export type Weather=typeof WEATHER[number];
export function weatherOf(value:unknown):Weather {
  return WEATHER.find(weather=>weather===value)??'clear';
}
export const AI_LEVELS=['Relaxed','Easy','Standard','Hard','Ace'] as const;
export function difficultyOf(value:unknown){
  return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=AI_LEVELS.length?value:3;
}
export interface RaceSettings {
  map:string; laps:number; bots:number; botDifficulty:number; weather:Weather;
  time:number; dynamicTime:boolean; cycleSpeed:number;
  assist:boolean; collisions:boolean; maxPlayers:number;
}
export const DEFAULT_SETTINGS: RaceSettings = {
  map:'alpine', laps:3, bots:5, botDifficulty:3, weather:'clear', time:1050, dynamicTime:false, cycleSpeed:1,
  assist:true, collisions:true, maxPlayers:8
};
export const jetById = (id:string) => JETS.find(j=>j.id===id) || JETS[0];
export const courseById = (id:string) => COURSES.find(c=>c.id===(id==='dolomite'?'metro':id)) || COURSES[0];

