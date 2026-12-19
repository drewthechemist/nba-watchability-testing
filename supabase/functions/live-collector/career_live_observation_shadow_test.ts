import {careerLiveObservationShadow} from "./career_live_observation_shadow.ts";
import type {CareerSnapshot} from "./career_descriptor_shadow.ts";
const slate="2026-12-19",now=1000;
const season={games:20,average:{pts:15,reb:4,ast:3,stl:1,blk:1},high:{pts:35,reb:10,ast:9,stl:4,blk:4}};
const snapshot={as_of:slate,through:"2026-12-18",players:{"1":season}};
const career:CareerSnapshot={as_of:slate,through:"2026-12-18",players:{"1":{career:{...season,games:200,high:{...season.high,pts:42}},career_complete:true,identity_verified:true,historical_reconciled:true,debut_verified:true,current_season_reconciled:true,usage_approved:true}}};
const game={game_id:10,period:4,clock:"Q4 08:00",home_score:100,away_score:98,paused:false,regular_season:true};
const current={game_id:10,period:4,home_score:100,away_score:98,observed_at:990,players:[{player_id:1,pts:41,reb:2,ast:2,stl:0,blk:0}]};
Deno.test("synchronized live career observation contract",()=>{
 const run=(g=game,c=current,s=career)=>careerLiveObservationShadow([g],{"10":{current:c}},snapshot,now,slate,s);
 const rows=run();if(rows.length!==1||rows[0].descriptors[0]!=="2 more points for a new regular-season career high")throw Error("live pursuit");
 if(run({...game,regular_season:false}).length||run({...game,paused:true}).length||run(game,{...current,observed_at:950}).length||run(game,{...current,home_score:99}).length||run(game,current,{...career,players:{}}).length)throw Error("unsafe observation");
});
