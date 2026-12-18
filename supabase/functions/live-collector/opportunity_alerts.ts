// Descriptive only: no change to the intensity score or existing achievement floor.
import type {Row} from "./momentum.ts";
type Player={player_id:number;name:string;pts:number;reb:number;ast:number;minutes_played?:number};
export function opportunityAlerts(row:Row,players:Player[]):string[]{
 if(row.paused||row.period<2||row.period>4)return [];
 const raw=row.clock.replace(/^Q[1-4]\s+/i,"").trim(),m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 if(!m||Number(m[2])>=60)return [];
 const left=Number(m[1]||0)+Number(m[2])/60;
 if(left<=0||left>12)return [];
 const remaining=(4-row.period)*12+left,elapsed=48-remaining,margin=Math.abs(row.home_score-row.away_score);
 if(elapsed<18||remaining<1||margin>=22)return [];
 const out:string[]=[];
 for(const p of players){
  const min=p.minutes_played;
  if(!p.name?.trim()||!Number.isSafeInteger(p.player_id)||!Number.isFinite(min)||min===undefined||min<8||min>elapsed+.1||![p.pts,p.reb,p.ast].every(x=>Number.isSafeInteger(x)&&x>=0))continue;
  const opportunity=margin>=18?(elapsed>=36?.4:.7):margin>=12?(elapsed>=36?.75:.9):1;
  const expected=remaining*Math.min(.94,min/elapsed)*opportunity;
  const rates=[(p.pts+8*.45)/(min+8),(p.reb+8*.17)/(min+8),(p.ast+8*.13)/(min+8)];
  for(const target of [50,60,70]){
   const gap=target-p.pts;
   if(gap>0&&p.pts>=target-18&&expected>=1&&rates[0]*expected>=gap&&gap/remaining<=2.5)out.push(p.name+": "+target+"-point game watch ("+p.pts+" points)");
  }
  const gaps=[p.pts,p.reb,p.ast].map(x=>Math.max(0,10-x));
  if(gaps.some(x=>x>0)&&gaps.filter(x=>x===0).length>=1&&expected>=2&&gaps.every((g,i)=>g===0||rates[i]*expected>=g))out.push(p.name+": opportunity-adjusted triple-double watch ("+p.pts+" PTS, "+p.reb+" REB, "+p.ast+" AST)");
 }
 return [...new Set(out)].slice(0,6);
}
