import {test} from "node:test";
import assert from "node:assert/strict";
import {collectPlays} from "./play_collection.ts";
const row={game_id:1,matchup:"AAA @ BBB",period:4,clock:"Q4 4:00",home_score:108,away_score:100,score:60,reasons:[],critical:false};
const data=[[1,"6:00",100],[2,"5:30",103],[3,"5:00",106],[4,"4:00",108]].map(([order,clock,home_score])=>({game_id:1,period:4,order,clock,home_score,away_score:100}));
test("one admitted request and normalized derived signal only",async()=>{
 let calls=0;const r=await collectPlays([row,{...row,game_id:2}],{},30000,3,{now:()=>100,admit:async()=>true,fetchPlays:async()=>{calls++;return {data}}});
 assert.equal(calls,1);assert.equal(r.status,"ok");assert.equal(r.history["1"].bonus,8);assert.equal("data" in r.history["1"],false);
});
test("no upstream request if denied or allowance zero",async()=>{
 const deps={now:()=>100,admit:async()=>false,fetchPlays:async()=>{throw Error("unexpected fetch")}};
 assert.equal((await collectPlays([row],{},30000,1,deps)).status,"deferred");
 assert.equal((await collectPlays([row],{},30000,0,deps)).status,"idle");
});
test("reject pagination and expire mismatched signals",async()=>{
 const deps={now:()=>100,admit:async()=>true,fetchPlays:async()=>({data,meta:{next_cursor:2}})};
 await assert.rejects(collectPlays([row],{},30000,1,deps));
 const old={observed_at:90,attempted_at:90,home_score:108,away_score:100,period:4,bonus:8,reasons:["run"]};
 const r=await collectPlays([{...row,home_score:109}],{"1":old},30000,0,deps);
 assert.equal(r.history["1"].bonus,0);assert.deepEqual(r.history["1"].reasons,[]);
});

test("unmatched response exposes bounded reason without retaining raw data",async()=>{const r=await collectPlays([row],{},30000,1,{now:()=>100,admit:async()=>true,fetchPlays:async()=>({data:[]})});assert.equal(r.status,"unmatched");assert.equal("rejection" in r?r.rejection:null,"empty_plays");assert.equal(r.history["1"].bonus,0);assert.equal("data" in r.history["1"],false);});

test("clock diagnostic metadata is returned separately from stored derived history",async()=>{
 const d=[{...data[0],clock:"6:00"},{...data[1],clock:"6:10"},...data.slice(2)];
 const r=await collectPlays([row],{},30000,1,{now:()=>100,admit:async()=>true,fetchPlays:async()=>({data:d})});
 assert.equal(r.status,"unmatched");assert.equal("rejection" in r?r.rejection:null,"play_clock_reversal");assert.equal("diagnostics" in r?r.diagnostics?.clock_reversal_count:null,1);assert.equal("diagnostics" in r.history["1"],false);assert.equal(r.history["1"].bonus,0);
});
