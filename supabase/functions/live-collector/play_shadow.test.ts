import {test} from "node:test";import assert from "node:assert/strict";import {shadowPlay} from "./play_shadow.ts";import {collectPlays} from "./play_collection.ts";
const row={game_id:1,matchup:"AAA @ BBB",period:4,clock:"Q4 4:00",home_score:108,away_score:100,score:90,reasons:[],critical:true};
const p=(order:number,clock:string,home_score:number)=>({game_id:1,order,period:4,clock,home_score,away_score:100,scoring_play:order!==1,wallclock:new Date((100+order*5)*1000).toISOString()});
const data=[p(1,"6:00",100),p(2,"5:30",103),p(3,"5:00",106),p(4,"4:00",108),p(5,"3:55",110)];
test("shadow reports offset but never changes stored signal",async()=>{let calls=0;const r=await collectPlays([row],{},10000,1,{now:()=>130,admit:async()=>true,fetchPlays:async()=>{calls++;return {data}}});assert.equal(calls,1);assert.equal(r.status,"unmatched");assert.equal(r.history["1"].bonus,0);assert.equal("shadow" in r?r.shadow?.bonus:null,8);});
test("persistent offset remains diagnostic and cannot override score mismatch",()=>{const r=shadowPlay({data},{...row,home_score:107},129,130);assert.equal(r.accepted,false);assert.equal(r.bonus,0);assert.equal("home_offset" in r?r.home_offset:null,3);});
test("shadow metadata excludes event descriptions",()=>{const r=shadowPlay({data:data.map(p=>({...p,description:"raw text"}))},row,129,130);assert.equal(JSON.stringify(r).includes("raw text"),false);});
