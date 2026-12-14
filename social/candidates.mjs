// Pure candidate generator. No network, credentials, or publishing side effects.
const URL = "https://hooptensity.com";
const day = t => {const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(t).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day};
const valid = g => g && Number.isSafeInteger(g.game_id) && g.game_id>0 && /^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(g.matchup) && Number.isFinite(g.score) && g.score>=0 && g.score<=100;
const fresh = (stamp,now,max) => {const a=now-Date.parse(stamp);return Number.isFinite(a)&&a>=-5000&&a<=max};
const sort = rows => [...rows].sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
const fmt = g => g.score.toFixed(1);
const time = t => new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"}).format(t);

function achievement(reason){
 if(typeof reason!=="string")return null;
 const [name,...rest]=reason.split(": ");
 if(!/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{1,63}$/u.test(name)||!rest.length)return null;
 const labels=rest.join(": ").split(" · ");
 if(!labels.every(x=>/^(?:\d+ points(?:, approaching 50)?|\d+ made threes|\d+-point triple-double|triple-double|four double-digit categories|within two of a third double-digit category)$/.test(x)))return null;
 const events=[];
 for(const label of labels){
  const pts=label.match(/^(\d+) points/),threes=label.match(/^(\d+) made threes$/);
  if(pts&&+pts[1]>=45&&+pts[1]<=150){const n=+pts[1];events.push({key:"points-"+(n>=60?60:n>=50?50:45),label:n+" POINTS",priority:n>=60?100:n>=50?80:50})}
  if(threes&&+threes[1]>=10&&+threes[1]<=40)events.push({key:"threes-"+(+threes[1]>=12?12:10),label:threes[1]+" MADE THREES",priority:75});
  if(/^(?:\d+-point )?triple-double$/.test(label))events.push({key:"triple-double",label:label.toUpperCase(),priority:40});
  if(label==="four double-digit categories")events.push({key:"four-categories",label:"FOUR DOUBLE-DIGIT CATEGORIES",priority:110});
 }
 return {name,events};
}

export function candidates({pregame,live,replay,now=Date.now(),sent=[],linkPolicy="none"}={}){
 const out=[],seen=new Set(sent),today=day(now),yesterday=new Date(Date.parse(today+"T12:00:00Z")-86400000).toISOString().slice(0,10);
 const add=(id,kind,body,graphic)=>{const text=body+((linkPolicy==="guide-only"&&kind==="watch-guide")||linkPolicy==="all"?"\n\n"+URL:"");if(!seen.has(id)&&[...text].length<=280){seen.add(id);out.push({id,kind,text,graphic,mode:"dry-run"})}};
 const p=pregame?.payload;
 if(p?.date===today&&p.complete_remaining_slate===true&&fresh(p.captured_at,now,86400000)&&Array.isArray(p.predictions)){
  const rows=sort(p.predictions.filter(g=>valid(g)&&Date.parse(g.tipoff)>now)).slice(0,3);
  if(rows.length)add("guide:"+today,"watch-guide","TONIGHT’S NBA WATCH GUIDE\n"+rows.map((g,i)=>(i+1)+". "+g.matchup+" · "+fmt(g)+" · "+time(new Date(g.tipoff))+" ET").join("\n")+"\nProjected watch ratings /100.",{title:"TONIGHT’S WATCH GUIDE",rows:rows.map(g=>({matchup:g.matchup,rating:g.score,tipoff:g.tipoff}))});
 }
 const l=live?.payload;
 if(fresh(live?.observed_at,now,45000)&&Array.isArray(l?.rankings)){
  const rows=sort(l.rankings.filter(g=>valid(g)&&g.score>=90&&Number.isInteger(g.period)&&g.period>0&&typeof g.clock==="string"&&/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(g.clock)&&Number.isSafeInteger(g.away_score)&&Number.isSafeInteger(g.home_score)&&g.away_score>=0&&g.home_score>=0));
  const g=rows.find(x=>!seen.has("live:"+x.game_id));
  if(g){const period=g.period>4?"OT "+(g.period-4):"Q"+g.period;add("live:"+g.game_id,"must-tune-in","MUST TUNE IN\n"+g.matchup+" · "+g.away_score+"–"+g.home_score+"\n"+period+" · "+g.clock+"\nLive intensity: "+fmt(g)+"/100",{title:"MUST TUNE IN",matchup:g.matchup,rating:g.score,awayScore:g.away_score,homeScore:g.home_score,period,clock:g.clock});}
  const spotlights=[];
  for(const game of l.rankings.filter(g=>valid(g)&&Number.isInteger(g.period)&&g.period>0&&typeof g.clock==="string"&&/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(g.clock)&&Array.isArray(g.reasons))){
   for(const reason of game.reasons){
    const a=achievement(reason);if(!a)continue;
    for(const e of a.events){
     const id="player:"+game.game_id+":"+a.name.toLowerCase().normalize("NFC")+":"+e.key;
     if(!seen.has(id))spotlights.push({id,game,name:a.name,...e});
    }
   }
  }
  spotlights.sort((a,b)=>b.priority-a.priority||b.game.score-a.game.score||a.id.localeCompare(b.id));
  const a=spotlights[0];
  if(a){const g=a.game,period=g.period>4?"OT "+(g.period-4):"Q"+g.period;add(a.id,"player-spotlight","PLAYER SPOTLIGHT\n"+a.name+" · "+a.label+"\n"+g.matchup+" · "+period+" "+g.clock+"\nLive intensity: "+fmt(g)+"/100",{title:"PLAYER SPOTLIGHT",matchup:g.matchup,rating:g.score,player:a.name,achievement:a.label,period,clock:g.clock});}
 }
 const r=replay?.payload;
 if(fresh(r?.captured_at,now,172800000)&&Array.isArray(r.predictions)){
  const allowed=["game_id","matchup","date","score","coverage_weight"];
  const g=sort(r.predictions.filter(g=>valid(g)&&g.date===yesterday&&g.score>=80&&Number.isInteger(g.coverage_weight)&&g.coverage_weight>=80&&g.coverage_weight<=100&&Object.keys(g).length===allowed.length&&allowed.every(k=>Object.hasOwn(g,k))))[0];
  if(g)add("classic:"+yesterday,"instant-classic","WORTH THE WATCH\n"+g.matchup+" · "+fmt(g)+"/100\nSpoiler-free game recommendation. Find more ranked games on Hooptensity.",{title:"WORTH THE WATCH",matchup:g.matchup,rating:g.score,date:g.date});
 }
 return out;
}
