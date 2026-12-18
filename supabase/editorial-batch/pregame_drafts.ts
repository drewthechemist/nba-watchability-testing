// Pure editorial drafts. Never publishes or modifies ratings.
type Game={game_id:number;matchup:string;score:number;tipoff:string;injury_notes?:{name:string;status:string}[]};
type Slate={date:string;captured_at:string;complete_remaining_slate?:boolean;predictions:Game[]};
export function pregameDrafts(s:Slate,now:number){
 const captured=Date.parse(s?.captured_at);
 if(!Number.isFinite(now)||!Number.isFinite(captured)||captured>now+5000||now-captured>86400000||!Array.isArray(s?.predictions))return [];
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
 if(s.date!==date)return [];
 const rows=s.predictions.filter(g=>Number.isSafeInteger(g.game_id)&&g.game_id>0&&typeof g.matchup==="string"&&/^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(g.matchup)&&Number.isFinite(g.score)&&g.score>=0&&g.score<=100&&Date.parse(g.tipoff)>now).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
 const unique=[...new Map(rows.map(g=>[g.game_id,g])).values()].sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
 if(!unique.length)return [];
 const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"});
 const line=(g:Game)=>g.matchup+" | "+g.score.toFixed(1)+" | "+fmt.format(new Date(g.tipoff))+" ET";
 const title=s.complete_remaining_slate?"Top games to watch":"Top games in available coverage";
 const drafts=[{id:"pregame:"+date+":top",kind:"pregame",text:"🏀 "+title+" — "+date+"\n\n"+unique.slice(0,5).map((g,i)=>(i+1)+". "+line(g)).join("\n")+"\n\nRatings may change with injuries.\nhooptensity.com"}];
 const g=unique[0],injuries=(g.injury_notes||[]).filter(n=>typeof n.name==="string"&&n.name.length<=60&&["out","questionable","doubtful","probable"].includes(n.status.toLowerCase())).slice(0,2).map(n=>n.name+": "+n.status);
 drafts.push({id:"pregame:"+date+":"+g.game_id,kind:"pregame",text:"🔥 "+(s.complete_remaining_slate?"Top pregame pick":"Top available pregame pick")+"\n\n"+line(g)+(injuries.length?"\n"+injuries.join(" · "):"")+"\n\nhooptensity.com"});
 return drafts;
}
