import {adaptPlayerBox,priorBenchmark,type BenchmarkSnapshot} from "./player_forecast_adapter.ts";
const player={player_id:3,team_id:8,pts:12,ast:2,reb:4,minutes_played:15};
const box={game_id:1,observed_at:100,period:2,players:[player]};
const snapshot:BenchmarkSnapshot={as_of:"2026-12-19",through:"2026-12-18",players:{"3":{mean:20,sd:5,games:20,minutes:30}}};
Deno.test("valid archived player input",()=>{const r=adaptPlayerBox(box,1,100);if(r.length!==1||r[0].points!==12||r[0].minutes!==15)throw Error("adapter");});
Deno.test("duplicates and mismatched observations rejected",()=>{if(adaptPlayerBox({...box,players:[player,player]},1,100).length||adaptPlayerBox(box,2,100).length||adaptPlayerBox(box,1,105).length)throw Error("identity");});
Deno.test("impossible minutes and invalid points rejected",()=>{for(const p of [{...player,minutes_played:25},{...player,pts:-1},{...player,pts:NaN}])if(adaptPlayerBox({...box,players:[p]},1,100).length)throw Error("invalid");});
Deno.test("historical benchmark only",()=>{if(priorBenchmark([snapshot],3,"2026-12-19")?.mean!==20||priorBenchmark([snapshot],3,"2026-12-18")!==null||priorBenchmark([snapshot],3,"2026-02-30")!==null)throw Error("leakage");});
Deno.test("duplicate snapshots and thin benchmarks rejected",()=>{if(priorBenchmark([snapshot,snapshot],3,"2026-12-19")||priorBenchmark([{...snapshot,players:{"3":{mean:20,sd:5,games:9,minutes:30}}}],3,"2026-12-19"))throw Error("coverage");});
