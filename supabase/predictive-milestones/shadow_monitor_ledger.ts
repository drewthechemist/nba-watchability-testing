import type {PgPool} from "./shadow_postgres.ts";
import type {MonitorLedger,MonitorResult} from "./shadow_monitor_tick.ts";
export function postgresMonitorLedger(pool:PgPool):MonitorLedger{
 return {
  async claim(version,slot){
   const c=await pool.connect();
   try{
    const token=crypto.randomUUID();
    const r=await c.query<{token:string}>("INSERT INTO hooptensity_predictive_private.monitor_runs(model_version,slot,token) VALUES ($1,$2,$3::uuid) ON CONFLICT (model_version,slot) DO NOTHING RETURNING token::text",[version,slot,token]);
    return r.rows[0]?.token??null;
   }finally{c.release();}
  },
  async finish(version,slot,token,result:MonitorResult){
   const c=await pool.connect();
   try{
    const r=await c.query<{token:string}>("UPDATE hooptensity_predictive_private.monitor_runs SET result=$4::jsonb,finished_at=clock_timestamp() WHERE model_version=$1 AND slot=$2 AND token=$3::uuid AND finished_at IS NULL RETURNING token::text",[version,slot,token,JSON.stringify(result)]);
    if(r.rows.length!==1)throw Error("monitor completion rejected");
   }finally{c.release();}
  }
 };
}
