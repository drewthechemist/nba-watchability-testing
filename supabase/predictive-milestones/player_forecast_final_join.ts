type Row={game?:{id?:unknown;date?:unknown};player?:{id?:unknown};team?:{id?:unknown};pts?:unknown;min?:unknown};
const id=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const dateOK=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function joinFinals(cache:{version:number;through:string;rows:Row[]},archiveGameIds:number[],certifiedGameIds:number[]){
 if(cache.version!==1||!dateOK(cache.through)||!Array.isArray(cache.rows)||archiveGameIds.some(x=>!id(x))||certifiedGameIds.some(x=>!id(x)))throw Error("Invalid final cache input");
 const wanted=new Set(archiveGameIds),certified=new Set(certifiedGameIds),games=new Map<number,{date:string;teams:Map<number,number>;seen:Set<number>;players:{player_id:number;points:number}[]}>();
 for(const r of cache.rows){
 if(!id(r.game?.id)||!wanted.has(r.game.id))continue;
 if(!dateOK(r.game.date)||r.game.date>cache.through||!id(r.player?.id)||!id(r.team?.id))throw Error("Invalid final identity");
 let g=games.get(r.game.id);if(!g){g={date:r.game.date,teams:new Map(),seen:new Set(),players:[]};games.set(r.game.id,g);}
 if(g.date!==r.game.date||g.seen.has(r.player.id))throw Error("Duplicate or conflicting final");
 g.seen.add(r.player.id);
 if(typeof r.pts!=="number"||!Number.isSafeInteger(r.pts)||r.pts<0)continue;
 g.teams.set(r.team.id,(g.teams.get(r.team.id)||0)+1);g.players.push({player_id:r.player.id,points:r.pts});
 }
 const dates:Record<string,string>={},finals:{game_id:number;game_date:string;player_id:number;points:number;certified_final:true}[]=[];
 const excluded:{game_id:number;reason:string}[]=[];
 for(const game_id of wanted){
 const g=games.get(game_id);
 if(!g){excluded.push({game_id,reason:"missing_cache_game"});continue;}
 dates[game_id]=g.date;
 if(!certified.has(game_id)){excluded.push({game_id,reason:"final_status_not_certified"});continue;}
 if(g.teams.size!==2||[...g.teams.values()].some(n=>n<5)){excluded.push({game_id,reason:"incomplete_statlines"});continue;}
 for(const p of g.players)finals.push({game_id,game_date:g.date,...p,certified_final:true});
 }
 return {dates,finals,excluded};
}
