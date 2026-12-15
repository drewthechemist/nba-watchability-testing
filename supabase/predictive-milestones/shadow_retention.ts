import type {PgPool} from "./shadow_postgres.ts";
import {RETENTION_SECONDS} from "./shadow_storage.ts";
// Explicit backend invocation only; no scheduler registration or provider access.
export async function pruneShadowStorage(pool:PgPool,now:number,batchSize=10000){
 if(!Number.isFinite(now)||!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>10000)throw Error("invalid retention input");
 const c=await pool.connect();let began=false;
 try{
  await c.query("BEGIN");began=true;
  await c.query("SELECT pg_advisory_xact_lock(721504, 1)");
  const cutoff=now-RETENTION_SECONDS;
  const observations=await c.query<{deleted:number}>("WITH victims AS (SELECT model_version,game_id,player_id,observed_at FROM hooptensity_predictive_private.observations WHERE observed_at<to_timestamp($1) ORDER BY observed_at,model_version,game_id,player_id LIMIT $2), removed AS (DELETE FROM hooptensity_predictive_private.observations o USING victims v WHERE (o.model_version,o.game_id,o.player_id,o.observed_at)=(v.model_version,v.game_id,v.player_id,v.observed_at) RETURNING 1) SELECT count(*)::int AS deleted FROM removed",[cutoff,batchSize]);
  const finals=await c.query<{deleted:number}>("WITH victims AS (SELECT game_id FROM hooptensity_predictive_private.final_games WHERE observed_at<to_timestamp($1) ORDER BY observed_at,game_id LIMIT $2), removed AS (DELETE FROM hooptensity_predictive_private.final_games f USING victims v WHERE f.game_id=v.game_id RETURNING 1) SELECT count(*)::int AS deleted FROM removed",[cutoff,batchSize]);
  const a=observations.rows[0]?.deleted,b=finals.rows[0]?.deleted;
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0||a>batchSize||b>batchSize)throw Error("invalid retention result");
  await c.query("COMMIT");began=false;
  return {deletedObservations:a,deletedFinals:b,mayHaveMore:a===batchSize||b===batchSize};
 }catch(e){if(began)await c.query("ROLLBACK");throw e;}finally{c.release();}
}
