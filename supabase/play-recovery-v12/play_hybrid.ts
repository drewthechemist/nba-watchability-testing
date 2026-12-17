// Shadow-only hybrid reconstruction. Never used to publish rankings.
import type {Row} from "./momentum.ts";
import {analyzePlays} from "./play_intelligence.ts";
type Event={game_id:number;order:number;period:number;clock:string;home_score:number;away_score:number;wallclock?:string;scoring_play?:boolean};
const integer=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
function elapsed(period:number,clock:unknown){
 if(!integer(period)||period<1||typeof clock!=="string")return null;
 const m=clock.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/);
 const s=m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):/^\d+(?:\.\d+)?$/.test(clock)?Number(clock):NaN;
 const length=period>4?300:720;
 return Number.isFinite(s)&&s>=0&&s<=length?(period<=4?(period-1)*720:2880+(period-5)*300)+length-s:null;
}
function wall(v:unknown){return typeof v==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v):null;}
export function reconstructHybrid(raw:unknown,row:Row,observed:number,now:number){
 const counts={events:0,normalized:0,wallclock_present:0,wallclock_reversals:0,game_clock_reversals:0,score_corrections:0,scoring_flag_present:0,ambiguous_transitions:0,discarded:0,wallclock_only_conflicts:0,verified_scoring_transitions:0,retained_suffix_events:0};
 const fail=(reason:string)=>({valid:false,reason,counts,bonus:0,reasons:[] as string[],coverage:0,run:null as null|{side:string;points:number},lead_changes:0});
 if(!Number.isFinite(observed)||!Number.isFinite(now)||now<observed||now-observed>30)return fail("stale");
 const data=(raw as {data?:unknown;meta?:{next_cursor?:unknown}}|null);
 if(!Array.isArray(data?.data)||!data.data.length||data.data.length>5000||data.meta?.next_cursor!=null)return fail("incomplete");
 counts.events=data.data.length;
 const suffix:Event[]=[];let prior:Event|null=null,lastOrder=-1,high=-Infinity,lastWall:number|null=null;
 for(const v of data.data){
  if(!v||v.game_id!==row.game_id||!integer(v.order)||v.order<=lastOrder||!integer(v.home_score)||!integer(v.away_score))return fail("identity_order_or_score");
  lastOrder=v.order;const t=elapsed(v.period,v.clock),w=wall(v.wallclock);
  if(w!==null)counts.wallclock_present++;
  if(typeof v.scoring_play==="boolean")counts.scoring_flag_present++;
  if(t===null){counts.discarded+=suffix.length+1;suffix.length=0;prior=null;continue;}
  counts.normalized++;
  const back=t<high;
  const wallBack=w!==null&&lastWall!==null&&w<lastWall;
  if(back)counts.game_clock_reversals++;
  if(wallBack)counts.wallclock_reversals++;
  if(w!==null)lastWall=Math.max(lastWall??w,w);
  if(wallBack&&!back)counts.wallclock_only_conflicts++;
  // Wallclock can represent a delayed update; it is diagnostic rather than a hard ordering constraint.
  // Never recover a transition across a game-clock reversal, correction or implausible score delta.
  if(back){counts.discarded+=suffix.length+1;suffix.length=0;prior=null;continue;}
  high=t;
  if(prior){
   const h=v.home_score-prior.home_score,a=v.away_score-prior.away_score;
   const correction=h<0||a<0;
   if(correction)counts.score_corrections++;
   // A scoring event must change exactly one team by 1–3 points; flags corroborate, not replace scores.
   const uncertain=!correction&&((h>0&&a>0)||h>3||a>3||(h+a>0&&v.scoring_play!==true)||(h+a===0&&v.scoring_play===true));
   if(uncertain)counts.ambiguous_transitions++;
   if(!correction&&!uncertain&&h+a>0)counts.verified_scoring_transitions++;
   if(correction||uncertain){counts.discarded+=suffix.length;suffix.length=0;}
  }
  suffix.push({game_id:v.game_id,order:v.order,period:v.period,clock:v.clock,home_score:v.home_score,away_score:v.away_score});
  prior=v;
 }
 if(!suffix.length||suffix.at(-1)?.order!==lastOrder)return fail("unreconciled_tail");
 counts.retained_suffix_events=suffix.length;
 const signal=analyzePlays({data:suffix},row,observed,now);
 return {valid:signal.valid,reason:signal.rejection,counts,coverage:counts.normalized/counts.events,bonus:signal.bonus,reasons:signal.reasons,run:signal.run,lead_changes:signal.lead_changes};
}
