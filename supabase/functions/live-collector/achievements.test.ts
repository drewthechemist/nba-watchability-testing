import {test} from "node:test";
import assert from "node:assert/strict";
import {achievements} from "./achievements.ts";
const row={game_id:1,matchup:"AAA @ BBB",score:20,period:4,clock:"Q4 5:00",home_score:110,away_score:80,reasons:[],critical:false};
const p=(pts:number,extra={})=>({player_id:1,name:"Example Player",pts,reb:5,ast:5,stl:0,blk:0,fg3m:5,...extra});
const box=(pts:number,at=100,extra={})=>({game_id:1,observed_at:at,players:[p(pts,extra)]});
test("recent 60 point performance rescues blowout without inventing critical flag",()=>{const r=achievements(row,box(60),box(58,90),100);assert.equal(r.score,96);assert.equal(r.critical,false);assert.equal(r.achievement_reasons[0],"Example Player: 60 points")});
test("unchanged or unknown involvement never boosts blowout",()=>{assert.equal(achievements(row,box(60),undefined,100).score,20);assert.equal(achievements(row,box(60),box(60,90),100).score,20)});
test("stale, wrong game, correction or invalid stats cannot create uplift",()=>{for(const b of [box(60,60),{...box(60),game_id:2},box(60,100,{fg3m:30})])assert.equal(achievements(row,b,box(58,90),100).score,20);assert.equal(achievements(row,box(60),box(62,90),100).score,20)});
test("floors do not stack or lower existing close finish",()=>{const r=achievements({...row,score:99,critical:true},box(60,100,{reb:10,ast:10}),box(58,90),100);assert.equal(r.score,99);assert.equal(r.achievement_floor,96);assert.equal(r.critical,true)});
test("approaching milestone requires evidence of recent involvement",()=>{assert.equal(achievements(row,box(48),box(46,90),100).score,80);assert.equal(achievements(row,box(48),undefined,100).score,20)});

test("scoring milestone boundaries with recent involvement",()=>{
 for(const [pts,floor] of [[44,0],[45,80],[49,80],[50,90],[59,90],[60,96],[69,96],[70,98]]){
  const r=achievements(row,box(pts),box(pts-1,90),100);
  assert.equal(r.achievement_floor,floor,"points="+pts);
 }
});
test("three-point and triple-double thresholds",()=>{
 for(const [made,floor] of [[7,0],[8,80],[9,80],[10,90]]){
  const r=achievements(row,box(36,100,{fg3m:made}),box(33,90,{fg3m:made-1}),100);
  assert.equal(r.achievement_floor,floor);
 }
 for(const [pts,reb,ast,stl,floor] of [[20,10,7,0,0],[20,10,8,0,65],[20,10,10,0,72],[30,10,10,0,84],[30,10,10,10,98]]){
  const r=achievements(row,box(pts,100,{reb,ast,stl,fg3m:0}),box(pts-1,90,{reb,ast,stl,fg3m:0}),100);
  assert.equal(r.achievement_floor,floor);
 }
});
test("completed achievements without recent involvement are capped in close games and excluded in blowouts",()=>{
 const close={...row,home_score:90,away_score:80,score:60};
 assert.equal(achievements(close,box(70),undefined,100).achievement_floor,75);
 assert.equal(achievements(row,box(70),undefined,100).achievement_floor,0);
 assert.equal(achievements({...close,home_score:95},box(70),undefined,100).achievement_floor,0);
});
test("freshness and previous observation boundaries",()=>{
 assert.equal(achievements(row,box(60,70),box(58,25),100).achievement_floor,96);
 assert.equal(achievements(row,box(60,69),box(58,25),100).achievement_floor,0);
 assert.equal(achievements(row,box(60,100),box(58,54),100).achievement_floor,0);
 assert.equal(achievements(row,box(60,100),box(58,100),100).achievement_floor,0);
});
test("approaching milestones are not promoted in first half",()=>{
 for(const period of [1,2])assert.equal(achievements({...row,period},box(48),box(46,90),100).achievement_floor,0);
});
