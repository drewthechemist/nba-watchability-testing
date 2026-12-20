import {playerLeaderboard} from "../functions/live-collector/player_leaderboard.ts";
type Player={player_id:number;team_id:number;pts:number;reb:number;ast:number;blk:number;stl:number;minutes_played:number};
type Box={game_id:number;observed_at:number;period:number;home_score:number;away_score:number;players:Player[]};
type Game={game_id:number;period:number;at:number;elapsed:number;paused:boolean;home:number;away:number};
const keys=["pts","reb","ast","blk","stl"] as const;
function gain(a:Player,b:Player){
 if(a.team_id!==b.team_id||keys.some(k=>!Number.isSafeInteger(a[k])||!Number.isSafeInteger(b[k])||b[k]<a[k]))return null;
 return b.pts-a.pts+1.25*(b.reb-a.reb)+1.5*(b.ast-a.ast)+2.5*(b.stl+b.blk-a.stl-a.blk);
}
export function heat(score:number,a:Player,b:Player){
 const change=gain(a,b),minutes=b.minutes_played-a.minutes_played;
 if(change===null||!Number.isFinite(minutes)||minutes<0)return score;
 const breadth=keys.filter(k=>b[k]>a[k]).length;
 const bump=minutes===0?-6:Math.min(10,Math.max(0,change-3)*1.2+Math.min(2,Math.max(0,breadth-1)));
 return Math.min(100,Math.max(0,score+bump));
}
export function heatReplay(games:Game[],rows:{box:Box;game_id:number;observed_at:number}[]){
 const gamesSeen=new Set<number>(),pairs=new Set<string>(),winners=new Set<string>();
 let eligible=0,changed=0,paired=0,wins=0,losses=0,base=0,trial=0;
 const byGame=new Map<number,Box[]>();
 for(const r of rows){
   const b=r.box;
   if(!b||b.game_id!==r.game_id||Math.abs(b.observed_at-r.observed_at)>1||!Number.isFinite(b.observed_at)||!Array.isArray(b.players)||new Set(b.players.map(x=>x.player_id)).size!==b.players.length)continue;
   const h=byGame.get(r.game_id)||[];h.push(b);byGame.set(r.game_id,h);
 }
 for(const [id,h] of byGame){
   h.sort((a,b)=>a.observed_at-b.observed_at);
   const clocks=games.filter(x=>x.game_id===id).sort((a,b)=>a.at-b.at);
   for(const b of h){
     const t=b.observed_at,g=clocks.findLast(x=>x.at<=t);
     if(!g||g.paused||t-g.at>15||g.period!==b.period||g.home!==b.home_score||g.away!==b.away_score)continue;
     const prev=h.findLast(x=>x.observed_at<=t-120);
     if(!prev||prev.period!==g.period||t-prev.observed_at>150)continue;
     const left=Math.round((g.period<=4?720*g.period:2880+(g.period-4)*300)-g.elapsed);
     const row={game_id:id,period:g.period,home_score:g.home,away_score:g.away,paused:false,matchup:"archive",clock:Math.floor(left/60)+":"+String(left%60).padStart(2,"0")};
     const board=playerLeaderboard([row] as Parameters<typeof playerLeaderboard>[0],{[id]:{current:b}} as unknown as Parameters<typeof playerLeaderboard>[1],t);
     if(board.length<2)continue;
     const find=(box:Box,pid:number)=>box.players.find(x=>x.player_id===pid);
     const ranked=board.map(p=>{
       const a=find(prev,p.player_id),now=find(b,p.player_id)!;
       return {id:p.player_id,value:a?heat(p.score,a,now):p.score};
     }).sort((a,b)=>b.value-a.value);
     eligible++;
     const old=board[0].player_id,next=ranked[0].id;
     if(old===next)continue;
     changed++;
     const future=h.find(x=>x.observed_at>=t+120);
     if(!future||future.period!==g.period||future.observed_at-t>150)continue;
     const outcome=(pid:number)=>{const end=find(future,pid);return end?gain(find(b,pid)!,end):null;};
     const x=outcome(old),y=outcome(next);
     if(x===null||y===null)continue;
     gamesSeen.add(id);pairs.add(`${id}:${old}:${next}`);if(y>x)winners.add(`${id}:${next}`);
     paired++;base+=x;trial+=y;if(y>x)wins++;if(y<x)losses++;
   }
 }
 return {games:gamesSeen.size,pairs:pairs.size,winning_players:winners.size,eligible,changed,paired,wins,losses,ties:paired-wins-losses,baseline_mean:paired?base/paired:null,challenger_mean:paired?trial/paired:null};
}