import test from 'node:test';
import assert from 'node:assert/strict';
import { atmosphere, worldMinutes } from '../src/environment';
import { clock, DEFAULT_SETTINGS, TIMES, CYCLE_SPEEDS, timeOfDay } from '../src/data';
import { validateSettings } from '../server/rooms';
import { waveSpectrum } from '../src/ocean';

test('world clock presets, saved settings migration and room validation',()=>{
  assert.equal(TIMES.length,11);
  assert.equal(clock(DEFAULT_SETTINGS.time),'17:30');
  assert.equal(timeOfDay('day'),720);
  assert.equal(timeOfDay('evening'),1110);
  assert.equal(timeOfDay('night'),1260);
  assert.equal(timeOfDay('afternoon'),900);
  const room=validateSettings({...DEFAULT_SETTINGS,time:1439,dynamicTime:true,cycleSpeed:120});
  assert.equal(room.time,1439);
  assert.equal(room.cycleSpeed,120);
  assert.equal(room.dynamicTime,true);
  assert.equal(validateSettings({time:1440,cycleSpeed:800}).time,1050);
  assert.equal(validateSettings({time:1440,cycleSpeed:800}).cycleSpeed,1);
  for(const speed of CYCLE_SPEEDS)assert.equal(worldMinutes({...room,cycleSpeed:speed},60),speed-1);
  assert.equal(worldMinutes(DEFAULT_SETTINGS,1800),1050);
});

test('solar and lunar light, sky and exposure remain continuous over a full cycle',()=>{
  assert.ok(Math.abs(atmosphere(1050,'clear').altitude-10)<.2);
  let previous=atmosphere(1439,'clear');
  for(let minute=0;minute<1440;minute++){
    const current=atmosphere(minute,'clear');
    assert.ok(current.direction.distanceTo(previous.direction)<.01);
    assert.ok(Math.abs(current.exposure-previous.exposure)<.01);
    assert.ok(Math.abs(current.light.r-previous.light.r)<.08);
    assert.ok(Math.abs(current.sky.b-previous.sky.b)<.02);
    previous=current;
  }
});

test('the sea has 64 deterministic components using deep water dispersion',()=>{
  const waves=waveSpectrum(28);
  assert.equal(waves.length,64);
  assert.deepEqual(waves,waveSpectrum(28));
  for(const wave of waves){
    assert.ok(Math.abs(wave.omega**2-9.81*wave.k)<1e-8);
    assert.ok(wave.amplitude>0&&wave.steepness>0);
    assert.ok(Math.abs(wave.direction.length()-1)<1e-8);
  }
});


