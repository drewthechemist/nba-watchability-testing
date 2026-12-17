import {parseMinutes,normalizeBoxes} from "./box_scores.ts";
import {tripleDoublePursuit} from "./triple_double_pursuit.ts";
const eq=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}))};
Deno.test("minutes normalization preserves missing values and rejects malformed values",()=>{
 eq(parseMinutes("24:30",36),24.5);eq(parseMinutes("24",36),24);eq(parseMinutes(24.5,36),24.5);eq(parseMinutes(null,36),undefined);eq(parseMinutes("",36),undefined);eq(parseMinutes("24:60",36),undefined);eq(parseMinutes(37,36),undefined);eq(parseMinutes("0:00",36),0);
});
Deno.test("existing box identity and totals validation remain intact with optional minutes",()=>{
 const g={id:1,date:"2026-12-17",home_team:{id:2},visitor_team:{id:3},period:3,home_team_score:20,visitor_team_score:10};
 const player=(id:number,pts:number,min:unknown)=>({player:{id,first_name:"A",last_name:"B"},pts,reb:0,ast:0,stl:0,blk:0,fg3m:0,min});
 const b={...g,status_state:"in_progress",home_team:{id:2,players:[player(1,20,"24:30")]},visitor_team:{id:3,players:[player(2,10,null)]}};
 const out=normalizeBoxes({data:[b]},[g]);eq(out.games.length,1);eq(out.games[0].players[0].minutes_played,24.5);eq(out.games[0].players[0].team_id,2);eq(out.games[0].players[1].minutes_played,undefined);
 eq(normalizeBoxes({data:[{...b,home_team_score:21}]},[g]).games.length,0);
});
Deno.test("triple-double pursuit reflects remaining opportunity rather than game clock alone",()=>{
 const p={pts:18,reb:8,ast:7,minutes_played:24};
 const close=tripleDoublePursuit(p,30,18,4)!;const blowout=tripleDoublePursuit(p,30,18,28)!;eq(close.tier,"strong");if(!(blowout.expectedMinutes<close.expectedMinutes&&blowout.feasibility<close.feasibility))throw Error("garbage time penalty missing");
 eq(tripleDoublePursuit(p,45,3,28)?.tier,"none");
 eq(tripleDoublePursuit({...p,minutes_played:undefined},30,18,4),null);
 eq(tripleDoublePursuit({...p,minutes_played:31},30,18,4),null);
 eq(tripleDoublePursuit({...p,reb:10,ast:10},30,18,4),null);
 eq(tripleDoublePursuit(p,48,0,4),null);
});
