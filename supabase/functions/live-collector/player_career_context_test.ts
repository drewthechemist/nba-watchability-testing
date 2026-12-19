import {careerProfiles} from "./player_career_context.ts";
import {seasonProfiles,type Appearance} from "./player_season_context.ts";
const row=(game_id:number,season:number,pts:number):Appearance&{season:number}=>({player_id:1,game_id,season,date:season+"-11-01",minutes:30,pts,reb:3,ast:2,stl:1,blk:0});
Deno.test("career average is appearance weighted and partial history never qualifies",()=>{
 const rows=[row(1,2025,10),row(2,2025,20),row(3,2026,30)],s=seasonProfiles([rows[2]],"2026-12-19"),identity=[{player_id:1,debut_season:2025,verified:true}],coverage=[2025,2026].map(season=>({season,games:10,expected_games:10,complete:true}));
 const run=(c=coverage,i=identity,r=rows)=>careerProfiles(r,i,c,2026,"2026-12-19",s);
 if(run()[1]?.career.average.pts!==20||run()[1]?.career.high.pts!==30||run()[1]?.career.games!==3)throw Error("aggregation");
 if(run(coverage.slice(1))[1]||run(coverage,[{...identity[0],verified:false}])[1]||run(coverage,identity,rows.slice(0,2))[1])throw Error("unverified coverage admitted");
});
