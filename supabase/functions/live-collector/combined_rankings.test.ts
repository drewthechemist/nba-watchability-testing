import {test} from "node:test";
import assert from "node:assert/strict";
import {combinedRankings} from "./combined_rankings.ts";
const row={game_id:1,matchup:"AAA @ BBB",period:4,clock:"Q4 4:00",home_score:108,away_score:100,score:72,reasons:["base"],critical:false};
const play={observed_at:100,attempted_at:99,period:4,home_score:108,away_score:100,bonus:8,reasons:["run"]};
test("overlapping momentum and plays never stack",()=>{
 const r=combinedRankings([row],[{...row,score:80,momentum_bonus:8,reasons:["base","surge"]}],{},{"1":play},101)[0];
 assert.equal(r.score,80);assert.deepEqual(r.reasons,["base","surge"]);
});
test("reject stale or mismatched plays and retain base score",()=>{
 for(const p of [{...play,observed_at:60},{...play,home_score:109},{...play,observed_at:102}])assert.deepEqual(combinedRankings([row],[],{},{"1":p},101)[0],row);
});
test("verified plays improve score while preserving public row shape",()=>{
 const r=combinedRankings([row],[],{},{"1":play},101)[0];assert.equal(r.score,80);assert.deepEqual(r.reasons,["base","run"]);assert.deepEqual(Object.keys(r).sort(),Object.keys(row).sort());
});
