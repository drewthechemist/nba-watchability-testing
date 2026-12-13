// Synthetic preference and invariance checks; not historical or fan-validated calibration.
import {rate} from "./index.ts";
import {combineSignals} from "./probability_intelligence.ts";
import assert from "node:assert/strict";
function base(period:number,seconds:number,margin:number){
 const clock=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
 const r=rate({id:1,status_state:"in_progress",period,time:clock,home_team_score:100+margin,visitor_team_score:100,home_team:{abbreviation:"AAA"},visitor_team:{abbreviation:"BBB"}});
 assert.ok(r);return r.score;
}
const situations=[
 {name:"Ordinary first-quarter tie",p:1,t:360,m:0,flow:0,achievement:0},
 {name:"Competitive third quarter",p:3,t:360,m:4,flow:0,achievement:0},
 {name:"Late fourth-quarter close game",p:4,t:240,m:4,flow:0,achievement:0},
 {name:"Final minute one-possession game",p:4,t:60,m:2,flow:0,achievement:0},
 {name:"Close overtime",p:5,t:90,m:2,flow:0,achievement:0},
 {name:"Ordinary fourth-quarter blowout",p:4,t:300,m:25,flow:0,achievement:0},
 {name:"60-point performance with recent involvement",p:4,t:300,m:25,flow:0,achievement:96},
 {name:"Developing comeback",p:4,t:240,m:6,flow:12,achievement:0},
 {name:"Multiple overlapping flow signals",p:4,t:240,m:6,flow:12,achievement:0}
];
const results=situations.map(s=>({...s,base:base(s.p,s.t,s.m),combined:combineSignals(base(s.p,s.t,s.m),s.flow,s.flow,s.flow,s.achievement)}));
for(const r of results)console.log(r.name+": "+r.base+" -> "+r.combined);
const scores=results.map(r=>r.combined);
assert.ok(scores[3]>scores[2]&&scores[2]>scores[1]&&scores[3]>scores[0]);
assert.ok(scores[5]<scores[0]&&scores[6]>scores[5]&&scores[6]>=90);
assert.ok(scores[4]>=90&&scores[7]===scores[8]);
let checks=0;
for(let period=1;period<=6;period++)for(const seconds of (period>4?[30,90,240]:[30,90,240,600]))for(let margin=0;margin<=30;margin++){
 const b=base(period,seconds,margin);
 if(margin>0)assert.ok(b<=base(period,seconds,margin-1),"margin monotonicity");
 for(const flow of [0,6,8,12])for(const achievement of [0,65,84,96,98]){
  const score=combineSignals(b,flow,flow,flow,achievement);
  assert.ok(score>=b&&score>=achievement&&score<=100);
  assert.equal(score,combineSignals(b,0,flow,0,achievement));
  checks++;
 }
}
console.log("PASS: synthetic preference checks and "+checks+" score invariants");

/* Provisional acceptance criteria. These are engineering preferences, not fan survey results. */
const gates=[
 {name:"Critical finish at least 95",actual:base(4,60,2),min:95,max:100},
 {name:"Close overtime at least 90",actual:base(5,90,2),min:90,max:100},
 {name:"Fourth-quarter 25-point blowout at most 20",actual:base(4,300,25),min:0,max:20},
 {name:"Exceptional individual performance independent of margin",actual:combineSignals(base(4,300,25),0,0,0,96),min:96,max:100},
 {name:"First-quarter tie below critical finish",actual:base(1,360,0),min:0,max:94.9},
 {name:"Overlapping flow signals do not stack",actual:combineSignals(70,12,12,12,0),min:82,max:82},
 {name:"No flow signal preserves baseline",actual:combineSignals(70,0,0,0,0),min:70,max:70}
];
for(const gate of gates)assert.ok(gate.actual>=gate.min&&gate.actual<=gate.max,JSON.stringify(gate));
console.log(JSON.stringify({kind:"synthetic_acceptance",verdict:"PASS",gates},null,2));
