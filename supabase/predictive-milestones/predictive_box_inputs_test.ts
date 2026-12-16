import {normalizeBoxes,predictiveBoxInputs} from "./box_scores.ts";
function eq(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}));}
Deno.test("precise and rounded minutes remain distinct",()=>{
 eq(predictiveBoxInputs({min:"21:35",fga:9,fta:3,pf:2}),{minutes_seconds:1295,minutes_precision:"seconds",fga:9,fta:3,pf:2});
 eq(predictiveBoxInputs({min:"21"}),{minutes_seconds:1260,minutes_precision:"whole_minutes"});
});
Deno.test("invalid optional fields remain missing",()=>{
 eq(predictiveBoxInputs({min:"21:99",fga:-1,fta:null,pf:"2"}),undefined);
 eq(predictiveBoxInputs({min:"0:00",fga:0,fta:0,pf:0}),{minutes_seconds:0,minutes_precision:"seconds",fga:0,fta:0,pf:0});
});
Deno.test("legacy normalization survives absent and malformed extras",()=>{
 const g={id:1,date:"2026-12-16",home_team:{id:2},visitor_team:{id:3},period:4,home_team_score:2,visitor_team_score:0};
 const player={player:{id:10,first_name:"A",last_name:"B"},pts:2,reb:0,ast:0,stl:0,blk:0,fg3m:0};
 const raw={data:[{...g,status_state:"in_progress",home_team:{id:2,players:[{...player,min:"bad",fga:-1}]},visitor_team:{id:3,players:[{...player,player:{...player.player,id:11},pts:0,min:"12:05",fga:0,fta:0,pf:0}]}}]};
 const r=normalizeBoxes(raw,[g]);eq(r.status,"ok");eq(r.games.length,1);eq(r.games[0].players[0].predictive_inputs,undefined);eq(r.games[0].players[1].predictive_inputs,{minutes_seconds:725,minutes_precision:"seconds",fga:0,fta:0,pf:0});
});
