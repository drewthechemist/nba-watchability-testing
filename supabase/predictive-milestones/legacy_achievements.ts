// Pure challenger; no on-court claim from cumulative box scores.
// Recent positive statistical change is evidence of recent involvement only.
import type {Row} from "./momentum.ts";
type Player={player_id:number;name:string;pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number};
type Box={game_id:number;players:Player[];observed_at:number};
export function achievements(row:Row,box:Box|undefined,previous:Box|undefined,now:number){
 const result={...row,reasons:[...row.reasons],achievement_floor:0,achievement_reasons:[] as string[]};
 if(!box||box.game_id!==row.game_id||!Number.isFinite(now)||!Number.isFinite(box.observed_at)||now-box.observed_at<0||now-box.observed_at>30||!Number.isInteger(row.period)||row.period<1)return result;
 const freshPrevious=previous&&previous.game_id===box.game_id&&box.observed_at>previous.observed_at&&box.observed_at-previous.observed_at<=45;
 const margin=Math.abs(row.home_score-row.away_score);
 let best=0;const reasons:{floor:number;text:string}[]=[];
 for(const p of box.players){
  const stats=[p.pts,p.reb,p.ast,p.stl,p.blk],vals=[...stats,p.fg3m];
  if(!p.name?.trim()||!vals.every(v=>Number.isSafeInteger(v)&&v>=0)||p.fg3m*3>p.pts)continue;
  const old=freshPrevious?previous!.players.find(q=>q.player_id===p.player_id):undefined;
  const oldVals=old?[old.pts,old.reb,old.ast,old.stl,old.blk,old.fg3m]:[];
  const recent=!!old&&oldVals.every((v,i)=>Number.isSafeInteger(v)&&v>=0&&vals[i]>=v)&&vals.some((v,i)=>v>oldVals[i]);
  // Completed milestones can be described without current participation evidence;
  // imminent milestones and any blowout uplift require recent involvement.
  let floor=0;const labels:string[]=[];
  const add=(f:number,s:string)=>{floor=Math.max(floor,f);labels.push(s)};
  if(p.pts>=70)add(98,p.pts+" points");
  else if(p.pts>=60)add(96,p.pts+" points");
  else if(p.pts>=50)add(90,p.pts+" points");
  else if(p.pts>=45&&row.period>=3&&recent)add(80,p.pts+" points, approaching 50");
  if(p.fg3m>=10)add(90,p.fg3m+" made threes");
  else if(p.fg3m>=8&&row.period>=3&&recent)add(80,p.fg3m+" made threes");
  const doubles=stats.filter(v=>v>=10).length;
  if(doubles>=4)add(98,"four double-digit categories");
  else if(doubles===3&&p.pts>=30)add(84,p.pts+"-point triple-double");
  else if(doubles===3)add(72,"triple-double");
  else if(doubles===2&&row.period>=3&&recent&&[...stats].sort((a,b)=>b-a)[2]>=8)add(65,"within two of a third double-digit category");
  if(!floor)continue;
  if(!recent)floor=margin>=15?0:Math.min(floor,75);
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
