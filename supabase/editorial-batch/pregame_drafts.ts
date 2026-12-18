// Pure editorial drafts. Never publishes or modifies ratings.
type Game={game_id:number;matchup:string;score:number;tipoff:string;injury_observed_at?:string;injury_notes?:{name:string;status:string;source?:string;observed_at?:string}[];components?:Record<string,number>;star_attribution?:{players?:{name:string;availability_factor:number;weighted_production:number}[]}};
type Slate={date:string;captured_at:string;complete_remaining_slate?:boolean;predictions:Game[]};
export type Graphic={type:string;title:string;subtitle?:string;date?:string;rows?:{matchup:string;score:number;time:string}[];matchup?:string;score?:number;clock?:string;headline?:string;statline?:string;detail?:string};
export type Draft={id:string;kind:string;text:string;graphic?:Graphic};
export function pregameDrafts(s:Slate,now:number):Draft[]{
 const captured=Date.parse(s?.captured_at);
 if(!Number.isFinite(now)||!Number.isFinite(captured)||captured>now+5000||now-captured>86400000||!Array.isArray(s?.predictions))return [];
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
 if(s.date!==date)return [];
 const rows=s.predictions.filter(g=>Number.isSafeInteger(g.game_id)&&g.game_id>0&&typeof g.matchup==="string"&&/^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(g.matchup)&&Number.isFinite(g.score)&&g.score>=0&&g.score<=100&&Date.parse(g.tipoff)>now).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
 const unique=[...new Map(rows.map(g=>[g.game_id,g])).values()].sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
 if(!unique.length)return [];
 const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"});
 const time=(g:Game)=>fmt.format(new Date(g.tipoff))+" ET";
 const line=(g:Game)=>g.matchup+" | "+g.score.toFixed(1)+" | "+time(g);
 const complete=s.complete_remaining_slate===true;
 const title=complete?"Top games to watch":"Top games in available coverage";
 const drafts:Draft[]=[{id:"pregame:"+date+":top",kind:"pregame",text:"🏀 "+title+" — "+date+"\n\n"+unique.slice(0,5).map((g,i)=>(i+1)+". "+line(g)).join("\n")+"\n\nKnow what to watch.\nhooptensity.com",graphic:{type:"rankings",title:complete?"TOP "+Math.min(5,unique.length)+" TO WATCH":"AVAILABLE COVERAGE",date,subtitle:"PREGAME INTENSITY RANKINGS",rows:unique.slice(0,5).map(g=>({matchup:g.matchup,score:g.score,time:time(g)}))}}];
 const g=unique[0],age=now-Date.parse(g.injury_observed_at||"");
 const fresh=Number.isFinite(age)&&age>=0&&age<=4*3600000;
 const injuries=fresh?(g.injury_notes||[]).filter(n=>typeof n.name==="string"&&n.name.length<=60&&typeof n.status==="string"&&["out","questionable","doubtful","probable"].includes(n.status.toLowerCase())&&n.source==="BALLDONTLIE injury feed"&&n.observed_at===g.injury_observed_at).slice(0,2).map(n=>n.name+": "+n.status.charAt(0).toUpperCase()+n.status.slice(1).toLowerCase()):[];
 const reasons:[string,number,string][]=[["competitive",85,"Projected Close Matchup"],["market_competitiveness",85,"Tight Pregame Projection"],["star_availability",75,"Strong Projected Star Power"],["quality",75,"Strong Teams"],["pace_proxy",75,"Up-Tempo Potential"]];
 const reason=reasons.filter(([k,v])=>Number.isFinite(g.components?.[k])&&g.components![k]>=v).sort((a,b)=>g.components![b[0]]-g.components![a[0]])[0]?.[2]||"Highest-Rated Upcoming Matchup";
 const pick=complete?"GAME OF THE NIGHT":"TOP AVAILABLE PICK";
 const detail=injuries.length?"Injury Report: "+injuries.join(" · "):reason;
 drafts.push({id:"pregame:"+date+":"+g.game_id,kind:"pregame",text:"🔥 "+pick+"\n\n"+line(g)+"\n"+reason+"."+(injuries.length?"\n"+detail:"")+"\n\nSee the updated rankings: hooptensity.com",graphic:{type:"featured",title:pick,date,matchup:g.matchup,score:g.score,clock:time(g),headline:reason,detail}});
 return drafts;
}
