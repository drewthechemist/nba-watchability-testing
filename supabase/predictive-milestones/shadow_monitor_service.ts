import {postgresShadowDatabase,type PgPool} from "./shadow_postgres.ts";
import {postgresMonitorLedger} from "./shadow_monitor_ledger.ts";
import {runPredictiveMonitorTick} from "./shadow_monitor_tick.ts";
import {maintainMonitorLedger,MONITOR_RETENTION_SECONDS} from "./shadow_monitor_maintenance.ts";
// Host must authenticate the caller before invoking this service.
// Only explicit configuration enables private monitoring. No provider calls.
export async function runPrivateMonitorService(pool:PgPool,config:{enabled?:boolean;version:string},now:number){
 if(config.enabled!==true)return {status:"disabled" as const};
 if(!Number.isSafeInteger(now)||now<MONITOR_RETENTION_SECONDS||!config.version.trim()||config.version.length>80)return {status:"invalid_input" as const};
 const tick=await runPredictiveMonitorTick(postgresShadowDatabase(pool),postgresMonitorLedger(pool),{enabled:true,version:config.version,now});
 if(tick.status!=="recorded")return {status:"tick_not_recorded" as const,tick};
 try{
  const maintenance=await maintainMonitorLedger(pool,now);
  return {status:"recorded" as const,tick,maintenance};
 }catch{
  return {status:"maintenance_error" as const,tick,code:"monitor_maintenance_failed"};
 }
}
