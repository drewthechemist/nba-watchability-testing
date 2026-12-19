import {seasonProfiles,contextualDescriptors,type Appearance,type Profile} from "./player_season_context.ts";
const row=(i:number,pts=10):Appearance=>({player_id:1,game_id:i,date:"2026-11-"+String(i).padStart(2,"0"),minutes:28,pts,reb:4,ast:3,stl:1,blk:0});
Deno.test("full season profile includes more than 30 appearances and excludes same-day and DNP",()=>{
 const a=Array.from({length:30},(_,i)=>row(i+1));
 a.push({...row(31,40),date:"2026-12-01"},{...row(32,100),date:"2026-12-02"},{...row(33,100),date:"2026-12-01",minutes:0});
 const p=seasonProfiles(a,"2026-12-02")[1];if(p.games!==31||p.high.pts!==40||Math.abs(p.average.pts-340/31)>1e-8)throw Error(JSON.stringify(p));
});
Deno.test("season record, tie, pursuit and verified career context are distinct",()=>{
 const season:Profile={games:20,average:{pts:15,reb:4,ast:3,stl:1,blk:0},high:{pts:35,reb:10,ast:9,stl:4,blk:2}};
 const career:Profile={...season,games:200,high:{...season.high,pts:42}};
 const p={pts:36,reb:2,ast:2,stl:0,blk:0};
 if(contextualDescriptors(p,{season,career},36,12)[0]!=="36 points — new season high")throw Error("unverified career");
 if(contextualDescriptors({...p,pts:40},{season,career,career_complete:true},36,12)[0]!=="3 more points for a new regular-season career high")throw Error("career pursuit");
 if(contextualDescriptors({...p,pts:43},{season,career,career_complete:true},36,12)[0]!=="43 points — new regular-season career high")throw Error("career record");
 if(contextualDescriptors({...p,pts:35},{season},36,12)[0]!=="35 points — ties season high")throw Error("tie");
 if(contextualDescriptors({...p,pts:23},{season},20,28)[0]!=="23 points — above his season average (15.0) before halftime")throw Error("average");
 if(contextualDescriptors(p,{season:{...season,games:3}},36,12).length)throw Error("small sample");
});
