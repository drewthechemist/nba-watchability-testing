// Private challenger. Historical games must have been available before the prediction.
export type HistoricalGame={game_id:number;available_at:number;minutes:number;pts:number;reb:number;ast:number};
export function historicalRates(history:HistoricalGame[],gameId:number,asOf:number){
 const seen=new Set<number>();let minutes=0;const totals=[0,0,0];let games=0;
 for(const g of [...history].sort((a,b)=>b.available_at-a.available_at)){
 if(games>=20)break;
 if(!Number.isSafeInteger(g.game_id)||g.game_id<=0||g.game_id===gameId||seen.has(g.game_id)||!Number.isFinite(g.available_at)||g.available_at>=asOf||!Number.isFinite(g.minutes)||g.minutes<1||g.minutes>75||![g.pts,g.reb,g.ast].every(x=>Number.isSafeInteger(x)&&x>=0))continue;
 seen.add(g.game_id);games++;minutes+=g.minutes;[g.pts,g.reb,g.ast].forEach((v,i)=>totals[i]+=v);
 }
 const baseline=[.45,.17,.13];const usable=games>=3&&minutes>=60;
 return {games,minutes,usable,rates:baseline.map((v,i)=>usable?(totals[i]+120*v)/(minutes+120):v)};
}
export function individualizedPursuit(p:{pts:number;reb:number;ast:number;minutes_played:number},elapsed:number,margin:number,prior:ReturnType<typeof historicalRates>){
 const m=p.minutes_played,remaining=48-elapsed;
 if(![m,elapsed,margin].every(Number.isFinite)||m<8||elapsed<18||elapsed>=48||m>elapsed+.1||![p.pts,p.reb,p.ast].every(x=>Number.isSafeInteger(x)&&x>=0))return null;
 const stats=[p.pts,p.reb,p.ast],gaps=stats.map(x=>Math.max(0,10-x));
 if(gaps.every(x=>x===0))return null;
 const abs=Math.abs(margin),late=elapsed>=36,opportunity=abs>=25?(late?.2:.5):abs>=18?(late?.4:.7):abs>=12?(late?.75:.9):1;
 const expectedMinutes=remaining*Math.min(.94,m/elapsed)*opportunity;
 const rates=stats.map((x,i)=>(x+8*prior.rates[i])/(m+8));
 const projected=stats.map((x,i)=>x+rates[i]*expectedMinutes);
 const feasibility=gaps.reduce((s,g,i)=>g===0?s:Math.min(s,rates[i]*expectedMinutes/g),Infinity);
 return {expectedMinutes,projected,feasibility,tier:expectedMinutes>=1&&feasibility>=1.15?"strong":expectedMinutes>=2&&feasibility>=.8?"watch":"none",historical:prior.usable};
}
