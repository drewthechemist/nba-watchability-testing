import {active,rate,snapshot,retainBreakRatings} from "./index.ts";
import {combinedRankings} from "./combined_rankings.ts";
import {explainRating} from "./rating_explanations.ts";
function eq(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}));}
const game=(period:number,time:string,status="In Progress",home=50,away=48)=>({id:1,period,time,status,status_state:"live",home_team_score:home,visitor_team_score:away,home_team:{abbreviation:"BOS"},visitor_team:{abbreviation:"CLE"}});
Deno.test("quarter boundaries stay ranked and noncritical",()=>{
 for(const [p,t,s,label] of [[1,"0:00","In Progress","End of Q1"],[2,"","Halftime","Halftime"],[3,"PT0S","In Progress","End of Q3"],[4,"0:00","In Progress","Overtime pending"],[5,"0:00","In Progress","Overtime pending"]] as const){
  const g=game(p,t,s,50,50),r=rate(g)!;eq(active(g),true);eq(r.paused,true);eq(r.clock,label);eq(r.critical,false);eq(snapshot([g],new Date(),"goat").payload.rankings.length,1);
 }
 eq(rate(game(4,"0:00","Final")),null);eq(rate({...game(2,"0:00"),postponed:true}),null);
 eq(rate(game(4,"0:00"))?.clock,"Awaiting final");eq(rate(game(5,"4:30"))?.paused,false);
});
Deno.test("hold matching rating and reasons, release on resume or mismatch",()=>{
 const prior={...rate(game(1,"0:01"))!,score:92,reasons:["player signal"],explanations:[{category:"base",text:"prior",effective_points:92}]};
 const paused=rate(game(1,"0:00"))!,resumed=rate(game(2,"12:00"))!;
 const held=retainBreakRatings([paused],[prior])[0];eq(held.score,92);eq(held.critical,false);eq(held.reasons,["End of Q1","player signal"]);
 eq(retainBreakRatings([resumed],[prior])[0].score,resumed.score);
 eq(retainBreakRatings([paused],[{...prior,home_score:51}])[0].score,paused.score);
});
Deno.test("active game baseline parity across score margins and clocks",()=>{
 for(let p=1;p<=7;p++)for(const c of [1,30,120,121,240,300,...(p<=4?[301,600,720]:[])])for(let margin=0;margin<=40;margin++){
  const elapsed=p>4?1:(p-1+(720-c)/720)/4,clamp=(n:number)=>Math.max(0,Math.min(100,n));let score=.65*clamp(100-100*margin/(10+20*(1-elapsed)))+.35*(25+75*elapsed**2);
  if(p<4)score=Math.min(score,78);if(p>=4&&margin>=20)score=Math.min(score,20);if(p>=4&&c<=120&&margin<=3)score=Math.max(score,95);else if(p>=4&&c<=300&&margin<=5)score=Math.max(score,85);if(p>4&&margin<=5)score=Math.max(score,90);
  const r=rate(game(p,Math.floor(c/60)+":"+String(c%60).padStart(2,"0"),"In Progress",80+margin,80))!;
  eq(r.score,Math.round(clamp(score)*10)/10);eq(r.paused,false);
 }
});
Deno.test("contribution attribution reconciles and flow uses max",()=>{
 const r=rate(game(3,"6:00"))!,m={...r,momentum_bonus:12,reasons:[...r.reasons,"BOS: comeback"]};
 const play={"1":{observed_at:100,period:3,home_score:50,away_score:48,bonus:8,reasons:["play surge"]}};
 const out=combinedRankings([r],[m],{},play,100)[0];
 eq(out.score,Math.min(100,r.score+12));eq(out.explanations[0].category,"flow");eq(out.explanations[0].effective_points,12);
 eq(Math.round(out.explanations.reduce((a,b)=>a+b.effective_points,0)*10)/10,out.score);
 eq(combinedRankings([{...r,paused:true}],[m],{},play,100)[0].score,r.score);
 const x=explainRating(60,68,92,["One-possession game"],["surge"],["Player: 60 points"],50,48);
 eq(x.map(y=>[y.category,y.effective_points]),[["achievement",24],["flow",8],["base",60]]);
 eq(explainRating(95,100,100,[],["surge"],[],50,50).map(y=>y.effective_points),[5,95]);
});
