import {seasonProfiles} from "./player_season_context.ts";
import {benchmarks,individualized,calibratedIndividualized,production,type HistoricalGame} from "./player_benchmarks.ts";
type CacheRow={game:{id:number;date:string};player:{id:number};team:{id:number};min:unknown;pts:unknown;reb:unknown;ast:unknown;stl:unknown;blk:unknown};
const validId=(x:unknown)=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
const validDate=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function minutes(x:unknown){if(typeof x==="number")return x;if(typeof x!=="string")return NaN;const m=x.match(/^(\d+):(\d{2})$/);if(m)return +m[2]<60?+m[1]+ +m[2]/60:NaN;return /^\d+(?:\.\d+)?$/.test(x)?+x:NaN;}
export function evaluateCache(cache:{version:number;season:number;through:string;rows:CacheRow[]},asOf:string,policy="original"){
 if(cache.version!==1||!validDate(cache.through)||!validDate(asOf)||cache.through>=asOf||!Array.isArray(cache.rows)||!Number.isInteger(cache.season))throw Error("Invalid verified cache envelope");
 const rows:HistoricalGame[]=[];const games=new Map<number,{date:string;teams:Map<number,{pts:number;n:number;minutes:number}>;players:Set<number>}>();
 const seen=new Set<string>();let excluded=0;
 for(const r of cache.rows){
  if(!validId(r.game?.id)||!validId(r.player?.id)||!validId(r.team?.id)||!validDate(r.game.date)||r.game.date>cache.through)throw Error("Invalid cache identity or cutoff");
  const k=[r.game.id,r.player.id,r.team.id].join(":");if(seen.has(k))throw Error("Duplicate cache row");seen.add(k);
  let g=games.get(r.game.id);if(!g){g={date:r.game.date,teams:new Map(),players:new Set()};games.set(r.game.id,g);}
  if(g.date!==r.game.date||g.players.has(r.player.id))throw Error("Inconsistent game or player identity");g.players.add(r.player.id);
  let t=g.teams.get(r.team.id);if(!t){t={pts:0,n:0,minutes:0};g.teams.set(r.team.id,t);}
  if(typeof r.pts==="number"&&Number.isSafeInteger(r.pts)&&r.pts>=0){t.pts+=r.pts;t.n++;}
  const min=minutes(r.min);if(Number.isFinite(min)&&min>0)t.minutes+=min;
  const stats=[r.pts,r.reb,r.ast,r.stl,r.blk];
  if(!Number.isFinite(min)||min<=0||min>70||!stats.every(v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0)){excluded++;continue;}
  rows.push({player_id:r.player.id,game_id:r.game.id,date:r.game.date,minutes:min,pts:r.pts as number,reb:r.reb as number,ast:r.ast as number,stl:r.stl as number,blk:r.blk as number});
 }
 for(const g of games.values())if(g.teams.size!==2||[...g.teams.values()].some(t=>t.n<5))throw Error("Cache game coverage invalid");
 const current=benchmarks(rows,asOf);
 // Compare full-game statlines at final regulation-equivalent clock, not a reconstruction of live play.
 // Exclude games with uncertain or overtime exposure inferred from team minutes.
 const dates=[...new Set(rows.map(r=>r.date))].sort().slice(-14);
 let entrants=0,exits=0,union=0,eligible=0,covered=0,up=0,down=0,unchanged=0,absShift=0,topOverlap=0,topN=0,slates=0,regulation=0,excludedGames=0;
 const gains:{date:string;player_id:number;game_id:number;production:number;usual:number;baseline:number;challenger:number;delta:number}[]=[];
 for(const date of dates){
  const prior=benchmarks(rows,date);
  const scored:{player_id:number;game_id:number;baseline:number;score:number}[]=[];
  const selected=new Set<number>(),skipped=new Set<number>();
  for(const p of rows.filter(x=>x.date===date)){
   const g=games.get(p.game_id)!;const teams=[...g.teams.values()];
   if(teams.some(t=>Math.abs(t.minutes-240)>6)){skipped.add(p.game_id);continue;}selected.add(p.game_id);
   const args=[p,48,0,Math.abs(teams[0].pts-teams[1].pts),prior[p.player_id]] as const;
   const v=(policy==="original"?individualized(...args):calibratedIndividualized(...args,policy==="strict"?6:8,policy==="strict"?1.5:1))!;
   // Match incumbent admission/rounding; compare membership on the same eligible cohort.
   const base=Math.round(v.baseline*10)/10,score=Math.round(v.score*10)/10;
   if(production(p)<10)continue;
   if(base>=40||score>=40){union++;if(base<40)entrants++;if(base>=40&&score<40)exits++;}
   if(base<40)continue;
   eligible++;if(v.deviation!==null)covered++;
   const delta=score-base;absShift+=Math.abs(delta);if(delta>0)up++;else if(delta<0)down++;else unchanged++;
   scored.push({player_id:p.player_id,game_id:p.game_id,baseline:base,score});
   if(delta>0&&prior[p.player_id])gains.push({date,player_id:p.player_id,game_id:p.game_id,production:production(p),usual:prior[p.player_id].mean,baseline:base,challenger:score,delta});
  }
  regulation+=selected.size;excludedGames+=skipped.size;
  const top=(key:"baseline"|"score")=>scored.slice().sort((a,b)=>b[key]-a[key]||a.game_id-b.game_id||a.player_id-b.player_id).slice(0,5).map(x=>x.game_id+":"+x.player_id);
  const a=top("baseline"),b=new Set(top("score"));if(a.length){slates++;topN+=a.length;topOverlap+=a.filter(x=>b.has(x)).length;}
 }
 return {benchmarks:current,season_profiles:seasonProfiles(rows,asOf),report:{policy,source:"verified pregame cache v1",as_of:asOf,through:cache.through,cache_rows:cache.rows.length,completed_games:games.size,usable_player_games:rows.length,excluded_player_rows:excluded,players_with_benchmarks:Object.keys(current).length,comparison:"last 14 observed dates; regulation-final statline proxy, not live replay or predictive accuracy",dates,regulation_games:regulation,excluded_uncertain_or_ot_games:excludedGames,union_eligible_player_games:union,new_threshold_entrants:entrants,threshold_exits:exits,eligible_player_games:eligible,individualized_player_games:covered,up,down,unchanged,mean_absolute_rating_change:eligible?absShift/eligible:null,top5_overlap:topN?topOverlap/topN:null,slates,largest_gains:gains.sort((a,b)=>b.delta-a.delta).slice(0,10)}};
}
if(import.meta.main){const [path,asOf]=Deno.args;if(!path||!asOf)throw Error("Expected cache path and cutoff");const cache=JSON.parse(await Deno.readTextFile(path));const out=evaluateCache(cache,asOf);const comparisons=[out.report,evaluateCache(cache,asOf,"centered").report,evaluateCache(cache,asOf,"strict").report];if(!Object.keys(out.benchmarks).length||!out.report.eligible_player_games)throw Error("No benchmark/evaluation coverage");await Deno.mkdir("benchmark-output",{recursive:true});await Deno.writeTextFile("benchmark-output/player-benchmarks.json",JSON.stringify({as_of:asOf,through:out.report.through,players:out.benchmarks}));await Deno.writeTextFile("benchmark-output/season-context.json",JSON.stringify({as_of:asOf,through:out.report.through,scope:"regular-season-to-date",players:out.season_profiles}));console.log(JSON.stringify({season_profiles:Object.keys(out.season_profiles).length}));await Deno.writeTextFile("benchmark-output/evaluation.json",JSON.stringify(comparisons,null,2));for(const report of comparisons)console.log(JSON.stringify(report));}
