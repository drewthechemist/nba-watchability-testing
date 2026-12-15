import {achievements,TIERED,PERSISTENT} from "./achievements.ts";
import type {Row} from "./momentum.ts";
const row:Row={game_id:1,matchup:"A @ B",score:54,period:3,clock:"11:59",home_score:65,away_score:62,reasons:["Game in progress"],critical:false};
const player={player_id:1,name:"Test Player",pts:32,reb:3,ast:2,stl:0,blk:0,fg3m:4};
function evaluate(p=player,r=row,prev={...p,pts:p.pts-2},age=1){return achievements(r,{game_id:1,players:[p],observed_at:100-age},{game_id:1,players:[prev],observed_at:90},100)}
function check(ok:boolean,label:string){if(!ok)throw Error(label)}
Deno.test("early 50 watch",()=>{const x=evaluate();check(x.achievement_reasons.some(r=>r.includes("50-point game watch")),"early watch");check(x.score===82,"floor")});
Deno.test("ordinary scoring not alerted",()=>check(!evaluate({...player,pts:20}).achievement_reasons.some(r=>r.includes("watch")),"false alert"));
Deno.test("blowout suppresses forecast",()=>check(!evaluate(player,{...row,home_score:85}).achievement_reasons.some(r=>r.includes("watch")),"blowout"));
Deno.test("stale box suppressed",()=>check(evaluate(player,row,{...player,pts:30},31).achievement_reasons.length===0,"stale"));
Deno.test("unchanged stats suppress forecast",()=>check(evaluate(player,row,player).achievement_reasons.length===0,"inactive"));
Deno.test("late impossible gap suppressed",()=>check(!evaluate({...player,pts:38},{...row,period:4,clock:"01:10"}).achievement_reasons.some(r=>r.includes("50-point game")),"late"));
Deno.test("imminent 50",()=>check(evaluate({...player,pts:44},{...row,period:4,clock:"07:30"}).achievement_reasons.some(r=>r.includes("50-point game imminent")),"imminent"));
Deno.test("achieved 50 preserved",()=>check(evaluate({...player,pts:50}).achievement_reasons.some(r=>r.includes("50 points")),"achieved"));
Deno.test("triple watch",()=>check(evaluate({...player,pts:18,reb:10,ast:8}).achievement_reasons.some(r=>r.includes("triple-double watch")),"triple"));
Deno.test("quadruple watch",()=>check(evaluate({...player,pts:18,reb:10,ast:10,blk:8}).achievement_reasons.some(r=>r.includes("quadruple-double watch")),"quadruple"));
Deno.test("three watch",()=>check(evaluate({...player,fg3m:7},row,{...player,pts:30,fg3m:6}).achievement_reasons.some(r=>r.includes("10-three game watch")),"threes"));
Deno.test("malformed clock no forecast",()=>check(!evaluate(player,{...row,clock:"invalid"}).achievement_reasons.some(r=>r.includes("watch")),"clock"));

function tier(p=player,r=row,prev={...p,pts:p.pts-2},age=1){return achievements(r,{game_id:1,players:[p],observed_at:100-age},{game_id:1,players:[prev],observed_at:90},100,TIERED)}
Deno.test("tiered watch in moderate margin",()=>{const x=tier({...player,pts:34},{...row,home_score:82});check(x.score===76&&x.achievement_reasons.some(r=>r.includes("50-point game watch")),"watch")});
Deno.test("tiered pursuit in competitive game",()=>{const x=tier({...player,pts:34});check(x.score===84&&x.achievement_reasons.some(r=>r.includes("high-confidence pursuit")),"pursuit")});
Deno.test("tiered imminent 50",()=>{const x=tier({...player,pts:46},{...row,period:4,clock:"05:00"});check(x.score===90&&x.achievement_reasons.some(r=>r.includes("50-point game imminent")),"imminent")});
Deno.test("tiered achieved 50",()=>check(tier({...player,pts:50}).score===92,"achieved"));
Deno.test("tiered rejects stale and inactive",()=>{check(tier(player,row,player).score===54,"inactive");check(tier(player,row,{...player,pts:30},31).score===54,"stale")});
Deno.test("tiered rejects large margin",()=>check(tier({...player,pts:34},{...row,home_score:90}).score===54,"margin"));

function persist(age=60,r=row,p={...player,pts:34},prior=p,historyPlayer={...p,pts:30},historyGame=1){
 return achievements(r,{game_id:1,players:[p],observed_at:100},{game_id:1,players:[prior],observed_at:90},100,PERSISTENT,[{game_id:historyGame,players:[historyPlayer],observed_at:100-age}]);
}
Deno.test("persist qualifying watch through scoring drought",()=>{const x=persist();check(x.score===76&&x.achievement_reasons.some(r=>r.includes("50-point game watch")),"persist")});
Deno.test("persistent watch expires",()=>check(persist(91).score===54,"expiry"));
Deno.test("persistent watch rejects blowout",()=>check(persist(60,{...row,home_score:82}).score===54,"margin"));
Deno.test("persistent watch rejects impossible pursuit",()=>check(persist(60,{...row,period:4,clock:"01:10"}).score===54,"clock"));
Deno.test("persistent watch rejects score correction",()=>check(persist(60,row,{...player,pts:34},{...player,pts:36}).score===54,"correction"));
Deno.test("persistent watch rejects foreign history",()=>check(persist(60,row,undefined,undefined,undefined,2).score===54,"identity"));
Deno.test("persistent watch rejects unchanged historical stats",()=>check(persist(60,row,undefined,undefined,{...player,pts:34}).score===54,"no progress"));
