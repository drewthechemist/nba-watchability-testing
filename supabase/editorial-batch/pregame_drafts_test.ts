import {pregameDrafts} from "./pregame_drafts.ts";
Deno.test("fresh slate generates ranked drafts and excludes started games",()=>{
 const now=Date.parse("2026-12-18T18:00:00Z");
 const s={date:"2026-12-18",captured_at:new Date(now-1000).toISOString(),complete_remaining_slate:true,predictions:[{game_id:1,matchup:"DAL @ PHI",score:80,tipoff:"2026-12-19T00:00:00Z"},{game_id:2,matchup:"LAL @ MIN",score:90,tipoff:"2026-12-19T01:00:00Z"},{game_id:3,matchup:"NYK @ WAS",score:99,tipoff:"2026-12-18T17:00:00Z"}]};
 const d=pregameDrafts(s,now);
 if(d.length!==2||!d[0].text.includes("1. LAL @ MIN")||d[0].text.includes("NYK")||!d[0].text.includes("8:00 PM ET"))throw Error("ranking");
 if(pregameDrafts({...s,date:"2026-12-17"},now).length)throw Error("date");
 if(pregameDrafts({...s,captured_at:new Date(now-86400001).toISOString()},now).length)throw Error("stale");
 if(!pregameDrafts({...s,complete_remaining_slate:false},now)[0].text.includes("available coverage"))throw Error("partial slate");
});