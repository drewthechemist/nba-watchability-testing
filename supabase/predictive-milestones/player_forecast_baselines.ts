import type {ScoringBaseline} from "./player_forecast_acceleration.ts";
export type Appearance={player_id:number;game_id:number;date:string;pts:number;minutes:number};
const dateOK=(s:string)=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const id=(n:number)=>Number.isSafeInteger(n)&&n>0;
export function scoringBaselines(rows:Appearance[],asOf:string){
 if(!dateOK(asOf))throw Error("Invalid cutoff");
 const groups=new Map<number,Appearance[]>(),seen=new Set<string>();
 for(const r of rows){
 if(!dateOK(r.date))throw Error("Invalid appearance date");
 if(r.date>=asOf)continue;
 if(!id(r.player_id)||!id(r.game_id)||!Number.isSafeInteger(r.pts)||r.pts<0||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>70)continue;
 const key=r.player_id+":"+r.game_id;if(seen.has(key))throw Error("Duplicate appearance");seen.add(key);
 const a=groups.get(r.player_id)||[];a.push(r);groups.set(r.player_id,a);
 }
 const players:Record<string,ScoringBaseline&{points_sd:number;season_high:number}>={};
 for(const [player,a] of groups){
 if(a.length<10)continue;
 const games=a.length,mean=a.reduce((s,x)=>s+x.pts,0)/games;
 players[player]={games,points_per_game:mean,minutes_per_game:a.reduce((s,x)=>s+x.minutes,0)/games,points_sd:Math.sqrt(a.reduce((s,x)=>s+(x.pts-mean)**2,0)/(games-1)),season_high:Math.max(...a.map(x=>x.pts))};
 }
 return {as_of:asOf,scope:"provided-prior-appearances",players};
}
