import {predictiveMonitoringCheck} from "./shadow_monitoring.ts";
import type {ShadowDatabase} from "./shadow_persistence.ts";
export const MONITOR_INTERVAL_SECONDS=300;
export type MonitorResult=Awaited<ReturnType<typeof predictiveMonitoringCheck>>;
export interface MonitorLedger {
 // Implementation must atomically claim one version/slot and fence completion.
 claim(version:string,slot:number):Promise<string|null>;
 finish(version:string,slot:number,token:string,result:MonitorResult):Promise<void>;
}
export async function runPredictiveMonitorTick(db:ShadowDatabase,ledger:MonitorLedger,input:{enabled:boolean;version:string;now:number}){
 if(input.enabled!==true)return {status:"disabled" as const};
 if(!Number.isSafeInteger(input.now)||input.now<0||!input.version.trim()||input.version.length>80)return {status:"invalid_input" as const};
 const slot=Math.floor(input.now/MONITOR_INTERVAL_SECONDS)*MONITOR_INTERVAL_SECONDS;
 try{
  const token=await ledger.claim(input.version,slot);
  if(token===null)return {status:"duplicate" as const};
  const result=await predictiveMonitoringCheck(db,input);
  await ledger.finish(input.version,slot,token,result);
  return {status:"recorded" as const,slot,reportStatus:result.status};
 }catch{
  return {status:"error" as const,code:"predictive_monitor_tick_failed"};
 }
}
