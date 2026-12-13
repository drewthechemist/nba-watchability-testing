import {test} from "node:test";
import assert from "node:assert/strict";
import {urgencyChallenger} from "./urgency_challenger.ts";
import {combineSignals} from "./probability_intelligence.ts";
test("ordinary first-quarter tie no longer outranks competitive third quarter",()=>{assert.equal(urgencyChallenger(74.2,1,360,0),56);assert.equal(urgencyChallenger(69.1,3,360,4),69.1)});
test("preserve late-game ratings and independent achievement floor",()=>{assert.equal(urgencyChallenger(95,4,60,2),95);assert.equal(urgencyChallenger(95,5,90,2),95);assert.equal(combineSignals(urgencyChallenger(74.2,1,360,0)!,0,0,0,98),98)});
test("valid bounds, invalid inputs, time monotonic cap",()=>{for(let p=1;p<=6;p++)for(let m=0;m<=30;m++){let prev=0;for(let t=p>4?300:720;t>0;t-=10){const r=urgencyChallenger(78,p,t,m)!;assert.ok(r>=prev&&r<=78);prev=r}}assert.equal(urgencyChallenger(80,1,0,0),null)});
