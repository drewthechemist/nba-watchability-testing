// Local reply suggestions; no X access, no automatic posting.
export function replySuggestions(drafts,now=Date.now(),updatedAt=now){
 if(!Array.isArray(drafts)||!Number.isFinite(now)||!Number.isFinite(updatedAt)||now<updatedAt||now-updatedAt>45000)return [];
 const out=[],seen=new Set();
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
    if(!validMatch(r.matchup)||!validScore(r.score)||typeof r.time!=="string"||!/^\d{1,2}:\d{2} [AP]M ET$/.test(r.time))continue;
    const teams=r.matchup.split(" @ ");
    add(d.id+":"+r.matchup,"Pregame Matchup",teams.join(" ")+" NBA",r.matchup+" is one of our top games to watch tonight, with a pregame Hooptensity rating of "+r.score.toFixed(1)+"/100. Tipoff: "+r.time+".");
   }
  }else if(g.type==="featured"&&validMatch(g.matchup)&&validScore(g.score)){
   add(d.id,"Featured Game",g.matchup.replace(" @ "," ")+" NBA",g.matchup+" is our highest-rated upcoming matchup at "+g.score.toFixed(1)+"/100. Worth keeping an eye on tonight.");
  }else if(g.type==="heating"&&validMatch(g.matchup)&&validScore(g.score)&&g.score>=85&&typeof g.headline==="string"&&/^\d+ – \d+$/.test(g.headline)&&typeof g.clock==="string"&&g.clock.length<=40){
   add(d.id,"Live Game",g.matchup.replace(" @ "," ")+" NBA",g.matchup+" is heating up: "+g.headline+" ("+g.clock+"), "+g.score.toFixed(1)+"/100 on Hooptensity. This one is worth tuning into.");
  }else if(g.type==="milestone"&&d.kind==="watch"&&validMatch(g.matchup)&&typeof g.subtitle==="string"&&g.subtitle.trim()&&g.subtitle.length<=100&&typeof g.headline==="string"&&g.headline.length<=40&&typeof g.detail==="string"&&g.detail.length<=80&&typeof g.clock==="string"&&g.clock.length<=40){
   const text=g.subtitle+" is on milestone watch: "+g.headline.toLowerCase()+". "+g.detail+". ("+g.matchup+", "+g.clock+").";
   add(d.id,"Player Milestone Watch",g.subtitle+" NBA",text);
  }
 }
 return out.sort((a,b)=>Number(b.context!=="Pregame Matchup"&&b.context!=="Featured Game")-Number(a.context!=="Pregame Matchup"&&a.context!=="Featured Game")).slice(0,12);
}
