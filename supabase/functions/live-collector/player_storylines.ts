// Observed player storylines are independent of rating bonuses.
// Pursuit labels are deterministic screening rules, not calibrated probabilities.
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
export function playerStorylines(row:Row,history:History,now:number):string[]{
 const c=history?.[String(row.game_id)]?.current;
 if(!c||c.game_id!==row.game_id||c.period!==row.period||c.home_score!==row.home_score||c.away_score!==row.away_score||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30||!Array.isArray(c.players))return [];
 if(new Set(c.players.map(p=>p.player_id)).size!==c.players.length)return [];
 const raw=row.clock.replace(/^Q[1-4] +/i,"").trim();
 const m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 const left=raw==="Halftime"?0:/^End of Q[1-3]$/.test(raw)?0:m&&Number(m[2])<60?Number(m[1]||0)+Number(m[2])/60:null;
 const remaining=left!==null&&left>=0&&left<=(row.period>4?5:12)?Math.max(0,4-row.period)*12+left:null;
 const candidates:{priority:number;text:string}[]=[];
 for(const p of c.players){
  if(typeof p.name!=="string"||!p.name.trim()||![p.pts,p.reb,p.ast,p.stl,p.blk,p.fg3m].every(x=>Number.isSafeInteger(x)&&x>=0)||p.fg3m*3>p.pts)continue;
  const stats=[p.pts,p.reb,p.ast,p.stl,p.blk],doubles=stats.filter(x=>x>=10).length;
  const labels:string[]=[];let priority=0;
  const add=(rank:number,label:string)=>{priority=Math.max(priority,rank);labels.push(label)};
  if(remaining!==null&&remaining>=6&&row.period>=2&&Math.abs(row.home_score-row.away_score)<=15){
   const elapsed=48-remaining;
   if(elapsed>=12&&p.pts>=20&&p.pts<40&&p.pts/elapsed*48>=45)add(65,"40-point pace ("+p.pts+" points)");
   if(elapsed>=12&&p.ast>=8&&p.ast<15&&p.ast/elapsed*48>=17)add(65,"15-assist pace ("+p.ast+" assists)");
   if(elapsed>=12&&p.reb>=10&&p.reb<20&&p.reb/elapsed*48>=22)add(65,"20-rebound pace ("+p.reb+" rebounds)");
  }
  if(p.pts>=40)add(p.pts>=60?100:p.pts>=50?95:80,p.pts+" points");
  if(p.fg3m>=8)add(p.fg3m>=10?90:78,p.fg3m+" made threes");
  if(p.reb>=20)add(85,p.reb+" rebounds");
  if(p.ast>=15)add(85,p.ast+" assists");
  if(doubles>=4)add(100,"four double-digit categories");
  else if(doubles===3)add(90,"triple-double");
  else if(remaining!==null&&remaining>=3&&Math.abs(row.home_score-row.away_score)<=15){
   const sorted=[p.pts,p.reb,p.ast].sort((a,b)=>b-a),gap=sorted.reduce((s,x)=>s+Math.max(0,10-x),0);
   // Conservative descriptive watch, including halftime with 2 completed categories and 6+ in the third.
   if((sorted[1]>=10&&gap>=1&&gap<=Math.min(4,Math.floor(remaining/3)))||(sorted[2]>=8&&gap<=4&&remaining>=12)){
    add(75,"triple-double watch ("+p.pts+" PTS, "+p.reb+" REB, "+p.ast+" AST)");
   }
  }
  // Strong combinations remain noteworthy even when a higher milestone is unlikely.
  // Use existing public descriptor grammar; these are factual totals, not new rating points.
  if(!labels.length&&row.period>=3){
   if(p.pts>=30&&(p.ast>=10||p.reb>=10)){
    add(72,p.pts+" points");
    if(p.ast>=10)add(72,p.ast+" assists");
    if(p.reb>=10)add(72,p.reb+" rebounds");
   }else if(p.reb>=15){
    add(68,p.reb+" rebounds");
    if(p.pts>=20)add(68,p.pts+" points");
   }else if(p.ast>=12){
    add(68,p.ast+" assists");
    if(p.pts>=20)add(68,p.pts+" points");
   }
  }
  if(labels.length)candidates.push({priority,text:p.name+": "+labels.join(" · ")});
 }
 return candidates.sort((a,b)=>b.priority-a.priority||a.text.localeCompare(b.text)).slice(0,3).map(x=>x.text);
}
