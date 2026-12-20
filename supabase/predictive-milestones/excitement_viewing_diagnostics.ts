import {predictiveViewingDecision,rankPredictiveGames} from "./excitement_prediction_rank.ts";
import type {ViewingFrame} from "./excitement_viewing_simulation.ts";
const gameKind=(k:string)=>["clutch_finish_watch","comeback_watch","rising_excitement"].includes(k);
export function diagnoseViewing(frames:ViewingFrame[]){
 let concurrent_seconds=0,large_gaps=0,gap_seconds=0,empty_frames=0,concurrent_signal_frames=0,player_only_frames=0,contexts=0,reactive_switches=0,game_incremental=0,unified_incremental=0,unified_vs_game=0,protected_contexts=0;
 const reasons:Record<string,number>={},examples:{at:number;current:number;reactive:number;game_predictive:number;unified_predictive:number}[]=[];
 for(let i=0;i<frames.length;i++){
 const f=frames[i],next=frames[i+1],dt=next?next.at-f.at:0;
 if(dt<0||i>0&&f.at<=frames[i-1].at)throw Error("Nonchronological frame");
 if(dt>45){large_gaps++;gap_seconds+=dt;}
 const games=rankPredictiveGames(f.games,[],f.at).map(r=>f.games.find(g=>g.game_id===r.game_id)!);
 if(!games.length)empty_frames++;
 if(games.length<2)continue;
 if(dt>0&&dt<=45)concurrent_seconds+=dt;
 if(f.signals.some(s=>games.some(g=>g.game_id===s.game_id)))concurrent_signal_frames++;
 if(f.signals.some(s=>!gameKind(s.kind))&&!f.signals.some(s=>gameKind(s.kind)))player_only_frames++;
 const best=games[0];
 for(const current of games){
 contexts++;
 if(current.critical||current.rating>=90){protected_contexts++;continue;}
 const reactive=best.game_id!==current.game_id&&best.rating>=current.rating+10?best.game_id:current.game_id;
 if(reactive!==current.game_id)reactive_switches++;
 const gd=predictiveViewingDecision(games,f.signals.filter(s=>gameKind(s.kind)),current.game_id,f.at);
 const ud=predictiveViewingDecision(games,f.signals,current.game_id,f.at);
 const g=gd?.action==="consider_switch"?gd.game_id:reactive,u=ud?.action==="consider_switch"?ud.game_id:reactive;
 const reason=ud?.reason??"no_decision";reasons[reason]=(reasons[reason]||0)+1;
 if(g!==reactive)game_incremental++;
 if(u!==reactive)unified_incremental++;
 if(u!==g)unified_vs_game++;
 if((u!==reactive||g!==reactive)&&examples.length<30)examples.push({at:f.at,current:current.game_id,reactive,game_predictive:g,unified_predictive:u});
 }
 }
 return {version:"viewing-diagnostics-v1",scope:"counterfactual current-game contexts, not independent samples or actual switches; no cooldown in diagnostic; same reactive fallback",concurrent_seconds,large_gaps,gap_seconds,empty_frames,concurrent_signal_frames,player_only_frames,contexts,protected_contexts,reactive_switches,game_incremental,unified_incremental,unified_vs_game,reasons,examples};
}
