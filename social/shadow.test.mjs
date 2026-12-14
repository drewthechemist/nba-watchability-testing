import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {shadowSession} from "./shadow.mjs";
const start=Date.parse("2026-12-14T19:00:00Z");
async function fixture(fn){const directory=await mkdtemp(join(tmpdir(),"hoop-shadow-"));let now=start;try{await fn({directory,clock:()=>now,wait:async ms=>{now+=ms}})}finally{await rm(directory,{recursive:true,force:true})}}
test("bounded shadow session uses one feed read per cycle",()=>fixture(async options=>{let reads=0;const r=await shadowSession({...options,durationMs:60000,read:async()=>{reads++;return {feeds:{},missing:[],invalid:[]}}});assert.equal(r.cycles,4);assert.equal(reads,4);assert.equal(r.posts,0);assert.equal(r.stop,"session-complete")}));
test("outage cutoff bounds consecutive failed reads",()=>fixture(async options=>{const r=await shadowSession({...options,durationMs:3600000,read:async()=>{throw Error("fixture unavailable")}});assert.equal(r.cycles,5);assert.equal(r.errors,5);assert.equal(r.stop,"feed-failure-limit")}));
test("shadow session records real rendered fixture only once",()=>fixture(async options=>{const r=await shadowSession({...options,durationMs:60000,read:async()=>({feeds:{live:{observed_at:new Date(options.clock()).toISOString(),payload:{rankings:[{game_id:1,matchup:"BOS @ CLE",score:97,period:4,clock:"1:42",away_score:108,home_score:107}]}}},missing:[],invalid:[]})});assert.equal(r.posts,1);assert.equal(r.byKind["must-tune-in"],1)}));
test("aborted session makes no requests",()=>fixture(async options=>{const c=new AbortController();c.abort();const r=await shadowSession({...options,signal:c.signal,read:()=>assert.fail("Unexpected feed read")});assert.equal(r.cycles,0);assert.equal(r.stop,"interrupted")}));
test("rejects unbounded session settings",()=>fixture(async options=>{await assert.rejects(shadowSession({...options,read:()=>assert.fail("Unexpected read"),intervalMs:1000}));await assert.rejects(shadowSession({...options,read:()=>assert.fail("Unexpected read"),durationMs:86400000}))}));
