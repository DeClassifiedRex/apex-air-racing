import type { RoomView } from '../server/rooms';
import type { RaceSettings } from './data';
export type { RoomView, Pilot } from '../server/rooms';
export class RoomClient {
  room:RoomView|null=null;playerId='';token='';latency=0;clockOffset=0;failures=0;
  private busy=false;
  async request(action:string,data:Record<string,unknown>={}) {
    const start=Date.now();
    const response=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,code:this.room?.code,playerId:this.playerId,token:this.token,...data}),signal:AbortSignal.timeout(7000)});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Could not reach the room');
    this.latency=Date.now()-start;this.failures=0;
    if(result.playerId){this.playerId=result.playerId;this.token=result.token;}
    if(!this.room||this.room.code!==result.room.code||result.room.revision>=this.room.revision){
      this.room=result.room;this.clockOffset=result.room.serverTime-(start+Date.now())/2;
    }
    return this.room!;
  }
  create(name:string,jet:string,settings:RaceSettings){return this.request('create',{name,jet,settings});}
  join(name:string,jet:string,code:string){return this.request('join',{name,jet,code});}
  async tick(action:string,data:Record<string,unknown>={}) {
    if(this.busy||!this.room)return null;
    this.busy=true;
    try{return await this.request(action,data);}catch(e){this.failures++;if(this.failures>=8)throw e;return null;}finally{this.busy=false;}
  }
  async leave(){if(this.room){try{await this.request('leave');}catch{/* Session expires server-side. */}}this.room=null;this.token='';this.playerId='';}
}
