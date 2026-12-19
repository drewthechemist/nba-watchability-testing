import {benchmarkDescriptor as d} from "./player_benchmark_descriptors.ts";
const p={pts:30,reb:4,ast:2,stl:0,blk:0},b={games:25,mean:24,sd:8,minutes:30};
Deno.test("factual descriptor requires achieved production and strict uplift",()=>{
 if(d(p,b,24,4)!=="Already 50% above usual full-game production")throw Error("missing achieved descriptor");
 for(const v of [d(p,b,10,4),d(p,b,24,0),d(p,{...b,games:10},24,4),d(p,undefined,24,4),d({...p,pts:5},b,24,4)])if(v!==null)throw Error("false descriptor");
});
