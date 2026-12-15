// Frozen shortlist from 2023-24 training. Report on 2024-25 only.
import {backtest,type Game} from "./backtest.ts";
import {BASELINE,type ScoringPolicy} from "./achievements.ts";
const policies:{name:string;policy:ScoringPolicy}[]=[
 {name:"original",policy:BASELINE},
 {name:"high recall",policy:{min50:32,shrink:.65,margin:22,maxRate:2.5,nearGap:5,nearMinutes:2}},
 {name:"balanced",policy:{min50:32,shrink:.65,margin:15,maxRate:2.5,nearGap:5,nearMinutes:2}},
 {name:"early warning",policy:{min50:32,shrink:.65,margin:22,maxRate:2.5,nearGap:0,nearMinutes:2}}
];
const totals=policies.map(p=>({...p,achieved:0,alerts:0,trueAlerts:0,falseAlerts:0,missed:0,leadSamples:0,leadSum:0}));
const file=await Deno.open(Deno.args[0],{read:true});let pending="",games=0;const ids=new Set<number>();
function consume(line:string){
 if(!line.trim())return;const g:Game=JSON.parse(line);
 if(ids.has(g.game_id))throw Error("duplicate game");
 ids.add(g.game_id);games++;
 if(g.final.players.every(p=>p.pts<28))return;
 for(const a of totals){const r=backtest([g],a.policy)[0];a.achieved+=r.achieved;a.alerts+=r.alerts;a.trueAlerts+=r.trueAlerts;a.falseAlerts+=r.falseAlerts;a.missed+=r.missed;a.leadSamples+=r.leadSamples;a.leadSum+=(r.meanLeadMinutes??0)*r.leadSamples;}
}
for await(const chunk of file.readable.pipeThrough(new TextDecoderStream())){pending+=chunk;let end:number;while((end=pending.indexOf("\n"))>=0){consume(pending.slice(0,end));pending=pending.slice(end+1)}}
consume(pending);if(games<1169)throw Error("validation coverage below 95% of regular season");
console.log(JSON.stringify({games,metrics:totals.map(({leadSum,...a})=>({...a,precision:a.alerts?a.trueAlerts/a.alerts:null,recall:a.achieved?a.trueAlerts/a.achieved:null,meanLeadMinutes:a.leadSamples?leadSum/a.leadSamples:null})),limitations:"Scoring-only game-clock approximation; shortlist frozen before validation."},null,2));
