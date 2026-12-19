import {viewingDecision,type LiveViewingGame} from "./excitement_decision.ts";
import {rankWatches} from "./excitement_unified.ts";
const now=175;
const watches=rankWatches([ [60,67,74].map((rating,i)=>({game_id:1,at:100+i*35,elapsed:2420+i*35,rating,home:100+i*2,away:90+i*4,period:4,paused:false})) ],now);
const games:LiveViewingGame[]=[{game_id:1,rating:74,observed_at:170,critical:false,paused:false},{game_id:2,rating:65,observed_at:170,critical:false,paused:false}];
Deno.test("recommend developing game only with a clear advantage",()=>{if(viewingDecision(games,watches,2,now)?.action!=="consider_switch"||viewingDecision(games,watches,null,now)?.action!=="watch_next")throw Error("missing recommendation");});
Deno.test("protect critical game and avoid inferior switch",()=>{for(const patch of [{critical:true},{rating:80},{rating:95}])if(viewingDecision([games[0],{...games[1],...patch}],watches,2,now)?.action!=="stay")throw Error("unsafe switch");});
Deno.test("reject stale, mismatched and duplicate recommendations",()=>{for(const w of [[],[...watches,...watches],watches.map(x=>({...x,observed_at:100})),watches.map(x=>({...x,current_rating:60}))])if(viewingDecision(games,w,2,now)?.action!=="stay")throw Error("bad watch");});
Deno.test("stability window suppresses changing suggestions",()=>{if(viewingDecision(games,watches,2,now,{game_id:3,at:150})!==null)throw Error("unstable");});
