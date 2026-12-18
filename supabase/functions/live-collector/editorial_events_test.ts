import {editorialEvents} from "./editorial_events.ts";
Deno.test("editorial event identity, pursuit transition and freshness",()=>{
 const now=1000;
 const row={game_id:1,matchup:"DAL @ PHI",score:80,period:4,clock:"Q4 8:00",home_score:100,away_score:98,reasons:["Example Player: 50-point game watch (42 points)"]};
 const p={player_id:7,name:"Example Player",pts:42,reb:4,ast:5,stl:0,blk:0,fg3m:4};
 const history=(pts:number,observed_at=now)=>({"1":{current:{game_id:1,period:4,home_score:100,away_score:98,observed_at,players:[{...p,pts}]}}});
 const events=editorialEvents([row],history(42),now);
 if(events.length!==1||events[0].stage!=="watch"||events[0].milestone!=="points-50"||events[0].player_id!==7)throw Error("watch identity");
 const achieved=editorialEvents([row],history(50),now);
 if(achieved.length!==1||achieved[0].stage!=="achieved")throw Error("achievement transition");
 if(editorialEvents([row],history(42,now-31),now).length)throw Error("stale");
 if(editorialEvents([{...row,paused:true}],history(42),now).length)throw Error("paused");
 if(editorialEvents([{...row,home_score:101}],history(42),now).length)throw Error("score mismatch");
});
