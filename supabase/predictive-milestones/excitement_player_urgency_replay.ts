import {embeddedBoxClock} from "./excitement_box_clock.ts";
import {milestoneUrgency,type ClockedObservation,type MilestoneCategory} from "./excitement_player_urgency.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
import {adaptPlayerBox} from "./player_forecast_adapter.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";
type Box={game_id:number;game_date:string;observed_at:number;box:unknown};
type Profile={as_of:string;through:string;players:Record<string,AllAroundBaseline>};
type Alert=NonNullable<ReturnType<typeof milestoneUrgency>>;
export function replayUrgency(gameRows:ExcitementSample[],boxes:Box[],profiles:Profile[],mode:"legacy"|"embedded_preferred"="legacy"){
 const profile=new Map(profiles.map(p=>[p.as_of,p]));
 if(profile.size!==profiles.length||profiles.some(p=>!p.through||p.through>=p.as_of))throw Error("Invalid profile chronology");
 const games=new Map<number,ExcitementSample[]>(),freq=new Map<string,number>(),bf=new Map<string,number>();
 const key=(id:number,at:number)=>id+":"+at;
 for(const g of gameRows){const k=key(g.game_id,g.at);freq.set(k,(freq.get(k)||0)+1);}
 for(const g of gameRows.slice().sort((a,b)=>a.at-b.at)){
 if(!Number.isFinite(g.at)||!Number.isFinite(g.elapsed)||!Number.isSafeInteger(g.game_id)||g.game_id<=0)continue;
 const h=games.get(g.game_id)||[];
 // Keep pause and duplicate markers to prevent joining across them.
 h.push({...g,paused:g.paused||freq.get(key(g.game_id,g.at))!==1});games.set(g.game_id,h);
 }
 for(const b of boxes){const k=key(b.game_id,b.observed_at);bf.set(k,(bf.get(k)||0)+1);}
 const histories=new Map<string,ClockedObservation[]>(),latest=new Map<string,ClockedObservation>(),alerts=new Map<string,{alert:Alert;status:"pending"|"hit"|"miss"|"censored";lead:number|null}>();
 const cursors=new Map<number,number>();let matched=0,unmatched=0,invalid=0,embedded_matches=0,fallback_matches=0;
 const sources={embedded_only:0,both:0,prior_only:0,neither:0};
 const censor=(prefix:string)=>{for(const [k,a] of alerts)if(k.startsWith(prefix)&&a.status==="pending")a.status="censored";};
 for(const b of boxes.slice().sort((a,b)=>a.observed_at-b.observed_at||a.game_id-b.game_id)){
 const prefix=b.game_id+":",g=games.get(b.game_id)||[];
 let i=cursors.get(b.game_id)??-1;while(i+1<g.length&&g[i+1].at<=b.observed_at)i++;cursors.set(b.game_id,i);
 const embedded=mode==="embedded_preferred"?embeddedBoxClock(b.box,b.game_id,b.observed_at):null;
 const rows=bf.get(key(b.game_id,b.observed_at))===1?adaptPlayerBox(b.box,b.game_id,b.observed_at):[];
 if(!rows.length){invalid++;censor(prefix);for(const k of histories.keys())if(k.startsWith(prefix))histories.delete(k);continue;}
 const usable=(c:ExcitementSample|null|undefined)=>c && !c.paused &&
   c.at<=b.observed_at && b.observed_at-c.at<=15 &&
   rows.every(p=>p.period===c.period) ? c : null;
 const sameResponse=usable(embedded),prior=usable(g[i]);
 if(mode==="embedded_preferred"){
   sources[sameResponse ? (prior?"both":"embedded_only") : (prior?"prior_only":"neither")]++;
 }
 const clock=sameResponse??prior;
 if(!clock){unmatched++;continue;}
 matched++;if(sameResponse)embedded_matches++;else fallback_matches++;
 for(const p of rows){

 const k=prefix+p.player_id+":",x={player:p,game:clock},prev=latest.get(k);
 if(prev&&(p.at-prev.player.at>120||clock.elapsed<prev.game.elapsed||clock.period!==prev.game.period||p.team_id!==prev.player.team_id||p.minutes<prev.player.minutes||p.points<prev.player.points||p.rebounds<prev.player.rebounds||p.assists<prev.player.assists)){censor(k);histories.delete(k);}
 if(prev&&clock.at<=prev.game.at)continue;
 latest.set(k,x);
 const h=[...(histories.get(k)||[]),x].filter(z=>p.at-z.player.at<=480).slice(-128);histories.set(k,h);
 for(const [ak,a] of alerts){
 if(!ak.startsWith(k)||a.status!=="pending")continue;
 const dt=clock.elapsed-a.alert.game_elapsed;
 if(dt<0||clock.period!==Math.floor((a.alert.game_elapsed-0.001)/720)+1){a.status="censored";continue;}
 if(p[a.alert.category]>=a.alert.target){a.lead=dt;a.status=dt<=a.alert.estimated_game_seconds?"hit":"censored";}
 else if(dt>=a.alert.estimated_game_seconds)a.status="miss";
 }
 const base=profile.get(b.game_date)?.players[String(p.player_id)];
 if(!base||base.games<10)continue;
 const targets:[MilestoneCategory,number][]=[["points",Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4))]];
 if(base.rebounds_per_game>=3)targets.push(["rebounds",Math.ceil(Math.max(base.rebounds_per_game+4,base.rebounds_per_game*1.5))]);
 if(base.assists_per_game>=3)targets.push(["assists",Math.ceil(Math.max(base.assists_per_game+4,base.assists_per_game*1.5))]);
 for(const [category,target] of targets){const ak=k+category+":"+target;if(alerts.has(ak))continue;const a=milestoneUrgency(h,category,target,p.at);if(a)alerts.set(ak,{alert:a,status:"pending",lead:null});}
 }
 }
 for(const a of alerts.values())if(a.status==="pending")a.status="censored";
 const predictions=[...alerts.values()];
 const summarize=(rows:typeof predictions)=>{const hits=rows.filter(a=>a.status==="hit").length,misses=rows.filter(a=>a.status==="miss").length,observed=rows.filter(a=>a.lead!==null);return {forecasts:rows.length,hits,misses,censored:rows.length-hits-misses,precision:hits+misses?hits/(hits+misses):null,observed_crossings:observed.length,observed_crossing_mae_seconds:observed.length?observed.reduce((n,a)=>n+Math.abs(a.lead!-a.alert.estimated_game_seconds),0)/observed.length:null};};
 return {version:mode==="legacy"?"milestone-urgency-replay-v1":"milestone-urgency-replay-v2",clock_mode:mode,source_overlap:mode==="embedded_preferred"?sources:null,embedded_matches,fallback_matches,visibility:"private",promotion:"blocked",matched_boxes:matched,unmatched_boxes:unmatched,invalid_boxes:invalid,overall:summarize(predictions),categories:Object.fromEntries((["points","rebounds","assists"] as const).map(c=>[c,summarize(predictions.filter(a=>a.alert.category===c))])),scope:"first alert per player-game-category-target; backward clock join within 15 seconds; observed crossing time is an upper bound, not exact event time; crossings first observed after deadline are censored unless a prior below-target observation established a miss",predictions};
}
