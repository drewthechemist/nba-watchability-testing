// Training-season grid search only. Never select thresholds on independent test data.
import {backtest,type Game} from "./backtest.ts";
import {BASELINE,type ScoringPolicy} from "./achievements.ts";
const policies:ScoringPolicy[]=[BASELINE];
for(const min50 of [28,30,32,34])for(const shrink of [.65,.8,.95])for(const margin of [15,22])for(const nearGap of [0,5])policies.push({min50,shrink,margin,maxRate:2.5,nearGap,nearMinutes:2});
const totals=policies.map(policy=>({policy,achieved:0,alerts:0,trueAlerts:0,falseAlerts:0,missed:0,leadSamples:0,leadSum:0}));
const file=await Deno.open(Deno.args[0],{read:true});let pending="",games=0;const ids=new Set<number>();
function consume(line:string){
 if(!line.trim())return;const game:Game=JSON.parse(line);if(ids.has(game.game_id))throw Error("duplicate game");ids.add(game.game_id);games++;
 // Games with no player ever reaching the lowest candidate threshold cannot generate any candidate alert.
 // Their outcomes also cannot contain a 50-point achievement.
 if(game.final.players.every(p=>p.pts<28))return;
 for(const a of totals){const r=backtest([game],a.policy)[0];a.achieved+=r.achieved;a.alerts+=r.alerts;a.trueAlerts+=r.trueAlerts;a.falseAlerts+=r.falseAlerts;a.missed+=r.missed;a.leadSamples+=r.leadSamples;a.leadSum+=(r.meanLeadMinutes??0)*r.leadSamples;}
}
for await(const chunk of file.readable.pipeThrough(new TextDecoderStream())){pending+=chunk;let end:number;while((end=pending.indexOf("\n"))>=0){consume(pending.slice(0,end));pending=pending.slice(end+1)}}consume(pending);if(!games)throw Error("empty replay");
const results=totals.map(({leadSum,...a})=>({...a,precision:a.alerts?a.trueAlerts/a.alerts:0,recall:a.achieved?a.trueAlerts/a.achieved:0,meanLeadMinutes:a.leadSamples?leadSum/a.leadSamples:0}));
const baseline=results[0];if(games!==1227||baseline.alerts!==40||baseline.trueAlerts!==14||baseline.achieved!==20)throw Error("baseline reproduction failed");
const ranked=results.slice().sort((a,b)=>{const meets=(r:typeof a)=>Number(r.precision>=.6&&r.recall>=.8&&r.meanLeadMinutes>=8);const utility=(r:typeof a)=>2*r.precision*r.recall/Math.max(.00001,r.precision+r.recall);return meets(b)-meets(a)||utility(b)-utility(a)||b.meanLeadMinutes-a.meanLeadMinutes;});
console.log(JSON.stringify({games,policies:policies.length,baseline,qualifying:ranked.filter(r=>r.precision>=.6&&r.recall>=.8&&r.meanLeadMinutes>=8).length,top:ranked.slice(0,10),all:ranked},null,2));
