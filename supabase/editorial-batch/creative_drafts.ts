import type {Draft} from "./pregame_drafts.ts";
const validMatch=(s:unknown):s is string=>typeof s==="string"&&/^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(s);
const validScore=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
export function milestoneDraft(a:any):Draft|null{
 const e=a?.event,s=e?.stats;
 if(!e||!s||!validMatch(e.matchup)||!validScore(e.intensity)||typeof e.name!=="string"||!e.name.trim()||e.name.length>100||typeof e.clock!=="string"||e.clock.length>40||!["watch","achieved"].includes(a.stage)||!Number.isSafeInteger(a.game_id)||!Number.isSafeInteger(a.player_id)||!["pts","reb","ast","stl","blk","fg3m"].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0))return null;
 const watch=a.stage==="watch",title=watch?"MILESTONE WATCH":"MILESTONE ACHIEVED";
 const m=String(a.milestone).match(/^(points|assists|rebounds|threes|blocks|steals)-(\d+)$/);
 const units:Record<string,[string,string]>={points:["pts","points"],assists:["ast","assists"],rebounds:["reb","rebounds"],threes:["fg3m","made threes"],blocks:["blk","blocks"],steals:["stl","steals"]};
 let headline="",detail="",statline="";
 if(m&&units[m[1]]){
  const [key,unit]=units[m[1]],target=Number(m[2]),value=s[key];
  if(!Number.isSafeInteger(target)||target<1||(watch?value>=target:value<target))return null;
  headline=value+" "+unit.toUpperCase();
  detail=watch?(target-value)+" More for "+target+" "+unit.replace(/\b\w/g,c=>c.toUpperCase()):target+"+ "+unit.replace(/\b\w/g,c=>c.toUpperCase())+" Milestone Reached";
  statline=s.pts+" PTS · "+s.reb+" REB · "+s.ast+" AST";
 }else if(["triple-double","quadruple-double"].includes(a.milestone)){
  const doubles=[s.pts,s.reb,s.ast,s.stl,s.blk].filter(v=>v>=10).length,needed=a.milestone==="triple-double"?3:4;
  if(watch?doubles>=needed:doubles<needed)return null;
  headline=a.milestone.toUpperCase();
  detail=watch?"On Milestone Watch":"Milestone Reached";
  statline=s.pts+" PTS · "+s.reb+" REB · "+s.ast+" AST"+(s.stl>=10?" · "+s.stl+" STL":"")+(s.blk>=10?" · "+s.blk+" BLK":"");
 }else return null;
 const text=(watch?"👀 ":"🔥 ")+title+"\n\n"+e.name+" — "+headline.toLowerCase()+"\n"+detail+".\n"+statline+"\n"+e.matchup+" | "+e.clock+"\n\n"+(watch?"Follow the pursuit":"See the live game rankings")+": hooptensity.com";
 return {id:"milestone:"+a.game_id+":"+a.player_id+":"+a.milestone+":"+a.stage,kind:a.stage,text,graphic:{type:"milestone",title,subtitle:e.name,matchup:e.matchup,clock:e.clock,score:e.intensity,headline,statline,detail}};
}
export function heatingDraft(g:any):Draft|null{
 if(!g||g.paused||!validMatch(g.matchup)||!validScore(g.score)||g.score<85||!Number.isSafeInteger(g.game_id)||![g.home_score,g.away_score].every(v=>Number.isSafeInteger(v)&&v>=0)||typeof g.clock!=="string"||g.clock.length>40)return null;
 const gap=Math.abs(g.home_score-g.away_score);if(gap>6)return null;
 const detail=gap===0?"Tied Game":gap<=3?"One-Possession Game":"Two-Possession Game";
 const scoreboard=g.away_score+" – "+g.home_score;
 return {id:"heat:"+g.game_id,kind:"heating",text:"🔥 HEATING UP\n\n"+g.matchup+" | "+scoreboard+"\n"+g.clock+" · "+detail+"\nIntensity: "+g.score.toFixed(1)+"/100\n\nThis one is worth a look: hooptensity.com",graphic:{type:"heating",title:"HEATING UP",matchup:g.matchup,clock:g.clock,score:g.score,headline:scoreboard,detail}};
}

export function playerSpotlightDrafts(live:any,now:number,context:unknown=[]):Draft[]{
 const age=now-Date.parse(live?.observed_at);
 if(!Number.isFinite(age)||age<0||age>45000||!Array.isArray(live?.payload?.player_leaderboard)||!Array.isArray(live?.payload?.rankings))return [];
 const eligible=live.payload.player_leaderboard.filter((p:any)=>{
  const a=now/1000-p?.observed_at;
  return Number.isFinite(a)&&a>=0&&a<=30&&validScore(p.score)&&p.score>=80&&Number.isSafeInteger(p.game_id)&&p.game_id>0&&Number.isSafeInteger(p.player_id)&&p.player_id>0&&typeof p.name==="string"&&p.name.trim()&&p.name.length<=100&&validMatch(p.matchup)&&typeof p.clock==="string"&&p.clock.length<=40&&["pts","reb","ast","stl","blk","fg3m"].every(k=>Number.isSafeInteger(p[k])&&p[k]>=0)&&p.fg3m*3<=p.pts&&live.payload.rankings.some((g:any)=>g.game_id===p.game_id&&!g.paused&&g.period===p.period&&g.clock===p.clock&&g.matchup===p.matchup);
 }).sort((a:any,b:any)=>b.score-a.score||a.game_id-b.game_id||a.player_id-b.player_id);
 const seen=new Set<string>();const unique=eligible.filter((p:any)=>{const k=p.game_id+":"+p.player_id;if(seen.has(k))return false;seen.add(k);return true;});
 return unique.slice(0,3).map((p:any)=>{
  const statline=p.pts+" PTS · "+p.reb+" REB · "+p.ast+" AST"+(p.stl?" · "+p.stl+" STL":"")+(p.blk?" · "+p.blk+" BLK":"");
  const m=Array.isArray(p.pursuits)?p.pursuits.find((m:any)=>m&&["points","rebounds","assists","steals","blocks","made threes"].includes(m.unit)&&Number.isSafeInteger(m.target)&&m.target>0&&m.target<=100&&Number.isSafeInteger(m.needed)&&m.needed>0&&m.target-m.current===m.needed&&m.current===p[({points:"pts",rebounds:"reb",assists:"ast",steals:"stl",blocks:"blk","made threes":"fg3m"} as Record<string,string>)[m.unit]]):null;
  const match=Array.isArray(context)?context.find(d=>d&&d.game_id===p.game_id&&d.player_id===p.player_id&&d.observed_at===p.observed_at&&d.period===p.period&&d.clock===p.clock):null;
  const season=Array.isArray(match?.descriptors)?match.descriptors.find((v:unknown)=>typeof v==="string"&&v.length<=160&&/season (high|average)/i.test(v)):null;
  const detail=season|| (m?m.needed+" "+m.unit+" away from "+m.target:"Standout live performance");
  return {id:"spotlight:"+p.game_id+":"+p.player_id,kind:"spotlight",text:"🔥 LIVE PLAYER SPOTLIGHT\n\n"+p.name+"\n"+statline+"\n"+detail+"\n"+p.matchup+" | "+p.clock+"\nPlayer intensity: "+p.score.toFixed(1)+"/100\n\nFollow live: hooptensity.com",graphic:{type:"player",title:"LIVE PLAYER SPOTLIGHT",subtitle:p.name,matchup:p.matchup,clock:p.clock,score:p.score,headline:p.pts+" POINTS",statline,detail}};
 });
}
