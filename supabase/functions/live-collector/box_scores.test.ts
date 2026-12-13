import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeBoxes} from "./box_scores.ts";
const g={id:1,date:"2026-12-13",period:4,home_team:{id:2},visitor_team:{id:3},home_team_score:50,visitor_team_score:40};
const p=(id:number,pts:number)=>({player:{id,first_name:"Example",last_name:"Player"},pts,reb:5,ast:5,stl:0,blk:0,fg3m:0});
const b={date:g.date,period:4,status_state:"in_progress",home_team_score:50,visitor_team_score:40,home_team:{id:2,players:[p(4,50)]},visitor_team:{id:3,players:[p(5,40)]}};
test("documented no-id box matches exact date, teams, period and scores",()=>{const r=normalizeBoxes({data:[b]},[g]);assert.equal(r.games.length,1);assert.equal(r.games[0].players[0].pts,50);assert.equal("on_court" in r.games[0].players[0],false)});
test("reject ambiguous, mismatched and partial boxes",()=>{for(const data of [[b,b],[{...b,id:99}],[{...b,period:3}],[{...b,date:"2026-12-12"}],[{...b,status_state:"final"}],[{...b,home_team:{id:2,players:[p(4,49)]}}]])assert.equal(normalizeBoxes({data},[g]).games.length,0)});
test("malformed endpoint response degrades safely",()=>{assert.equal(normalizeBoxes(null,[g]).status,"invalid");assert.equal(normalizeBoxes({data:[]},[g]).games.length,0)});
