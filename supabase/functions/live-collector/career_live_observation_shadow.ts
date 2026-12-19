import {contextualDescriptors,type Profile} from "./player_season_context.ts";
import {careerDescriptorShadow,type CareerSnapshot} from "./career_descriptor_shadow.ts";
export function careerLiveObservationShadow(rows:any[],history:any,snapshot:{as_of:string;through:string;players:Record<string,Profile>}|null,now:number,slateDate:string,careerSnapshot:CareerSnapshot|null=null){
 const out:{game_id:number;player_id:number;observed_at:number;period:number;clock:string;descriptors:string[]}[]=[];
 if(!snapshot||snapshot.as_of!==slateDate||snapshot.through>=slateDate||!Number.isFinite(now)||!Array.isArray(rows))return out;
 for(const g of rows){
 const c=history?.[String(g.game_id)]?.current;
 if(g.paused||!Number.isSafeInteger(g.game_id)||!c||c.game_id!==g.game_id||c.period!==g.period||c.home_score!==g.home_score||c.away_score!==g.away_score||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30||!Array.isArray(c.players)||new Set(c.players.map((p:any)=>p.player_id)).size!==c.players.length||typeof g.clock!=="string")continue;
 const raw=g.clock.replace(/^(?:Q[1-4]|\d*OT)\s+/i,"").trim(),m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 if(!m||Number(m[2])>=60||!Number.isInteger(g.period)||g.period<1||g.period>8)continue;
 const left=Number(m[1]||0)+Number(m[2])/60,length=g.period<=4?12:5;
 if(left<=0||left>length)continue;
 const elapsed=g.period<=4?(g.period-1)*12+12-left:48+(g.period-5)*5+5-left;
 const remaining=Math.max(0,48-elapsed)+(g.period>4?left:0);
 for(const p of c.players){
 const season=snapshot.players[String(p.player_id)];
 if(!season||!Number.isSafeInteger(p.player_id)||p.player_id<=0||p.pts>Math.max(c.home_score,c.away_score))continue;
 const descriptors=careerSnapshot?careerDescriptorShadow(p.player_id,p,season,careerSnapshot,slateDate,elapsed,remaining,g.regular_season===true):contextualDescriptors(p,{season},elapsed,remaining);
 if(descriptors.length)out.push({game_id:g.game_id,player_id:p.player_id,observed_at:c.observed_at,period:g.period,clock:g.clock,descriptors});
 }
 }
 return out;
}
