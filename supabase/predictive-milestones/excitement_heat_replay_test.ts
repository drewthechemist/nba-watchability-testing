import {heat} from "./excitement_heat_replay.ts";
const a={player_id:1,team_id:1,pts:10,reb:4,ast:2,blk:0,stl:0,minutes_played:10};
const b={...a,minutes_played:11};
Deno.test("single three does not change heat",()=>{if(heat(60,a,{...b,pts:13})!==60)throw Error();});
Deno.test("reward broad production",()=>{if(heat(60,a,{...b,pts:12,reb:6,ast:4})<=60)throw Error();});
Deno.test("bench decay bounded",()=>{if(heat(60,a,a)!==54)throw Error();});
Deno.test("ignore corrections",()=>{if(heat(60,a,{...b,reb:3,pts:20})!==60)throw Error();});
Deno.test("cap bursts",()=>{if(heat(95,a,{...b,pts:30})!==100)throw Error();});