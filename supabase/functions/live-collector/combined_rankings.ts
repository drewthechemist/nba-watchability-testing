import type {Row} from "./momentum.ts";
type PlayHistory=Record<string,{observed_at:number;period:number;home_score:number;away_score:number;bonus:number;reasons:string[]}>;
import type {History} from "./player_collection.ts";
import {mergeAchievements} from "./merge_achievements.ts";
import {playerStorylines,playerIntensity} from "./player_storylines.ts";
import {explainRating} from "./rating_explanations.ts";
import {combineSignals} from "./probability_intelligence.ts";
export function combinedRankings(base:(Row&{paused?:boolean})[],momentumRows:(Row&{momentum_bonus:number})[],players:History,plays:PlayHistory,now:number,predictiveEnabled=false,playerIntensityEnabled=false){
 const rows=base.map(row=>{
  const m=momentumRows.find(r=>r.game_id===row.game_id);
  const p=plays?.[String(row.game_id)];
  const valid=!!p&&Number.isFinite(p.observed_at)&&now>=p.observed_at&&now-p.observed_at<=30&&p.period===row.period&&p.home_score===row.home_score&&p.away_score===row.away_score&&[6,8].includes(p.bonus)&&Array.isArray(p.reasons)&&p.reasons.every(x=>typeof x==="string");
  const momentum=!row.paused&&m&&Number.isFinite(m.momentum_bonus)?Math.max(0,Math.min(12,m.momentum_bonus)):0;
  const play=!row.paused&&valid?p.bonus:0;
  const reasons=[...row.reasons,...(play>momentum?p.reasons:momentum?m!.reasons.filter(x=>!row.reasons.includes(x)):[])];
  const flowReasons=play>momentum?p.reasons:momentum?m!.reasons.filter(x=>!row.reasons.includes(x)):[];
  const flowScore=combineSignals(row.score,momentum,play,0,0);
  return {...row,score:flowScore,reasons:[...new Set(reasons)],baseScore:row.score,flowScore,flowReasons,baseReasons:row.reasons};
 });
 return rows.map(row=>{
  const r=row.paused?row:mergeAchievements([row],players,now,predictiveEnabled)[0];
  const player=playerIntensityEnabled?playerIntensity(row,players,now):{floor:0,reasons:[] as string[]};
  const score=Math.max(r.score,player.floor);
  const upliftReasons=player.floor>r.score?player.reasons:r.reasons.filter(x=>!row.reasons.includes(x));
  const explanations=explainRating(row.baseScore,row.flowScore,score,row.baseReasons,row.flowReasons,upliftReasons,row.home_score,row.away_score);
  return {game_id:r.game_id,matchup:r.matchup,score,period:r.period,clock:r.clock,home_score:r.home_score,away_score:r.away_score,reasons:[...new Set([...r.reasons,...playerStorylines(row,players,now)])],critical:r.critical,paused:row.paused===true,explanations};
 }).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
}