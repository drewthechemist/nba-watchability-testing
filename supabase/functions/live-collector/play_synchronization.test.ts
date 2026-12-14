import {test} from "node:test";import assert from "node:assert/strict";import {synchronizePlays} from "./play_synchronization.ts";
const row={game_id:1,matchup:"AAA @ BBB",period:4,clock:"Q4 4:00",home_score:108,away_score:100,score:60,reasons:[],critical:false};
const p=(order:number,clock:string,home_score:number)=>({game_id:1,order,period:4,clock,home_score,away_score:100,scoring_play:order!==1,wallclock:new Date((100+order*5)*1000).toISOString()});
const clean=[p(1,"6:00",100),p(2,"5:30",103),p(3,"5:00",106),p(4,"4:00",108)];
const run=(data:unknown[],r=row)=>synchronizePlays({data},r,100,101);
test("clock-fenced ahead tail recovers verified run",()=>{const r=run([...clean,p(5,"3:55",110)]);assert.equal(r.valid,true);assert.equal(r.buffered,true);assert.equal(r.bonus,8);assert.equal(r.trimmed,1);});
test("no score searching inside same-clock events",()=>{const r=run([...clean,p(5,"4:00",110),p(6,"3:55",112)]);assert.equal(r.valid,false);assert.equal(r.bonus,0);});
test("backdated event after cutoff blocks buffering",()=>{const r=run([...clean,p(5,"3:55",110),p(6,"4:05",108)]);assert.equal(r.reason,"ambiguous_buffer");});
test("long wall gap rejected",()=>{const r=run([...clean,{...p(5,"3:55",110),wallclock:new Date(200000).toISOString()}]);assert.equal(r.reason,"buffer_wall_gap");});
test("future period rejected",()=>{const r=run([...clean,{...p(5,"5:00",110),period:5}]);assert.equal(r.reason,"buffer_clock_gap");});
test("full identity validated even in discarded tail",()=>{assert.equal(run([...clean,{...p(5,"3:55",110),game_id:2}]).reason,"identity_order_or_score");});
test("no buffering necessary for clean sequence",()=>{const r=run(clean);assert.equal(r.valid,true);assert.equal(r.buffered,false);assert.equal(r.bonus,8);});
test("stale request rejected",()=>{assert.equal(synchronizePlays({data:clean},row,100,131).reason,"stale");});

test("wall limit sensitivity does not change exact score gate",()=>{const data=[...clean,{...p(5,"3:55",110),wallclock:new Date(160000).toISOString()}];assert.equal(synchronizePlays({data},row,100,101,30).valid,false);assert.equal(synchronizePlays({data},row,100,101,45).valid,true);assert.equal(synchronizePlays({data},{...row,home_score:109},100,101,90).valid,false);});
test("unsupported limits fail closed",()=>{assert.equal(synchronizePlays({data:clean},row,100,101,120).reason,"invalid_wall_limit");});
test("longer wall limits never relax game clock bounds",()=>{assert.equal(synchronizePlays({data:[...clean,p(5,"3:20",110)]},row,100,101,90).reason,"buffer_clock_gap");});
