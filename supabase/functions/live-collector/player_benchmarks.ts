// Offline challenger: historical final-game production, not a probability.
export type Production={pts:number;reb:number;ast:number;stl:number;blk:number};
export type HistoricalGame=Production&{player_id:number;game_id:number;date:string;minutes:number};
export type Benchmark={games:number;mean:number;sd:number;minutes:number};
export const production=(p:Production)=>p.pts+1.25*p.reb+1.5*p.ast+2.5*(p.stl+p.blk);
const valid=(p:Production)=>[p.pts,p.reb,p.ast,p.stl,p.blk].every(x=>Number.isSafeInteger(x)&&x>=0);
const clamp=(x:number)=>Math.max(0,Math.min(100,x));
export function benchmarks(rows:HistoricalGame[],asOf:string):Record<string,Benchmark>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(asOf))throw Error("invalid cutoff");
 const groups=new Map<number,HistoricalGame[]>(),counts=new Map<string,number>();
 for(const r of rows){const key=r.player_id+":"+r.game_id;counts.set(key,(counts.get(key)||0)+1);}
 for(const r of rows){if(!Number.isSafeInteger(r.player_id)||r.player_id<=0||!Number.isSafeInteger(r.game_id)||r.game_id<=0||counts.get(r.player_id+":"+r.game_id)!==1||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||r.date>=asOf||!valid(r)||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>70)continue;const a=groups.get(r.player_id)||[];a.push(r);groups.set(r.player_id,a);}
 const result:Record<string,Benchmark>={};
 for(const [id,all] of groups){const a=all.sort((x,y)=>y.date.localeCompare(x.date)||y.game_id-x.game_id).slice(0,30);if(a.length<10)continue;const mean=a.reduce((s,x)=>s+production(x),0)/a.length;const sd=Math.sqrt(a.reduce((s,x)=>s+(production(x)-mean)**2,0)/(a.length-1));result[id]={games:a.length,mean,sd,minutes:a.reduce((s,x)=>s+x.minutes,0)/a.length};}
 return result;
}
export function individualized(p:Production,elapsed:number,remaining:number,margin:number,b?:Benchmark){
 if(!valid(p)||![elapsed,remaining,margin].every(Number.isFinite)||elapsed<3||remaining<0||margin<0)return null;
 const v=production(p),pace=(v+6)/(elapsed+8)*48,paceScore=clamp((pace-15)*1.5),achieved=clamp(v*1.35),opportunity=clamp((pace-22)*1.8)*Math.min(1,remaining/18),context=clamp(100-4*margin);
 const baseline=.48*paceScore+.27*achieved+.20*opportunity+.05*context;
 if(!b||!Number.isInteger(b.games)||b.games<10||![b.mean,b.sd,b.minutes].every(Number.isFinite)||b.mean<0||b.sd<0||b.minutes<=0||b.minutes>70||elapsed<12||v<15)return {baseline,score:baseline,deviation:null};
 // Game-clock exposure proxy, not actual minutes played. Shrink the expected pace toward normal production.
 const fraction=Math.min(1,elapsed/48),expected=b.mean*fraction;
 const z=(v-expected)/Math.max(8,b.sd)*Math.sqrt(fraction);
 const deviation=clamp(50+20*z),confidence=Math.min(1,b.games/25)*Math.min(1,elapsed/24);
 const candidate=.35*paceScore+.25*achieved+.15*opportunity+.20*deviation+.05*context;
 return {baseline,score:clamp(baseline+confidence*Math.max(-8,Math.min(12,candidate-baseline))),deviation};
}

// Centered additive challenger: preserve the absolute rating scale.
// A routine outing (z=0) receives no uplift; exceptional deviations must clear a deadband.
export function calibratedIndividualized(p:Production,elapsed:number,remaining:number,margin:number,b?:Benchmark,cap=8,deadband=1){
 const original=individualized(p,elapsed,remaining,margin,b);
 if(!original)return null;
 if(original.deviation===null||!b)return {baseline:original.baseline,score:original.baseline,deviation:null};
 const fraction=Math.min(1,elapsed/48),z=(production(p)-b.mean*fraction)/Math.max(8,b.sd)*Math.sqrt(fraction);
 const confidence=Math.min(1,b.games/25)*Math.min(1,elapsed/24);
 const delta=Math.sign(z)*Math.min(cap,Math.max(0,Math.abs(z)-deadband)*4)*confidence;
 return {baseline:original.baseline,score:clamp(original.baseline+delta),deviation:z};
}
