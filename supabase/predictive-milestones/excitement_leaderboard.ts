import {evaluateOpportunities} from "./excitement_opportunities.ts";
import {compareTrajectories} from "./excitement_compare.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
export function wilson(hits:number,n:number){
 if(!Number.isInteger(hits)||!Number.isInteger(n)||n<=0||hits<0||hits>n)return null;
 const z=1.959963984540054,p=hits/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
 return {lower:Math.max(0,c-r),upper:Math.min(1,c+r)};
}
export function buildLeaderboard(rows:ExcitementSample[]){
 const report=compareTrajectories(rows);
 const champion=report.models[0];
 const opportunities=evaluateOpportunities(rows);
 return {version:"trajectory-leaderboard-v3",visibility:"private",observations:report.observations,games:report.games,invalid:report.invalid,opportunity_metrics:{observed_crossings:opportunities.observed_crossings,eligible_crossings:opportunities.eligible_crossings,excluded_crossings:opportunities.excluded_crossings},
 models:report.models.map(m=>{
 const es=report.episodes.filter(e=>e.forecast.model===m.model);
 const resolved=es.filter(e=>e.status==="hit"||e.status==="miss");
 const resolvedGames=new Set(resolved.map(e=>e.forecast.game_id)).size;
 const n=m.hits+m.misses,interval=wilson(m.hits,n);
 const periodBreakdown=[1,2,3,4,5,6,7,8].map(period=>{
 const p=es.filter(e=>e.period===period);return {period,episodes:p.length,hits:p.filter(e=>e.status==="hit").length,misses:p.filter(e=>e.status==="miss").length,censored:p.filter(e=>e.status==="censored").length,pending:p.filter(e=>e.status==="pending").length};
 }).filter(p=>p.episodes);
 return {...m,opportunity_metrics:opportunities.models.find(o=>o.model===m.model),resolved:n,resolved_games:resolvedGames,precision_interval_descriptive:interval,periodBreakdown,role:m.model===champion.model?"champion":"challenger",sample_gate:n>=200&&resolvedGames>=50?"met":"insufficient",promotion:"blocked",promotion_blockers:["independent_holdout_not_certified","game_clustered_uncertainty_not_evaluated","missed_opportunity_holdout_not_certified",...(n<200||resolvedGames<50?["insufficient_resolved_sample"]:[])]};
 }),notes:["Wilson intervals are descriptive only; episodes within games are correlated.","No automatic promotion or public rating change."]};
}
