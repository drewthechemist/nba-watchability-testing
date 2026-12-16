import {evaluate50PointGame,type Tier} from "./shadow_outcomes.ts";
import type {ShadowStore} from "./shadow_storage.ts";
const tiers:Tier[]=["watch","high-confidence pursuit","imminent"];
const ratio=(a:number,b:number)=>b?a/b:null;
export function summarizeShadowMetrics(store:ShadowStore,now:number,windowSeconds=7*86400){
 if(!Number.isFinite(now)||!Number.isFinite(windowSeconds)||windowSeconds<=0)throw Error("invalid reporting window");
 const grouped=new Map<number,typeof store.observations>();
 for(const o of store.observations){const list=grouped.get(o.game_id)||[];list.push(o);grouped.set(o.game_id,list);}
 let hits=0,falseAlarms=0,misses=0,unobserved=0,noAlerts=0,games=0,partialGames=0;
 const lead:number[]=[];
 const byTier=Object.fromEntries(tiers.map(t=>[t,{hits:0,falseAlarms:0}])) as Record<Tier,{hits:number;falseAlarms:number}>;
 const resolved=new Set<number>();
 for(const f of store.finals){
  if(f.observed_at>now)throw Error("future final");
  if(resolved.has(f.game_id))throw Error("duplicate final");
  resolved.add(f.game_id);
  if(f.observed_at<now-windowSeconds)continue;
  games++;if(f.coverage==="partial")partialGames++;
  const evaluated=evaluate50PointGame(f.game_id,[...(grouped.get(f.game_id)||[])].sort((a,b)=>a.observed_at-b.observed_at),f);
  for(const r of evaluated.results){
   switch(r.outcome){
    case "hit":hits++;if(r.observed_lead_minutes!==null)lead.push(r.observed_lead_minutes);break;
    case "false_alarm":falseAlarms++;break;
    case "missed":misses++;break;
    case "unobserved":unobserved++;break;
    case "no_alert":noAlerts++;break;
   }
   const tier=r.first_alert?.tier;
   if(tier&&r.outcome==="hit")byTier[tier].hits++;
   if(tier&&r.outcome==="false_alarm")byTier[tier].falseAlarms++;
  }
 }
 return {windowSeconds,games,partialGames,hits,falseAlarms,misses,unobserved,noAlerts,
 unresolvedGames:[...grouped.keys()].filter(id=>!resolved.has(id)).length,
 precision:ratio(hits,hits+falseAlarms),observedRecall:ratio(hits,hits+misses),
 conservativeRecall:ratio(hits,hits+misses+unobserved),
 sampledLeadCount:lead.length,meanSampledLeadUpperBound:ratio(lead.reduce((a,b)=>a+b,0),lead.length),
 byFirstAlertTier:tiers.map(t=>({tier:t,...byTier[t],precision:ratio(byTier[t].hits,byTier[t].hits+byTier[t].falseAlarms)}))};
}

export function combineShadowReports(reports:readonly ReturnType<typeof summarizeShadowMetrics>[],unresolvedGames:number,windowSeconds=7*86400){
 const sum=(k:"games"|"partialGames"|"hits"|"falseAlarms"|"misses"|"unobserved"|"noAlerts"|"sampledLeadCount")=>reports.reduce((n,r)=>n+r[k],0);
 const hits=sum("hits"),falseAlarms=sum("falseAlarms"),misses=sum("misses"),unobserved=sum("unobserved"),sampledLeadCount=sum("sampledLeadCount");
 return {windowSeconds,games:sum("games"),partialGames:sum("partialGames"),hits,falseAlarms,misses,unobserved,noAlerts:sum("noAlerts"),unresolvedGames,
 precision:ratio(hits,hits+falseAlarms),observedRecall:ratio(hits,hits+misses),conservativeRecall:ratio(hits,hits+misses+unobserved),
 sampledLeadCount,meanSampledLeadUpperBound:ratio(reports.reduce((n,r)=>n+(r.meanSampledLeadUpperBound??0)*r.sampledLeadCount,0),sampledLeadCount),
 byFirstAlertTier:tiers.map(tier=>{const counts=reports.flatMap(r=>r.byFirstAlertTier.filter(t=>t.tier===tier));const hits=counts.reduce((n,t)=>n+t.hits,0),falseAlarms=counts.reduce((n,t)=>n+t.falseAlarms,0);return {tier,hits,falseAlarms,precision:ratio(hits,hits+falseAlarms)};})};
}
