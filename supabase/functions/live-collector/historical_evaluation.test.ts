import {test} from "node:test";
import assert from "node:assert/strict";
import {evaluate,scoreObservation} from "./historical_evaluation.ts";
const o=(game_id:number,at:number,period:number,remaining:number,home_score:number,away_score:number)=>({game_id,at,period,remaining,home_score,away_score});
test("chronological paired evaluation changes early-game preference",()=>{const a=[],b=[];for(let t=0;t<=180;t+=30){a.push(o(1,t,1,360-t,20,20));b.push(o(2,t,3,360-t,80,76));}const r=evaluate([...a,...b]);assert.equal(r.checkpoints,3);assert.equal(r.changed,3);assert.equal(r.base_future,0);assert.equal(r.challenger_future,0)});
test("future observations cannot change earlier scores",()=>{const first=o(1,0,1,360,20,20);const a=scoreObservation(first);evaluate([first,o(1,30,1,330,25,20)]);assert.deepEqual(scoreObservation(first),a)});
test("reject unordered and corrected streams, exclude missing future coverage",()=>{assert.throws(()=>evaluate([o(1,30,1,330,20,20),o(1,0,1,360,20,20)]));assert.equal(evaluate([o(1,0,1,360,20,20),o(2,0,3,360,80,76)]).checkpoints,0)});

test("paired results reconcile and expose insufficient future coverage",()=>{
 const a=[],b=[];for(let t=0;t<=180;t+=30){a.push(o(1,t,1,360-t,20,20));b.push(o(2,t,3,360-t,80,76));}
 const r=evaluate([...a,...b]);assert.equal(r.eligible,7);assert.equal(r.excluded_future,4);assert.equal(r.checkpoints,3);
 assert.equal(r.paired_wins+r.paired_losses+r.paired_ties,r.checkpoints);
 assert.equal(r.paired_wins-r.paired_losses,r.challenger_future-r.base_future);
});
test("paired evaluation reconciles a stream entering a critical late-game situation",()=>{
 const a=[],b=[];for(let t=0;t<=180;t+=30){a.push(o(1,t,1,360-t,20,20));b.push(o(2,t,t<60?3:4,t<60?30-t/2:150-t/2,80,76+(t>=90?2:0)));}
 const r=evaluate([...a,...b]);assert.ok(r.checkpoints>0);
 assert.equal(r.eligible,r.checkpoints+r.excluded_future);
 assert.equal(r.paired_wins-r.paired_losses,r.challenger_future-r.base_future);
});
