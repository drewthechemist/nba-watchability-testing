import {recall} from "./excitement_moment_recall.ts";
const date="2026-12-19";
const f={game_id:1,player_id:3,game_date:date,points:24,rebounds:2,assists:1,certified_final:true};
const p={as_of:date,through:"2026-12-18",players:{"3":{points_per_game:16,minutes_per_game:30,rebounds_per_game:2,assists_per_game:1,games:12}}};
const signal={issued_at:100,alert:{game_id:1,player_id:3,category:"points" as const,target:24}};
const box=(at:number,pts:number)=>({game_id:1,observed_at:at,box:{game_id:1,period:3,observed_at:at,players:[{player_id:3,team_id:4,pts,reb:2,ast:1,minutes_played:15}]}});
Deno.test("unalerted finals count",()=>{if(recall([f],[p],[],[]).overall.recall!==0)throw Error();});
Deno.test("bound warning with independent boxes",()=>{
 const a=recall([f],[p],[signal],[box(190,24),box(140,22)]).overall;
 if(a.still_below_30s!==1||a.still_below_60s)throw Error();});
Deno.test("late alert rejected",()=>{if(recall([f],[p],[signal],[box(100,24)]).overall.warned)throw Error();});
Deno.test("correction rejects warning",()=>{if(recall([f],[p],[signal],[box(140,22),box(160,20)]).overall.warned)throw Error();});
Deno.test("no baseline is excluded",()=>{if(recall([f],[],[],[]).overall.recall!==null)throw Error();});

Deno.test("backup uses recent activity and counts missed targets",()=>{
 const rows=[box(100,18),box(130,22),box(175,22)];
 rows[1].box.players[0].minutes_played=15.5;
 const a=recall([f],[p],[],rows).backup;
 if(a.extra!==1||a.additional!==1||a.early!==1||recall([{...f,points:22}],[p],[],rows).backup.below!==1)throw Error("backup");
 if(recall([f],[p],[signal],rows).backup.extra)throw Error("duplicate");
});
