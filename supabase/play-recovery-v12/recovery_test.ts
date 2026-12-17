import {analyzeHostedPlays} from "./play_hosted_baseline.ts";
import {selectPlays} from "./play_selection.ts";
import type {Row} from "./momentum.ts";
const eq=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}))};
const row:Row={game_id:1,matchup:"AWY @ HME",period:3,clock:"Q3 6:00",home_score:68,away_score:60,score:62,critical:false,reasons:[]};
const event=(order:number,clock:string,home_score:number,away_score:number,period=3)=>({game_id:1,order,clock,home_score,away_score,period});
const clean=[event(1,"8:00",60,60),event(2,"7:45",62,60),event(3,"7:20",65,60),event(4,"6:20",68,60),event(5,"6:00",68,60)];
Deno.test("verified recent scoring run survives an earlier clock reversal",()=>{
 const data=[event(1,"10:00",50,50),event(2,"9:00",53,50),event(3,"9:30",53,50),...clean.map(p=>({...p,order:p.order+3}))];
 const result=analyzeHostedPlays({data},row,100,101);
 eq(result.valid,true);eq(result.bonus,8);eq(result.reasons,["HME: 8 unanswered points in recent plays"]);
});
Deno.test("score corrections and ambiguous transitions cannot manufacture a scoring run",()=>{
 for(const data of [
 [event(1,"8:00",62,60),event(2,"7:50",60,60),event(3,"7:30",65,60),event(4,"6:00",68,60)],
 [event(1,"8:00",60,59),event(2,"7:30",63,60),event(3,"6:00",68,60)],
 [event(1,"8:00",60,60),event(2,"6:00",68,60)]
 ]){const r=analyzeHostedPlays({data},row,100,101);eq(r.valid,true);eq(r.bonus,0);}
});
Deno.test("trailing clock reversal, invalid event, score mismatch and stale data fail closed",()=>{
 eq(analyzeHostedPlays({data:[...clean,event(6,"6:05",68,60)]},row,100,101).valid,false);
 eq(analyzeHostedPlays({data:[...clean,event(6,"invalid",68,60)]},row,100,101).valid,false);
 eq(analyzeHostedPlays({data:clean},{...row,home_score:69},100,101).valid,false);
 eq(analyzeHostedPlays({data:clean},row,100,131).valid,false);
 eq(analyzeHostedPlays({data:[...clean,event(4,"5:59",68,60)]},row,100,101).valid,false);
});
Deno.test("verified ordinary history retains its original scoring signal",()=>{
 const r=analyzeHostedPlays({data:clean},row,100,101);eq(r.valid,true);eq(r.bonus,8);
});
Deno.test("single-request exploration serves overdue lower-priority games",()=>{
 const urgent={...row,game_id:2,critical:true,period:4,score:95},low={...row,game_id:3,score:20,home_score:90,away_score:60};
 eq(selectPlays([urgent,low],{"2":80,"3":0},100,10000,1)[0].game_id,3);
 eq(selectPlays([urgent,low],{"2":80,"3":80},100,10000,1)[0].game_id,2);
 eq(selectPlays([urgent,low],{},100,1000,1),[]);
 eq(selectPlays([urgent,low],{},100,10000,0),[]);
});
