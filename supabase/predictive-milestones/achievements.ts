// Pure challenger; no on-court claim from cumulative box scores.
// Recent positive statistical change is evidence of recent involvement only.
import type {Row} from "./momentum.ts";
type Player={player_id:number;name:string;pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number};
type Box={game_id:number;players:Player[];observed_at:number};

// Conservative, deterministic watch thresholds; not calibrated probabilities.
// Regulation time only; overtime is evaluated using its current remaining clock.
function gameMinutes(row:Row){
 const raw=String(row.clock).replace(/^\s*Q[1-4]\s+/i,"").trim();
 const m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/),iso=raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 const parts=m||iso;if(!parts||Number(parts[2])>=60)return null;
 const left=Number(parts[1]||0)+Number(parts[2])/60;
 const length=row.period>4?5:12;if(left<=0||left>length)return null;
 return {elapsed:(row.period<=4?(row.period-1)*12:48+(row.period-5)*5)+length-left,remaining:(row.period<=4?(4-row.period)*12:0)+left};
}
type Watch={floor:number;label:string};
function watch(value:number,target:number,minutes:{elapsed:number;remaining:number},minValue:number,maxRate:number,label:string,near:number,shrink=.85,nearGap=0,nearMinutes=0):Watch|null{
 const gap=target-value;if(gap<=0||value<minValue||minutes.elapsed<18||minutes.remaining<1)return null;
 const pace=value/minutes.elapsed;
 // Shrink the observed rate instead of projecting a hot streak unchanged.
 const projected=value+pace*shrink*minutes.remaining;
 if(gap/minutes.remaining>maxRate||(projected<target&&!(gap<=nearGap&&minutes.remaining>=nearMinutes)))return null;
 const imminent=gap<=near&&minutes.remaining<=12;
 return {floor:imminent?88:82,label:imminent?label+" imminent":label+" watch"};
}

export type ScoringPolicy={min50:number;shrink:number;margin:number;maxRate:number;nearGap:number;nearMinutes:number;tiered?:boolean;persistSeconds?:number};
export const BASELINE:ScoringPolicy={min50:28,shrink:.85,margin:15,maxRate:2.5,nearGap:0,nearMinutes:0};
export const TIERED:ScoringPolicy={min50:32,shrink:.65,margin:22,maxRate:2.5,nearGap:5,nearMinutes:2,tiered:true};
export const PERSISTENT:ScoringPolicy={...TIERED,persistSeconds:90};
export function achievements(row:Row,box:Box|undefined,previous:Box|undefined,now:number,policy:ScoringPolicy=BASELINE,history:readonly Box[]=[]){
 const result={...row,reasons:[...row.reasons],achievement_floor:0,achievement_reasons:[] as string[]};
 if(!box||box.game_id!==row.game_id||!Number.isFinite(now)||!Number.isFinite(box.observed_at)||now-box.observed_at<0||now-box.observed_at>30||!Number.isInteger(row.period)||row.period<1)return result;
 const freshPrevious=previous&&previous.game_id===box.game_id&&box.observed_at>previous.observed_at&&box.observed_at-previous.observed_at<=45;
 const margin=Math.abs(row.home_score-row.away_score),minutes=gameMinutes(row);
 let best=0;const reasons:{floor:number;text:string}[]=[];
 for(const p of box.players){
  const stats=[p.pts,p.reb,p.ast,p.stl,p.blk],vals=[...stats,p.fg3m];
  if(!p.name?.trim()||!vals.every(v=>Number.isSafeInteger(v)&&v>=0)||p.fg3m*3>p.pts)continue;
  const old=freshPrevious?previous!.players.find(q=>q.player_id===p.player_id):undefined;
  const oldVals=old?[old.pts,old.reb,old.ast,old.stl,old.blk,old.fg3m]:[];
  const recent=!!old&&oldVals.every((v,i)=>Number.isSafeInteger(v)&&v>=0&&vals[i]>=v)&&vals.some((v,i)=>v>oldVals[i]);
  // Bounded history can maintain a watch, never establish on-court status.
  const persisted=!!policy.persistSeconds&&!!old&&!recent&&oldVals.every((v,i)=>v===vals[i])&&history.some(h=>{if(h.game_id!==box.game_id||!Number.isFinite(h.observed_at)||h.observed_at>=previous!.observed_at||now-h.observed_at>policy.persistSeconds!)return false;const q=h.players.find(q=>q.player_id===p.player_id);if(!q||q.name!==p.name)return false;const vs=[q.pts,q.reb,q.ast,q.stl,q.blk,q.fg3m];return vs.every((v,i)=>Number.isSafeInteger(v)&&v>=0&&v<=vals[i])&&q.pts<p.pts});
  // Completed milestones can be described without current participation evidence;
  // imminent milestones and any blowout uplift require recent involvement.
  let floor=0;const labels:string[]=[];
  const add=(f:number,s:string)=>{floor=Math.max(floor,f);labels.push(s)};
  if(p.pts>=70)add(98,p.pts+" points");
  else if(p.pts>=60)add(96,p.pts+" points");
  else if(p.pts>=50)add(policy.tiered?92:90,p.pts+" points");
  else if(!policy.tiered&&p.pts>=45&&row.period>=3&&recent)add(80,p.pts+" points, approaching 50");
  if(p.fg3m>=10)add(90,p.fg3m+" made threes");
  else if(p.fg3m>=8&&row.period>=3&&recent)add(80,p.fg3m+" made threes");
  const doubles=stats.filter(v=>v>=10).length;
  if(doubles>=4)add(98,"four double-digit categories");
  else if(doubles===3&&p.pts>=30)add(84,p.pts+"-point triple-double");
  else if(doubles===3)add(72,"triple-double");
  else if(doubles===2&&row.period>=3&&recent&&[...stats].sort((a,b)=>b-a)[2]>=8)add(65,"within two of a third double-digit category");
  // No speculative uplift in likely garbage time or without fresh involvement.
  if(minutes&&recent&&margin<Math.max(15,policy.margin)){
   const targets=[{v:p.pts,t:50,min:policy.min50,rate:policy.maxRate,near:8,label:"50-point game"},{v:p.pts,t:60,min:40,rate:2.5,near:8,label:"60-point game"},{v:p.pts,t:70,min:50,rate:2.5,near:8,label:"70-point game"},{v:p.fg3m,t:10,min:6,rate:.65,near:2,label:"10-three game"},{v:p.fg3m,t:15,min:10,rate:.65,near:2,label:"15-three game"},{v:p.ast,t:20,min:12,rate:1.0,near:3,label:"20-assist game"},{v:p.reb,t:30,min:19,rate:1.3,near:4,label:"30-rebound game"}];
   for(const t of targets){const is50=t.label==="50-point game";if(margin>=(is50?policy.margin:15))continue;const w=watch(t.v,t.t,minutes,t.min,t.rate,t.label,t.near,is50?policy.shrink:.85,is50?policy.nearGap:0,is50?policy.nearMinutes:0);if(w){if(is50&&policy.tiered){const strong=margin<15;const imminent=strong&&50-p.pts<=5&&minutes.remaining<=8;add(imminent?90:strong?84:76,imminent?"50-point game imminent":strong?"50-point game high-confidence pursuit":"50-point game watch")}else add(w.floor,w.label)}}
   const sorted=[...stats].sort((a,b)=>b-a);
   if(margin<15&&row.period>=3&&doubles===2&&sorted[2]>=8&&minutes.remaining>=2)add(76,"triple-double watch");
   if(margin<15&&row.period>=3&&doubles===3&&sorted[3]>=8&&minutes.remaining>=2)add(92,"quadruple-double watch");
  }
  if(!recent)floor=margin>=15?0:Math.min(floor,75);
  if(persisted&&policy.tiered&&minutes&&margin<15&&watch(p.pts,50,minutes,policy.min50,policy.maxRate,"50-point game",8,policy.shrink,policy.nearGap,policy.nearMinutes)){add(76,"50-point game watch");}
  if(!floor)continue;
  if(!floor)continue;
  best=Math.max(best,floor);
  reasons.push({floor,text:p.name+": "+labels.join(" · ")});
 }
 result.achievement_floor=best;
 result.achievement_reasons=reasons.sort((a,b)=>b.floor-a.floor||a.text.localeCompare(b.text)).slice(0,2).map(r=>r.text);
 result.score=Math.max(row.score,best);
 result.reasons.push(...result.achievement_reasons);
 return result;
}
