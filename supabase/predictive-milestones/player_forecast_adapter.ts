export type PlayerObservation={game_id:number;player_id:number;team_id:number;at:number;period:number;points:number;minutes:number;assists:number;rebounds:number};
export type PlayerBenchmark={mean:number;sd:number;games:number;minutes:number};
export type BenchmarkSnapshot={as_of:string;through:string;players:Record<string,unknown>};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const integer=(v:unknown):v is number=>finite(v)&&Number.isSafeInteger(v)&&v>=0;
const positive=(v:unknown):v is number=>integer(v)&&v>0;
const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function adaptPlayerBox(box:unknown,expectedGame:number,expectedAt:number):PlayerObservation[]{
 if(!record(box)||!positive(expectedGame)||!finite(expectedAt)||expectedAt<=0||box.game_id!==expectedGame||!finite(box.observed_at)||Math.abs(box.observed_at-expectedAt)>1||!positive(box.period)||box.period>20||!Array.isArray(box.players)||box.players.length>60)return [];
 const counts=new Map<number,number>();
 for(const p of box.players)if(record(p)&&positive(p.player_id))counts.set(p.player_id,(counts.get(p.player_id)||0)+1);
 const result:PlayerObservation[]=[];
 for(const p of box.players){
 if(!record(p)||!positive(p.player_id)||counts.get(p.player_id)!==1||!positive(p.team_id)||!integer(p.pts)||!integer(p.ast)||!integer(p.reb)||!finite(p.minutes_played)||p.minutes_played<=0||p.minutes_played>Math.min(48+Math.max(0,box.period-4)*5,Math.min(box.period,4)*12+Math.max(0,box.period-4)*5))continue;
 result.push({game_id:expectedGame,player_id:p.player_id,team_id:p.team_id,at:expectedAt,period:box.period,points:p.pts,minutes:p.minutes_played,assists:p.ast,rebounds:p.reb});
 }
 return result;
}
// The caller must supply the actual schedule game date, not the UTC poll date.
export function priorBenchmark(snapshots:BenchmarkSnapshot[],player:number,gameDate:string):PlayerBenchmark|null{
 if(!positive(player)||!date(gameDate))return null;
 const eligible=snapshots.filter(s=>record(s)&&date(s.as_of)&&date(s.through)&&s.through<s.as_of&&s.as_of<=gameDate&&s.through<gameDate&&record(s.players)).sort((a,b)=>b.as_of.localeCompare(a.as_of));
 if(!eligible.length||eligible.filter(s=>s.as_of===eligible[0].as_of).length!==1)return null;
 const p=eligible[0].players[String(player)];
 if(!record(p)||!finite(p.mean)||p.mean<0||!finite(p.sd)||p.sd<=0||!integer(p.games)||p.games<10||!finite(p.minutes)||p.minutes<5||p.minutes>60)return null;
 return {mean:p.mean,sd:p.sd,games:p.games,minutes:p.minutes};
}
