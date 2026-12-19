import {collectPlayerStats} from "../supabase/functions/live-collector/player_collection.ts";
import {editorialEvents} from "../supabase/functions/live-collector/editorial_events.ts";
import {milestoneDraft,heatingDraft,playerSpotlightDrafts} from "../supabase/editorial-batch/creative_drafts.ts";
function check(v:unknown,msg:string){if(!v)throw Error(msg)}
Deno.test("normalized provider-shaped box scores reach branded editorial drafts",async()=>{
 const now=1797600000;
 const game={id:123,date:"2026-12-18",home_team:{id:1},visitor_team:{id:2},period:4,home_team_score:100,visitor_team_score:98};
 const player=(id:number,first_name:string,last_name:string,pts:number)=>({player:{id,first_name,last_name},pts,reb:4,ast:5,stl:0,blk:0,fg3m:2});
 const raw=(pts:number)=>({data:[{...game,status_state:"in_progress",home_team:{id:1,players:[player(7,"Example","Player",pts),player(8,"Other","Player",100-pts)]},visitor_team:{id:2,players:[player(9,"Away","One",49),player(10,"Away","Two",49)]}}]});
 let calls=0;
 const sample=async(pts:number,at:number)=>collectPlayerStats([game],{}, {admit:async()=>true,fetchBoxes:async()=>{calls++;return raw(pts)},now:()=>at});
 const row={game_id:123,matchup:"DAL @ PHI",period:4,home_score:100,away_score:98,clock:"Q4 7:24",score:92.1,reasons:["Example Player: 50-point game watch (46 points)"]};
 const first=await sample(46,now);
 check(first.status==="ok"&&first.history["123"]?.current.players.length===4,"normalization");
 const event=editorialEvents([row],first.history,now).find(e=>e.player_id===7);
 check(event?.stage==="watch","watch event");
 const draft=milestoneDraft({...event,event});
 check(draft?.graphic?.headline==="46 POINTS"&&draft.graphic.detail==="4 More for 50 Points"&&draft.text.includes("Example Player"),"branded watch");
 const second=await sample(48,now+5);
 const next=editorialEvents([row],second.history,now+5).find(e=>e.player_id===7);
 check(next?.stage==="watch"&&milestoneDraft({...next,event:next})?.id===draft?.id,"stable identity");
 const third=await sample(50,now+10);
 const achieved=editorialEvents([row],third.history,now+10).find(e=>e.player_id===7);
 const done=milestoneDraft({...achieved,event:achieved});
 check(achieved?.stage==="achieved"&&done?.graphic?.headline==="50 POINTS"&&done.id!==draft?.id,"achievement transition");
 check(!editorialEvents([row],first.history,now+31).length,"stale rejection");
 check(!editorialEvents([{...row,home_score:101}],first.history,now).length,"score mismatch rejection");
 check(!editorialEvents([{...row,paused:true}],first.history,now).length,"pause rejection");
 const denied=await collectPlayerStats([game],{}, {admit:async()=>false,fetchBoxes:async()=>{throw Error("must not fetch")},now:()=>now});
 check(denied.status==="budget denied"&&calls===3,"budget protection");
 const heat=heatingDraft(row);
 check(heat?.graphic?.detail==="One-Possession Game"&&heat.graphic.headline==="98 – 100","live score order");
});

Deno.test("player spotlight requires fresh synchronized high-intensity data",()=>{
 const now=1797600000000;
 const g={game_id:123,matchup:"DAL @ PHI",period:4,clock:"Q4 7:24",paused:false};
 const p={...g,player_id:7,name:"Example Player",observed_at:now/1000,score:94.2,pts:46,reb:10,ast:9,stl:0,blk:0,fg3m:6,pursuits:[{unit:"points",current:46,target:50,needed:4}]};
 const live={observed_at:new Date(now).toISOString(),payload:{rankings:[g],player_leaderboard:[p,p]}};
 const out=playerSpotlightDrafts(live,now);
 check(out.length===1&&out[0].id==="spotlight:123:7"&&out[0].graphic?.type==="player"&&out[0].graphic?.detail==="4 points away from 50","valid spotlight");
 check(playerSpotlightDrafts(live,now+31000).length===0,"stale player");
 check(playerSpotlightDrafts(live,now-1000).length===0,"future feed");
 check(playerSpotlightDrafts({...live,payload:{...live.payload,rankings:[{...g,paused:true}]}},now).length===0,"paused");
 check(playerSpotlightDrafts({...live,payload:{...live.payload,player_leaderboard:[{...p,score:79}]}},now).length===0,"weak performance");
});
