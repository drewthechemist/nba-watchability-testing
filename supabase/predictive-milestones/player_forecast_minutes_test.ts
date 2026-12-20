import {adaptiveMinutes} from "./player_forecast_minutes.ts";
const s={game_id:1,player_id:3,team_id:8,at:400,period:3,minutes:22,points:18,assists:3,rebounds:4};
const b={points_per_game:20,minutes_per_game:32,games:20};
Deno.test("third-quarter blowout reduces remaining minutes estimate",()=>{const a=adaptiveMinutes(s,b,{home_score:80,away_score:78}),c=adaptiveMinutes(s,b,{home_score:100,away_score:70});if(!a||!c||c.remaining_minutes>=a.remaining_minutes||a.historical_projected_minutes!==32||a.calibrated)throw Error(JSON.stringify({a,c}));});
Deno.test("second-quarter margin does not invoke late blowout adjustment",()=>{const q={...s,period:2,minutes:16};const a=adaptiveMinutes(q,b,{home_score:50,away_score:48}),c=adaptiveMinutes(q,b,{home_score:70,away_score:40});if(!a||!c||a.remaining_minutes!==c.remaining_minutes)throw Error("early margin");});
Deno.test("remaining time is nonnegative and regulation bounded",()=>{const a=adaptiveMinutes({...s,minutes:35},b,{home_score:80,away_score:78});if(!a||a.remaining_minutes<0||a.projected_minutes>48||a.projected_minutes<35)throw Error(JSON.stringify(a));});
Deno.test("reject invalid scores, insufficient profiles and late periods",()=>{for(const r of [adaptiveMinutes(s,b,{}),adaptiveMinutes(s,{...b,games:9},{home_score:80,away_score:78}),adaptiveMinutes({...s,period:4},b,{home_score:80,away_score:78})])if(r)throw Error("invalid");});
