import {buildScoringCache} from "./player_forecast_cache.ts";
const rows=Array.from({length:12},(_,i)=>Array.from({length:10},(_,p)=>({game:{id:i+1,date:"2026-12-"+String(i+1).padStart(2,"0")},player:{id:p+1},team:{id:p<5?1:2},pts:10+i,min:"24:30"}))).flat();
const cache={version:1,season:2026,through:"2026-12-12",rows};
Deno.test("verified cache yields distinct pregame profiles",()=>{const r=buildScoringCache(cache,["2026-12-11","2026-12-13"]);if(r.games!==12||r.snapshots[0].players["1"].points_per_game!==14.5||r.snapshots[1].players["1"].points_per_game!==15.5||r.snapshots[0].players["1"].minutes_per_game!==24.5||r.snapshots[0].through!=="2026-12-10")throw Error("cutoff");});
Deno.test("reject duplicate and incomplete games",()=>{for(const r of [[...rows,rows[0]],rows.slice(1)]){let failed=false;try{buildScoringCache({...cache,rows:r},["2026-12-13"])}catch{failed=true}if(!failed)throw Error("coverage");}});
