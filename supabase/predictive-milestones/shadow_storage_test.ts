import {mergeShadowStore,RETENTION_SECONDS} from "./shadow_storage.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
const empty={observations:[],finals:[]};
const o:Observation={game_id:1,player_id:1,observed_at:20,elapsed:24,points:34,tier:"high-confidence pursuit"};
const f:FinalGame={game_id:1,observed_at:60,completed:true,coverage:"complete",players:[{player_id:1,points:52}]};
function check(v:boolean){if(!v)throw Error("assertion failed");}
function rejects(fn:()=>unknown){let rejected=false;try{fn()}catch{rejected=true}check(rejected);}
Deno.test("serialize, reload and deduplicate replay",()=>{
 const a=mergeShadowStore(empty,[o],[f],60);
 const b=mergeShadowStore(JSON.parse(JSON.stringify(a)),[o],[f],60);
 check(JSON.stringify(a)===JSON.stringify(b));
 check(b.observations.length===1&&b.finals.length===1);
});
Deno.test("expire old entries and reject future timestamps",()=>{
 const a=mergeShadowStore(empty,[o],[f],60);
 const b=mergeShadowStore(a,[],[],61+RETENTION_SECONDS);
 check(b.observations.length===0&&b.finals.length===0);
 rejects(()=>mergeShadowStore(empty,[o],[],19));
});
Deno.test("reject conflicting replay and invalid completed outcomes",()=>{
 const a=mergeShadowStore(empty,[o],[f],60);
 rejects(()=>mergeShadowStore(a,[{...o,points:35}],[],60));
 rejects(()=>mergeShadowStore(a,[],[{...f,players:[{player_id:1,points:51}]}],60));
 rejects(()=>mergeShadowStore(empty,[o],[{...f,players:[{player_id:1,points:30}]}],60));
});

Deno.test("database JSONB property order and player order do not create false conflicts",()=>{
 const original:FinalGame={...f,players:[{player_id:1,points:52},{player_id:2,points:12}]};
 const reordered:FinalGame={coverage:"complete",players:[{points:12,player_id:2},{points:52,player_id:1}],completed:true,observed_at:60,game_id:1};
 const a=mergeShadowStore(empty,[o],[original],60);
 const b=mergeShadowStore({observations:a.observations,finals:[reordered]},[o],[original],60);
 check(JSON.stringify(a)===JSON.stringify(b));
 rejects(()=>mergeShadowStore(a,[],[{...reordered,players:[{points:13,player_id:2},{points:52,player_id:1}]}],60));
});
