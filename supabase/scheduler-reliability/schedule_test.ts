import {dueSlot,canDispatch} from "./schedule.ts";
function eq(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}))}
Deno.test("winter morning",()=>eq(dueSlot(new Date("2026-12-15T10:00:00Z"),false)?.key,"2026-12-15:pregame:5"));
Deno.test("summer morning",()=>eq(dueSlot(new Date("2027-07-15T09:00:00Z"),false)?.key,"2027-07-15:pregame:5"));
Deno.test("winter afternoon",()=>eq(dueSlot(new Date("2026-12-15T18:00:00Z"),false)?.key,"2026-12-15:pregame:13"));
Deno.test("summer afternoon",()=>eq(dueSlot(new Date("2027-07-15T17:00:00Z"),false)?.key,"2027-07-15:pregame:13"));
Deno.test("bounded catchup",()=>{eq(dueSlot(new Date("2026-12-15T10:59:00Z"),false)?.kind,"pregame");eq(dueSlot(new Date("2026-12-15T11:00:00Z"),false),null)});
Deno.test("disabled, duplicate and busy cannot dispatch",()=>{const s=dueSlot(new Date("2026-12-15T10:00:00Z"),false)!;eq(canDispatch(s,false,new Set(),false),false);eq(canDispatch(s,true,new Set([s.key]),false),false);eq(canDispatch(s,true,new Set(),true),false);eq(canDispatch(s,true,new Set(),false),true)});
Deno.test("injury check only when due",()=>{const d=new Date("2026-12-15T20:01:00Z");eq(dueSlot(d,false),null);eq(dueSlot(d,true)?.workflow,"adaptive-injury-refresh.yml")});
Deno.test("invalid time fails closed",()=>eq(dueSlot(new Date(NaN),true),null));
Deno.test("fall-back injury slots distinct",()=>{const a=dueSlot(new Date("2026-11-01T05:10:00Z"),true),b=dueSlot(new Date("2026-11-01T06:10:00Z"),true);eq(a?.key===b?.key,false)});
