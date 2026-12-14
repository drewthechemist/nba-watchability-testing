// Shadow-only synchronization. Cut at the first event ahead of the scoreboard clock,
// never search for a matching score. Historical event time is not a delivery timestamp.
import {reconstructHybrid} from "./play_hybrid.ts";
import type {Row} from "./momentum.ts";
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
function elapsed(period:number,clock:unknown){
 if(!integer(period)||period<1||typeof clock!=="string")return null;
 const m=clock.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/);
 const s=m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):/^\d+(?:\.\d+)?$/.test(clock)?Number(clock):NaN;
 const length=period>4?300:720;
 return Number.isFinite(s)&&s>=0&&s<=length?(period<=4?(period-1)*720:2880+(period-5)*300)+length-s:null;
}
const wall=(v:unknown)=>typeof v==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v)/1000:null;
export function synchronizePlays(raw:unknown,row:Row,observed:number,now:number,wallLimit=30){
 const fail=(reason:string,trimmed=0)=>({valid:false,reason,bonus:0,reasons:[] as string[],run:null as null|{side:string;points:number},lead_changes:0,trimmed,buffered:false});
 if(![30,45,60,90].includes(wallLimit))return fail("invalid_wall_limit");
 if(!Number.isFinite(observed)||!Number.isFinite(now)||now<observed||now-observed>30)return fail("stale");
 const data=(raw as {data?:unknown;meta?:{next_cursor?:unknown}}|null);
 if(!Array.isArray(data?.data)||!data.data.length||data.data.length>5000||data.meta?.next_cursor!=null)return fail("incomplete");
 const current=elapsed(row.period,row.clock.replace(/^(?:Q[1-4]|(?:\d+)?OT)\s+/,""));
 if(current===null)return fail("scoreboard_clock");
 let last=-1,cut=data.data.length;
 for(let i=0;i<data.data.length;i++){
  const p=data.data[i];
  if(!p||p.game_id!==row.game_id||!integer(p.order)||p.order<=last||!integer(p.home_score)||!integer(p.away_score))return fail("identity_order_or_score");
  last=p.order;
  const t=elapsed(p.period,p.clock);
  if(t!==null&&t>current&&cut===data.data.length)cut=i;
 }
 const trimmed=data.data.length-cut;
 if(!trimmed){const result=reconstructHybrid(raw,row,observed,now);return {...result,trimmed:0,buffered:false};}
 if(cut===0||trimmed>12)return fail("buffer_limit",trimmed);
 const prefix=data.data.slice(0,cut),end=prefix.at(-1),first=data.data[cut];
 const endT=elapsed(end.period,end.clock),firstT=elapsed(first.period,first.clock);
 const endWall=wall(end.wallclock),firstWall=wall(first.wallclock),lastWall=wall(data.data.at(-1).wallclock);
 // Do not infer synchronization across periods or long delays; missing timing is not evidence.
 if(end.period!==row.period||first.period!==row.period||endT===null||firstT===null||current-endT>30||firstT-current>30)return fail("buffer_clock_gap",trimmed);
 if(endWall===null||firstWall===null||lastWall===null||firstWall<endWall||lastWall<firstWall||lastWall-endWall>wallLimit)return fail("buffer_wall_gap",trimmed);
 // An event behind the cutoff in the buffered tail is ambiguous; never silently skip it.
 for(const p of data.data.slice(cut)){
  const t=elapsed(p.period,p.clock),w=wall(p.wallclock);
  if(t===null||t<=current||p.period!==row.period||w===null||w<firstWall||w>lastWall)return fail("ambiguous_buffer",trimmed);
 }
 const result=reconstructHybrid({data:prefix},row,observed,now);
 return {...result,trimmed,buffered:result.valid};
}
