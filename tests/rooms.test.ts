import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { handleRoomRequest, MemoryStore, validateSettings } from '../server/rooms';
import { DEFAULT_SETTINGS, courseById } from '../src/data';
import { createRoute } from '../src/terrain';
import { recoveryPoint } from '../src/routes';

const request=(store:MemoryStore,body:unknown)=>handleRoomRequest(body,false,store);
async function fixture(){const store=new MemoryStore();const response=await request(store,{action:'create',name:'Host',jet:'falcon',settings:{...DEFAULT_SETTINGS,bots:0}});return {store,host:response.body as any};}
const auth=(p:any,code=p.room.code)=>({code,playerId:p.playerId,token:p.token});
test('host can set rain or fog and choose a jet while the guest keeps their aircraft',async()=>{
  const {store,host}=await fixture();
  const guest=(await request(store,{action:'join',code:host.room.code,name:'Guest',jet:'raptor'})).body as any;
  for(const weather of ['rain','fog']){
    await request(store,{action:'settings',...auth(host),settings:{...DEFAULT_SETTINGS,weather},jet:'eagle'});
    const result=await request(store,{action:'poll',...auth(guest)});
    const room=(result.body as any).room;
    assert.equal(room.settings.weather,weather);
    assert.deepEqual(room.players.map((pilot:any)=>pilot.jet),['eagle','raptor']);
  }
});
test('a recovery is accepted only at the server-selected position and earns no gate',async()=>{
  const {store,host}=await fixture();
  await request(store,{action:'start',...auth(host)});
  const room=(await store.get(host.room.code))!;
  room.startsAt=Date.now()-1000;
  await store.cas(host.room.code,room.version,room);
  const route=createRoute(courseById(room.settings.map));
  const point=recoveryPoint(route,0).position;
  const packet={action:'sync',...auth(host),respawn:true,quaternion:[0,0,0,1]};
  const invalid=await request(store,{...packet,position:route.getPointAt(0).toArray()});
  assert.deepEqual((invalid.body as any).room.players[0].position,room.players[0].position);
  const valid=await request(store,{...packet,position:point.toArray()});
  assert.deepEqual((valid.body as any).room.players[0].position,point.toArray());
  assert.equal((valid.body as any).room.players[0].progress,0);
  const repeated=await request(store,{...packet,position:point.clone().addScalar(5).toArray()});
  assert.deepEqual((repeated.body as any).room.players[0].position,point.toArray());
});
test('host credentials stay private in every public pilot',async()=>{
  const {store,host}=await fixture();assert.ok(host.token);assert.equal(host.room.players[0].token,undefined);
  const joined=await request(store,{action:'join',code:host.room.code,name:'Guest',jet:'raptor'});const guest=joined.body as any;
  assert.notEqual(guest.token,host.token);assert.ok(!JSON.stringify(guest.room).includes(host.token));assert.ok(!JSON.stringify(host.room).includes('lastRespawn'));
});
test('wrong tokens cannot poll, change settings, or start a race',async()=>{
  const {store,host}=await fixture();const bad={...auth(host),token:'wrong'};
  for(const action of ['poll','settings','start'])assert.equal((await request(store,{action,...bad,settings:DEFAULT_SETTINGS})).status,401);
});
test('only hosts can change the race and everyone must be ready',async()=>{
  const {store,host}=await fixture();const guest=(await request(store,{action:'join',code:host.room.code,name:'Guest'})).body as any;
  assert.equal((await request(store,{action:'settings',...auth(guest),settings:DEFAULT_SETTINGS})).status,403);
  assert.equal((await request(store,{action:'start',...auth(guest)})).status,403);
  assert.equal((await request(store,{action:'start',...auth(host)})).status,409);
  await request(store,{action:'ready',...auth(guest),ready:true});
  const started=await request(store,{action:'start',...auth(host)});assert.equal(started.status,200);assert.equal((started.body as any).room.status,'racing');
  assert.equal((await request(store,{action:'join',code:host.room.code,name:'Late'})).status,409);
});
test('atomic joins retain all pilots and enforce capacity under contention',async()=>{
  const {store,host}=await fixture();
  const results=await Promise.all(Array.from({length:10},(_,i)=>request(store,{action:'join',code:host.room.code,name:`Pilot ${i}`})));
  assert.equal(results.filter(r=>r.status===200).length,7);
  const result=await request(store,{action:'poll',...auth(host)});const pilots=(result.body as any).room.players;
  assert.equal(pilots.length,8);assert.equal(new Set(pilots.map((p:any)=>p.id)).size,8);
});
test('leaving migrates host and rematch resets the grid',async()=>{
  const {store,host}=await fixture();const guest=(await request(store,{action:'join',code:host.room.code,name:'Guest'})).body as any;
  await request(store,{action:'leave',...auth(host)});let result=await request(store,{action:'poll',...auth(guest)});assert.equal((result.body as any).room.host,guest.playerId);
  await request(store,{action:'start',...auth(guest)});result=await request(store,{action:'rematch',...auth(guest)});assert.equal((result.body as any).room.status,'lobby');assert.equal((result.body as any).room.startsAt,0);
});
test('invalid settings are bounded and names are sanitized',async()=>{
  const s=validateSettings({map:'missing',laps:100000,bots:-5,assist:'false',weather:'hurricane',maxPlayers:100});assert.equal(s.map,'alpine');assert.equal(s.laps,3);assert.equal(s.bots,0);assert.equal(s.assist,true);assert.equal(s.maxPlayers,8);
  const store=new MemoryStore();const r=await request(store,{action:'create',name:'<script>bad</script>',settings:s});assert.ok(!(r.body as any).room.players[0].name.includes('<'));
});
test('server validates flight packets and does not trust client lap claims',async()=>{
  const {store,host}=await fixture();await request(store,{action:'start',...auth(host)});
  const room=await store.get(host.room.code);room!.startsAt=Date.now()-1000;await store.cas(host.room.code,room!.version,room!);
  const bad=await request(store,{action:'sync',...auth(host),position:[0,NaN,0],quaternion:[0,0,0,1]});assert.equal(bad.status,400);
  const p=room!.players[0];const result=await request(store,{action:'sync',...auth(host),position:p.position,quaternion:p.quaternion,progress:999,lap:99,speed:200,stamina:50});assert.equal((result.body as any).room.players[0].progress,0);
});
test('server rejects teleportation, but counts a legitimate gate crossing',async()=>{
  const {store,host}=await fixture();await request(store,{action:'start',...auth(host)});
  let room=await store.get(host.room.code);room!.startsAt=Date.now()-1000;room!.players[0].seen=Date.now()-1000;await store.cas(host.room.code,room!.version,room!);
  const route=createRoute(courseById('alpine')),pos=route.getPointAt(0).addScaledVector(route.getTangentAt(0),30),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),route.getTangentAt(0));
  const valid=await request(store,{action:'sync',...auth(host),position:pos.toArray(),quaternion:q.toArray(),speed:180,stamina:100});assert.equal((valid.body as any).room.players[0].progress,1);
  const teleport=await request(store,{action:'sync',...auth(host),position:[15000,15000,15000],quaternion:q.toArray(),speed:180,stamina:100,progress:20});assert.deepEqual((teleport.body as any).room.players[0].position,pos.toArray());
});
test('expired presence migrates host and room codes are validated',async()=>{
  const {store,host}=await fixture();const guest=(await request(store,{action:'join',code:host.room.code,name:'Guest'})).body as any;
  const room=await store.get(host.room.code);room!.players[0].seen=Date.now()-36000;await store.cas(host.room.code,room!.version,room!);
  const r=await request(store,{action:'poll',...auth(guest)});assert.equal((r.body as any).room.host,guest.playerId);assert.equal((r.body as any).room.players.length,1);
  assert.equal((await request(store,{action:'join',code:'NOPE'})).status,400);
});
test('an ordered full circuit finishes a one-lap race on the server',async()=>{
  const {store,host}=await fixture();
  await request(store,{action:'settings',...auth(host),settings:{...DEFAULT_SETTINGS,laps:1,bots:0}});
  await request(store,{action:'start',...auth(host)});
  const room=await store.get(host.room.code);room!.startsAt=Date.now()-1000;room!.players[0].seen=Date.now()-1000;await store.cas(host.room.code,room!.version,room!);
  const route=createRoute(courseById('alpine'));
  let latest:any;
  for(let i=0;i<=389;i++){
    const t=i/400,p=route.getPointAt(t),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),route.getTangentAt(t));
    const r=await request(store,{action:'sync',...auth(host),position:p.toArray(),quaternion:q.toArray(),speed:190,stamina:80});assert.equal(r.status,200);latest=(r.body as any).room;
  }
  assert.equal(latest.players[0].progress,20);assert.ok(latest.players[0].finishedAt);assert.equal(latest.status,'finished');
});
test('an unconfigured production service fails clearly instead of using per-instance memory',async()=>{
  const original={url:process.env.UPSTASH_REDIS_REST_URL,token:process.env.UPSTASH_REDIS_REST_TOKEN,kvUrl:process.env.KV_REST_API_URL,kvToken:process.env.KV_REST_API_TOKEN};
  delete process.env.UPSTASH_REDIS_REST_URL;delete process.env.UPSTASH_REDIS_REST_TOKEN;delete process.env.KV_REST_API_URL;delete process.env.KV_REST_API_TOKEN;
  try{const r=await handleRoomRequest({action:'create'},false);assert.equal(r.status,503);assert.equal((r.body as any).code,'STORAGE_NOT_CONFIGURED');}finally{for(const [key,value] of Object.entries({UPSTASH_REDIS_REST_URL:original.url,UPSTASH_REDIS_REST_TOKEN:original.token,KV_REST_API_URL:original.kvUrl,KV_REST_API_TOKEN:original.kvToken}))if(value!==undefined)process.env[key]=value;}
});
