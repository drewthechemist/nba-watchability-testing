// Offline chronological replay of normalized observations. No network calls.
import {achievements,BASELINE,type ScoringPolicy} from "./achievements.ts";
type Row=Parameters<typeof achievements>[0];
type Box=NonNullable<Parameters<typeof achievements>[1]>;
export type Observation={row:Row;box:Box;now:number};
export type Game={game_id:number;observations:Observation[];final:Box};
const targets=[50,60,70];
function elapsed(r:Row){const m=r.clock.replace(/^Q[1-4] +/,"").match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/);if(!m)throw Error("unsupported replay clock");return (r.period<=4?r.period*12:48+(r.period-4)*5)-Number(m[1]||0)-Number(m[2])/60;}
export function backtest(games:Game[],policy:ScoringPolicy=BASELINE){
 const totals=targets.map(target=>({target,eligible:0,achieved:0,alerts:0,trueAlerts:0,falseAlerts:0,missed:0,leadMinutes:[] as number[]}));
 const seen=new Set<number>();
 for(const g of games){
  if(seen.has(g.game_id)||g.final.game_id!==g.game_id||!g.observations.length)throw Error("invalid game");
  seen.add(g.game_id);
  const hits=new Map<string,number>(),reached=new Map<string,number>();
  const finalIds=new Set(g.final.players.map(p=>p.player_id));
  if(finalIds.size!==g.final.players.length||new Set(g.final.players.map(p=>p.name)).size!==g.final.players.length)throw Error("ambiguous final player identity");
  let prev:Box|undefined,last=-Infinity,lastElapsed=-Infinity;let history:Box[]=[];
  for(const o of g.observations){
   const t=elapsed(o.row);
   if(o.row.game_id!==g.game_id||o.box.game_id!==g.game_id||o.now<=last||t<lastElapsed||o.box.observed_at>o.now||o.now>=g.final.observed_at)throw Error("invalid chronology");
   if(new Set(o.box.players.map(p=>p.player_id)).size!==o.box.players.length||new Set(o.box.players.map(p=>p.name)).size!==o.box.players.length||o.box.players.some(p=>!finalIds.has(p.player_id)))throw Error("ambiguous observation identity");
   const result=achievements(o.row,o.box,prev,o.now,policy,history);
   for(const p of o.box.players)for(const target of targets){
    const key=p.player_id+":"+target;
    if(p.pts>=target&&!reached.has(key))reached.set(key,t);
    if(p.pts<target&&result.achievement_reasons.some(r=>r.startsWith(p.name+": ")&&new RegExp("(?:^| · |: )"+target+"-point game (?:watch|imminent|high-confidence pursuit)(?: · |$)").test(r))&&!hits.has(key))hits.set(key,t);
   }
   if(prev&&policy.persistSeconds){history.push(prev);history=history.filter(h=>o.now-h.observed_at<=policy.persistSeconds!);}
   prev=o.box;last=o.now;lastElapsed=t;
  }
  for(const p of g.final.players)for(const a of totals){
   const key=p.player_id+":"+a.target,hit=hits.get(key),reach=reached.get(key),achieved=p.pts>=a.target;
   a.eligible++;if(achieved)a.achieved++;
   if(hit!==undefined){a.alerts++;if(achieved){a.trueAlerts++;if(reach!==undefined&&reach>=hit)a.leadMinutes.push(reach-hit)}else a.falseAlerts++;}
   else if(achieved)a.missed++;
  }
 }
 return totals.map(({leadMinutes,...a})=>({...a,precision:a.alerts?a.trueAlerts/a.alerts:null,recall:a.achieved?a.trueAlerts/a.achieved:null,leadSamples:leadMinutes.length,meanLeadMinutes:leadMinutes.length?leadMinutes.reduce((s,n)=>s+n,0)/leadMinutes.length:null}));
}
if(import.meta.main){const games=JSON.parse(await Deno.readTextFile(Deno.args[0]));if(!Array.isArray(games)||!games.length)throw Error("nonempty historical replay required");console.log(JSON.stringify(backtest(games),null,2));}
