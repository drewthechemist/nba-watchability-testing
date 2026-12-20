import type {PredictionSignal,SignalKind} from "./excitement_prediction_signals.ts";
import type {LiveViewingGame,PreviousSuggestion} from "./excitement_decision.ts";
type Evidence={resolved:number;hits:number};
type EvidenceMap=Partial<Record<SignalKind,Evidence>>;
const weights:Record<SignalKind,number>={clutch_finish_watch:8,comeback_watch:6,rising_excitement:5,exceptional_scoring:3,exceptional_rebounds:1,exceptional_assists:1,triple_double:4,high_scoring_triple_double:5,opposing_scoring_duel:5,opposing_30_point_duel:4,competitive_30_point_duel:5};
const family=(k:SignalKind)=>k.includes("duel")?"duel":k.includes("triple_double")?"triple":k.startsWith("exceptional")?"individual":"game";
const id=(n:number)=>Number.isSafeInteger(n)&&n>0;
const validGame=(g:LiveViewingGame,now:number)=>g&&id(g.game_id)&&Number.isFinite(g.rating)&&g.rating>=0&&g.rating<=100&&Number.isFinite(g.observed_at)&&now>=g.observed_at&&now-g.observed_at<=30&&g.paused===false&&typeof g.critical==="boolean";
// Editorial utility, not probability. Small research samples never increase weight.
export function evidenceFactor(e:Evidence|undefined){if(!e||!Number.isSafeInteger(e.resolved)||!Number.isSafeInteger(e.hits)||e.resolved<50||e.hits<0||e.hits>e.resolved)return 0.5;return Math.min(1,Math.max(0.25,e.hits/e.resolved));}
export function rankPredictiveGames(games:LiveViewingGame[],signals:PredictionSignal[],now:number,evidence:EvidenceMap={}){
 if(!Number.isFinite(now)||!Array.isArray(games)||!Array.isArray(signals)||new Set(games.map(g=>g.game_id)).size!==games.length)return [];
 return games.filter(g=>validGame(g,now)).map(g=>{
 const eligible=signals.filter(s=>s&&s.game_id===g.game_id&&s.visibility==="private"&&s.calibrated===false&&Object.hasOwn(weights,s.kind)&&Number.isFinite(s.observed_at)&&now>=s.observed_at&&now-s.observed_at<=30&&Math.abs(g.observed_at-s.observed_at)<=15&&Array.isArray(s.player_ids)&&s.player_ids.every(id)&&new Set(s.player_ids).size===s.player_ids.length&&
 (family(s.kind)==="game"?s.player_ids.length===0&&s.horizon_basis==="game_clock"&&typeof s.horizon_seconds==="number"&&s.horizon_seconds>=30&&s.horizon_seconds<=300:s.player_ids.length===(family(s.kind)==="duel"?2:1)&&s.horizon_basis==="final_statline"&&s.horizon_seconds===null));
 const ranked=eligible.map(s=>({signal:s,weight:weights[s.kind]*evidenceFactor(evidence[s.kind])})).sort((a,b)=>b.weight-a.weight||a.signal.kind.localeCompare(b.signal.kind)||a.signal.player_ids.join(",").localeCompare(b.signal.player_ids.join(",")));
 const game=ranked.find(x=>family(x.signal.kind)==="game"),player=ranked.find(x=>family(x.signal.kind)!=="game");
 // Correlated player signals never stack; only the strongest player signal contributes.
 const uplift=Math.min(8,(game?.weight??0)+(player?.weight??0));
 const utility=Math.min(100,g.rating+uplift);
 return {game_id:g.game_id,rating:g.rating,utility,uplift,critical:g.critical,game_signal:game?.signal??null,player_signal:player?.signal??null,visibility:"private",model:"predictive-viewing-policy-v1"};
 }).sort((a,b)=>b.utility-a.utility||b.rating-a.rating||a.game_id-b.game_id);
}
export function predictiveViewingDecision(games:LiveViewingGame[],signals:PredictionSignal[],watching:number|null,now:number,previous:PreviousSuggestion|null=null,evidence:EvidenceMap={}){
 const ranked=rankPredictiveGames(games,signals,now,evidence);
 const current=ranked.find(g=>g.game_id===watching);
 if(watching!==null&&!current)return null;
 const stay=(reason:string)=>current?{action:"stay" as const,game_id:current.game_id,reason,visibility:"private"}:null;
 if(current&&(current.critical||current.rating>=90))return stay("protect_current_high_intensity");
 const best=ranked[0];
 if(!best||best.game_id===watching||best.rating<65||(!best.game_signal&&!best.player_signal))return stay("no_clear_predictive_advantage");
 // Player final-statline forecasts alone cannot interrupt an ongoing viewing session.
 if(current&&(!best.game_signal||best.utility<current.utility+10))return stay("insufficient_immediate_advantage");
 if(previous&&Number.isFinite(previous.at)&&now>=previous.at&&now-previous.at<90&&previous.game_id!==best.game_id)return stay("recommendation_cooldown");
 return {action:current?"consider_switch" as const:"watch_next" as const,game_id:best.game_id,reason:best.game_signal?.kind??best.player_signal!.kind,game_signal:best.game_signal,player_signal:best.player_signal,visibility:"private"};
}
