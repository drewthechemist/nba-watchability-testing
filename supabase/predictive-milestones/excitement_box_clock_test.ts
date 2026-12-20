import {embeddedBoxClock} from "./excitement_box_clock.ts";
import {replayUrgency} from "./excitement_player_urgency_replay.ts";
const date="2026-12-20";
const box={game_id:1,observed_at:100,clock_observed_at:100,period:2,home_score:10,away_score:12,box_clock:{source:"live_box_score_time",raw:"Q2 5:00",remaining_seconds:300,period:2},players:[{player_id:3,team_id:4,pts:5,reb:2,ast:1,minutes_played:10}]};
const game={game_id:1,at:95,elapsed:1100,rating:70,home:10,away:12,period:2,paused:false};
Deno.test("same response clock preserves elapsed time and source validation",()=>{const r=embeddedBoxClock(box,1,100);if(!r||r.elapsed!==1140||r.at!==100)throw Error(JSON.stringify(r));});
Deno.test("reject altered clock provenance, period, score, or timestamp",()=>{for(const b of [{...box,clock_observed_at:99},{...box,home_score:-1},{...box,box_clock:{...box.box_clock,source:"unknown"}},{...box,box_clock:{...box.box_clock,period:1}},{...box,box_clock:{...box.box_clock,remaining_seconds:299}}])if(embeddedBoxClock(b,1,100))throw Error("invalid accepted");});
Deno.test("embedded matches do not require independent clock archive",()=>{const r=replayUrgency([],[{game_id:1,game_date:date,observed_at:100,box}],[],"embedded_preferred");if(r.matched_boxes!==1||r.embedded_matches!==1||r.fallback_matches!==0||r.unmatched_boxes!==0)throw Error(JSON.stringify(r));});
Deno.test("legacy and fallback counters reflect accepted observations only",()=>{const b={...box,box_clock:undefined};const rows=[{game_id:1,game_date:date,observed_at:100,box:b},{game_id:1,game_date:date,observed_at:200,box:{...b,observed_at:200}}];for(const mode of ["legacy","embedded_preferred"] as const){const r=replayUrgency([game],rows,[],mode);if(r.matched_boxes!==1||r.fallback_matches!==1||r.embedded_matches!==0||r.unmatched_boxes!==1)throw Error(JSON.stringify(r));}});
Deno.test("legacy mode ignores embedded clock while challenger prefers it",()=>{const rows=[{game_id:1,game_date:date,observed_at:100,box}];const a=replayUrgency([game],rows,[]),b=replayUrgency([game],rows,[],"embedded_preferred");if(a.fallback_matches!==1||b.embedded_matches!==1||b.fallback_matches!==0)throw Error(JSON.stringify({a,b}));});

const sample={game_id:1,game_date:date,observed_at:100,box};
Deno.test("wrong-quarter clocks never inflate replay coverage",()=>{
 const prior={...game,period:1,elapsed:700};
 const legacy=replayUrgency([prior],[sample],[]);
 const challenger=replayUrgency([prior],[sample],[],"embedded_preferred");
 if(legacy.matched_boxes||legacy.unmatched_boxes!==1||challenger.source_overlap?.embedded_only!==1)throw Error("period mismatch");
});
Deno.test("overlap distinguishes new coverage from clock substitution",()=>{
 const r=replayUrgency([game],[sample],[],"embedded_preferred");
 if(r.source_overlap?.both!==1||r.source_overlap.embedded_only||r.fallback_matches)throw Error("double counted");
});
Deno.test("future embedded clock cannot mask an eligible prior clock",()=>{
 const row={...sample,box:{...box,observed_at:101,clock_observed_at:101}};
 const r=replayUrgency([game],[row],[],"embedded_preferred");
 if(r.source_overlap?.prior_only!==1||r.fallback_matches!==1)throw Error(JSON.stringify(r));
});
Deno.test("paused, stale and duplicate clocks add no coverage",()=>{
 const row={...sample,box:{...box,box_clock:undefined}};
 for(const clocks of [[{...game,paused:true}],[{...game,at:84}],[game,game]]){
   const r=replayUrgency(clocks,[row],[],"embedded_preferred");
   if(r.source_overlap?.neither!==1||r.matched_boxes)throw Error(JSON.stringify(r));
 }
});
