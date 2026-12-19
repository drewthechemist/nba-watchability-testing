import {calibratedIndividualized,type Benchmark} from "./player_benchmarks.ts";
type History=Record<string,{current:any}>;
type Row={game_id:number;period:number;clock:string;home_score:number;away_score:number;paused:boolean};
export type BenchmarkSnapshot={as_of:string;through:string;players:Record<string,Benchmark>};
export function benchmarkShadow(rows:Row[],history:History,snapshot:BenchmarkSnapshot,now:number,slateDate:string){
 if(!Number.isFinite(now)||!/^\d{4}-\d{2}-\d{2}$/.test(slateDate)||!snapshot||snapshot.as_of!==slateDate||!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.through)||snapshot.through>=slateDate||!snapshot.players)return [];
 const out:{game_id:number;player_id:number;observed_at:number;period:number;clock:string;baseline:number;strict:number;centered:number;benchmark_games:number;deviation:number}[]=[];
 for(const g of rows){
 const c=history?.[String(g.game_id)]?.current;
 if(g.paused||!c||c.game_id!==g.game_id||c.period!==g.period||c.home_score!==g.home_score||c.away_score!==g.away_score||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30||!Array.isArray(c.players)||new Set(c.players.map((p:any)=>p.player_id)).size!==c.players.length)continue;
 const raw=g.clock.replace(/^(?:Q[1-4]|\d*OT)\s+/i,"").trim(),m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 if(!m||Number(m[2])>=60||!Number.isInteger(g.period)||g.period<1)continue;
 const left=Number(m[1]||0)+Number(m[2])/60,length=g.period<=4?12:5;
 if(left<=0||left>length)continue;
 const elapsed=g.period<=4?(g.period-1)*12+12-left:48+(g.period-5)*5+5-left;
 const remaining=Math.max(0,48-elapsed)+(g.period>4?left:0);
 for(const p of c.players){
 const b=snapshot.players[String(p.player_id)];
 if(!b||!Number.isSafeInteger(p.player_id)||p.player_id<=0||!Number.isSafeInteger(p.fg3m)||p.fg3m<0||p.fg3m*3>p.pts||p.pts>Math.max(c.home_score,c.away_score))continue;
 const args=[p,elapsed,remaining,Math.abs(g.home_score-g.away_score),b] as const;
 const strict=calibratedIndividualized(...args,6,1.5),centered=calibratedIndividualized(...args,8,1);
 if(!strict||!centered||strict.deviation===null||Math.max(strict.baseline,strict.score,centered.score)<40)continue;
 const round=(n:number)=>Math.round(n*10)/10;
 out.push({game_id:g.game_id,player_id:p.player_id,observed_at:c.observed_at,period:g.period,clock:g.clock,baseline:round(strict.baseline),strict:round(strict.score),centered:round(centered.score),benchmark_games:b.games,deviation:round(strict.deviation)});
 }
 }
 return out.sort((a,b)=>a.game_id-b.game_id||a.player_id-b.player_id);
}
