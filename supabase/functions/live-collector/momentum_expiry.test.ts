import test from "node:test";
import assert from "node:assert/strict";
import {momentum,type History} from "./momentum.ts";
const clock=(s:unknown)=>{const [m,v]=String(s).split(":").map(Number);return m*60+v};
const row=(a:number,b:number,c:string)=>({game_id:1,matchup:"ATL @ BOS",period:4,clock:c,away_score:a,home_score:b,score:70,reasons:[],critical:false});
test("unchanged polls cannot renew momentum",()=>{
 let history:History={};
 const update=(a:number,b:number,c:string,now:number)=>{const r=momentum([row(a,b,c)],history,now,clock);history=r.history;return r.rankings[0]};
 update(80,94,"8:00",0);
 assert.equal(update(94,96,"7:00",15).momentum_bonus,12);
 for(const now of [45,75,105])update(94,96,"7:00",now);
 const r=update(94,96,"7:00",106);
 assert.equal(r.momentum_bonus,0);assert.equal(r.score,70);
});
test("comeback reversed into blowout removes bonus",()=>{
 const a=momentum([row(80,94,"8:00")],{},0,clock);
 const b=momentum([row(94,96,"7:00")],a.history,15,clock);
 assert.equal(b.rankings[0].momentum_bonus,12);
 assert.equal(momentum([row(94,112,"6:00")],b.history,30,clock).rankings[0].momentum_bonus,0);
});
