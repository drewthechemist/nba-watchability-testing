import {windows,observe,summarizeWindows,type WindowEvidence} from "./excitement_windows.ts";
import {embeddedBoxClock} from "./excitement_box_clock.ts";
import {milestoneUrgency,type ClockedObservation,type MilestoneCategory} from "./excitement_player_urgency.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
import {adaptPlayerBox} from "./player_forecast_adapter.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";
type Box={game_id:number;game_date:string;observed_at:number;box:unknown};
type Profile={as_of:string;through:string;players:Record<string,AllAroundBaseline>};
type Alert=NonNullable<ReturnType<typeof milestoneUrgency>>;
export function blendedSeconds(progress:number,elapsed:number,remaining:number,average:number,minutes:number){
 if(![progress,elapsed,remaining,average,minutes].every(Number.isFinite) ||
    progress<=0||elapsed<=0||remaining<=0||average<0||minutes<10||minutes>48)return null;
 // Two minutes of prior exposure. Frozen for prospective evaluation.
 const rate=(progress+2*average/minutes)/(elapsed+120);
 return Math.ceil(remaining/rate/15)*15;
}
export function deadlineStatus(lower:number,upper:number|null,deadline:number){
 if(upper!==null && upper<=deadline)return "hit";
 if(lower>=deadline)return "miss";
 return upper===null?"pending":"censored";
}
export function replayUrgency(gameRows:ExcitementSample[],boxes:Box[],profiles:Profile[],mode:"legacy"|"embedded_preferred"= "legacy",endpointAudit=false){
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
 const histories=new Map<string,ClockedObservation[]>(),latest=new Map<string,ClockedObservation>(),alerts=new Map<string,{window:WindowEvidence;alert:Alert;status:"pending"|"hit"|"miss"|"censored";lead:number|null;lower:number;reason:string|null;alternative:number|null;issued_at:number;pairedUpper:number|null;closed:boolean}>();
 const cursors=new Map<number,number>();let matched=0,unmatched=0,invalid=0,embedded_matches=0,fallback_matches=0;
 const sources={embedded_only:0,both:0,prior_only:0,neither:0};
 const censor=(prefix:string,reason:string)=>{for(const [k,a] of alerts)if(k.startsWith(prefix)){a.closed=true;if(a.status==="pending"){a.status="censored";a.reason=reason;}}};
 for(const b of boxes.slice().sort((a,b)=>a.observed_at-b.observed_at||a.game_id-b.game_id)){
 const prefix=b.game_id+":",g=games.get(b.game_id)||[];
 let i=cursors.get(b.game_id)??-1;while(i+1<g.length&&g[i+1].at<=b.observed_at)i++;cursors.set(b.game_id,i);
 const embedded=mode==="embedded_preferred"?embeddedBoxClock(b.box,b.game_id,b.observed_at):null;
 const rows=bf.get(key(b.game_id,b.observed_at))===1?adaptPlayerBox(b.box,b.game_id,b.observed_at):[];
 if(!rows.length){invalid++;censor(prefix,"invalid_box");for(const k of histories.keys())if(k.startsWith(prefix))histories.delete(k);continue;}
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
 if(prev&&p.at-prev.player.at>120)histories.delete(k);
 if(prev&&((!endpointAudit&&p.at-prev.player.at>120)||clock.elapsed<prev.game.elapsed||clock.period!==prev.game.period||p.team_id!==prev.player.team_id||p.minutes<prev.player.minutes||p.points<prev.player.points||p.rebounds<prev.player.rebounds||p.assists<prev.player.assists)){censor(k,clock.period!==prev.game.period?"period_change":p.at-prev.player.at>120?"observation_gap":"correction");histories.delete(k);}
 if(prev&&clock.at<=prev.game.at)continue;
 latest.set(k,x);
 const h=[...(histories.get(k)||[]),x].filter(z=>p.at-z.player.at<=480).slice(-128);histories.set(k,h);
 for(const [ak,a] of alerts){
 if(ak.startsWith(k)&&!a.closed)observe(a.window,clock.elapsed-a.alert.game_elapsed,p.at-a.issued_at,p[a.alert.category]>=a.alert.target);
 if(!ak.startsWith(k)||(a.status!=="pending"&&!(a.status==="miss"&&a.alternative!==null&&a.lower<a.alternative&&a.pairedUpper===null&&!a.closed)))continue;
 if(a.status==="miss"){
   const dt=clock.elapsed-a.alert.game_elapsed;
   if(p[a.alert.category]>=a.alert.target)a.pairedUpper=dt;
   else a.lower=dt;
   continue;
 }
 const dt=clock.elapsed-a.alert.game_elapsed;
 if(dt<0||clock.period!==Math.floor((a.alert.game_elapsed-0.001)/720)+1){a.status="censored";a.reason="clock_discontinuity";continue;}
 if(p[a.alert.category]>=a.alert.target)a.lead=dt;
 else a.lower=dt;
 a.status=deadlineStatus(a.lower,a.lead,a.alert.estimated_game_seconds);
 if(a.status==="censored")a.reason="deadline_straddled";
 }
 const base=profile.get(b.game_date)?.players[String(p.player_id)];
 if(!base||base.games<10)continue;
 const targets:[MilestoneCategory,number][]=[["points",Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4))]];
 if(base.rebounds_per_game>=3)targets.push(["rebounds",Math.ceil(Math.max(base.rebounds_per_game+4,base.rebounds_per_game*1.5))]);
 if(base.assists_per_game>=3)targets.push(["assists",Math.ceil(Math.max(base.assists_per_game+4,base.assists_per_game*1.5))]);
 for(const [category,target] of targets){const ak=k+category+":"+target;if(alerts.has(ak))continue;const a=milestoneUrgency(h,category,target,p.at);if(a){
 const first=h.find(z=>clock.elapsed-z.game.elapsed<=240)!;
 const eta=blendedSeconds(p[category]-first.player[category],clock.elapsed-first.game.elapsed,
   a.remaining,base[category==="points"?"points_per_game":category==="rebounds"?"rebounds_per_game":"assists_per_game"],base.minutes_per_game);
 const alternative=eta!==null&&eta>=30&&eta<=Math.min(300,clock.period*720-clock.elapsed)?eta:null;
 alerts.set(ak,{window:windows(first,x,base,category,a.remaining),alert:a,status:"pending",lead:null,lower:0,reason:null,alternative,issued_at:p.at,pairedUpper:null,closed:false});
 }}
 }
 }
 for(const a of alerts.values())if(a.status==="pending"){a.status="censored";a.reason="archive_end_or_no_followup";}
 const predictions=[...alerts.values()];
 const summarize=(rows:typeof predictions)=>{const hits=rows.filter(a=>a.status==="hit").length,misses=rows.filter(a=>a.status==="miss").length,observed=rows.filter(a=>a.lead!==null);const reasons:Record<string,number>={};
 for(const r of rows)if(r.reason)reasons[r.reason]=(reasons[r.reason]??0)+1;
 // Compare deadlines only on common alerts. Keep observing until both are settled.
 const paired=rows.filter(r=>r.alternative!==null);
 const measure=(alt:boolean)=>{
   let hits=0,misses=0,total=0;
   for(const r of paired){
     const deadline=alt?r.alternative!:r.alert.estimated_game_seconds;
     total+=deadline;
     const outcome=deadlineStatus(r.lower,r.lead??r.pairedUpper,deadline);
     if(outcome==="hit")hits++;
     if(outcome==="miss")misses++;
   }
   return {hits,misses,unknown:paired.length-hits-misses,mean_deadline_seconds:paired.length?total/paired.length:null};
 };
 return {window_scores:summarizeWindows(rows.map(r=>r.window)),censor_reasons:reasons,paired:{eligible:paired.length,baseline:measure(false),blended_120s:measure(true)},forecasts:rows.length,hits,misses,censored:rows.length-hits-misses,precision:hits+misses?hits/(hits+misses):null,observed_crossings:observed.length,observed_crossing_mae_seconds:observed.length?observed.reduce((n,a)=>n+Math.abs(a.lead!-a.alert.estimated_game_seconds),0)/observed.length:null};};
 return {version:mode==="legacy"?"milestone-urgency-replay-v1":"milestone-urgency-replay-v2",clock_mode:mode,endpointAudit,source_overlap:mode==="embedded_preferred"?sources:null,embedded_matches,fallback_matches,visibility:"private",promotion:"blocked",matched_boxes:matched,unmatched_boxes:unmatched,invalid_boxes:invalid,overall:summarize(predictions),categories:Object.fromEntries((["points","rebounds","assists"] as const).map(c=>[c,summarize(predictions.filter(a=>a.alert.category===c))])),scope:"first alert per player-game-category-target; backward clock join within 15 seconds; observed crossing time is an upper bound, not exact event time; crossings first observed after deadline are censored unless a prior below-target observation established a miss",predictions};
}
