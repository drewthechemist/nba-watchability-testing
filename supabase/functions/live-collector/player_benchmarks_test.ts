import {benchmarks,individualized,calibratedIndividualized} from "./player_benchmarks.ts";
const p={pts:25,reb:4,ast:3,stl:1,blk:0};
Deno.test("cutoff, duplicate and minimum sample guards",()=>{const rows=Array.from({length:12},(_,i)=>({...p,player_id:1,game_id:i+1,date:"2026-12-"+String(i+1).padStart(2,"0"),minutes:28}));const b=benchmarks(rows,"2026-12-11");if(b[1]?.games!==10)throw Error("cutoff");if(benchmarks([...rows,rows[0]],"2026-12-11")[1])throw Error("duplicate");});
Deno.test("relative performance rewards role player, preserves absolute anchor",()=>{const role=individualized(p,30,18,4,{games:30,mean:12,sd:6,minutes:20})!,star=individualized(p,30,18,4,{games:30,mean:45,sd:10,minutes:36})!;if(role.score<=star.score||role.score-role.baseline>12||star.baseline-star.score>8)throw Error(JSON.stringify({role,star}));const no=individualized(p,30,18,4)!;if(no.score!==no.baseline||no.deviation!==null)throw Error("fallback");const early=individualized(p,6,42,4,{games:30,mean:12,sd:6,minutes:20})!;if(early.score!==early.baseline)throw Error("early");});

Deno.test("strict policy preserves ordinary performance and caps exceptional uplift",()=>{
 const ordinary={pts:20,reb:4,ast:2,stl:0,blk:0};
 const b={games:30,mean:28,sd:8,minutes:32};
 const a=calibratedIndividualized(ordinary,48,0,4,b,6,1.5)!;
 if(a.score!==a.baseline)throw Error("ordinary rating moved");
 const exceptional={pts:50,reb:10,ast:8,stl:1,blk:1};
 const e=calibratedIndividualized(exceptional,48,0,4,b,6,1.5)!;
 if(e.score<=e.baseline||e.score-e.baseline>6.00001)throw Error("strict cap");
 const early=calibratedIndividualized(exceptional,6,42,4,b,6,1.5)!;
 if(early.score!==early.baseline)throw Error("early boost");
 const missing=calibratedIndividualized(exceptional,48,0,4,undefined,6,1.5)!;
 if(missing.score!==missing.baseline)throw Error("missing benchmark");
});
