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
 assert.equal(rate(game({period:2,time:"Half"})),null);
 assert.equal(rate(game({status:"Final"})),null);
});
test("halftime and active polling",()=>{
 const now=new Date("2026-12-13T04:20:00Z");
 const half=game({period:2,time:"Half"});
 assert.equal(snapshot([half],now).delay,60);
 assert.equal(snapshot([game(),{...half,id:2}],now).delay,15);
 assert.equal(snapshot([game(),{...half,id:2}],now).payload.rankings.length,1);
});
test("momentum accepts provider clocks",()=>{
 const r=rate(game({home_team_score:100,visitor_team_score:98}))!;
 const first=momentum([r],{},100,clock);
 assert.equal(first.history["1"].length,1);
 const second=momentum([{...r,clock:"Q4 3:53",home_score:108}],first.history,130,clock);
 assert.equal(second.history["1"].length,2);
});
