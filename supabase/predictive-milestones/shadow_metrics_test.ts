import {summarizeShadowMetrics} from "./shadow_metrics.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
const o:Observation={game_id:1,player_id:1,observed_at:20,elapsed:24,points:34,tier:"high-confidence pursuit"};
const f:FinalGame={game_id:1,observed_at:60,completed:true,coverage:"complete",players:[{player_id:1,points:52},{player_id:2,points:40},{player_id:3,points:51},{player_id:4,points:50}]};
function check(v:boolean){if(!v)throw Error("assertion failed");}
Deno.test("distinguish observed misses and unobserved events",()=>{
 const r=summarizeShadowMetrics({observations:[o,{...o,observed_at:40,elapsed:32,points:50,tier:null},{...o,player_id:2},{...o,player_id:3,tier:null}],finals:[f]},60);
 check(r.hits===1&&r.falseAlarms===1&&r.misses===1&&r.unobserved===1);
 check(r.precision===.5&&r.observedRecall===.5&&r.conservativeRecall===1/3);
 check(r.sampledLeadCount===1&&r.meanSampledLeadUpperBound===8);
 check(r.byFirstAlertTier[1].precision===.5);
});
Deno.test("empty and unresolved data never produce artificial accuracy",()=>{
 const r=summarizeShadowMetrics({observations:[o],finals:[]},60);
 check(r.precision===null&&r.observedRecall===null&&r.unresolvedGames===1);
 check(summarizeShadowMetrics({observations:[o],finals:[f]},120,30).games===0);
});
