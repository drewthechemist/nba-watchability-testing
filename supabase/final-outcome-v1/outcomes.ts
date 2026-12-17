// Final outcome validation: fail closed on partial or ambiguous provider responses.
type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const int=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
export function finalMinutes(value:unknown,max:number):number|undefined{
 let n=NaN;
 if(typeof value==="number")n=value;
 else if(typeof value==="string"){
 const s=value.trim(),m=s.match(/^(\d{1,2}):(\d{2})$/);
 if(m&&Number(m[2])<60)n=Number(m[1])+Number(m[2])/60;
 else if(/^\d{1,2}(?:\.\d+)?$/.test(s))n=Number(s);
 }
 return Number.isFinite(n)&&n>=0&&n<=max?n:undefined;
}
export type FinalGame={id:number;home_team:{id:number};visitor_team:{id:number};home_team_score:number;visitor_team_score:number;status:string;period:number};
export function normalizeFinal(game:FinalGame,raw:unknown){
 if(!int(game.id)||!int(game.period)||game.period<4||!/^final(?:\/\d*ot)?$/i.test(game.status.trim())||!int(game.home_team_score)||!int(game.visitor_team_score)||game.home_team_score===game.visitor_team_score||!int(game.home_team.id)||!int(game.visitor_team.id)||game.home_team.id===game.visitor_team.id)return null;
 if(!obj(raw)||!Array.isArray(raw.data)||raw.data.length===0||raw.data.length>100||!obj(raw.meta)||raw.meta.next_cursor!=null)return null;
 const players:{player_id:number;team_id:number;pts:number;reb:number;ast:number;stl:number;blk:number;minutes_played?:number}[]=[];
 const ids=new Set<number>();const totals=new Map<number,number>();const counts=new Map<number,number>();
 for(const p of raw.data){
  if(!obj(p)||!obj(p.game)||p.game.id!==game.id||!obj(p.team)||!int(p.team.id)||![game.home_team.id,game.visitor_team.id].includes(p.team.id)||!obj(p.player)||!int(p.player.id)||p.player.id===0||ids.has(p.player.id)||!int(p.pts)||!int(p.reb)||!int(p.ast)||!int(p.stl)||!int(p.blk))return null;
  ids.add(p.player.id);totals.set(p.team.id,(totals.get(p.team.id)||0)+p.pts);counts.set(p.team.id,(counts.get(p.team.id)||0)+1);
  const minutes=finalMinutes(p.min,48+Math.max(0,game.period-4)*5);
  players.push({...(minutes===undefined?{}:{minutes_played:minutes}),player_id:p.player.id,team_id:p.team.id,pts:p.pts,reb:p.reb,ast:p.ast,stl:p.stl,blk:p.blk});
 }
 if(totals.get(game.home_team.id)!==game.home_team_score||totals.get(game.visitor_team.id)!==game.visitor_team_score||(counts.get(game.home_team.id)||0)<5||(counts.get(game.visitor_team.id)||0)<5)return null;
 return {game_id:game.id,coverage:"complete",players};
}
export type Observation={player_id:number;elapsed:number;tier:string};
export function evaluateFinal(observations:Observation[],final:ReturnType<typeof normalizeFinal>){
 const grouped=new Map<number,Observation[]>();
 for(const o of observations){if(!int(o.player_id)||!Number.isFinite(o.elapsed)||o.elapsed<0||o.elapsed>48||!["none","watch","strong"].includes(o.tier))continue;grouped.set(o.player_id,[...(grouped.get(o.player_id)||[]),o]);}
 return [...grouped].map(([player_id,rows])=>{
  const p=final?.players.find(x=>x.player_id===player_id);
  const alerts=rows.filter(x=>x.tier!=="none");const strong=rows.some(x=>x.tier==="strong");
  const achieved=p?p.pts>=10&&p.reb>=10&&p.ast>=10:null;
  return {player_id,achieved,alerted:alerts.length>0,strong,first_alert_elapsed:alerts.length?Math.min(...alerts.map(x=>x.elapsed)):null,outcome:achieved===null?"unresolved":alerts.length?(achieved?"tp":"fp"):(achieved?"fn":"tn")};
 });
}
