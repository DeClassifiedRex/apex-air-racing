import * as T from 'three';
import type { RaceSettings } from './data';

const {smoothstep,lerp}=T.MathUtils;
const rad=Math.PI/180;
export function worldMinutes(settings:RaceSettings,elapsedSeconds:number) {
  return (settings.time+(settings.dynamicTime?elapsedSeconds*settings.cycleSpeed/60:0))%1440;
}

// A 12-hour solar arc, with a low early-evening sun and a separate lunar
// orbit. The twilight band blends the two sources while each stays above the horizon.
export function atmosphere(minutes:number,weather:RaceSettings['weather']) {
  const angle=(minutes-390)*Math.PI/720;
  const altitude=Math.sin(angle)*39;
  const day=smoothstep(altitude,-9,6);
  const night=1-smoothstep(altitude,-12,-3);
  const rain=weather==='rain',fog=weather==='fog';
  const clear=rain?.38:fog?.49:weather==='cloudy'?.62:1;
  const warmth=1-smoothstep(altitude,1,24);
  const arc=(minutes-720)*Math.PI/720;
  const horizontal=Math.cos(altitude*rad);
  const direction=new T.Vector3(-Math.sin(arc)*horizontal,Math.sin(altitude*rad),-Math.cos(arc)*horizontal);
  const moon=new T.Vector3(Math.sin(arc+.7),.12-Math.sin(altitude*rad)*.88,Math.cos(arc+.7)).normalize();
  const sunColor=new T.Color('#fff3dc').lerp(new T.Color('#ff8740'),warmth);
  const moonColor=new T.Color('#98b9f5');
  const sunLight=smoothstep(altitude,-3.5,9)*clear;
  const moonLight=night*clear;
  const light=sunColor.clone().multiplyScalar(sunLight*3.8).add(moonColor.clone().multiplyScalar(moonLight*.72));
  const sky=new T.Color('#061124').lerp(new T.Color('#2865ac'),day);
  const haze=new T.Color('#111e38').lerp(new T.Color('#adcce0'),day);
  const twilight=(1-smoothstep(Math.abs(altitude),0,20))*smoothstep(altitude,-11,-1);
  haze.lerp(new T.Color('#ffa371'),twilight*.78);
  sky.lerp(new T.Color('#4b6493'),twilight*.58);
  if(weather==='cloudy')sky.lerp(haze,.32);
  if(rain){
    sky.lerp(new T.Color('#586775'),day*.76);
    haze.lerp(new T.Color('#8c9ba5'),day*.72);
  }
  if(fog)sky.lerp(haze,.78);
  const lightDirection=direction.clone().lerp(moon,1-smoothstep(altitude,-8,-1)).normalize();
  lightDirection.y=Math.max(.035,lightDirection.y);
  lightDirection.normalize();
  return {altitude,day,night,sky,haze,sunColor,moonColor,direction,moon,lightDirection,light,
    sunlight:sunLight,moonlight:moonLight,exposure:lerp(1.21,.91,day),
    cover:rain?1.55:fog?1.05:weather==='cloudy'?1.3:.58,
    wetness:rain?1:fog?.18:0,visibility:rain?.00023:fog?.00078:0};
}


