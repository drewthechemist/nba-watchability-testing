import {test} from "node:test";
import assert from "node:assert/strict";
import {reconstructHybrid} from "./play_hybrid.ts";
const row={game_id:1,matchup:"AAA @ BBB",period:4,clock:"Q4 4:00",home_score:108,away_score:100,score:60,reasons:[],critical:false};
const p=(order:number,clock:string,home_score:number,scoring_play=true,period=4,away_score=100)=>({game_id:1,order,period,clock,home_score,away_score,scoring_play,wallclock:new Date(100000+order*1000).toISOString()});
const clean=[p(1,"6:00",100,false),p(2,"5:30",103),p(3,"5:00",106),p(4,"4:00",108)];
const run=(data:unknown[])=>reconstructHybrid({data},row,100,101);
test("clean flagged scoring sequence",()=>{const r=run(clean);assert.equal(r.valid,true);assert.equal(r.bonus,8);assert.equal(r.coverage,1);});
test("backdated prior quarter quarantined without bridging",()=>{const r=run([p(1,"8:00",90,false),p(2,"4:30",80,false,3),...clean.map(x=>({...x,order:x.order+2,wallclock:new Date(110000+x.order*1000).toISOString()}))]);assert.equal(r.valid,true);assert.equal(r.bonus,8);assert.equal(r.counts.game_clock_reversals,1);});
test("unflagged scoring jump cannot manufacture a run",()=>{const r=run([p(1,"6:00",100,false),p(2,"5:00",107,false),p(3,"4:00",108)]);assert.equal(r.valid,true);assert.equal(r.bonus,0);assert.equal(r.counts.ambiguous_transitions,1);});
test("wallclock-only conflict preserves independently plausible scoring progression",()=>{const r=run([clean[0],{...clean[1],wallclock:new Date(99000).toISOString()},clean[2],clean[3]]);assert.equal(r.valid,true);assert.equal(r.bonus,8);assert.equal(r.counts.wallclock_only_conflicts,1);});
test("trailing backdated event fails closed",()=>{const r=run([...clean,p(5,"8:00",108,false)]);assert.equal(r.valid,false);assert.equal(r.bonus,0);});
test("score mismatch and wrong game rejected",()=>{assert.equal(reconstructHybrid({data:clean},{...row,home_score:109},100,101).valid,false);assert.equal(run([{...clean[0],game_id:2}]).valid,false);});
test("score correction resets history",()=>{const r=run([p(1,"6:00",100,false),p(2,"5:30",109),p(3,"5:00",107,false),p(4,"4:00",108)]);assert.equal(r.valid,true);assert.equal(r.bonus,0);assert.equal(r.counts.score_corrections,1);});

test("wallclock cannot excuse impossible score jump",()=>{const r=run([clean[0],{...p(2,"5:00",107,false),wallclock:new Date(99000).toISOString()},clean[3]]);assert.equal(r.valid,true);assert.equal(r.bonus,0);});
test("same-clock dual team score change breaks run",()=>{const r=run([p(1,"6:00",98,false,4,98),p(2,"5:30",105,true,4,100),p(3,"4:00",108)]);assert.equal(r.bonus,0);assert.equal(r.counts.ambiguous_transitions,1);});
