// Keep observed peaks in the existing persisted live feed, separate from current recommendations.
type Peak={game_id:number;player_id?:number;name?:string;matchup:string;score:number;period:number;clock:string;observed_at:number;pts?:number;reb?:number;ast?:number;stl?:number;blk?:number};
type Peaks={date:string;players:Peak[];games:Peak[]};
const day=(now:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now*1000-6*3600000));
function valid(p:any,player:boolean,now:number):boolean{
 return p&&Number.isSafeInteger(p.game_id)&&p.game_id>0&&typeof p.matchup==="string"&&p.matchup.length<=40&&Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&Number.isSafeInteger(p.period)&&p.period>0&&typeof p.clock==="string"&&p.clock.length<=40&&Number.isFinite(p.observed_at)&&p.observed_at<=now+2&&now-p.observed_at<=86400&&day(p.observed_at)===day(now)&&(!player||(Number.isSafeInteger(p.player_id)&&p.player_id>0&&typeof p.name==="string"&&p.name.length<=100&&[p.pts,p.reb,p.ast,p.stl,p.blk].every(v=>Number.isSafeInteger(v)&&v>=0)));
}
function merge(previous:unknown,current:unknown[],player:boolean,now:number):Peak[]{
 const map=new Map<string,Peak>();
 for(const p of [...(Array.isArray(previous)?previous:[]),...current]){
  if(!valid(p,player,now))continue;
  const key=p.game_id+":"+(player?p.player_id:"game");
  const old=map.get(key);
  if(old&&old.score>=p.score)continue;
  const base={game_id:p.game_id,matchup:p.matchup,score:p.score,period:p.period,clock:p.clock,observed_at:p.observed_at};
  map.set(key,player?{...base,player_id:p.player_id,name:p.name,pts:p.pts,reb:p.reb,ast:p.ast,stl:p.stl,blk:p.blk}:base);
 }
 return [...map.values()].sort((a,b)=>b.score-a.score||a.observed_at-b.observed_at||a.game_id-b.game_id||(a.player_id||0)-(b.player_id||0)).slice(0,25);
}
export function nightlyPeaks(previous:unknown,rankings:any[],players:any[],now:number):Peaks{
 const date=day(now),prior=previous as Partial<Peaks>|null;
 const same=prior?.date===date;
 return {date,games:merge(same?prior?.games:[],rankings.filter(g=>!g.paused).map(g=>({...g,observed_at:now})),false,now),players:merge(same?prior?.players:[],players.filter(p=>Number.isFinite(p.observed_at)&&now>=p.observed_at&&now-p.observed_at<=30),true,now)};
}
