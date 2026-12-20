import {collectPredictionSignals,type PlayerHistory} from "./excitement_prediction_signals.ts";
import type {ViewingFrame} from "./excitement_viewing_simulation.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
import {adaptPlayerBox,type PlayerObservation} from "./player_forecast_adapter.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";
type GameSample=ExcitementSample&{critical?:boolean};
type PlayerBox={game_id:number;game_date:string;observed_at:number;box:unknown};
type Profile={as_of:string;through:string;players:Record<string,AllAroundBaseline>};
export function buildViewingFrames(gameRows:GameSample[],playerRows:PlayerBox[],profiles:Profile[]){
 const dates=new Map(profiles.map(p=>[p.as_of,p]));
 if(dates.size!==profiles.length||profiles.some(p=>!p.through||p.through>=p.as_of))throw Error("Invalid profile chronology");
 const gameHist=new Map<number,GameSample[]>(),playerHist=new Map<number,Map<number,PlayerObservation[]>>(),latestBox=new Map<number,PlayerBox>();
 const validGame=(s:GameSample)=>s&&Number.isSafeInteger(s.game_id)&&s.game_id>0&&Number.isFinite(s.at)&&s.at>0&&Number.isFinite(s.elapsed)&&s.elapsed>=0&&s.elapsed<=4080&&Number.isFinite(s.rating)&&s.rating>=0&&s.rating<=100&&Number.isInteger(s.period)&&s.period>=1&&s.period<=8&&[s.home,s.away].every(x=>Number.isSafeInteger(x)&&x>=0)&&typeof s.paused==="boolean";
 const games=gameRows.filter(validGame).sort((a,b)=>a.at-b.at||a.game_id-b.game_id);
 const players=playerRows.filter(p=>p&&Number.isSafeInteger(p.game_id)&&p.game_id>0&&Number.isFinite(p.observed_at)&&p.observed_at>0).sort((a,b)=>a.observed_at-b.observed_at||a.game_id-b.game_id);
 const frequency=(rows:{game_id:number;at:number}[])=>{const m=new Map<string,number>();for(const r of rows){const k=r.game_id+":"+r.at;m.set(k,(m.get(k)||0)+1);}return m;};
 const gc=frequency(games),pc=frequency(players.map(p=>({game_id:p.game_id,at:p.observed_at})));
 let pi=0,gi=0,matched=0,invalid=gameRows.length-games.length+playerRows.length-players.length;
 const frames:ViewingFrame[]=[];
 while(gi<games.length){
 const at=games[gi].at;
 while(pi<players.length&&players[pi].observed_at<=at){
 const p=players[pi++],id=p.game_id;
 const rows=pc.get(id+":"+p.observed_at)===1?adaptPlayerBox(p.box,id,p.observed_at):[];
 if(!rows.length){playerHist.delete(id);latestBox.delete(id);invalid++;continue;}
 const priorBox=latestBox.get(id);
 if(priorBox&&priorBox.game_date!==p.game_date){playerHist.delete(id);latestBox.delete(id);invalid++;continue;}
 const prior=playerHist.get(id)||new Map<number,PlayerObservation[]>(),next=new Map<number,PlayerObservation[]>();
 for(const s of rows){let h=prior.get(s.player_id)||[];const prev=h.at(-1);if(prev&&(s.at-prev.at>120||s.team_id!==prev.team_id||s.period<prev.period||s.period-prev.period>1||s.minutes<prev.minutes||s.points<prev.points||s.rebounds<prev.rebounds||s.assists<prev.assists))h=[];next.set(s.player_id,[...h,s].filter(x=>s.at-x.at<=480).slice(-128));}
 playerHist.set(id,next);latestBox.set(id,p);
 }
 while(gi<games.length&&games[gi].at===at){
 const s=games[gi++];
 if(gc.get(s.game_id+":"+s.at)!==1||s.paused){gameHist.delete(s.game_id);continue;}
 let h=gameHist.get(s.game_id)||[];const prev=h.at(-1);
 if(prev&&(s.at-prev.at>45||s.period!==prev.period||s.elapsed<prev.elapsed||s.home<prev.home||s.away<prev.away))h=[];
 gameHist.set(s.game_id,[...h,s].filter(x=>s.at-x.at<=300&&s.elapsed-x.elapsed<=180).slice(-128));
 }
 const frame:ViewingFrame={at,games:[],signals:[]};
 for(const [id,h] of gameHist){
 const s=h.at(-1)!;
 if(at-s.at>30){gameHist.delete(id);continue;}
 // Archived critical flag is not always available: use explicit late-close proxy only when missing.
 const critical=typeof s.critical==="boolean"?s.critical:s.period>=4&&Math.abs(s.home-s.away)<=5&&s.elapsed>=(s.period===4?2580:2880+(s.period-5)*300);
 frame.games.push({game_id:id,rating:s.rating,observed_at:s.at,critical,paused:false});
 const box=latestBox.get(id),profile=box&&dates.get(box.game_date),inputs:PlayerHistory[]=[];
 if(box&&profile&&at-box.observed_at<=30&&Math.abs(s.at-box.observed_at)<=15){
 const ph=playerHist.get(id);if(ph)for(const [pid,history] of ph){const baseline=profile.players[String(pid)];if(baseline)inputs.push({history,baseline});}
 if(inputs.length)matched++;
 }
 frame.signals.push(...collectPredictionSignals(h,inputs,{home_score:s.home,away_score:s.away},at));
 }
 frames.push(frame);
 }
 return {frames,coverage:{game_rows:games.length,player_rows:players.length,matched_game_frames:matched,invalid,concurrent_frames:frames.filter(f=>f.games.length>1).length},scope:"as-of join only; player samples must precede frame and align within 15 seconds of game sample; missing critical flag uses late-close proxy"};
}
