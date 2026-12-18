// Experimental player watchability, not efficiency or a milestone probability.
import type {History} from "./player_collection.ts";
import type {Row} from "./momentum.ts";
const clamp=(x:number)=>Math.max(0,Math.min(100,x));
type Pursuit={label:string;current:number;target:number;unit:string;needed:number;remaining_minutes:number};
export function milestonePursuits(p:{pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number},elapsed:number,remaining:number,margin:number):Pursuit[]{
 if(!Number.isFinite(elapsed)||!Number.isFinite(remaining)||!Number.isFinite(margin)||elapsed<18||remaining<1||margin>=20||![p.pts,p.reb,p.ast,p.stl,p.blk,p.fg3m].every(x=>Number.isSafeInteger(x)&&x>=0))return [];
 const candidates=[{v:p.pts,t:p.pts<50?50:p.pts<60?60:70,min:p.pts<50?32:p.pts<60?45:55,rate:2.5,gap:8,unit:"points"},{v:p.fg3m,t:p.fg3m<10?10:15,min:p.fg3m<10?6:11,rate:.65,gap:2,unit:"made threes"},{v:p.ast,t:20,min:14,rate:1,gap:3,unit:"assists"},{v:p.reb,t:30,min:21,rate:1.3,gap:4,unit:"rebounds"}];
 const out:Pursuit[]=[];
 for(const x of candidates){const needed=x.t-x.v;if(needed<=0||x.v<x.min||needed/remaining>x.rate||(!(needed<=x.gap)&&x.v+x.v/elapsed*.65*remaining<x.t))continue;
 out.push({label:x.t+" "+x.unit,current:x.v,target:x.t,unit:x.unit,needed,remaining_minutes:Math.round(remaining*10)/10});}
 const cats=[{v:p.pts,unit:"points"},{v:p.reb,unit:"rebounds"},{v:p.ast,unit:"assists"},{v:p.stl,unit:"steals"},{v:p.blk,unit:"blocks"}].sort((a,b)=>b.v-a.v);
 const doubles=cats.filter(x=>x.v>=10).length;
 if((doubles===2||doubles===3)&&cats[doubles].v>=8&&remaining>=2){const x=cats[doubles];out.push({label:doubles===2?"Triple-double":"Quadruple-double",current:x.v,target:10,unit:x.unit,needed:10-x.v,remaining_minutes:Math.round(remaining*10)/10});}
 return out.sort((a,b)=>a.needed/a.target-b.needed/b.target||a.label.localeCompare(b.label)).slice(0,2);
}

export function playerLeaderboard(rows:Row[],history:History,now:number){
 const result:{game_id:number;player_id:number;name:string;matchup:string;clock:string;period:number;observed_at:number;score:number;pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number;reason:string;pursuits:Pursuit[]}[]=[];
 if(!Number.isFinite(now))return result;
 for(const g of rows){
  const c=history?.[String(g.game_id)]?.current;
  if(g.paused||!c||c.game_id!==g.game_id||c.period!==g.period||c.home_score!==g.home_score||c.away_score!==g.away_score||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30||!Array.isArray(c.players)||new Set(c.players.map(p=>p.player_id)).size!==c.players.length)continue;
  const raw=g.clock.replace(/^(?:Q[1-4]|\d*OT)\s+/i,"").trim();
  const m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
  if(!m||Number(m[2])>=60||!Number.isInteger(g.period)||g.period<1)continue;
  const left=Number(m[1]||0)+Number(m[2])/60,periodLength=g.period<=4?12:5;
  if(left<=0||left>periodLength)continue;
  const elapsed=g.period<=4?(g.period-1)*12+12-left:48+(g.period-5)*5+5-left;
  if(elapsed<3)continue;
  const remaining=Math.max(0,48-elapsed)+(g.period>4?left:0);
  for(const p of c.players){
   if(!Number.isSafeInteger(p.player_id)||p.player_id<=0||typeof p.name!=="string"||!p.name.trim()||p.name.length>100||![p.pts,p.reb,p.ast,p.stl,p.blk,p.fg3m].every(x=>Number.isSafeInteger(x)&&x>=0)||p.fg3m*3>p.pts||p.pts>Math.max(c.home_score,c.away_score))continue;
   const production=p.pts+1.25*p.reb+1.5*p.ast+2.5*(p.stl+p.blk);
   // Eight pseudo-minutes of ordinary production stabilize small early samples.
   const pace=(production+6)/(elapsed+8)*48;
   const paceScore=clamp((pace-15)*1.5);
   const achieved=clamp(production*1.35);
   const opportunity=clamp((pace-22)*1.8)*Math.min(1,remaining/18);
   const context=clamp(100-4*Math.abs(g.home_score-g.away_score));
   const score=Math.round((.48*paceScore+.27*achieved+.20*opportunity+.05*context)*10)/10;
   if(score<40||production<10)continue;
   const reason=p.pts>=50?"50-point performance":p.pts>=40?"40-point performance":p.pts>=20&&elapsed<=12?"Explosive first-quarter scoring":p.blk>=6?"Exceptional shot blocking":p.reb>=10&&p.ast>=10&&p.pts>=10?"Triple-double":paceScore>=85?"Exceptional statistical pace":"Strong individual performance";
   result.push({game_id:g.game_id,player_id:p.player_id,name:p.name,matchup:g.matchup,clock:g.clock,period:g.period,observed_at:c.observed_at,score,pts:p.pts,reb:p.reb,ast:p.ast,stl:p.stl,blk:p.blk,fg3m:p.fg3m,reason,pursuits:milestonePursuits(p,elapsed,remaining,Math.abs(g.home_score-g.away_score))});
  }
 }
 return result.sort((a,b)=>b.score-a.score||b.pts-a.pts||a.game_id-b.game_id||a.player_id-b.player_id).slice(0,25);
}
