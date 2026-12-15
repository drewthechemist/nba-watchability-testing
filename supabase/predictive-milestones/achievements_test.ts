import {achievements} from "./achievements.ts";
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
