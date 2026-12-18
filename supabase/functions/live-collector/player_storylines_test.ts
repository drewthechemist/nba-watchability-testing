import {playerStorylines} from "./player_storylines.ts";
import {combinedRankings} from "./combined_rankings.ts";
import {retainBreakRatings} from "./index.ts";
import type {History} from "./player_collection.ts";
import type {Row} from "./momentum.ts";
const eq=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}))};
const row:Row={game_id:1,matchup:"DAL @ BKN",score:70,period:2,clock:"Halftime",home_score:55,away_score:53,reasons:["Halftime"],critical:false,paused:true};
const player=(pts:number,reb:number,ast:number,fg3m=0)=>({player_id:1,name:"Cooper Flagg",pts,reb,ast,stl:0,blk:0,fg3m});
const history=(r:Row,p:ReturnType<typeof player>,observed_at=100):History=>({"1":{current:{game_id:1,period:r.period,home_score:r.home_score,away_score:r.away_score,observed_at,players:[p]}}});
Deno.test("Flagg halftime 11 points 10 assists 6 rebounds is recognized without score uplift",()=>{
 const h=history(row,player(11,6,10));const expected="Cooper Flagg: 15-assist pace (10 assists) · triple-double watch (11 PTS, 6 REB, 10 AST)";
 eq(playerStorylines(row,h,110),[expected]);
 const out=combinedRankings([row],[],h,{},110)[0];eq(out.score,row.score);eq(out.reasons.includes(expected),true);
 const held=retainBreakRatings([out],[{...row,score:72,reasons:["One-possession game"]}])[0];eq(held.score,72);eq(held.reasons.includes(expected),true);
});
Deno.test("40 points and other exceptional achievements are exposed independently",()=>{
 const r={...row,paused:false,period:4,clock:"3:01",home_score:100,away_score:115,score:31.8};
 eq(playerStorylines(r,history(r,player(40,4,4)),110),["Cooper Flagg: 40 points"]);
 eq(combinedRankings([r],[],history(r,player(40,4,4)),{},110)[0].score,31.8);
 eq(playerStorylines(r,history(r,player(30,20,15,8)),110),["Cooper Flagg: 8 made threes · 20 rebounds · 15 assists · triple-double"]);
});
Deno.test("ordinary, stale, future, mismatched and malformed observations do not produce alerts",()=>{
 eq(playerStorylines(row,history(row,player(8,3,2)),110),[]);
 eq(playerStorylines(row,history(row,player(11,6,10)),131),[]);
 eq(playerStorylines(row,history(row,player(11,6,10),111),110),[]);
 eq(playerStorylines({...row,home_score:54},history(row,player(11,6,10)),110),[]);
 eq(playerStorylines(row,history(row,player(11,6,10,5)),110),[]);
});

Deno.test("developing pace alerts recognize meaningful first-half performances without claiming probability",()=>{
 eq(playerStorylines(row,history(row,player(24,2,3)),110),["Cooper Flagg: 40-point pace (24 points)"]);
 eq(playerStorylines(row,history(row,player(8,3,9)),110),["Cooper Flagg: 15-assist pace (9 assists)"]);
 eq(playerStorylines(row,history(row,player(8,12,2)),110),["Cooper Flagg: 20-rebound pace (12 rebounds)"]);
 eq(playerStorylines(row,history(row,player(20,8,7)),110),[]);
});

Deno.test("late-game standout combinations remain visible after pace watches expire",()=>{
 const r={...row,period:4,clock:"Q4 3:14",paused:false,home_score:100,away_score:115};
 eq(playerStorylines(r,history(r,player(32,7,12)),110),["Cooper Flagg: 32 points · 12 assists"]);
 eq(playerStorylines(r,history(r,player(24,16,3)),110),["Cooper Flagg: 16 rebounds · 24 points"]);
 eq(playerStorylines({...r,period:3,clock:"Q3 1:17"},history({...r,period:3},player(10,15,2)),110),["Cooper Flagg: 15 rebounds"]);
 eq(playerStorylines(r,history(r,player(26,5,1)),110),[]);
 eq(combinedRankings([r],[],history(r,player(32,7,12)),{},110)[0].score,r.score);
});

Deno.test("player floors independently elevate compelling performances without stacking",()=>{
 const r={...row,period:4,clock:"Q4 6:00",paused:false,home_score:100,away_score:125,score:25};
 const rated=(p:ReturnType<typeof player>,base:Row=r)=>combinedRankings([base],[],history(base,p),{},110,false,true)[0];
 eq(rated(player(32,7,12)).score,55);
 eq(rated(player(40,4,4)).score,72);
 eq(rated(player(60,4,4)).score,96);
 eq(rated(player(70,4,4)).score,98);
 eq(rated(player(26,5,1)).score,25);
 eq(rated(player(32,7,12),{...r,score:85}).score,85);
 const out=rated(player(32,7,12));
 eq(out.explanations.find(x=>x.category==="achievement")?.effective_points,30);
 eq(out.explanations.find(x=>x.category==="achievement")?.text,"Cooper Flagg: 32 points · 12 assists");
 eq(combinedRankings([r],[],history(r,player(32,7,12)),{},131,false,true)[0].score,25);
 eq(rated(player(60,4,4),{...r,clock:"Awaiting final",paused:true}).score,25);
 const momentum={...r,momentum_bonus:8,reasons:["DAL: 8–0 scoring surge in observed window"]};
 const mixed=combinedRankings([r],[momentum],history(r,player(32,7,12)),{},110,false,true)[0];
 eq(mixed.score,55);
 eq(mixed.explanations.find(x=>x.category==="achievement")?.effective_points,22);
});

Deno.test("verified player pursuit survives ordinary score-feed advances without oscillation",()=>{
 const r={...row,period:3,clock:"Q3 3:54",paused:false,home_score:82,away_score:76,score:62};
 const h=history(r,player(15,8,10));
 const rate=(base:Row,now=110)=>combinedRankings([base],[],h,{},now,false,true)[0];
 eq(rate(r).score,75);
 eq(rate({...r,home_score:84}).score,75);
 eq(rate({...r,home_score:84,away_score:79}).score,75);
 eq(rate({...r,home_score:81}).score,62);
 eq(rate({...r,home_score:95}).score,62);
 eq(rate({...r,period:4}).score,62);
 eq(rate(r,131).score,62);
});

Deno.test("public 50-point watch is descriptive, fresh, score-neutral and independently gated",()=>{
 const r={...row,period:3,clock:"Q3 6:00",paused:false,home_score:85,away_score:80,score:60};
 const h=history(r,player(36,4,4));
 h["1"].previous={...h["1"].current,observed_at:90,players:[player(34,4,4)]};
 const out=(enabled:boolean,now=110,base=r)=>combinedRankings([base],[],h,{},now,enabled,true)[0];
 const label="Cooper Flagg: 50-point game watch";
 eq(out(true).reasons.includes(label),true);
 eq(out(false).reasons.includes(label),false);
 eq(out(true).score,out(false).score);
 eq(out(true,131).reasons.includes(label),false);
 eq(out(true,110,{...r,home_score:86}).reasons.includes(label),false);
 eq(out(true,110,{...r,paused:true}).reasons.includes(label),false);
 eq(out(true).reasons.some(x=>/high-confidence pursuit|game imminent/.test(x)),false);
});


Deno.test("expanded opportunity alerts remain score neutral and fail closed on missing minutes",()=>{
 const r={...row,period:3,clock:"Q3 6:00",paused:false,home_score:85,away_score:80,score:60};
 const h=history(r,{...player(46,8,10),minutes_played:24} as ReturnType<typeof player>);
 const a=combinedRankings([r],[],h,{},110,true,true)[0],b=combinedRankings([r],[],h,{},110,false,true)[0];
 eq(a.score,b.score);
 eq(a.reasons.some(x=>x.includes("60-point game watch")),true);
 eq(a.reasons.some(x=>x.includes("opportunity-adjusted triple-double watch")),true);
 eq(combinedRankings([r],[],h,{},131,true,true)[0].reasons.some(x=>x.includes("opportunity-adjusted")),false);
 const noMinutes=history(r,player(46,8,10));
 eq(combinedRankings([r],[],noMinutes,{},110,true,true)[0].reasons.some(x=>x.includes("opportunity-adjusted")),false);
});

Deno.test("40-point floor reflects time and competitiveness while retaining factual descriptor",()=>{
 const r={...row,period:4,clock:"2:00",paused:false,home_score:100,away_score:130,score:20};
 const rate=(g:Row)=>combinedRankings([g],[],history(g,player(40,4,4)),{},110,false,true)[0];
 eq(rate(r).score,45);
 eq(rate(r).reasons.includes("Cooper Flagg: 40 points"),true);
 eq(rate({...r,away_score:104}).score,78);
 eq(rate({...r,period:3,clock:"1:00"}).score,75);
 eq(rate({...r,clock:"6:00"}).score,72);
});
