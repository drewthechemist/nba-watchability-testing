import {predict50,MODEL_VERSION} from "./live_compatible_inference.ts";
import {mergeShadowStore,MAX_OBSERVATIONS,RETENTION_SECONDS} from "./shadow_storage.ts";
import type {ShadowDatabase} from "./shadow_persistence.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
function gameElapsed(row:Row):number|null{
 if(!Number.isInteger(row.period)||row.period<1||row.period>4)return null;
 const raw=String(row.clock).replace(/^\s*Q[1-4]\s+/i,"").trim();
 const m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 if(!m||Number(m[2])>=60)return null;
 const remaining=Number(m[1]||0)+Number(m[2])/60;
 return remaining>=0&&remaining<=12?row.period*12-remaining:null;
}
export async function processCompatibleSnapshot(db:ShadowDatabase,input:{enabled:boolean;rows:readonly Row[];history:History;finals:readonly FinalGame[];now:number}){
 if(input.enabled!==true)return {status:"disabled" as const};
 if(!Number.isFinite(input.now))throw Error("invalid clock");
 const candidates:{observation:Observation;margin:number}[]=[];
 const seen=new Set<number>();
 for(const row of input.rows){
  const c=input.history[String(row.game_id)]?.current,t=gameElapsed(row);
  if(seen.has(row.game_id)||!integer(row.game_id)||!row.game_id||!integer(row.home_score)||!integer(row.away_score)||t===null||!c||c.game_id!==row.game_id||c.period!==row.period||c.home_score!==row.home_score||c.away_score!==row.away_score||!Number.isFinite(c.observed_at)||input.now<c.observed_at||input.now-c.observed_at>30)continue;
  if(!Array.isArray(c.players)||!c.players.length||new Set(c.players.map(p=>p.player_id)).size!==c.players.length||c.players.some(p=>!integer(p.player_id)||!p.player_id||!integer(p.pts)))continue;
  seen.add(row.game_id);
  for(const p of c.players)candidates.push({observation:{game_id:row.game_id,player_id:p.player_id,observed_at:c.observed_at,elapsed:t,points:p.pts,tier:null},margin:Math.abs(row.home_score-row.away_score)});
 }
 if(candidates.length>5000||input.finals.length>100)throw Error("batch capacity exceeded");
 const ids=[...new Set([...candidates.map(x=>x.observation.game_id),...input.finals.map(x=>x.game_id)])];
 if(!ids.length)return {status:"persisted" as const,captured:0,alerts:0,insertedFinals:0};
 return await db.transaction(async tx=>{
  const before=tx.loadGames?await tx.loadGames(MODEL_VERSION,input.now-RETENTION_SECONDS,ids):await tx.load(MODEL_VERSION,input.now-RETENTION_SECONDS);
  if(before.observations.length>MAX_OBSERVATIONS||before.finals.length>10000)throw Error("stored capacity exceeded");
  const groups=new Map<string,Observation[]>();
  const key=(o:Observation)=>JSON.stringify([o.game_id,o.player_id]);
  for(const o of before.observations){const k=key(o),a=groups.get(k)||[];a.push(o);groups.set(k,a);}
  const next:Observation[]=[];
  for(const {observation:o,margin} of candidates){
   const history=(groups.get(key(o))||[]).sort((a,b)=>a.observed_at-b.observed_at);
   const same=history.find(p=>p.observed_at===o.observed_at);
   if(same){if(same.points!==o.points)throw Error("conflicting source points");continue;}
   const last=history.at(-1);
   if(last&&(o.observed_at<last.observed_at||o.elapsed<last.elapsed||o.points<last.points))continue;
   // At most one eligible evaluation per elapsed game minute. All samples remain available for outcome tracking.
   const prior=history.filter(p=>p.observed_at<o.observed_at&&o.elapsed-p.elapsed>=3&&o.elapsed-p.elapsed<=6&&p.points<=o.points).at(-1);
   const sameMinute=history.some(p=>Math.floor(p.elapsed)===Math.floor(o.elapsed)&&p.elapsed>=12&&p.points>=15&&p.points<50&&history.some(q=>q.observed_at<p.observed_at&&p.elapsed-q.elapsed>=3&&p.elapsed-q.elapsed<=6&&q.points<=p.points));
   if(prior&&!sameMinute){
    const prediction=predict50({points:o.points,elapsed:o.elapsed,margin,priorElapsed:prior.elapsed});
    if(prediction?.alert)o.tier="watch";
   }
   next.push(o);
  }
  const after=mergeShadowStore(before,next,input.finals,input.now);
  const knownFinal=new Set(before.finals.map(f=>f.game_id));
  const newFinals=after.finals.filter(f=>!knownFinal.has(f.game_id));
  if(next.length)await tx.insertObservations(MODEL_VERSION,next);
  if(newFinals.length)await tx.insertFinals(newFinals);
  return {status:"persisted" as const,captured:next.length,alerts:next.filter(o=>o.tier!==null).length,insertedFinals:newFinals.length};
 });
}
