import {playerLeaderboard,milestonePursuits} from "./player_leaderboard.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
const row=(id:number,period:number,clock:string):Row=>({game_id:id,matchup:"BOS @ NYK",period,clock,score:70,home_score:period===1?30:110,away_score:period===1?28:108,paused:false,critical:false,reasons:[]});
const sample=(r:Row,pts:number,observed_at=100)=>({current:{game_id:r.game_id,period:r.period,home_score:r.home_score,away_score:r.away_score,observed_at,players:[{player_id:r.game_id,name:"Test "+r.game_id,pts,reb:2,ast:2,stl:0,blk:0,fg3m:0}]}});
Deno.test("early scoring can outrank late scoring, and stale or malformed rows fail closed",()=>{
 const a=row(1,1,"Q1 0:42"),b=row(2,4,"Q4 1:32");
 const h:History={"1":sample(a,20),"2":sample(b,40)};
 const out=playerLeaderboard([a,b],h,110);
 if(out.length!==2||out[0].player_id!==1||out[0].score<=out[1].score)throw Error(JSON.stringify(out));
 if(playerLeaderboard([a,b],h,131).length)throw Error("stale");
 if(playerLeaderboard([{...a,paused:true}],h,110).length)throw Error("paused");
 if(playerLeaderboard([{...a,home_score:31}],h,110).length)throw Error("mismatch");
 if(playerLeaderboard([{...a,clock:"Q1 11:00"}],h,110).length)throw Error("small sample");
});

Deno.test("milestone pursuit reports observed gaps, never probability or rating uplift",()=>{
 const p={pts:46,reb:10,ast:9,stl:0,blk:0,fg3m:6};
 const out=milestonePursuits(p,39,9,4);
 if(!out.some(x=>x.label==="50 points"&&x.needed===4)||!out.some(x=>x.label==="Triple-double"&&x.needed===1&&x.unit==="assists"))throw Error(JSON.stringify(out));
 for(const args of [[39,9,20],[39,.5,4],[12,36,4]])if(milestonePursuits(p,args[0],args[1],args[2]).length)throw Error("ineligible pursuit");
 const r=row(1,4,"Q4 9:00"),h:History={"1":sample(r,46)};
 const a=playerLeaderboard([r],h,110)[0];if(!a.pursuits.some(x=>x.target===50))throw Error("missing player pursuit");
 if(playerLeaderboard([r],h,131).length)throw Error("stale pursuit");
});
