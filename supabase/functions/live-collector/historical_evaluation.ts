// Historical checkpoint evaluator. Input is normalized, chronologically ordered
// observations with real UTC timestamps; no final score is a model input.
// Evaluates a proxy for immediate viewing value, not measured fan satisfaction.
import {rate} from "./index.ts";
import {urgencyChallenger} from "./urgency_challenger.ts";
type Observation={at:number;game_id:number;period:number;remaining:number;home_score:number;away_score:number};
type Scored=Observation & {base:number;challenger:number;critical:boolean};
function valid(o:Observation){
 return o&&Number.isFinite(o.at)&&Number.isSafeInteger(o.game_id)&&o.game_id>0&&Number.isInteger(o.period)&&o.period>=1&&Number.isInteger(o.remaining)&&o.remaining>0&&o.remaining<=(o.period>4?300:720)&&[o.home_score,o.away_score].every(v=>Number.isSafeInteger(v)&&v>=0);
}
export function scoreObservation(o:Observation):Scored|null{
 if(!valid(o))return null;
 const time=Math.floor(o.remaining/60)+":"+String(o.remaining%60).padStart(2,"0");
 const r=rate({id:o.game_id,status_state:"in_progress",period:o.period,time,home_team_score:o.home_score,visitor_team_score:o.away_score,home_team:{abbreviation:"HOME"},visitor_team:{abbreviation:"AWAY"}});
 if(!r)return null;
 return {...o,base:r.score,challenger:urgencyChallenger(r.score,o.period,o.remaining,Math.abs(o.home_score-o.away_score))!,critical:r.critical};
}
export function evaluate(observations:Observation[],step=30){
 if(!Number.isInteger(step)||step<5||step>120)throw Error("invalid interval");
 if(observations.some(o=>!valid(o)))throw Error("invalid observation");
 const byGame=new Map<number,Scored[]>();
 for(const o of observations){
  const r=scoreObservation(o)!;
  const list=byGame.get(r.game_id)||[],p=list.at(-1);
  if(p&&(r.at<=p.at||r.period<p.period||(r.period===p.period&&r.remaining>p.remaining)||r.home_score<p.home_score||r.away_score<p.away_score))throw Error("unordered or corrected game stream");
  list.push(r);byGame.set(r.game_id,list);
 }
 const streams=[...byGame.values()];
 if(!streams.length)return {checkpoints:0,changed:0,base_hits:0,challenger_hits:0,base_future:0,challenger_future:0,paired_wins:0,paired_losses:0,paired_ties:0,eligible:0,excluded_future:0};
 const first=Math.min(...streams.map(s=>s[0].at)),last=Math.max(...streams.map(s=>s.at(-1)!.at));
 if(last-first>31*86400)throw Error("limit batch to 31 days");
 const cursors=streams.map(()=>-1);
 let checkpoints=0,changed=0,base_hits=0,challenger_hits=0,base_future=0,challenger_future=0,paired_wins=0,paired_losses=0,paired_ties=0,eligible=0,excluded_future=0;
 for(let t=Math.ceil(first/step)*step;t<=last;t+=step){
  const available:Scored[]=[];
  for(let i=0;i<streams.length;i++){
   const s=streams[i];while(cursors[i]+1<s.length&&s[cursors[i]+1].at<=t)cursors[i]++;
   const r=s[cursors[i]];if(r&&t-r.at<=45)available.push(r);
  }
  if(available.length<2)continue;
  eligible++;
  // Predictions precede label computation. Ties use game ID deterministically.
  const a=[...available].sort((a,b)=>b.base-a.base||a.game_id-b.game_id)[0];
  const b=[...available].sort((a,b)=>b.challenger-a.challenger||a.game_id-b.game_id)[0];
  // Require complete future observation windows for both selected games.
  // Proxy: close late-game moment within next 120 real seconds, observed at least once.
  const future=(r:Scored)=>{
   const s=byGame.get(r.game_id)!;
   if(s.at(-1)!.at<t+120)return null;
   const window=s.filter(x=>x.at>t&&x.at<=t+120);
   if(!window.length||window[0].at-t>45||t+120-window.at(-1)!.at>45||window.some((x,i)=>i>0&&x.at-window[i-1].at>45))return null;
   return window.some(x=>x.critical)?1:0;
  };
  const fa=future(a),fb=future(b);
  if(fa===null||fb===null){excluded_future++;continue;}
  if(fb>fa)paired_wins++;else if(fb<fa)paired_losses++;else paired_ties++;
  checkpoints++;changed+=Number(a.game_id!==b.game_id);base_hits+=Number(a.critical);challenger_hits+=Number(b.critical);base_future+=fa;challenger_future+=fb;
 }
 return {checkpoints,changed,base_hits,challenger_hits,base_future,challenger_future,paired_wins,paired_losses,paired_ties,eligible,excluded_future};
}
