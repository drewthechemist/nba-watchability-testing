// Aggregate only fully enumerated verified regular-season player appearances.
import {categories,seasonProfiles,type Appearance,type Profile} from "./player_season_context.ts";
export type SeasonCoverage={season:number;games:number;expected_games:number;complete:boolean};
export type PlayerIdentity={player_id:number;debut_season:number;verified:boolean};
export function careerProfiles(rows:(Appearance&{season:number})[],identity:PlayerIdentity[],coverage:SeasonCoverage[],currentSeason:number,asOf:string,season:Record<string,Profile>){
 const years=new Map(coverage.map(c=>[c.season,c]));
 if(years.size!==coverage.length)throw Error("duplicate season manifest");
 const result:Record<string,{career:Profile;career_complete:true;debut_season:number}>={};
 const ids=new Set<number>();
 for(const i of identity){
 if(ids.has(i.player_id))throw Error("duplicate identity");ids.add(i.player_id);
 if(!i.verified||!Number.isSafeInteger(i.debut_season)||i.debut_season<1946||i.debut_season>currentSeason||!season[i.player_id])continue;
 let complete=true;
 for(let y=i.debut_season;y<=currentSeason;y++){const c=years.get(y);if(!c||!c.complete||!Number.isSafeInteger(c.games)||c.games<=0||c.games!==c.expected_games){complete=false;break;}}
 if(!complete)continue;
 const playerRows=rows.filter(r=>r.player_id===i.player_id&&r.season>=i.debut_season&&r.season<=currentSeason);
 const current=seasonProfiles(playerRows.filter(r=>r.season===currentSeason),asOf)[i.player_id],s=season[i.player_id];
 if(!current||current.games!==s.games||categories.some(k=>current.high[k]!==s.high[k]||Math.abs(current.average[k]-s.average[k])>1e-8))continue;
 const c=seasonProfiles(playerRows,asOf)[i.player_id];
 if(c&&c.games>=s.games)result[i.player_id]={career:c,career_complete:true,debut_season:i.debut_season};
 }
 return result;
}
