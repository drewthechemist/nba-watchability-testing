// Editorial events are independent of public rating calculations.
type Player={player_id:number;name:string;pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number};
type Game={game_id:number;matchup:string;score:number;period:number;clock:string;home_score:number;away_score:number;paused?:boolean;reasons:string[]};
type Sample={game_id:number;period:number;home_score:number;away_score:number;observed_at:number;players:Player[]};
export type EditorialEvent={game_id:number;player_id:number;milestone:string;stage:"watch"|"achieved";observed_at:string;name:string;matchup:string;clock:string;intensity:number;stats:{pts:number;reb:number;ast:number;stl:number;blk:number;fg3m:number};draft:string};
export function editorialEvents(rows:Game[],history:Record<string,{current:Sample}>,now:number):EditorialEvent[]{
 const events:EditorialEvent[]=[];
 if(!Number.isFinite(now))return events;
 for(const g of rows){
  const c=history?.[String(g.game_id)]?.current;
  if(g.paused||!c||c.game_id!==g.game_id||c.period!==g.period||c.home_score!==g.home_score||c.away_score!==g.away_score||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30||!Array.isArray(c.players)||!Number.isFinite(g.score)||g.score<0||g.score>100)continue;
  const ids=new Set(c.players.map(p=>p.player_id));if(ids.size!==c.players.length)continue;
  for(const p of c.players){
   if(!Number.isSafeInteger(p.player_id)||p.player_id<=0||typeof p.name!=="string"||!p.name.trim()||p.name.length>100||![p.pts,p.reb,p.ast,p.stl,p.blk,p.fg3m].every(x=>Number.isSafeInteger(x)&&x>=0)||p.fg3m*3>p.pts)continue;
   const stats={pts:p.pts,reb:p.reb,ast:p.ast,stl:p.stl,blk:p.blk,fg3m:p.fg3m};
   const add=(milestone:string,stage:"watch"|"achieved",description:string)=>{
    const draft=(stage==="watch"?"👀 MILESTONE WATCH":"🔥 MILESTONE ACHIEVED")+"\n\n"+p.name+": "+description+"\n"+g.matchup+" | "+g.clock+"\nIntensity: "+g.score.toFixed(1)+"/100\n\nhooptensity.com";
    events.push({game_id:g.game_id,player_id:p.player_id,milestone,stage,observed_at:new Date(c.observed_at*1000).toISOString(),name:p.name,matchup:g.matchup,clock:g.clock,intensity:g.score,stats,draft});
   };
   const labels=g.reasons.filter(r=>r.startsWith(p.name+": ")).flatMap(r=>r.slice(p.name.length+2).split(" · "));
   const thresholds:[string,number,number,string][]=[["points-50",p.pts,50,"points"],["points-60",p.pts,60,"points"],["points-70",p.pts,70,"points"],["points-80",p.pts,80,"points"],["points-100",p.pts,100,"points"],["assists-20",p.ast,20,"assists"],["rebounds-30",p.reb,30,"rebounds"],["threes-10",p.fg3m,10,"made threes"],["threes-15",p.fg3m,15,"made threes"],["blocks-10",p.blk,10,"blocks"],["steals-10",p.stl,10,"steals"]];
   for(const [key,value,target,unit] of thresholds){
    if(value>=target){add(key,"achieved",value+" "+unit+" ("+target+"+ milestone)");continue;}
    const watch=key.startsWith("points-")?new RegExp("^"+target+"-point game watch(?: \\(\\d+ points\\))?$"):key==="assists-20"?/^20-assist game watch$/:key==="rebounds-30"?/^30-rebound game watch$/:key.startsWith("threes-")?new RegExp("^"+target+"-three game watch$"):null;
    if(watch&&labels.some(x=>watch.test(x)))add(key,"watch",value+" "+unit+" — pursuing "+target);
   }
   const doubles=[p.pts,p.reb,p.ast,p.stl,p.blk].filter(v=>v>=10).length;
   if(doubles>=3)add("triple-double","achieved",p.pts+" PTS, "+p.reb+" REB, "+p.ast+" AST"+(p.stl>=10?", "+p.stl+" STL":"")+(p.blk>=10?", "+p.blk+" BLK":"")+" — triple-double");
   else if(labels.some(x=>/^(?:opportunity-adjusted )?triple-double watch(?: \(\d+ PTS, \d+ REB, \d+ AST\))?$/.test(x)))add("triple-double","watch",p.pts+" PTS, "+p.reb+" REB, "+p.ast+" AST");
   if(doubles>=4)add("quadruple-double","achieved",p.pts+" PTS, "+p.reb+" REB, "+p.ast+" AST, "+p.stl+" STL, "+p.blk+" BLK — quadruple-double");
  }
 }
 return events.slice(0,200);
}
