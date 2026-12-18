import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, rate, snapshot } from "./index.ts";
import { momentum } from "./momentum.ts";
const game=(overrides={})=>({id:1,status_state:"in_progress",status:"4th Qtr",period:4,time:"Q4 4:23",home_team_score:101,visitor_team_score:125,home_team:{abbreviation:"AAA"},visitor_team:{abbreviation:"BBB"},...overrides});
test("observed provider clock regression",()=>{
 assert.equal(clock("Q4 4:23",4),263);
 assert.equal(clock("Q3 3:20",3),200);
 assert.equal(clock("Q3 3:20",4),null);
 assert.ok(rate(game())!.score<=20);
 assert.ok(rate(game({period:3,time:"Q3 3:20",home_team_score:89,visitor_team_score:96})));
 assert.equal(rate(game({time:"Q3 3:20"})),null);
 assert.equal(rate(game({period:2,time:"Half"}))?.clock,"Halftime");
 assert.equal(rate(game({period:2,time:"Half"}))?.paused,true);
 assert.equal(rate(game({status:"Final"})),null);
});
test("halftime and active polling",()=>{
 const now=new Date("2026-12-13T04:20:00Z");
 const half=game({period:2,time:"Half"});
 assert.equal(snapshot([half],now).delay,30);
 assert.equal(snapshot([game(),{...half,id:2}],now).delay,15);
 assert.equal(snapshot([game(),{...half,id:2}],now).payload.rankings.length,2);
});
test("momentum accepts provider clocks",()=>{
 const r=rate(game({home_team_score:100,visitor_team_score:98}))!;
 const first=momentum([r],{},100,clock);
 assert.equal(first.history["1"].length,1);
 const second=momentum([{...r,clock:"Q4 3:53",home_score:108}],first.history,130,clock);
 assert.equal(second.history["1"].length,2);
});

test("observed final-minute provider clocks",()=>{
 for(const [raw,seconds] of [["Q4 :59.0",59],["Q4 :48.2",48.2],["Q4 :29.4",29.4],["Q4 :05.3",5.3],["Q4 :00.0",0]] as const){
  assert.equal(clock(raw,4),seconds);
  const row=rate(game({time:raw,home_team_score:100,visitor_team_score:98}));
  if(seconds>0){assert.ok(row?.critical);assert.ok(row!.score>=95);}else {assert.equal(row?.clock,"Awaiting final");assert.equal(row?.paused,true);assert.equal(row?.critical,false);}
 }
 assert.equal(clock("Q4 :60.0",4),null);
});

test("GOAT cadence is explicit; unknown profiles preserve trial and idle cadence",()=>{
 const now=new Date("2026-12-13T04:20:00Z");
 assert.equal(snapshot([game()],now,"goat").delay,5);
 assert.equal(snapshot([game()],now,"goat").payload.next_poll_seconds,5);
 for(const profile of ["trial","unknown",null,undefined,true])assert.equal(snapshot([game()],now,profile).delay,15);
 assert.equal(snapshot([game({period:2,time:"Half"})],now,"goat").delay,30);
 assert.equal(snapshot([],now,"goat").delay,300);
});
