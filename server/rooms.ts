import { randomBytes, randomUUID } from 'node:crypto';
import * as THREE from 'three';
import { COURSES, DEFAULT_SETTINGS, JETS, courseById, timeOfDay, cycleSpeed, weatherOf, type RaceSettings } from '../src/data.js';
import { createRoute, recoveryPoint, spawnPoint } from '../src/routes.js';
import { crossedGate } from '../src/physics.js';

export interface Pilot {
  id:string; name:string; jet:string; ready:boolean; position:number[]; quaternion:number[];
  speed:number; stamina:number; progress:number; finishedAt:number|null; seen:number;
}
interface PrivatePilot extends Pilot { token:string; lastRespawn:number; }
export interface RoomView { code:string; host:string; settings:RaceSettings; status:'lobby'|'racing'|'finished'; players:Pilot[]; startsAt:number; createdAt:number; serverTime:number; revision:number; }
interface Room extends Omit<RoomView,'players'|'serverTime'|'revision'> { players:PrivatePilot[]; version:number; }
interface Store { get(key:string):Promise<Room|null>; cas(key:string,expected:number|null,value:Room):Promise<boolean>; }
export class MemoryStore implements Store {
  rooms=new Map<string,{room:Room;expires:number}>();
  async get(key:string) { const entry=this.rooms.get(key); if(!entry||entry.expires<Date.now()){this.rooms.delete(key);return null;}return structuredClone(entry.room); }
  async cas(key:string,expected:number|null,value:Room) {
    const entry=this.rooms.get(key);
    const current=entry&&entry.expires>=Date.now()?entry.room:null;
    if((current?.version??null)!==expected)return false;
    this.rooms.set(key,{room:structuredClone(value),expires:Date.now()+7200000});return true;
  }
}
class RedisStore implements Store {
  constructor(private url:string,private token:string){}
  async command(args:unknown[]) {
    const response=await fetch(this.url,{method:'POST',headers:{Authorization:`Bearer ${this.token}`,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw new Error('Room storage is unavailable. Try again shortly.');
    const data=await response.json() as {result:unknown;error?:string};if(data.error)throw new Error('Room storage is unavailable.');return data.result;
  }
  async get(key:string) {const data=await this.command(['GET',`apex:${key}`]);return typeof data==='string'?JSON.parse(data) as Room:null;}
  async cas(key:string,expected:number|null,value:Room) {
    const script=`local old=redis.call('GET',KEYS[1]); if ARGV[1]=='new' then if old then return 0 end else if not old or cjson.decode(old).version~=tonumber(ARGV[1]) then return 0 end end; redis.call('SET',KEYS[1],ARGV[2],'EX',7200); return 1`;
    return await this.command(['EVAL',script,1,`apex:${key}`,expected===null?'new':String(expected),JSON.stringify(value)])===1;
  }
}
const localStore=new MemoryStore();
let remoteStore:RedisStore|undefined;
class RoomError extends Error {constructor(message:string,public status=400){super(message);}}
const fail=(message:string,status=400):never=>{throw new RoomError(message,status);};
const finiteArray=(v:unknown,n:number,bound:number):v is number[]=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=bound);
const safeName=(name:unknown)=>typeof name==='string'?name.trim().replace(/[<>\x00-\x1f]/g,'').slice(0,18)||'Maverick':'Maverick';
export function validateSettings(value:unknown):RaceSettings {
  if(!value||typeof value!=='object')return {...DEFAULT_SETTINGS};
  const v=value as Record<string,unknown>;
  return {
    map:COURSES.some(c=>c.id===v.map)?String(v.map):'alpine',
    laps:Number.isInteger(v.laps)&&Number(v.laps)>=1&&Number(v.laps)<=10?Number(v.laps):3,
    bots:Number.isInteger(v.bots)&&Number(v.bots)>=0&&Number(v.bots)<=7?Number(v.bots):0,
    botDifficulty:DEFAULT_SETTINGS.botDifficulty,
    weather:weatherOf(v.weather),
    time:timeOfDay(v.time),
    dynamicTime:v.dynamicTime===true,
    cycleSpeed:cycleSpeed(v.cycleSpeed),
    assist:typeof v.assist==='boolean'?v.assist:true,collisions:typeof v.collisions==='boolean'?v.collisions:true,
    maxPlayers:Number.isInteger(v.maxPlayers)&&Number(v.maxPlayers)>=2&&Number(v.maxPlayers)<=8?Number(v.maxPlayers):8,
  };
}
function newPilot(name:unknown,jet:unknown):PrivatePilot {
  return {id:randomUUID(),token:randomBytes(24).toString('hex'),name:safeName(name),jet:JETS.some(j=>j.id===jet)?String(jet):'falcon',ready:false,position:[0,600,0],quaternion:[0,0,0,1],speed:0,stamina:100,progress:0,finishedAt:null,seen:Date.now(),lastRespawn:0};
}
function publicRoom(room:Room):RoomView {const {version,...view}=room;return {...view,revision:version,players:room.players.map(({token:_,lastRespawn:__,...pilot})=>pilot),serverTime:Date.now()};}
const routes=new Map<string,ReturnType<typeof createRoute>>();
function getRoute(map:string){let route=routes.get(map);if(!route){route=createRoute(courseById(map));routes.set(map,route);}return route;}

export async function handleRoomRequest(body:unknown,local=false,injectedStore?:Store):Promise<{status:number;body:unknown}> {
  try {
    if(!body||typeof body!=='object')fail('Invalid request');
    const b=body as Record<string,unknown>,action=String(b.action);
    if(!['create','join','poll','ready','settings','start','sync','leave','rematch'].includes(action))fail('Unknown room action');
    const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL;
    const token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
    let store:Store;
    if(injectedStore)store=injectedStore;
    else if(url&&token)store=remoteStore??=new RedisStore(url,token);
    else if(local)store=localStore;
    else return {status:503,body:{error:'Online rooms need Redis. Connect Upstash in the Vercel Marketplace and add the server environment variables. Practice is ready to fly.',code:'STORAGE_NOT_CONFIGURED'}};
    if(action==='create') {
      for(let i=0;i<6;i++) {
        const code=randomBytes(4).toString('hex').slice(0,6).toUpperCase(),pilot=newPilot(b.name,b.jet);
        const room:Room={code,host:pilot.id,settings:validateSettings(b.settings),status:'lobby',players:[pilot],startsAt:0,createdAt:Date.now(),version:1};
        if(await store.cas(code,null,room))return {status:200,body:{room:publicRoom(room),playerId:pilot.id,token:pilot.token}};
      }
      fail('Could not create a room. Try again.',503);
    }
    const code=String(b.code??'').toUpperCase();if(!/^[0-9A-F]{6}$/.test(code))fail('Enter a valid six-character room code');
    for(let attempt=0;attempt<10;attempt++) {
      const room=await store.get(code);if(!room)fail('Room not found or expired',404);
      const r=room!,version=r.version,now=Date.now();
      // Presence expiry and host migration happen inside the atomic update.
      r.players=r.players.filter(p=>now-p.seen<35000);
      if(!r.players.some(p=>p.id===r.host)&&r.players.length)r.host=r.players[0].id;
      let pilot:PrivatePilot|undefined,credentials:Record<string,string>={};
      if(action==='join') {
        if(r.status!=='lobby')fail('This race has started. Join after the host opens a rematch.',409);
        if(r.players.length>=r.settings.maxPlayers)fail('This room is full',409);
        pilot=newPilot(b.name,b.jet);r.players.push(pilot);
        if(r.players.length===1)r.host=pilot.id;
        credentials={playerId:pilot.id,token:pilot.token};
      } else {
        pilot=r.players.find(p=>p.id===b.playerId&&p.token===b.token);
        if(!pilot)fail('Session expired. Join the room again.',401);
        const p=pilot!;const previousSeen=p.seen;p.seen=now;
        if(action==='ready') {
          if(r.status!=='lobby')fail('Race already started',409);
          p.ready=!!b.ready;if(JETS.some(j=>j.id===b.jet))p.jet=String(b.jet);
        }
        if(['settings','start','rematch'].includes(action)&&p.id!==r.host)fail('Only the host can do that',403);
        if(action==='settings') {
          if(r.status!=='lobby')fail('Settings are locked during the race',409);
          r.settings=validateSettings(b.settings);r.settings.maxPlayers=Math.max(r.players.length,r.settings.maxPlayers);
          if(JETS.some(j=>j.id===b.jet))p.jet=String(b.jet);
          r.players.forEach(p=>p.ready=false);
        }
        if(action==='start') {
          if(r.status!=='lobby')fail('Race already started',409);
          if(r.players.some(other=>other.id!==r.host&&!other.ready))fail('Wait for every pilot to be ready',409);
          r.status='racing';r.startsAt=now+5000;
          const route=getRoute(r.settings.map);
          r.players.forEach((p,i)=>{
            p.progress=0;p.finishedAt=null;p.ready=false;p.lastRespawn=0;
            p.position=spawnPoint(route,0,i).position.toArray();
            p.quaternion=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),route.getTangentAt(0)).toArray();
          });
        }
        if(action==='rematch') { r.status='lobby';r.startsAt=0;r.players.forEach(p=>{p.ready=false;p.finishedAt=null;p.progress=0;}); }
        if(action==='sync') {
          if(r.status==='lobby')fail('The race has not started',409);
          if(!finiteArray(b.position,3,30000)||!finiteArray(b.quaternion,4,1.01))fail('Invalid flight data');
          const rotation=b.quaternion as number[],length=Math.hypot(...rotation);if(Math.abs(length-1)>0.1)fail('Invalid orientation');
          const position=new THREE.Vector3().fromArray(b.position as number[]),previous=new THREE.Vector3().fromArray(p.position);
          const route=getRoute(r.settings.map);
          const legalRespawn=b.respawn===true&&!p.finishedAt&&now-p.lastRespawn>2500&&
            position.distanceTo(recoveryPoint(route,p.progress).position)<160;
          const maxDistance=390*Math.min(2,(now-previousSeen)/1000)+90;
          if(now>=r.startsAt&&(b.respawn===true?legalRespawn:position.distanceTo(previous)<=maxDistance)) {
            if(legalRespawn)p.lastRespawn=now;
            if(!legalRespawn&&!p.finishedAt&&crossedGate(previous,position,route.getPointAt((p.progress%20)/20),route.getTangentAt((p.progress%20)/20),150))p.progress++;
            p.position=position.toArray();p.quaternion=rotation;
            p.speed=typeof b.speed==='number'&&Number.isFinite(b.speed)?Math.max(0,Math.min(390,b.speed)):0;
            p.stamina=typeof b.stamina==='number'&&Number.isFinite(b.stamina)?Math.max(0,Math.min(100,b.stamina)):0;
            if(p.progress>=r.settings.laps*20&&!p.finishedAt)p.finishedAt=now;
          }
          if(r.players.every(p=>p.finishedAt!==null))r.status='finished';
        }
        if(action==='leave'){r.players=r.players.filter(other=>other.id!==p.id);if(r.host===p.id&&r.players.length)r.host=r.players[0].id;}
      }
      r.version++;
      if(await store.cas(code,version,r))return {status:200,body:{room:publicRoom(r),...credentials}};
    }
    fail('Room is busy. Please try again.',409);
  } catch(e) {
    return {status:e instanceof RoomError?e.status:503,body:{error:e instanceof RoomError?e.message:'Room service is temporarily unavailable. Try again shortly.'}};
  }
  return {status:500,body:{error:'Room error'}};
}
