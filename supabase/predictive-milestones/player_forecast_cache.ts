import {scoringBaselines,type Appearance} from "./player_forecast_baselines.ts";
const dateOK=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const id=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0;
function minutes(v:unknown){if(typeof v==="number")return v;if(typeof v!=="string")return NaN;const m=v.match(/^(\d+):(\d{2})$/);if(m)return +m[2]<60?+m[1]+ +m[2]/60:NaN;return /^\d+(?:\.\d+)?$/.test(v)?+v:NaN;}
type CacheRow={game?:{id?:unknown;date?:unknown};player?:{id?:unknown};team?:{id?:unknown};pts?:unknown;min?:unknown};
export function buildScoringCache(cache:{version:number;season:number;through:string;rows:CacheRow[]},cutoffs:string[]){
 if(cache.version!==1||!Number.isInteger(cache.season)||!dateOK(cache.through)||!Array.isArray(cache.rows)||!cutoffs.length||cutoffs.length>180||cutoffs.some(d=>!dateOK(d)||d>new Date(Date.parse(cache.through)+86400000).toISOString().slice(0,10)))throw Error("Invalid cache envelope or cutoff");
 const rows:Appearance[]=[],seen=new Set<string>(),games=new Map<number,{date:string;teams:Map<number,number>}>();
 for(const r of cache.rows){
 if(!id(r.game?.id)||!dateOK(r.game.date)||r.game.date>cache.through||!id(r.player?.id)||!id(r.team?.id))throw Error("Invalid cache identity");
 const key=r.game.id+":"+r.player.id;if(seen.has(key))throw Error("Duplicate appearance");seen.add(key);
 let g=games.get(r.game.id);if(!g){g={date:r.game.date,teams:new Map()};games.set(r.game.id,g);}
 if(g.date!==r.game.date)throw Error("Inconsistent game date");
 const min=minutes(r.min);
 if(typeof r.pts!=="number"||!Number.isSafeInteger(r.pts)||r.pts<0||!Number.isFinite(min)||min<=0||min>70)continue;
 g.teams.set(r.team.id,(g.teams.get(r.team.id)||0)+1);
 rows.push({player_id:r.player.id,game_id:r.game.id,date:r.game.date,pts:r.pts,minutes:min});
 }
 for(const g of games.values())if(g.teams.size!==2||[...g.teams.values()].some(n=>n<5))throw Error("Incomplete game coverage");
 return {version:"player-scoring-cache-v1",season:cache.season,cache_through:cache.through,appearances:rows.length,games:games.size,snapshots:[...new Set(cutoffs)].sort().map(d=>({...scoringBaselines(rows,d),through:rows.filter(r=>r.date<d).reduce((max,r)=>r.date>max?r.date:max,"")}))};
}
if(import.meta.main){const [path,output]=Deno.args;if(!path||!output)throw Error("Expected cache and output path");const cache=JSON.parse(await Deno.readTextFile(path));const dates=[...new Set<string>((cache.rows as CacheRow[]).map(r=>String(r.game?.date)))].sort();const next=new Date(Date.parse(cache.through)+86400000).toISOString().slice(0,10);const result=buildScoringCache(cache,[...dates.slice(-30),next]);await Deno.writeTextFile(output,JSON.stringify(result));console.log(JSON.stringify({version:result.version,games:result.games,appearances:result.appearances,snapshots:result.snapshots.length,latest_players:Object.keys(result.snapshots.at(-1)!.players).length}));}
