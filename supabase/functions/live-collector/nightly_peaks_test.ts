import {nightlyPeaks} from "./nightly_peaks.ts";
const now=Date.parse("2026-12-19T02:00:00Z")/1000;
const g={game_id:1,matchup:"BOS @ NYK",period:4,clock:"Q4 1:00",score:95,paused:false};
const p={...g,player_id:1,name:"Example",pts:40,reb:4,ast:5,stl:0,blk:0,observed_at:now,score:88};
Deno.test("peaks persist through lower ratings, empty snapshots and midnight",()=>{
 const a=nightlyPeaks(null,[g],[p],now);
 const b=nightlyPeaks(a,[{...g,score:70}],[{...p,score:60,observed_at:now+5}],now+5);
 const c=nightlyPeaks(b,[],[],now+5*3600);
 if(c.games[0]?.score!==95||c.players[0]?.score!==88||c.date!=="2026-12-18")throw Error(JSON.stringify(c));
 const d=nightlyPeaks(c,[],[],now+10*3600);
 if(d.games.length||d.players.length)throw Error("rollover failed");
});
Deno.test("paused games, stale players and invalid peaks excluded",()=>{
 const a=nightlyPeaks(null,[{...g,paused:true}],[{...p,observed_at:now-31}],now);
 if(a.games.length||a.players.length)throw Error("invalid current observation");
});
