import {careerDescriptorShadow,type CareerEvidence,type CareerSnapshot} from "./career_descriptor_shadow.ts";
import type {Profile} from "./player_season_context.ts";
const season:Profile={games:20,average:{pts:25,reb:5,ast:5,stl:1,blk:1},high:{pts:35,reb:10,ast:9,stl:4,blk:4}};
const evidence:CareerEvidence={career:{games:200,average:{pts:12,reb:4,ast:3,stl:1,blk:1},high:{pts:42,reb:15,ast:12,stl:5,blk:5}},career_complete:true,identity_verified:true,historical_reconciled:true,debut_verified:true,current_season_reconciled:true,usage_approved:true};
const snapshot:CareerSnapshot={as_of:"2026-12-19",through:"2026-12-18",players:{"1":evidence}};
const run=(pts:number,elapsed=36,s=snapshot,regular=true)=>careerDescriptorShadow(1,{pts,reb:2,ast:2,stl:0,blk:0},season,s,"2026-12-19",elapsed,48-elapsed,regular);
Deno.test("verified career records and average descriptions",()=>{
 if(run(41)[0]!=="2 more points for a new regular-season career high")throw Error("pursuit");
 if(run(42)[0]!=="42 points — ties regular-season career high")throw Error("tie");
 if(run(43)[0]!=="43 points — new regular-season career high")throw Error("record");
 if(!run(24)[0]?.includes("at least twice"))throw Error("double average");
 if(!run(20,18)[0]?.includes("before halftime"))throw Error("early average");
});
Deno.test("every evidence gate rejects provisional claims",()=>{
 for(const key of ["career_complete","identity_verified","historical_reconciled","debut_verified","current_season_reconciled","usage_approved"] as const){
 if(run(43,36,{...snapshot,players:{"1":{...evidence,[key]:false}}}).length)throw Error(key);
 }
 if(run(43,36,{...snapshot,through:"2026-12-17"}).length||run(43,36,snapshot,false).length)throw Error("stale or postseason");
});
