import {excitementTrajectory,type ExcitementSample} from "./excitement_trajectory.ts";
const samples:ExcitementSample[]=[
{game_id:1,at:100,elapsed:2400,rating:60,home:100,away:88,period:4,paused:false},
{game_id:1,at:135,elapsed:2435,rating:67,home:102,away:94,period:4,paused:false},
{game_id:1,at:170,elapsed:2470,rating:74,home:104,away:100,period:4,paused:false}];
Deno.test("detect rising excitement with bounded projection",()=>{const r=excitementTrajectory(samples,175);if(!r||r.projected_rating!==89||r.horizon_seconds!==180||r.margin_closed!==8)throw Error(JSON.stringify(r));});
Deno.test("reject stale, paused, cross-game, rollback and discontinuous history",()=>{if(excitementTrajectory(samples,201))throw Error("stale");for(const patch of [{paused:true},{game_id:2},{home:99},{at:190},{elapsed:2399},{period:3}])if(excitementTrajectory([...samples.slice(0,2),{...samples[2],...patch}],195))throw Error(JSON.stringify(patch));});
Deno.test("reject already exciting or flat games",()=>{if(excitementTrajectory([...samples.slice(0,2),{...samples[2],rating:90}],175)||excitementTrajectory(samples.map(s=>({...s,rating:70})),175))throw Error("false alert");});
Deno.test("reject widening margins and insufficient remaining time",()=>{if(excitementTrajectory([...samples.slice(0,2),{...samples[2],home:120}],175)||excitementTrajectory(samples.map(s=>({...s,elapsed:s.elapsed+390})),175))throw Error("false alert");});
