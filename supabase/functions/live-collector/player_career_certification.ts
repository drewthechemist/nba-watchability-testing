// Offline, fail-closed regular-season career coverage reconciliation.
// The expected appearance ledger must come from an independent verified source.
import {categories,seasonProfiles,type Appearance,type Profile} from "./player_season_context.ts";
export type CareerEvidence={player_id:number;as_of:string;source:string;game_ids:number[];complete_regular_season_history:true};
export function certifyCareer(rows:Appearance[],e:CareerEvidence,asOf:string,season:Profile):{career:Profile;career_complete:true}|null{
 if(!e||e.complete_regular_season_history!==true||e.as_of!==asOf||typeof e.source!=="string"||!e.source.trim()||!Number.isSafeInteger(e.player_id)||e.player_id<=0||!Array.isArray(e.game_ids)||e.game_ids.length<20||!e.game_ids.every(x=>Number.isSafeInteger(x)&&x>0)||new Set(e.game_ids).size!==e.game_ids.length)return null;
 const expected=new Set(e.game_ids),seen=new Set<number>();
 if(!Array.isArray(rows)||rows.length!==expected.size)return null;
 for(const p of rows){
 if(p.player_id!==e.player_id||!expected.has(p.game_id)||seen.has(p.game_id)||typeof p.date!=="string"||p.date>=asOf||!Number.isFinite(p.minutes)||p.minutes<=0||p.minutes>70||!categories.every(k=>Number.isSafeInteger(p[k])&&p[k]>=0))return null;
 seen.add(p.game_id);
 }
 try{
 const career=seasonProfiles(rows,asOf)[e.player_id];
 if(!career||career.games!==expected.size||!season||!Number.isSafeInteger(season.games)||season.games<1||career.games<season.games||!categories.every(k=>Number.isSafeInteger(season.high[k])&&season.high[k]>=0&&career.high[k]>=season.high[k]))return null;
 return {career,career_complete:true};
 }catch{return null;}
}
