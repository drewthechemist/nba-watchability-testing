import {test} from "node:test";
import assert from "node:assert/strict";
import {mergeAchievements} from "./merge_achievements.ts";
const row={game_id:1,matchup:"AAA @ BBB",score:20,period:4,clock:"Q4 5:00",home_score:110,away_score:80,reasons:[],critical:false};
const sample=(pts:number,at:number)=>({game_id:1,observed_at:at,period:4,home_score:110,away_score:80,players:[{player_id:1,name:"Example Player",pts,reb:5,ast:5,stl:0,blk:0,fg3m:5}]});
test("synchronized achievement changes order",()=>{const r=mergeAchievements([row,{...row,game_id:2,score:85}],{"1":{current:sample(60,100),previous:sample(58,90)}},101);assert.equal(r[0].game_id,1);assert.equal(r[0].score,96)});
test("mismatch, stale or absent history preserves base ranking",()=>{for(const h of [{},{"1":{current:{...sample(60,100),home_score:111},previous:sample(58,90)}},{"1":{current:sample(60,60),previous:sample(58,50)}}])assert.equal(mergeAchievements([row],h,101)[0].score,20)});
