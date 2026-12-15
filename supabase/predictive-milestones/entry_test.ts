import {combinedRankings} from "./combined_rankings.ts";
import {mergeAchievements} from "./merge_achievements.ts";
import {rate,snapshot} from "./live_entry.ts";
import {worker} from "./player_entry.ts";
import type {Row} from "./momentum.ts";
const row:Row={game_id:1,matchup:"A @ B",score:54,period:3,clock:"11:59",home_score:65,away_score:62,reasons:["One-possession game"],critical:false};
const p={player_id:1,name:"Test Player",pts:34,reb:0,ast:0,stl:0,blk:0,fg3m:0};
const current={game_id:1,period:3,home_score:65,away_score:62,observed_at:100,players:[p]};
const previous={...current,observed_at:90,players:[{...p,pts:32}]};
const history={"1":{current,previous}};
function check(x:boolean,message:string){if(!x)throw Error(message)}
Deno.test("combined entry path defaults to legacy",()=>{const a=combinedRankings([row],[],history,{},100);const b=mergeAchievements([row],history,100,false);check(a[0].score===b[0].score&&JSON.stringify(a[0].reasons)===JSON.stringify(b[0].reasons),"default")});
Deno.test("combined entry path enables pursuit only explicitly",()=>{const a=combinedRankings([row],[],history,{},100,true);check(a[0].score===84&&a[0].reasons.some(r=>r.includes("high-confidence pursuit")),"predictive");check(!("achievement_floor" in a[0]),"public contract")});
Deno.test("critical close finish remains above pursuit",()=>{const r={...row,score:95,critical:true};const a=combinedRankings([r],[],history,{},100,true);check(a[0].score===95&&a[0].critical,"critical")});
Deno.test("momentum and play bonuses do not stack",()=>{const r={...row,score:80};const m={...r,momentum_bonus:12};const play={"1":{observed_at:100,period:3,home_score:65,away_score:62,bonus:8,reasons:["Run"]}};check(combinedRankings([r],[m],history,play,100,true)[0].score===92,"max not sum")});
Deno.test("stale optional statistics preserve base ranking",()=>check(combinedRankings([row],[],history,{},131,true)[0].score===54,"freshness"));
Deno.test("live entry rejects completed games",()=>{const game={id:1,status:"Final",period:4,time:"00:00",home_team_score:100,visitor_team_score:99,home_team:{abbreviation:"B"},visitor_team:{abbreviation:"A"}};check(rate(game)===null&&snapshot([game],new Date()).payload.rankings.length===0,"final")});
Deno.test("player entry rejects non-POST without external calls",async()=>check((await worker(new Request("https://example.invalid",{method:"GET"}))).status===405,"method"));
