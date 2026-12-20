import type {replayUrgency} from "./excitement_player_urgency_replay.ts";

type Prediction=ReturnType<typeof replayUrgency>["predictions"][number];
type FinalRow={game?:{id:number;date:string};player?:{id:number};pts?:number;reb?:number;ast?:number};

// Evaluation only. The caller has independently joined certified games and dates.
export function auditTargets(predictions:Prediction[],rows:FinalRow[],dates:Record<string,string>){
 const index=new Map<string,FinalRow>();
 for(const row of rows){
   const g=row.game,p=row.player;
   if(!g||!p||!Number.isSafeInteger(g.id)||!Number.isSafeInteger(p.id)||
      !dates[g.id]||dates[g.id]!==g.date)continue;
   const key=g.id+":"+p.id;
   if(index.has(key))throw Error("Ambiguous final");
   index.set(key,row);
 }
 const counts=()=>({reached:0,below:0,missing:0,conflict:0});
 const total=counts(),unresolved=counts();
 const results=predictions.map(({alert:a,status,lead,pairedUpper})=>{
   const row=index.get(a.game_id+":"+a.player_id);
   const value=row?.[a.category==="points"?"pts":a.category==="rebounds"?"reb":"ast"];
   const outcome=value===undefined||!Number.isSafeInteger(value)||value<0?"missing":
     value<a.current||((lead!==null||pairedUpper!==null)&&value<a.target)?"conflict":
     value>=a.target?"reached":"below";
   total[outcome]++;
   if(status==="censored")unresolved[outcome]++;
   return {game_id:a.game_id,player_id:a.player_id,category:a.category,target:a.target,status,outcome};
 });
 return {scope:"Certified final totals only. Event timing remains independently scored.",total,unresolved,results};
}
