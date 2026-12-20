import {buildScoringCache} from "./player_forecast_cache.ts";
import {joinFinals} from "./player_forecast_final_join.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";
type Cache=Parameters<typeof buildScoringCache>[0];
type Row=Cache["rows"][number]&{reb?:unknown;ast?:unknown};
const stat=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
function minutes(v:unknown){if(typeof v==="number")return v;if(typeof v!=="string")return NaN;const m=v.match(/^(\d+):(\d{2})$/);if(m)return +m[2]<60?+m[1]+ +m[2]/60:NaN;return /^\d+(?:\.\d+)?$/.test(v)?+v:NaN;}
export function buildAllAroundCache(cache:Cache&{rows:Row[]},cutoffs:string[],archiveIds:number[],certifiedIds:number[]){
 const validated=buildScoringCache(cache,cutoffs),joined=joinFinals(cache,archiveIds,certifiedIds);
 const rows=(cache.rows as Row[]).flatMap(r=>{const min=minutes(r.min);return stat(r.pts)&&stat(r.reb)&&stat(r.ast)&&Number.isFinite(min)&&min>0&&min<=70?[{game_id:r.game!.id as number,player_id:r.player!.id as number,date:r.game!.date as string,points:r.pts,rebounds:r.reb,assists:r.ast,minutes:min}]:[];});
 const snapshots=validated.snapshots.map(s=>{
 const groups=new Map<number,typeof rows>();
 let through="";
 for(const row of rows){if(row.date>=s.as_of)continue;const list=groups.get(row.player_id)||[];list.push(row);groups.set(row.player_id,list);if(row.date>through)through=row.date;}
 const players:Record<string,AllAroundBaseline>={};
 for(const [id,list] of groups){if(list.length<10)continue;const avg=(key:"points"|"rebounds"|"assists"|"minutes")=>list.reduce((sum,r)=>sum+r[key],0)/list.length;players[id]={points_per_game:avg("points"),rebounds_per_game:avg("rebounds"),assists_per_game:avg("assists"),minutes_per_game:avg("minutes"),games:list.length};}
 return {as_of:s.as_of,through,players};
 });
 const index=new Map((cache.rows as Row[]).map(r=>[r.game!.id+":"+r.player!.id,r]));
 const finals=joined.finals.flatMap(f=>{const r=index.get(f.game_id+":"+f.player_id);return r&&stat(r.reb)&&stat(r.ast)?[{...f,rebounds:r.reb,assists:r.ast}]:[];});
 return {version:"player-all-around-cache-v1",snapshots,finals,coverage:{appearances:rows.length,scoring_appearances:validated.appearances,finals:finals.length,scoring_finals:joined.finals.length},excluded_games:joined.excluded};
}
