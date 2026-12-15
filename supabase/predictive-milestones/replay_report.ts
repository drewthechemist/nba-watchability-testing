// Aggregate per-game replay metrics without retaining entire season in memory.
import {backtest,type Game} from "./backtest.ts";
const totals=[50,60,70].map(target=>({target,eligible:0,achieved:0,alerts:0,trueAlerts:0,falseAlerts:0,missed:0,leadSamples:0,leadSum:0}));
let games=0;const ids=new Set<number>();
const input=await Deno.open(Deno.args[0],{read:true});
let pending="";
function consume(line:string){
 if(!line.trim())return;
 const game:Game=JSON.parse(line);
 if(ids.has(game.game_id))throw Error("duplicate game");
 ids.add(game.game_id);games++;
 for(const [i,r] of backtest([game]).entries()){
  const a=totals[i];a.eligible+=r.eligible;a.achieved+=r.achieved;a.alerts+=r.alerts;a.trueAlerts+=r.trueAlerts;a.falseAlerts+=r.falseAlerts;a.missed+=r.missed;a.leadSamples+=r.leadSamples;a.leadSum+=(r.meanLeadMinutes??0)*r.leadSamples;
 }
}
for await(const chunk of input.readable.pipeThrough(new TextDecoderStream())){pending+=chunk;let end:number;while((end=pending.indexOf("\n"))>=0){consume(pending.slice(0,end));pending=pending.slice(end+1)}}
consume(pending);if(!games)throw Error("empty replay");
console.log(JSON.stringify({games,metrics:totals.map(({leadSum,...a})=>({...a,precision:a.alerts?a.trueAlerts/a.alerts:null,recall:a.achieved?a.trueAlerts/a.achieved:null,meanLeadMinutes:a.leadSamples?leadSum/a.leadSamples:null})),limitations:"Scoring-only game-clock simulation; not live wall-clock performance."},null,2));
