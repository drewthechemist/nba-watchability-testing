import {shadowPredictions,type ShadowHistory} from "./predictive_shadow.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
export async function runPredictiveShadow(rows:Row[],players:History,rpc:(name:string,body:unknown)=>Promise<unknown>,now:()=>number){
 const state=await rpc("hoop_predictive_shadow_context",{});
 if(!state||typeof state!=="object"||!("enabled" in state)||state.enabled!==true)return {status:"disabled"};
 if(!("history" in state)||!state.history||typeof state.history!=="object"||Array.isArray(state.history))throw Error("invalid shadow context");
 const result=shadowPredictions(rows,players,state.history as ShadowHistory,now());
 const saved=await rpc("hoop_predictive_shadow_commit",{p_history:result.history,p_alerts:result.alerts,p_revision:"revision" in state?state.revision:null});
 if(saved!==true)throw Error("shadow commit rejected");
 return {status:"recorded",alerts:result.alerts.length};
}
