import {achievements} from "./achievements.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
export function mergeAchievements(rows:Row[],history:History,now:number){
 return rows.map(row=>{
  const pair=history?.[String(row.game_id)],c=pair?.current;
  // Match exact score and period; independent endpoint lag must not inflate rankings.
  if(!c||c.period!==row.period||c.home_score!==row.home_score||c.away_score!==row.away_score)return row;
  return achievements(row,c,pair.previous,now);
 }).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
}
