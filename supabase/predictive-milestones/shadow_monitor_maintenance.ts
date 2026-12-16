import type {PgPool} from "./shadow_postgres.ts";
export const MONITOR_ABANDON_SECONDS=900;
export const MONITOR_RETENTION_SECONDS=30*86400;
// Abandoned slots are terminal failures, never automatically replayed.
// Retention uses wall-clock completion time, not the caller's slot value.
export async function maintainMonitorLedger(pool:PgPool,now:number,batchSize=500){
 if(!Number.isSafeInteger(now)||now<MONITOR_RETENTION_SECONDS||!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>1000)throw Error("invalid monitor maintenance input");
 const c=await pool.connect();let began=false;
 try{
  await c.query("BEGIN");began=true;
  const abandoned=await c.query<{slot:string}>(`WITH candidates AS (
   SELECT model_version,slot FROM hooptensity_predictive_private.monitor_runs
   WHERE finished_at IS NULL AND claimed_at<to_timestamp($1)
   ORDER BY claimed_at,model_version,slot LIMIT $2 FOR UPDATE SKIP LOCKED
  ) UPDATE hooptensity_predictive_private.monitor_runs AS m
   SET finished_at=clock_timestamp(),result='{"component":"predictive_shadow","status":"error","code":"abandoned_execution","activationReady":false}'::jsonb
   FROM candidates AS x WHERE m.model_version=x.model_version AND m.slot=x.slot
   AND m.finished_at IS NULL RETURNING m.slot`,[now-MONITOR_ABANDON_SECONDS,batchSize]);
  const expired=await c.query<{slot:string}>(`WITH candidates AS (
   SELECT model_version,slot FROM hooptensity_predictive_private.monitor_runs
   WHERE finished_at<to_timestamp($1) AND finished_at IS NOT NULL
   ORDER BY finished_at,model_version,slot LIMIT $2 FOR UPDATE SKIP LOCKED
  ) DELETE FROM hooptensity_predictive_private.monitor_runs AS m
   USING candidates AS x WHERE m.model_version=x.model_version AND m.slot=x.slot
   RETURNING m.slot`,[now-MONITOR_RETENTION_SECONDS,batchSize]);
  await c.query("COMMIT");began=false;
  return {abandoned:abandoned.rows.length,deleted:expired.rows.length,mayHaveMore:abandoned.rows.length===batchSize||expired.rows.length===batchSize};
 }catch(e){if(began)await c.query("ROLLBACK");throw e;}finally{c.release();}
}
