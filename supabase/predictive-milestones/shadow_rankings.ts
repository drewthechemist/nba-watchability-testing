// Pure comparison only. No provider requests, network, persistence or public feed mutation.
import {combinedRankings} from "./combined_rankings.ts";
type Inputs=Parameters<typeof combinedRankings>;
type Ranking=ReturnType<typeof combinedRankings>[number];
export function comparePredictiveRankings(...args:[Inputs[0],Inputs[1],Inputs[2],Inputs[3],Inputs[4]]){
 const legacy=combinedRankings(...args,false);
 const challenger=combinedRankings(...args,true);
 const byId=new Map(challenger.map((r,i)=>[r.game_id,{row:r,rank:i+1}]));
 const changes=legacy.flatMap((r,i)=>{
  const c=byId.get(r.game_id);if(!c)throw new Error("Missing challenger game");
  const added=c.row.reasons.filter(x=>!r.reasons.includes(x));
  const removed=r.reasons.filter(x=>!c.row.reasons.includes(x));
  if(r.score===c.row.score&&i+1===c.rank&&!added.length&&!removed.length)return [];
  return [{game_id:r.game_id,period:r.period,clock:r.clock,home_score:r.home_score,away_score:r.away_score,legacy_score:r.score,challenger_score:c.row.score,legacy_rank:i+1,challenger_rank:c.rank,added_reasons:added,removed_reasons:removed}];
 });
 return {observed_at:args[4],game_count:legacy.length,changes};
}
// The caller must publish its existing legacy result independently of shadow execution.
