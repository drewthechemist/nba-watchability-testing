import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzePlays,clockDiagnostics} from "./play_intelligence.ts";
const row={game_id:1,matchup:"AAA @ BBB",period:4,clock:"Q4 4:00",home_score:108,away_score:100,score:60,reasons:[],critical:false};
const play=(order:number,clock:string,home_score:number,away_score:number)=>({game_id:1,order,period:4,clock,home_score,away_score});
const data=[play(1,"6:00",100,100),play(2,"5:30",103,100),play(3,"5:00",106,100),play(4,"4:00",108,100)];
test("detect verified unanswered run",()=>{const r=analyzePlays({data},row,100,101);assert.equal(r.valid,true);assert.equal(r.run?.points,8);assert.equal(r.bonus,8)});
test("reject stale, mismatched and out-of-order plays",()=>{assert.equal(analyzePlays({data},row,100,131).valid,false);assert.equal(analyzePlays({data}, {...row,home_score:109},100,101).valid,false);assert.equal(analyzePlays({data:[data[1],data[0],...data.slice(2)]},row,100,101).valid,false)});
test("lead changes across ties count only reversals",()=>{const d=[play(1,"6:00",100,99),play(2,"5:40",100,101),play(3,"5:20",101,101),play(4,"5:00",103,101),play(5,"4:40",103,104)];const r=analyzePlays({data:d},{...row,home_score:103,away_score:104},100,101);assert.equal(r.lead_changes,3);assert.equal(r.bonus,6)});

test("rejection diagnostics preserve zero bonus",()=>{
 const cases=[
 [{data}, {...row,clock:"bad"},"scoreboard_clock"],
 [{data:[]},row,"empty_plays"],
 [{data:[{...data[0],game_id:2}]},row,"game_identity"],
 [{data:[data[1],data[0]]},row,"play_order"],
 [{data:[data[0],{...data[1],home_score:99}]},row,"score_mismatch"],
 [{data:[data[0],{...data[1],clock:"6:01"}]},row,"no_reconciled_suffix"],
 [{data}, {...row,home_score:109},"score_mismatch"],
 [{data}, {...row,clock:"Q4 4:01"},"plays_ahead"],
 [{data}, {...row,clock:"Q4 2:59"},"plays_behind"]
 ] as const;
 for(const [raw,r,code] of cases){const x=analyzePlays(raw,r,100,101);assert.equal(x.rejection,code);assert.equal(x.valid,false);assert.equal(x.bonus,0);assert.deepEqual(x.reasons,[]);}
});

test("old corrections do not invalidate independently verified recent runs",()=>{
 const d=[play(1,"8:00",99,100),play(2,"7:50",98,100),...data.map(p=>({...p,order:p.order+2}))];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,true);assert.equal(x.bonus,8);assert.equal(x.run?.points,8);
});
test("correction resets accumulated scoring run",()=>{
 const d=[play(1,"6:00",100,100),play(2,"5:30",109,100),play(3,"5:00",107,100),play(4,"4:00",108,100)];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,true);assert.equal(x.run?.points,1);assert.equal(x.bonus,0);assert.equal(x.lead_changes,0);
});
test("last correction alone cannot produce a momentum alert",()=>{
 const d=[play(1,"6:00",100,100),play(2,"5:00",110,100),play(3,"4:00",108,100)];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,true);assert.equal(x.run,null);assert.equal(x.bonus,0);
});
test("correction never bypasses exact scoreboard reconciliation",()=>{
 const d=[play(1,"6:00",110,100),play(2,"4:00",108,100)];
 assert.equal(analyzePlays({data:d},{...row,home_score:109},100,101).rejection,"score_mismatch");
});

test("a scoring delta crossing the three-minute boundary is not counted",()=>{
 const d=[play(1,"8:00",98,100),play(2,"6:00",100,100),play(3,"5:30",103,100),play(4,"5:00",106,100),play(5,"4:00",108,100)];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,true);assert.equal(x.run?.points,8);
});

test("diagnostics identify repeated reversal by game and order while clean suffix reconciles",()=>{
 const d=[play(1,"8:00",99,100),play(2,"8:10",99,100),...data.map(p=>({...p,order:p.order+2}))];
 const result=clockDiagnostics({data:d},row)!;
 assert.equal(result.clock_reversal_count,1);assert.deepEqual(result.reversals,[{previous_order:1,order:2,previous_period:4,period:4,previous_clock:"8:00",clock:"8:10",backward_seconds:10}]);
 assert.equal(result.game_id,1);assert.equal(analyzePlays({data:d},row,100,101).valid,true);
});
test("diagnostic samples bounded and invalid clock text not retained",()=>{
 const d=Array.from({length:40},(_,i)=>({...play(i,i%2?"8:10":"8:00",100,100),description:"private event text"}));
 const result=clockDiagnostics({data:[...d,play(40,"invalid raw text",100,100)]},row)!;
 assert.equal(result.clock_reversal_count,20);assert.equal(result.reversals.length,8);assert.equal(result.invalid_clocks,1);assert.equal(JSON.stringify(result).includes("private event text"),false);assert.equal(JSON.stringify(result).includes("invalid raw text"),false);
});

test("backdated previous quarter is quarantined until high water is reached",()=>{
 const d=[play(1,"8:00",98,100),{...play(2,"4:30",80,90),period:3},...data.map(p=>({...p,order:p.order+2}))];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,true);assert.equal(x.run?.points,8);
});
test("backdated tail cannot authorize stale or fabricated momentum",()=>{
 const d=[...data,play(5,"7:12",108,100)];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,false);assert.equal(x.bonus,0);
});
test("no scoring transitions bridge quarantined events",()=>{
 const d=[play(1,"6:00",100,100),play(2,"5:30",103,100),play(3,"9:00",99,100),play(4,"5:00",107,100),play(5,"4:00",108,100)];
 const x=analyzePlays({data:d},row,100,101);assert.equal(x.valid,true);assert.equal(x.run?.points,1);assert.equal(x.bonus,0);
});
test("unparseable tail is not silently accepted",()=>{
 const x=analyzePlays({data:[...data,play(5,"invalid",108,100)]},row,100,101);assert.equal(x.valid,false);assert.equal(x.bonus,0);
});
test("overtime and short clock formats reconcile",()=>{
 const d=[{...play(1,":09.5",108,100),period:5}];
 assert.equal(analyzePlays({data:d},{...row,period:5,clock:"OT 9.5"},100,101).valid,true);
});
