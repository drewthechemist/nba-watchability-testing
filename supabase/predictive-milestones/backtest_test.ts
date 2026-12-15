import {backtest,type Game} from "./backtest.ts";
const p=(pts:number)=>({player_id:1,name:"Test Player",pts,reb:3,ast:2,stl:0,blk:0,fg3m:4});
function game(id:number,final:number):Game{
 const samples=[{period:2,clock:"00:10",pts:30},{period:3,clock:"11:59",pts:32},{period:4,clock:"07:30",pts:44},{period:4,clock:"02:00",pts:final}];
 return {game_id:id,observations:samples.map((x,i)=>({now:100+i*10,row:{game_id:id,matchup:"A @ B",score:54,period:x.period,clock:x.clock,home_score:65+i*20,away_score:62+i*20,reasons:[],critical:false},box:{game_id:id,observed_at:99+i*10,players:[p(x.pts)]}})),final:{game_id:id,observed_at:150,players:[p(final)]}};
}
function check(v:boolean){if(!v)throw Error("assertion failed")}
Deno.test("deduplicated true and false alerts and lead",()=>{const r=backtest([game(1,52),game(2,47)])[0];check(r.alerts===2&&r.trueAlerts===1&&r.falseAlerts===1&&r.precision===.5&&r.recall===1&&r.leadSamples===1&&r.meanLeadMinutes!>0)});
Deno.test("reject duplicate game",()=>{let caught=false;try{backtest([game(1,52),game(1,52)])}catch{caught=true}check(caught)});
Deno.test("reject reversed chronology",()=>{const g=game(1,52);g.observations.reverse();let caught=false;try{backtest([g])}catch{caught=true}check(caught)});
Deno.test("reject ambiguous identity",()=>{const g=game(1,52);g.final.players.push({...g.final.players[0],player_id:2});let caught=false;try{backtest([g])}catch{caught=true}check(caught)});
