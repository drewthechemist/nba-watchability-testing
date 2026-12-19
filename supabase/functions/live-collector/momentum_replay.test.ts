import test from "node:test";
import assert from "node:assert/strict";
import {replay,type Snapshot} from "./momentum_replay.ts";
import {momentum} from "./momentum.ts";
import {clock} from "./index.ts";
const row=(a:number,b:number,c:string,score=70,period=4,id=1)=>({game_id:id,matchup:"ATL @ BOS",period,clock:c,away_score:a,home_score:b,score,reasons:[] as string[],critical:false});
const sample=(at:number,...rankings:ReturnType<typeof row>[]):Snapshot=>({observed_at:new Date(1800000000000+at*1000).toISOString(),rankings});
test("actual engine detects run and changes leader",()=>{
 const r=replay([sample(0,row(80,80,"Q4 8:00"),row(90,91,"Q4 8:00",75,4,2)),sample(20,row(88,80,"Q4 7:00"),row(90,91,"Q4 7:00",75,4,2))]);
 assert.equal(r.boosted,1);assert.equal(r.topChanges,1);assert.equal(r.surges,1);assert.equal(r.events[0].enhanced,78);
});
test("long discontinuity resets history",()=>{assert.equal(replay([sample(0,row(80,80,"8:00")),sample(46,row(88,80,"7:00"))]).boosted,0)});
test("reject duplicate time and enhanced input",()=>{assert.throws(()=>replay([sample(0,row(80,80,"8:00")),sample(0,row(88,80,"7:00"))]));assert.throws(()=>replay([sample(0,{...row(80,80,"8:00"),reasons:["ATL: 8–0 scoring surge"]})]));});
test("fourth-quarter lead extension beyond 15 has no bonus",()=>{const r=replay([sample(0,row(90,80,"8:00")),sample(20,row(98,80,"7:00"))]);assert.equal(r.boosted,0)});
test("fourth-quarter comeback capped at 100 and not stacked",()=>{const r=replay([sample(0,row(80,94,"8:00")),sample(20,row(94,96,"7:00",95))]);assert.equal(r.events[0].bonus,12);assert.equal(r.events[0].enhanced,100);assert.equal(r.comebacks,1)});
test("score correction invalidates prior momentum",()=>{const a=momentum([row(80,80,"8:00")],{},0,clock);const b=momentum([row(88,80,"7:00")],a.history,20,clock);assert.equal(b.rankings[0].momentum_bonus,8);assert.equal(momentum([row(87,80,"6:55")],b.history,30,clock).rankings[0].momentum_bonus,0)});
