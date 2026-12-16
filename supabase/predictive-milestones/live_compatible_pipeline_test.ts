import {processCompatibleSnapshot} from "./live_compatible_pipeline.ts";
import {predict50} from "./live_compatible_inference.ts";
import type {ShadowDatabase} from "./shadow_persistence.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
const eq=(a:unknown,b:unknown)=>{if(a!==b)throw Error(JSON.stringify({a,b}));};
Deno.test("private live sequence, history eligibility, stale input and duplicate protection",async()=>{
 const observations:Observation[]=[],finals:FinalGame[]=[];
 const db:ShadowDatabase={async transaction(work){return await work({async load(){return {observations:[...observations],finals:[...finals]}},async insertObservations(_v,rows){observations.push(...rows)},async insertFinals(rows){finals.push(...rows)}})}};
 const sample=(elapsed:number,points:number,at:number,now=at,enabled=true)=>{
  const row={game_id:1,matchup:"A @ B",score:90,period:4,clock:`${48-elapsed}:00`,home_score:100,away_score:98,reasons:[],critical:false};
  const current={game_id:1,period:4,home_score:100,away_score:98,observed_at:at,players:[{player_id:1,name:"Test Player",pts:points,reb:0,ast:0,stl:0,blk:0,fg3m:0}]};
  return processCompatibleSnapshot(db,{enabled,rows:[row],history:{"1":{current}},finals:[],now});
 };
 await sample(37,39,1000,1000,false);eq(observations.length,0);
 await sample(37,39,1000);eq(observations[0].tier,null);
 await sample(41,47,1300);eq(observations[1].tier,predict50({points:47,elapsed:41,margin:2,priorElapsed:37})?.alert?"watch":null);eq(observations[1].tier,"watch");
 await sample(41,47,1300);eq(observations.length,2);
 await sample(41,48,1310);eq(observations[2].tier,null);
 await sample(42,49,1350,1381);eq(observations.length,3);
 await sample(43,50,1400);eq(observations[3].tier,null);
});
