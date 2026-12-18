import {achievements,PERSISTENT} from "./achievements.ts";
import {achievements as legacyAchievements} from "./legacy_achievements.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
export function mergeAchievements(rows:Row[],history:History,now:number,predictiveEnabled=false){
 return rows.map(row=>{
  const pair=history?.[String(row.game_id)],c=pair?.current;
  // Match exact score and period; independent endpoint lag must not inflate rankings.
  if(!c||c.period!==row.period||c.home_score!==row.home_score||c.away_score!==row.away_score)return row;
  const legacy=legacyAchievements(row,c,pair.previous,now);
  if(!predictiveEnabled)return legacy;
  const challenger=achievements(row,c,pair.previous,now,PERSISTENT,Array.isArray((pair as typeof pair & {recent?:typeof c[]}).recent)?(pair as typeof pair & {recent:typeof c[]}).recent:[]);
  // Launch only the uncalibrated 50-point watch descriptor, not speculative rating floors.
  const watches=challenger.achievement_reasons.flatMap(reason=>{
   const split=reason.indexOf(": ");
   if(split<0)return [];
   const labels=reason.slice(split+2).split(" · ");
   return labels.some(label=>/^50-point game (?:watch|imminent|high-confidence pursuit)$/.test(label))?[reason.slice(0,split)+": 50-point game watch"]:[];
  });
  return {...legacy,reasons:[...new Set([...legacy.reasons,...watches])]};
 }).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
}
