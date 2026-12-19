import {rankWatches} from "./excitement_unified.ts";
type Watch=ReturnType<typeof rankWatches>[number];
export type LiveViewingGame={game_id:number;rating:number;observed_at:number;critical:boolean;paused:boolean};
export type PreviousSuggestion={game_id:number;at:number};
const valid=(g:LiveViewingGame,now:number)=>!!g&&Number.isSafeInteger(g.game_id)&&g.game_id>0&&Number.isFinite(g.rating)&&g.rating>=0&&g.rating<=100&&Number.isFinite(g.observed_at)&&now>=g.observed_at&&now-g.observed_at<=30&&typeof g.critical==="boolean"&&g.paused===false;
// Private editorial decision baseline; no probability claims and no public score changes.
export function viewingDecision(games:LiveViewingGame[],watches:Watch[],watching:number|null,now:number,previous:PreviousSuggestion|null=null){
 if(!Number.isFinite(now)||!Array.isArray(games)||!Array.isArray(watches)||new Set(games.map(g=>g.game_id)).size!==games.length)return null;
 const fresh=games.filter(g=>valid(g,now));
 const current=fresh.find(g=>g.game_id===watching);
 if(watching!==null&&!current)return null;
 if(current?.critical||current&&current.rating>=90)return {action:"stay" as const,game_id:current.game_id,reason:"protect_current_high_intensity",visibility:"private"};
 const eligible=watches.filter(w=>w.visibility==="private"&&Number.isFinite(w.observed_at)&&now>=w.observed_at&&now-w.observed_at<=30&&Number.isFinite(w.horizon_seconds)&&w.horizon_seconds>=30&&w.horizon_seconds<=300);
 const duplicates=new Set(eligible.filter((w,i)=>eligible.some((x,j)=>j!==i&&x.game_id===w.game_id)).map(w=>w.game_id));
 const candidates=eligible.flatMap(w=>{
 const g=fresh.find(x=>x.game_id===w.game_id);
 if(!g||duplicates.has(w.game_id)||g.game_id===watching||Math.abs(g.observed_at-w.observed_at)>10||Math.abs(g.rating-w.current_rating)>2||g.rating<65)return [];
 const uplift=w.primary==="clutch_finish_watch"?8:w.primary==="comeback_watch"?6:w.primary==="rising_excitement"?5:0;
 if(!uplift)return [];
 return [{g,w,utility:Math.min(100,g.rating+uplift)}];
 }).sort((a,b)=>b.utility-a.utility||a.w.horizon_seconds-b.w.horizon_seconds||a.g.game_id-b.g.game_id);
 const best=candidates[0];
 if(!best||current&&best.utility<current.rating+10||fresh.some(g=>g.game_id!==best.g.game_id&&g.rating>=best.utility))return current?{action:"stay" as const,game_id:current.game_id,reason:"no_clear_predictive_advantage",visibility:"private"}:null;
 if(previous&&Number.isFinite(previous.at)&&now>=previous.at&&now-previous.at<90&&previous.game_id!==best.g.game_id)return null;
 return {action:current?"consider_switch" as const:"watch_next" as const,game_id:best.g.game_id,reason:best.w.primary,horizon_seconds:best.w.horizon_seconds,visibility:"private"};
}
