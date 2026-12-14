// Pure candidate generator. No network, credentials, or publishing side effects.
const URL = "https://hooptensity.com";
const day = t => {const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(t).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day};
const valid = g => g && Number.isSafeInteger(g.game_id) && g.game_id>0 && /^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(g.matchup) && Number.isFinite(g.score) && g.score>=0 && g.score<=100;
const fresh = (stamp,now,max) => {const a=now-Date.parse(stamp);return Number.isFinite(a)&&a>=-5000&&a<=max};
const sort = rows => [...rows].sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
const fmt = g => g.score.toFixed(1);
const time = t => new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"}).format(t);
export function candidates({pregame,live,replay,now=Date.now(),sent=[]}={}){
 const out=[],seen=new Set(sent),today=day(now),yesterday=new Date(Date.parse(today+"T12:00:00Z")-86400000).toISOString().slice(0,10);
 const add=(id,kind,body,graphic)=>{const text=body+"\n\n"+URL;if(!seen.has(id)&&[...text].length<=280){seen.add(id);out.push({id,kind,text,graphic,mode:"dry-run"})}};
 const p=pregame?.payload;
 if(p?.date===today&&p.complete_remaining_slate===true&&fresh(p.captured_at,now,86400000)&&Array.isArray(p.predictions)){
  const rows=sort(p.predictions.filter(g=>valid(g)&&Date.parse(g.tipoff)>now)).slice(0,3);
  if(rows.length)add("guide:"+today,"watch-guide","TONIGHT’S NBA WATCH GUIDE\n"+rows.map((g,i)=>(i+1)+". "+g.matchup+" · "+fmt(g)+" · "+time(new Date(g.tipoff))+" ET").join("\n")+"\nProjected watch ratings /100.",{title:"TONIGHT’S WATCH GUIDE",rows:rows.map(g=>({matchup:g.matchup,rating:g.score,tipoff:g.tipoff}))});
 }
 const l=live?.payload;
 if(fresh(live?.observed_at,now,45000)&&Array.isArray(l?.rankings)){
  const rows=sort(l.rankings.filter(g=>valid(g)&&g.score>=90&&Number.isInteger(g.period)&&g.period>0&&typeof g.clock==="string"&&/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(g.clock)&&Number.isSafeInteger(g.away_score)&&Number.isSafeInteger(g.home_score)&&g.away_score>=0&&g.home_score>=0));
  const g=rows[0];
  if(g){const period=g.period>4?"OT "+(g.period-4):"Q"+g.period;add("live:"+g.game_id,"must-tune-in","MUST TUNE IN\n"+g.matchup+" · "+g.away_score+"–"+g.home_score+"\n"+period+" · "+g.clock+"\nLive intensity: "+fmt(g)+"/100",{title:"MUST TUNE IN",matchup:g.matchup,rating:g.score,awayScore:g.away_score,homeScore:g.home_score,period,clock:g.clock});}
 }
 const r=replay?.payload;
 if(fresh(r?.captured_at,now,172800000)&&Array.isArray(r.predictions)){
  const allowed=["game_id","matchup","date","score","coverage_weight"];
  const g=sort(r.predictions.filter(g=>valid(g)&&g.date===yesterday&&g.score>=80&&Number.isInteger(g.coverage_weight)&&g.coverage_weight>=80&&g.coverage_weight<=100&&Object.keys(g).length===allowed.length&&allowed.every(k=>Object.hasOwn(g,k))))[0];
  if(g)add("classic:"+yesterday,"instant-classic","WORTH THE WATCH\n"+g.matchup+" · "+fmt(g)+"/100\nSpoiler-free game recommendation. Find more ranked games on Hooptensity.",{title:"WORTH THE WATCH",matchup:g.matchup,rating:g.score,date:g.date});
 }
 return out;
}
