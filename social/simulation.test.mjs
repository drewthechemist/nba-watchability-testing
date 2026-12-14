import test from "node:test";
import assert from "node:assert/strict";
import {simulate,fixture} from "./simulation.mjs";
test("synthetic evening respects caps, deduplication and outage windows",async()=>{
 const r=await simulate({renderer:async()=>Buffer.from("synthetic")});
 assert.ok(r.totalPosts>=4&&r.totalPosts<=15);
 assert.equal(new Set(r.posts.map(p=>p.id)).size,r.totalPosts);
 assert.equal(r.outageCycles,5);assert.equal(r.staleCycles,4);
 assert.equal(Object.values(r.cycleReasons).reduce((a,b)=>a+b,0),331);
 assert.equal(r.byKind["watch-guide"],1);assert.equal(r.byKind["instant-classic"],1);
 assert.ok(r.byKind["player-spotlight"]>=1);
 const start=fixture(0).now;
 for(const p of r.posts){const m=(Date.parse(p.at)-start)/60000;assert.ok(m<205||m>=210);if(["must-tune-in","player-spotlight"].includes(p.kind))assert.ok(m<180||m>=184)}
});
