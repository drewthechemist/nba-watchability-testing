import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_MOMENTUM_POLICY as d,momentum} from "./momentum.ts";
import {replay,type Snapshot} from "./momentum_replay.ts";
const row=(a:number,b:number,c:string)=>({game_id:1,matchup:"ATL @ BOS",period:3,clock:c,away_score:a,home_score:b,score:70,reasons:[],critical:false});
const samples:Snapshot[]=[{observed_at:"2026-01-01T00:00:00Z",rankings:[row(60,60,"8:00")]},{observed_at:"2026-01-01T00:00:20Z",rankings:[row(68,60,"7:00")]}];
test("explicit default and incumbent replay are identical",()=>assert.deepEqual(replay(samples,d),replay(samples)));
test("higher surge threshold suppresses eight-point run",()=>{assert.equal(replay(samples).boosted,1);assert.equal(replay(samples,{...d,surgePoints:10}).boosted,0)});
test("margin guard suppresses lead extension",()=>assert.equal(replay(samples,{...d,surgeMargin:5}).boosted,0));
test("policy cannot mutate frozen defaults",()=>assert.equal(Object.isFrozen(d),true));

const challenger={...d,contextSensitive:true};
function run(a:number,b:number,c:number,e:number,period=4,swap=false){
 const make=(x:number,y:number,clock:string)=>({...row(swap?y:x,swap?x:y,clock),period});
 return [ {observed_at:"2026-01-01T00:00:00Z",rankings:[make(a,b,"4:00")]}, {observed_at:"2026-01-01T00:00:20Z",rankings:[make(c,e,"3:00")]} ];
}
test("challenger rewards tying run but discounts lead extension",()=>{
 for(const swap of [false,true]){
  assert.equal(replay(run(80,88,88,88,4,swap),challenger).events[0].bonus,8);
  assert.equal(replay(run(82,80,90,80,4,swap),challenger).events[0].bonus,2);
  assert.equal(replay(run(82,80,90,80,4,swap),d).events[0].bonus,8);
 }
});
test("challenger discounts tie-to-eight run without suppressing signal",()=>{
 const r=replay(run(80,80,88,80),challenger);
 assert.equal(r.events[0].bonus,4);assert.equal(r.surges,1);
});
test("challenger preserves genuine comeback and caps score",()=>{
 const r=replay(run(80,94,94,96),challenger);
 assert.equal(r.events[0].bonus,12);assert.equal(r.comebacks,1);
 const s=run(80,94,94,96);s[1].rankings[0].score=97;
 assert.equal(replay(s,challenger).events[0].enhanced,100);
});
test("challenger never boosts beyond existing maximum surge margin",()=>assert.equal(replay(run(88,80,96,80),challenger).boosted,0));
test("lead changes are not automatically treated as tighter games",()=>assert.equal(replay(run(80,82,88,82),challenger).events[0].bonus,4));
test("context challenger explicit false preserves incumbent output",()=>assert.deepEqual(replay(run(82,80,90,80),{...d,contextSensitive:false}),replay(run(82,80,90,80))));

test("sustained challenger recognizes a longer tightening run without changing incumbent",()=>{
 const a={...row(50,60,"8:00")},b={...row(65,66,"4:00")};
 const samples=[{observed_at:"2026-01-01T00:00:00Z",rankings:[a]},{observed_at:"2026-01-01T00:00:35Z",rankings:[b]}];
 assert.equal(replay(samples,d).boosted,0);
 const out=replay(samples,{...d,sustained:true});
 assert.equal(out.events[0].bonus,6);
 assert.match(out.events[0].reasons[0],/sustained scoring surge/);
 const reverse={...b,away_score:66,home_score:75};
 assert.equal(replay([samples[0],{...samples[1],rankings:[reverse]}],{...d,sustained:true}).boosted,0);
});
