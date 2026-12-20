import {scoringBaselines} from "./player_forecast_baselines.ts";
const rows=Array.from({length:12},(_,i)=>({player_id:3,game_id:i+1,date:"2026-12-"+String(i+1).padStart(2,"0"),pts:10+i*2,minutes:20+i}));
Deno.test("matched points and minutes use exactly the same prior appearances",()=>{const p=scoringBaselines(rows,"2026-12-11").players["3"];if(p.games!==10||p.points_per_game!==19||p.minutes_per_game!==24.5||p.season_high!==28)throw Error(JSON.stringify(p));});
Deno.test("insufficient sample has no profile",()=>{if(scoringBaselines(rows,"2026-12-10").players["3"])throw Error("sample");});
Deno.test("duplicate prior appearance fails closed",()=>{let failed=false;try{scoringBaselines([...rows,rows[0]],"2026-12-13")}catch{failed=true}if(!failed)throw Error("duplicate");});
Deno.test("invalid minutes exclude points from the same cohort",()=>{const p=scoringBaselines([...rows,{...rows[0],game_id:50,pts:100,minutes:0}],"2026-12-13").players["3"];if(p.games!==12||p.season_high!==32)throw Error("cohort");});
