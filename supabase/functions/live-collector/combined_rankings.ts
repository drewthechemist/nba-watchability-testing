import type {Row} from "./momentum.ts";
import type {PlayHistory} from "./play_collection.ts";
import type {History} from "./player_collection.ts";
import {mergeAchievements} from "./merge_achievements.ts";
import {combineSignals} from "./probability_intelligence.ts";
export function playerCoverage(row:Row,players:History,now:number){
 const c=players?.[String(row.game_id)]?.current;
 if(!c||!Array.isArray(c.players)||!c.players.length||c.game_id!==row.game_id)return "unavailable" as const;
 if(!Number.isFinite(now)||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30)return "stale" as const;
 if(c.period!==row.period||c.home_score!==row.home_score||c.away_score!==row.away_score)return "synchronizing" as const;
 return "included" as const;
}
export function combinedRankings(base:Row[],momentumRows:(Row&{momentum_bonus:number})[],players:History,plays:PlayHistory,now:number){
 const rows=base.map(row=>{
  const m=momentumRows.find(r=>r.game_id===row.game_id);
  const p=plays?.[String(row.game_id)];
  const valid=!!p&&Number.isFinite(p.observed_at)&&now>=p.observed_at&&now-p.observed_at<=30&&p.period===row.period&&p.home_score===row.home_score&&p.away_score===row.away_score&&[6,8].includes(p.bonus)&&Array.isArray(p.reasons)&&p.reasons.every(x=>typeof x==="string");
  const momentum=m&&Number.isFinite(m.momentum_bonus)?Math.max(0,Math.min(12,m.momentum_bonus)):0;
  const play=valid?p.bonus:0;
  const reasons=[...row.reasons,...(play>momentum?p.reasons:momentum?m!.reasons.filter(x=>!row.reasons.includes(x)):[])];
  return {...row,score:combineSignals(row.score,momentum,play,0,0),reasons:[...new Set(reasons)]};
 });
 return mergeAchievements(rows,players,now).map(r=>({game_id:r.game_id,matchup:r.matchup,score:r.score,period:r.period,clock:r.clock,home_score:r.home_score,away_score:r.away_score,reasons:r.reasons,critical:r.critical,player_coverage:playerCoverage(r,players,now)})).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
}
