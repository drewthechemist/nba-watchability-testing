// Diagnostic-only challenger. No provider calls, no persistence, no ranking changes.
import {synchronizePlays} from "./play_synchronization.ts";
import type {Row} from "./momentum.ts";
export function shadowPlay(raw:unknown,row:Row,attempted:number,received:number){
 try{
 const result=synchronizePlays(raw,row,received,received,60);
 const data=(raw as {data?:unknown[]})?.data;
 const tail=Array.isArray(data)?data.at(-1) as {home_score?:number;away_score?:number;period?:number;order?:number;wallclock?:string}|undefined:undefined;
 const wall=typeof tail?.wallclock==="string"?Date.parse(tail.wallclock)/1000:NaN;
 const delta=(v:unknown,base:number)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=300?v-base:null;
 return {version:"sync60-shadow",game_id:row.game_id,period:row.period,scoreboard_home:row.home_score,scoreboard_away:row.away_score,attempted_at:attempted,received_at:received,request_seconds:Math.round((received-attempted)*1000)/1000,event_timestamp_age_seconds:Number.isFinite(wall)?Math.round((received-wall)*1000)/1000:null,tail_order:Number.isSafeInteger(tail?.order)?tail!.order:null,tail_period:Number.isSafeInteger(tail?.period)?tail!.period:null,home_offset:delta(tail?.home_score,row.home_score),away_offset:delta(tail?.away_score,row.away_score),accepted:result.valid,rejection:result.reason,buffered:result.buffered,trimmed:result.trimmed,bonus:result.valid?result.bonus:0};
 }catch{return {version:"sync60-shadow",game_id:row.game_id,accepted:false,rejection:"shadow_error",bonus:0};}
}
