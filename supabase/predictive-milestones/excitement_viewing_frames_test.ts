import {buildViewingFrames} from "./excitement_viewing_frames.ts";
const game=(game_id:number,at:number)=>({game_id,at,elapsed:100,rating:70,home:12,away:10,period:1,paused:false,critical:false});
const date="2026-12-19";
const player=(at:number)=>({game_id:1,game_date:date,observed_at:at,box:{game_id:1,observed_at:at,period:1,players:[{player_id:3,team_id:8,pts:5,reb:2,ast:1,minutes_played:5}]}});
const profiles=[{as_of:date,through:"2026-12-18",players:{"3":{points_per_game:20,rebounds_per_game:6,assists_per_game:5,minutes_per_game:32,games:20}}}];
Deno.test("future player box cannot enter earlier frame",()=>{const r=buildViewingFrames([game(1,100),game(1,120)],[player(110)],profiles);if(r.coverage.matched_game_frames!==1||r.frames.length!==2)throw Error(JSON.stringify(r));});
Deno.test("concurrent games preserved and stale game observations expire",()=>{const r=buildViewingFrames([game(1,100),game(2,100),game(2,140)],[],profiles);if(r.coverage.concurrent_frames!==1||r.frames[1].games.length!==1)throw Error(JSON.stringify(r));});
Deno.test("duplicate game and player samples rejected",()=>{const r=buildViewingFrames([game(1,100),game(1,100),game(2,100)],[player(90),player(90)],profiles);if(r.frames[0].games.length!==1||r.coverage.matched_game_frames!==0)throw Error(JSON.stringify(r));});
Deno.test("future profile provenance rejected",()=>{let rejected=false;try{buildViewingFrames([game(1,100)],[],[{...profiles[0],through:date}])}catch{rejected=true}if(!rejected)throw Error("future profile");});
