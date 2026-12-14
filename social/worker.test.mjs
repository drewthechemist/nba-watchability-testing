import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readFile,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {workerCycle} from "./worker.mjs";
const now=Date.parse("2026-12-14T19:00:00Z");
const reader=t=>async()=>({feeds:{live:{observed_at:new Date(t).toISOString(),payload:{rankings:[{game_id:1,matchup:"BOS @ CLE",score:96.4,period:4,clock:"1:42",away_score:108,home_score:107}]}}},missing:["pregame","replay"],invalid:[]});
async function fixture(fn){const directory=await mkdtemp(join(tmpdir(),"hoop-worker-"));try{await fn(directory)}finally{await rm(directory,{recursive:true,force:true})}}
test("worker persists image and audit with matching hash",()=>fixture(async directory=>{const r=await workerCycle({directory,read:reader(now),clock:()=>now,enabled:true});assert.equal(r.simulated,true);const s=JSON.parse(await readFile(join(directory,"worker.json"),"utf8"));assert.equal(s.posts.length,1);assert.equal(s.audits.length,1);assert.equal(createHash("sha256").update(Buffer.from(s.posts[0].png,"base64")).digest("hex"),s.posts[0].sha256)}));
test("worker restart preserves duplicate prevention",()=>fixture(async directory=>{await workerCycle({directory,read:reader(now),clock:()=>now,enabled:true});const r=await workerCycle({directory,read:reader(now+300000),clock:()=>now+300000,enabled:true});assert.equal(r.simulated,false)}));
test("outage suspends publishing",()=>fixture(async directory=>{const r=await workerCycle({directory,read:async()=>{throw Error("offline")},clock:()=>now,enabled:true});assert.equal(r.audit.reason,"feed-unavailable");assert.equal(r.simulated,false)}));
test("default kill switch",()=>fixture(async directory=>{const r=await workerCycle({directory,read:reader(now),clock:()=>now});assert.equal(r.audit.reason,"kill-switch")}));
test("existing lock blocks overlapping cycles",()=>fixture(async directory=>{await writeFile(join(directory,"worker.json.lock"),"locked");await assert.rejects(workerCycle({directory,read:reader(now),clock:()=>now}),{code:"EEXIST"})}));
test("corrupt state fails closed",()=>fixture(async directory=>{await writeFile(join(directory,"worker.json"),"broken");await assert.rejects(workerCycle({directory,read:reader(now),clock:()=>now}));assert.equal(await readFile(join(directory,"worker.json"),"utf8"),"broken")}));
