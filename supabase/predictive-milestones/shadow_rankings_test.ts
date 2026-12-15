import {comparePredictiveRankings} from "./shadow_rankings.ts";
import {combinedRankings} from "./combined_rankings.ts";
import {collectPlayerStats,type History} from "./player_collection.ts";
import type {Row} from "./momentum.ts";
const row:Row={game_id:1,matchup:"A @ B",score:54,period:3,clock:"11:59",home_score:65,away_score:62,reasons:[],critical:false};
const rival:Row={...row,game_id:2,score:75};
const identity={id:1,date:"2026-12-15",home_team:{id:2},visitor_team:{id:3},period:3,home_team_score:65,visitor_team_score:62};
function player(id:number,pts:number){return {player:{id,first_name:"Player",last_name:String(id)},pts,reb:0,ast:0,stl:0,blk:0,fg3m:0}}
async function history(){let h:History={};for(const [t,p] of [[10,30],[20,34]]){const r=await collectPlayerStats([identity],h,{admit:async()=>true,fetchBoxes:async()=>({data:[{...identity,status_state:"in_progress",home_team:{id:2,players:[player(1,p),player(2,65-p)]},visitor_team:{id:3,players:[player(3,30),player(4,32)]}}]}),now:()=>t});if(r.status!=="ok")throw Error("fixture");h=r.history}return h}
function check(v:boolean,label:string){if(!v)throw Error(label)}
Deno.test("shadow isolates changed scores and rank movement without mutating inputs",async()=>{
 const h=await history(),base=[row,rival],before=JSON.stringify({base,h});
 const legacy=combinedRankings(base,[],h,{},20,false);
 const result=comparePredictiveRankings(base,[],h,{},20);
 const game=result.changes.find(x=>x.game_id===1);
 check(!!game&&game.challenger_score===84&&game.legacy_rank===2&&game.challenger_rank===1,"expected predictive uplift");
 check(result.changes.some(x=>x.game_id===2&&x.legacy_rank===1&&x.challenger_rank===2),"rank displacement");
 check(before===JSON.stringify({base,h}),"input mutation");
 check(JSON.stringify(legacy)===JSON.stringify(combinedRankings(base,[],h,{},20,false)),"legacy changed");
});
Deno.test("empty or unmatched or stale data does not produce speculative uplift",async()=>{
 const h=await history();
 check(comparePredictiveRankings([row],[],{}, {},20).changes.length===0,"empty");
 check(comparePredictiveRankings([{...row,home_score:66}],[],h,{},20).changes.length===0,"mismatch");
 check(comparePredictiveRankings([row],[],h,{},51).changes.length===0,"stale");
});
