// Pure adapter for documented all-slate box scores. No network or publication.
type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const int=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
type Identity={id:number;date:string;home_team:{id:number};visitor_team:{id:number};period:number;home_team_score:number;visitor_team_score:number};
export type PredictiveBoxInputs={minutes_seconds?:number;minutes_precision?:"seconds"|"whole_minutes";fga?:number;fta?:number;pf?:number};
// Optional enrichment must never invalidate a legacy player observation.
export function predictiveBoxInputs(p:Obj):PredictiveBoxInputs|undefined{
 const out:PredictiveBoxInputs={};
 if(typeof p.min==="string"){
  const match=/^(\d{1,3})(?::([0-5]\d))?$/.exec(p.min.trim());
  if(match){const m=Number(match[1]),s=Number(match[2]??0);if(m<=120){out.minutes_seconds=m*60+s;out.minutes_precision=match[2]===undefined?"whole_minutes":"seconds";}}
 }
 for(const field of ["fga","fta","pf"] as const){if(int(p[field])&&p[field]<=200)out[field]=p[field];}
 return Object.keys(out).length?out:undefined;
}
type Player={player_id:number;name:string;pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number;predictive_inputs?:PredictiveBoxInputs};
export function normalizeBoxes(raw:unknown,games:Identity[]){
 if(!obj(raw)||!Array.isArray(raw.data))return {status:"invalid",games:[]};
 const out:{game_id:number;players:Player[]}[]=[];
 for(const g of games){
  const matches=raw.data.filter(b=>obj(b)&&b.date===g.date&&obj(b.home_team)&&obj(b.visitor_team)&&b.home_team.id===g.home_team.id&&b.visitor_team.id===g.visitor_team.id);
  if(matches.length!==1)continue;
  const b=matches[0];
  if((b.id!==undefined&&b.id!==g.id)||b.period!==g.period||b.home_team_score!==g.home_team_score||b.visitor_team_score!==g.visitor_team_score||b.status_state!=="in_progress"||!Array.isArray(b.home_team.players)||!Array.isArray(b.visitor_team.players))continue;
  const players:Player[]=[];const ids=new Set<number>();let valid=true;
  for(const team of [b.home_team,b.visitor_team]){
   let points=0;
   for(const p of team.players){
    if(!obj(p)||!obj(p.player)||!int(p.player.id)||p.player.id===0||ids.has(p.player.id)||typeof p.player.first_name!=="string"||typeof p.player.last_name!=="string"||![p.pts,p.reb,p.ast,p.stl,p.blk,p.fg3m].every(int)){valid=false;break;}
    const name=(p.player.first_name+" "+p.player.last_name).trim();
    if(!name||name.length>100||Number(p.fg3m)*3>Number(p.pts)){valid=false;break;}
    ids.add(p.player.id);points+=Number(p.pts);
    const predictive_inputs=predictiveBoxInputs(p);
    players.push({...(predictive_inputs?{predictive_inputs}:{}),player_id:p.player.id,name,pts:Number(p.pts),reb:Number(p.reb),ast:Number(p.ast),stl:Number(p.stl),blk:Number(p.blk),fg3m:Number(p.fg3m)});
   }
   if(points!==(team===b.home_team?g.home_team_score:g.visitor_team_score))valid=false;
  }
  if(valid&&players.length)out.push({game_id:g.id,players});
 }
 return {status:"ok",games:out};
}
