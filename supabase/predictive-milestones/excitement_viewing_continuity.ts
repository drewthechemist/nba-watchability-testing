import {simulateViewing,type ViewingFrame} from "./excitement_viewing_simulation.ts";
import {predictiveViewingDecision} from "./excitement_prediction_rank.ts";
// Preserve incumbent strict results. This challenger retains a viewer's intent across
// short observation gaps, but never scores or recommends from stale observations.
export function simulateContinuousViewing(frames:ViewingFrame[],resumeSeconds=120){
 if(!Number.isFinite(resumeSeconds)||resumeSeconds<45||resumeSeconds>180)throw Error("Invalid resume window");
 const strict=simulateViewing(frames);
 const results=(["reactive","game_predictive","unified_predictive"] as const).map(policy=>{
 let watching:number|null=null,lastSeen:number|null=null,lastSwitch:number|null=null,starts=0,switches=0,forced=0,resumes=0,suspended=0,covered=0,available=0,weighted=0,high=0,critical=0,missed=0;
 const decisions:{at:number;game_id:number|null;reason:string}[]=[];
 for(let i=0;i<frames.length;i++){
 const f=frames[i],games=f.games.filter(g=>g.paused===false&&Number.isFinite(g.rating)&&g.rating>=0&&g.rating<=100&&g.observed_at<=f.at&&f.at-g.observed_at<=30).sort((a,b)=>b.rating-a.rating||a.game_id-b.game_id);
 const before:number|null=watching;
 const current=games.find(g=>g.game_id===before),best=games[0];
 let reason="stay",selected:number|null=null;
 if(current){
 if(lastSeen!==null&&f.at-lastSeen>30){resumes++;reason="resume";}
 lastSeen=f.at;selected=current.game_id;
 if(!current.critical&&current.rating<90&&(lastSwitch===null||f.at-lastSwitch>=90)){
 const signals=policy==="game_predictive"?f.signals.filter(s=>s.horizon_basis==="game_clock"):f.signals;
 const d=policy==="reactive"?null:predictiveViewingDecision(games,signals,current.game_id,f.at);
 if(d?.action==="consider_switch"){selected=d.game_id;reason=d.reason;}
 else if(best&&best.game_id!==current.game_id&&best.rating>=current.rating+10){selected=best.game_id;reason="reactive_advantage";}
 if(selected!==before){switches++;lastSwitch=f.at;}
 }
 }else if(before!==null&&lastSeen!==null&&f.at-lastSeen<=resumeSeconds){suspended++;reason="await_fresh_current";}
 else if(best){selected=best.game_id;reason=before===null?"start":"availability_timeout";if(before===null)starts++;else forced++;lastSwitch=f.at;lastSeen=f.at;}
 else {watching=null;lastSeen=null;lastSwitch=null;}
 if(selected!==null)watching=selected;
 if(reason!=="stay")decisions.push({at:f.at,game_id:selected,reason});
 const dt=frames[i+1]?frames[i+1].at-f.at:0;
 if(dt>0&&dt<=45&&games.length){
 available+=dt;
 const g=games.find(g=>g.game_id===selected);
 if(g){covered+=dt;weighted+=g.rating*dt;if(g.rating>=80)high+=dt;if(g.critical)critical+=dt;}
 if(games.some(g=>g.critical)&&!g?.critical)missed+=dt;
 }
 }
 return {policy,starts,forced_changes:forced,switches,resumes,suspended_frames:suspended,available_seconds:available,covered_seconds:covered,unobserved_viewing_seconds:available-covered,mean_viewed_rating:covered?weighted/covered:null,high_intensity_seconds:high,critical_seconds:critical,missed_critical_seconds:missed,decisions};
 });
 return {version:"viewing-continuity-v1",visibility:"private",promotion:"blocked",resume_seconds:resumeSeconds,scope:"exploratory session continuity; retain viewer intent for bounded missing observations; no stale rating credit; compare coverage before comparing mean ratings",strict_frames:strict.frames,results};
}
