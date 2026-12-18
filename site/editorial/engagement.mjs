// Local reply suggestions; no X access, no automatic posting.
export function replySuggestions(drafts,now=Date.now(),updatedAt=now){
 if(!Array.isArray(drafts)||!Number.isFinite(now)||!Number.isFinite(updatedAt)||now<updatedAt||now-updatedAt>45000)return [];
 const out=[],seen=new Set();
 const names={ATL:"Hawks",BOS:"Celtics",BKN:"Nets",CHA:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHX:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
 const gameQuery=m=>m.split(" @ ").map(t=>'"'+(names[t]||t)+'"').join(" ")+" -filter:retweets";
 const label=m=>m.split(" @ ").map(t=>names[t]||t).join(" vs. ");
 const featured=new Set(drafts.filter(d=>d?.graphic?.type==="featured").map(d=>d.graphic.matchup));
 const validMatch=m=>typeof m==="string"&&/^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(m);
 const validScore=s=>typeof s==="number"&&Number.isFinite(s)&&s>=0&&s<=100;
 const add=(id,context,query,text)=>{
  if(seen.has(id)||text.length>250)return;
  seen.add(id);out.push({id,context,query,text});
 };
 for(const d of drafts){
  const g=d?.graphic;if(!g||typeof d.id!=="string")continue;
  if(g.type==="rankings"&&Array.isArray(g.rows)){
   for(const r of g.rows.slice(0,5)){
    if(featured.has(r.matchup)||!validMatch(r.matchup)||!validScore(r.score)||typeof r.time!=="string"||!/^\d{1,2}:\d{2} [AP]M ET$/.test(r.time))continue;
    add(d.id+":"+r.matchup,"Pregame Matchup",gameQuery(r.matchup),label(r.matchup)+" looks worth watching tonight. Our pregame rating is "+r.score.toFixed(1)+"/100, with tipoff at "+r.time+".");
   }
  }else if(g.type==="featured"&&validMatch(g.matchup)&&validScore(g.score)){
   add(d.id,"Featured Game",gameQuery(g.matchup),label(g.matchup)+" is our highest-rated upcoming matchup at "+g.score.toFixed(1)+"/100."+(["Projected Close Matchup","Tight Pregame Projection","Strong Projected Star Power","Strong Teams","Up-Tempo Potential"].includes(g.headline)?" "+g.headline+".":" Worth keeping an eye on."));
  }else if(g.type==="heating"&&validMatch(g.matchup)&&validScore(g.score)&&g.score>=85&&typeof g.headline==="string"&&/^\d+ – \d+$/.test(g.headline)&&typeof g.clock==="string"&&g.clock.length<=40){
   add(d.id,"Live Game",gameQuery(g.matchup),label(g.matchup)+" is heating up: "+g.headline+" ("+g.clock+"). "+(["Tied Game","One-Possession Game","Two-Possession Game"].includes(g.detail)?g.detail+". ":"")+"Worth tuning into.");
  }else if(g.type==="milestone"&&["watch","achieved"].includes(d.kind)&&validMatch(g.matchup)&&typeof g.subtitle==="string"&&g.subtitle.trim()&&g.subtitle.length<=100&&typeof g.headline==="string"&&g.headline.length<=40&&typeof g.detail==="string"&&g.detail.length<=80&&typeof g.clock==="string"&&g.clock.length<=40){
   const text=g.subtitle+(d.kind==="watch"?" is on milestone watch: ":" just reached a milestone: ")+g.headline.toLowerCase()+". "+g.detail+". ("+label(g.matchup)+", "+g.clock+").";
   add(d.id,d.kind==="watch"?"Player Milestone Watch":"Milestone Achieved",'"'+g.subtitle.replace(/"/g,"")+'" -filter:retweets',text);
  }
 }
 return out.sort((a,b)=>Number(b.context!=="Pregame Matchup"&&b.context!=="Featured Game")-Number(a.context!=="Pregame Matchup"&&a.context!=="Featured Game")).slice(0,12);
}
