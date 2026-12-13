import {test} from "node:test";
import assert from "node:assert/strict";
import {selectPlays} from "./play_selection.ts";
const row=(id:number,extra={})=>({game_id:id,matchup:"AAA @ BBB",period:4,clock:"Q4 5:00",home_score:110,away_score:80,score:20,reasons:[],critical:false,...extra});
test("prioritize critical and close games while reserving exploration",()=>{const r=selectPlays([row(1),row(2,{critical:true,score:95}),row(3,{away_score:106}),row(4)],{},100,10000,3);assert.deepEqual(r.map(x=>x.game_id),[2,3,1])});
test("respect cooldown and low budget",()=>{assert.equal(selectPlays([row(1,{critical:true})],{"1":95},100,10000,3).length,0);assert.equal(selectPlays([row(1)],{},100,1000,3).length,0);assert.equal(selectPlays([row(1,{critical:true})],{"1":85},100,4000,3).length,0)});
test("hard batch limit and duplicate suppression",()=>{const rows=Array.from({length:15},(_,i)=>row(i+1,{critical:true}));const r=selectPlays([...rows,rows[0]],{},100,30000,3);assert.equal(r.length,3);assert.equal(new Set(r.map(x=>x.game_id)).size,3)});

test("optional allowance is mandatory and bounds batch size",()=>{const rows=Array.from({length:15},(_,i)=>row(i+1,{critical:true}));assert.equal(selectPlays(rows,{},100,30000).length,0);assert.equal(selectPlays(rows,{},100,30000,1).length,1);assert.equal(selectPlays(rows,{},100,30000,-1).length,0)});
