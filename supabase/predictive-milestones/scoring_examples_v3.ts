// Date-grouped chronological extraction. Archive game IDs are not dates.
// Dates must be supplied by an independently verified schedule manifest.
// Same-day results are withheld from every game on that date.
import type {Game} from "./backtest.ts";
import type {Example} from "./scoring_model_v3.ts";
export type DatedGame={date:string;game:Game};
export type Prior={sum:number;games:number};
export type ExampleRow=Example & {gameId:number;playerId:number;elapsed:number};
const int=(x:number)=>Number.isSafeInteger(x)&&x>=0;
function clock(row:Game["observations"][number]["row"]){
 const m=row.clock.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/);
 if(!m||!int(row.period)||row.period<1||Number(m[2])>=60)throw Error("invalid clock");
 const left=Number(m[1]||0)+Number(m[2])/60;
 if(left>(row.period<=4?12:5))throw Error("invalid clock");
 return {elapsed:(row.period<=4?row.period*12:48+(row.period-4)*5)-left,remaining:(row.period<=4?(4-row.period)*12:0)+left};
}
export function extractGame(game:Game,priors:ReadonlyMap<number,Prior>):ExampleRow[]{
 if(!int(game.game_id)||!game.game_id||game.final.game_id!==game.game_id||!game.observations.length)throw Error("invalid game");
 const finals=new Map(game.final.players.map(p=>[p.player_id,p.pts]));
 if(finals.size!==game.final.players.length||[...finals].some(([id,p])=>!int(id)||!id||!int(p)))throw Error("invalid final");
 const histories=new Map<number,{elapsed:number;points:number}[]>(),lastBucket=new Map<number,number>();
 const out:ExampleRow[]=[];let last=-Infinity,lastElapsed=-Infinity;
 for(const o of game.observations){
  const {elapsed,remaining}=clock(o.row);
  if(o.row.game_id!==game.game_id||o.box.game_id!==game.game_id||!Number.isFinite(o.now)||!Number.isFinite(o.box.observed_at)||o.now<=last||elapsed<lastElapsed||o.box.observed_at>o.now||o.now>=game.final.observed_at||new Set(o.box.players.map(p=>p.player_id)).size!==o.box.players.length||!int(o.row.home_score)||!int(o.row.away_score))throw Error("invalid observation chronology");
  last=o.now;lastElapsed=elapsed;
  for(const p of o.box.players){
   if(!finals.has(p.player_id)||!int(p.pts)||p.pts>finals.get(p.player_id)!)throw Error("invalid player trajectory");
   const h=histories.get(p.player_id)??[];
   if(h.length&&p.pts<h.at(-1)!.points)throw Error("point reversal");
   h.push({elapsed,points:p.pts});histories.set(p.player_id,h);
   // Eligibility is defined only by available live features, never final totals.
   // First observed state in each game-clock minute; no retrospective selection.
   const bucket=Math.floor(elapsed);
   if(elapsed<12||remaining<=0||p.pts<15||p.pts>=50||lastBucket.get(p.player_id)===bucket)continue;
   const earlier=h.findLast(x=>x.elapsed<=elapsed-3);
   if(!earlier||elapsed-earlier.elapsed>6)continue;
   lastBucket.set(p.player_id,bucket);
   const prior=priors.get(p.player_id)??{sum:0,games:0};
   out.push({gameId:game.game_id,playerId:p.player_id,elapsed,hit:finals.get(p.player_id)!>=50,weight:1,features:{points:p.pts,elapsed,remaining,margin:Math.abs(o.row.home_score-o.row.away_score),recentPoints:p.pts-earlier.points,recentMinutes:elapsed-earlier.elapsed,priorMean:prior.games?prior.sum/prior.games:0,priorGames:prior.games}});
  }
 }
 return out;
}
export function extractChronological(games:readonly DatedGame[],initial:ReadonlyMap<number,Prior>=new Map()){
 const priors=new Map([...initial].map(([id,p])=>[id,{...p}]));
 const rows:ExampleRow[]=[],seen=new Set<number>();let day="",pending:Game[]=[];
 const flush=()=>{for(const g of pending)for(const p of g.final.players){const prev=priors.get(p.player_id)??{sum:0,games:0};priors.set(p.player_id,{sum:prev.sum+p.pts,games:prev.games+1});}pending=[];};
 for(const {date,game} of games){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<day||seen.has(game.game_id))throw Error("invalid date or duplicate game");
  if(date!==day){flush();day=date;}
  seen.add(game.game_id);rows.push(...extractGame(game,priors));pending.push(game);
 }
 flush();return {rows,priors};
}
