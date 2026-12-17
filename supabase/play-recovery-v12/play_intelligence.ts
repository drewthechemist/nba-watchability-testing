// Pure play-by-play challenger; no upstream requests or publication.
import type {Row} from "./momentum.ts";
type Point={order:number;t:number;home:number;away:number};
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
function elapsed(period:number,clock:unknown){
 if(!integer(period)||period<1||typeof clock!=="string")return null;
 const m=clock.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/);
 const seconds=m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):/^\d+(?:\.\d+)?$/.test(clock)?Number(clock):NaN;
 const length=period>4?300:720;
 if(!Number.isFinite(seconds)||seconds<0||seconds>length)return null;
 return (period<=4?(period-1)*720:2880+(period-5)*300)+length-seconds;
}
// Bounded internal metadata, never raw event text or player data.
export function clockDiagnostics(raw:unknown,row:Row){
 const data=(raw as {data?:unknown}|null)?.data;
 if(!Array.isArray(data)||data.length>5000)return null;
 const reversals:{previous_order:number;order:number;previous_period:number;period:number;previous_clock:string;clock:string;backward_seconds:number}[]=[];
 let count=0,invalid_clocks=0,score_decreases=0,order_errors=0,identity_errors=0;
 let prev:{order:number;period:number;clock:string;t:number;home:number;away:number}|null=null;
 for(const p of data){
  if(!p||p.game_id!==row.game_id){identity_errors++;prev=null;continue;}
  if(!integer(p.order)||!integer(p.home_score)||!integer(p.away_score)){prev=null;continue;}
  const t=elapsed(p.period,p.clock);
  if(t===null){invalid_clocks++;continue;}
  if(prev){
   if(p.order<=prev.order)order_errors++;
   if(p.home_score<prev.home||p.away_score<prev.away)score_decreases++;
   if(t<prev.t){count++;if(reversals.length<8)reversals.push({previous_order:prev.order,order:p.order,previous_period:prev.period,period:p.period,previous_clock:prev.clock,clock:p.clock,backward_seconds:Math.round((prev.t-t)*1000)/1000});}
  }
  prev={order:p.order,period:p.period,clock:p.clock.slice(0,20),t,home:p.home_score,away:p.away_score};
 }
 return {game_id:row.game_id,event_count:data.length,clock_reversal_count:count,invalid_clocks,score_decreases,order_errors,identity_errors,reversals:reversals.map(r=>({...r,clock:r.clock.slice(0,20)}))};
}
export function analyzePlays(raw:unknown,row:Row,observed:number,now:number){
 const reject=(rejection:string)=>({rejection,valid:false,lead_changes:0,run:null as null|{side:string;points:number},bonus:0,reasons:[] as string[]});
 if(!Number.isFinite(observed)||!Number.isFinite(now)||now<observed||now-observed>30 )return reject("observation_time");
 if(!raw||typeof raw!=="object")return reject("response_shape");
 const data=(raw as {data?:unknown}).data;
 if(!Array.isArray(data))return reject("response_shape");
 if(!data.length)return reject("empty_plays");
 if(data.length>5000)return reject("oversized_plays");
 const current=elapsed(row.period,row.clock.replace(/^(?:Q[1-4]|(?:\d+)?OT)\s+/,"").replace(/^:/,"0:"));
 if(current===null)return reject("scoreboard_clock");
 const points:Point[]=[];let lastOrder=-1,highWater=-Infinity;
 for(const p of data){
  if(!p||p.game_id!==row.game_id)return reject("game_identity");
  if(!integer(p.order)||p.order<=lastOrder)return reject("play_order");
  if(!integer(p.home_score)||!integer(p.away_score))return reject("play_score_type");
  lastOrder=p.order;
  const t=elapsed(p.period,p.clock);
  if(t===null){points.length=0;continue;}
  // Quarantine late/backdated events until the timeline catches up. Never reorder or bridge the gap.
  if(t<highWater){points.length=0;continue;}
  highWater=t;
  const last=points.at(-1);
  // A correction invalidates earlier transitions, not subsequent verified plays.
  // Never count a run or lead change across a correction boundary.
  if(last&&(p.home_score<last.home||p.away_score<last.away))points.length=0;
  points.push({order:p.order,t,home:p.home_score,away:p.away_score});
 }
 const end=points.at(-1);
 if(!end)return reject("no_reconciled_suffix");
 if(end.home!==row.home_score||end.away!==row.away_score)return reject("score_mismatch");
 if(end.t>current)return reject("plays_ahead");
 if(current-end.t>60)return reject("plays_behind");
 // The final event must itself reconcile; a skipped trailing anomaly cannot supply a signal.
 if(end.order!==lastOrder)return reject("unreconciled_tail");
 let lead=0,changes=0,side="",run=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  const h=b.home-a.home,v=b.away-a.away;
  // Do not attribute a score delta spanning the window boundary to the recent window.
  if(a.t<current-180){lead=Math.sign(b.home-b.away);side="";run=0;continue;}
  if(!lead)lead=Math.sign(a.home-a.away);
  const next=Math.sign(b.home-b.away);
  if(next&&lead&&next!==lead)changes++;
  if(next)lead=next;
  if(h&&v){side="";run=0;continue;}
  if(h||v){const s=h?"home":"away";run=side===s?run+h+v:h+v;side=s;}
 }
 const reasons:string[]=[];let bonus=0;
 const [away,home]=row.matchup.split(" @ ");
 if(run>=8&&Math.abs(row.home_score-row.away_score)<=15){bonus=8;reasons.push((side==="home"?home:away)+": "+run+" unanswered points in recent plays");}
 if(changes>=3&&Math.abs(row.home_score-row.away_score)<=6){bonus=Math.max(bonus,6);reasons.push(changes+" lead changes in the last three game-clock minutes");}
 return {rejection:null,valid:true,lead_changes:changes,run:run?{side,points:run}:null,bonus,reasons};
}
