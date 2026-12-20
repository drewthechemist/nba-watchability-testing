// Pure adapter for documented all-slate box scores. No network or publication.
type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const int=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
type Identity={id:number;date:string;home_team:{id:number};visitor_team:{id:number};period:number;home_team_score:number;visitor_team_score:number};
type Player={player_id:number;name:string;pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number;minutes_played?:number;team_id?:number};
// Only retain explicit, valid minute values. Unknown is never zero.
export function parseMinutes(value:unknown,max:number):number|undefined{
 let n=NaN;
 if(typeof value==='number')n=value;
 else if(typeof value==='string'){
  const s=value.trim(),m=s.match(/^(\d{1,2}):(\d{2})$/);
  if(m&&Number(m[2])<60)n=Number(m[1])+Number(m[2])/60;
  else if(/^\d{1,2}(?:\.\d+)?$/.test(s))n=Number(s);
 }
 return Number.isFinite(n)&&n>=0&&n<=max?n:undefined;
}
export function parseBoxClock(value:unknown,period:number){
 if(typeof value!=="string"||!Number.isInteger(period)||period<1||period>8)return undefined;
 const m=value.trim().match(/^(?:Q([1-4])\s+)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/);
 if(!m||(m[1]&&Number(m[1])!==period)||Number(m[3])>=60)return undefined;
 const seconds=Number(m[2])*60+Number(m[3]);if(seconds<=0||seconds>(period<=4?720:300))return undefined;
 return {source:"live_box_score_time",raw:value.trim(),remaining_seconds:seconds,period};
}
export function normalizeBoxes(raw:unknown,games:Identity[]){
 if(!obj(raw)||!Array.isArray(raw.data))return {status:"invalid",games:[]};
 const out:{game_id:number;players:Player[];box_clock?:NonNullable<ReturnType<typeof parseBoxClock>>}[]=[];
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
    const minutes=parseMinutes(p.min,g.period<=4?g.period*12:48+(g.period-4)*5);
    players.push({...(minutes===undefined?{}:{minutes_played:minutes}),team_id:team===b.home_team?g.home_team.id:g.visitor_team.id,player_id:p.player.id,name,pts:Number(p.pts),reb:Number(p.reb),ast:Number(p.ast),stl:Number(p.stl),blk:Number(p.blk),fg3m:Number(p.fg3m)});
   }
   if(points!==(team===b.home_team?g.home_team_score:g.visitor_team_score))valid=false;
  }
  if(valid&&players.length){const clock=parseBoxClock(b.time,g.period);out.push({game_id:g.id,players,...(clock?{box_clock:clock}:{})});}
 }
 return {status:"ok",games:out};
}
