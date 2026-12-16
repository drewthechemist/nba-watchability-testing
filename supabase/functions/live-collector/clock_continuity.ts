// Display-only continuity: never feed paused ratings into ranking, momentum or predictions.
export type LiveGame={id:number;period:number;time?:string;status?:string;home_team_score:number;visitor_team_score:number;home_team:{abbreviation:string};visitor_team:{abbreviation:string}};
export type Rated={game_id:number;score:number};
export type PausedGame={game_id:number;matchup:string;period:number;home_score:number;away_score:number;state:"halftime"|"period_break"|"clock_unavailable";last_rating:number|null;last_rating_at:number|null};
export type RatingMemory=Record<string,{score:number;at:number}>;
export const MAX_PAUSED_RATING_AGE=1800;
export function clockContinuity(activeGames:readonly LiveGame[],rankings:readonly Rated[],previous:RatingMemory,now:number,parseClock:(v:unknown,p?:number)=>number|null){
 const memory:RatingMemory={},paused:PausedGame[]=[];
 if(!Number.isFinite(now))throw Error("invalid observation time");
 const rated=new Map(rankings.map(r=>[r.game_id,r]));
 for(const g of activeGames){
  if(!Number.isSafeInteger(g.id)||g.id<=0||!Number.isSafeInteger(g.period)||g.period<1||![g.home_team_score,g.visitor_team_score].every(v=>Number.isSafeInteger(v)&&v>=0))continue;
  const key=String(g.id),r=rated.get(g.id),old=previous[key];
  if(r&&Number.isFinite(r.score)&&r.score>=0&&r.score<=100){memory[key]={score:r.score,at:now};continue;}
  const retain=old&&Number.isFinite(old.score)&&old.score>=0&&old.score<=100&&Number.isFinite(old.at)&&now-old.at>=0&&now-old.at<=MAX_PAUSED_RATING_AGE;
  if(retain)memory[key]={...old};
  const state=/halftime|^half$/i.test(g.status||"")||/^(half|halftime)$/i.test(g.time||"")?"halftime":(parseClock(g.time,g.period)===0||/^end of (?:1st|2nd|3rd|4th)(?: quarter)?$/i.test((g.status||"").trim()))?"period_break":"clock_unavailable";
  paused.push({game_id:g.id,matchup:g.visitor_team.abbreviation+" @ "+g.home_team.abbreviation,period:g.period,home_score:g.home_team_score,away_score:g.visitor_team_score,state,last_rating:retain?old.score:null,last_rating_at:retain?old.at:null});
 }
 return {paused_games:paused.sort((a,b)=>a.game_id-b.game_id),memory};
}
