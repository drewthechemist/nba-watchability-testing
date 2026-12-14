import {readFile} from "node:fs/promises";
const logo = (await readFile(new URL("../site/brand-header.svg",import.meta.url),"utf8")).replace(/^<svg[^>]*>/,"").replace(/<\/svg>\s*$/,"");
const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const color = n => n>=90?"#ff682d":n>=80?"#ffad42":n>=70?"#e5c27b":n>=60?"#c4cad5":"#929bad";
const rating = n => {if(!Number.isFinite(n)||n<0||n>100)throw Error("Invalid rating");return n.toFixed(1)};
const matchup = s => {if(!/^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(s))throw Error("Invalid matchup");return s};
const txt = (s,x,y,size,fill="#f5f5f5",weight=800,anchor="start",italic=false) => '<text x="'+x+'" y="'+y+'" font-family="DejaVu Sans, sans-serif" font-size="'+size+'" font-weight="'+weight+'" font-style="'+(italic?"italic":"normal")+'" fill="'+fill+'" text-anchor="'+anchor+'">'+esc(s)+'</text>';
const rect=(x,y,w,h,fill,rx=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'"/>';
function meter(n,x,y,w){rating(n);let s="";const segment=(w-9*8)/10;for(let i=0;i<10;i++){let left=x+i*(segment+8);s+=rect(left,y,segment,12,"#34343e",3);let f=Math.max(0,Math.min(1,(n-i*10)/10));if(f)s+=rect(left,y,segment*f,12,color(n),3)}return s;}
function tier(n,live=false){return n>=90?(live?"MUST TUNE IN":"MUST WATCH"):n>=80?"ELECTRIC":n>=70?(live?"HEATING UP":"STRONG PICK"):n>=60?"WORTH WATCHING":n>=40?"ORDINARY":"LOW PRIORITY";}
export function renderGraphic(candidate){
 const {kind,graphic:g}=candidate;
 let body="",title="";
 if(kind==="watch-guide"){
  title="TONIGHT’S WATCH GUIDE";
  if(!Array.isArray(g.rows)||!g.rows.length||g.rows.length>3)throw Error("Invalid guide");
  body+=txt("PROJECTED WATCH RATINGS",64,240,23,"#a9adba");
  g.rows.forEach((r,i)=>{
   const y=260+i*111;const t=new Date(r.tipoff);if(!Number.isFinite(+t))throw Error("Invalid tipoff");
   const time=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"}).format(t);
   body+=rect(64,y,1072,100,"#191b23",12)+txt("#"+(i+1),90,y+41,25,"#ff682d")+txt(matchup(r.matchup),160,y+41,36)+txt(time+" ET",160,y+75,23,"#a9adba")+txt(rating(r.rating),1100,y+54,48,color(r.rating),900,"end",true)+meter(r.rating,685,y+72,415);
  });
 }else if(kind==="player-spotlight"){
  title="PLAYER SPOTLIGHT";
  if(!/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{1,63}$/u.test(g.player)||!/^(?:\d+ POINTS|\d+ MADE THREES|(?:\d+-POINT )?TRIPLE-DOUBLE|FOUR DOUBLE-DIGIT CATEGORIES)$/.test(g.achievement))throw Error("Invalid achievement");
  if(!/^(Q[1-4]|OT [1-9]\d*)$/.test(g.period)||!/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(g.clock))throw Error("Invalid clock");
  body+=rect(64,238,1072,347,"#191b23",18);
  body+=txt(matchup(g.matchup)+" · "+g.period+" "+g.clock,600,285,26,"#a9adba",800,"middle");
  body+=txt(g.player,600,355,Math.min(56,Math.floor(950/(g.player.length*.67))),"#f5f5f5",900,"middle",true);
  body+=txt(g.achievement,600,432,Math.min(65,Math.floor(950/(g.achievement.length*.7))),"#ff682d",900,"middle",true);
  body+=txt("LIVE INTENSITY "+rating(g.rating)+"/100",600,505,26,color(g.rating),800,"middle")+meter(g.rating,120,540,960);
 }else if(kind==="must-tune-in"||kind==="instant-classic"){
  const live=kind==="must-tune-in";title=live?"MUST TUNE IN":"WORTH THE WATCH";
  const [away,home]=matchup(g.matchup).split(" @ ");
  body+=rect(64,238,1072,347,"#191b23",18);
  body+=txt(tier(g.rating,live),600,282,23,color(g.rating),900,"middle");
  body+=txt(away,248,354,56,"#f5f5f5",900,"middle")+txt(home,952,354,56,"#f5f5f5",900,"middle");
  body+=txt(rating(g.rating),600,408,104,color(g.rating),900,"middle",true)+txt(live?"LIVE INTENSITY":"REPLAY RATING",600,443,21,"#a9adba",800,"middle");
  if(live){
   for(const n of [g.awayScore,g.homeScore])if(!Number.isSafeInteger(n)||n<0||n>999)throw Error("Invalid game score");
   if(!/^(Q[1-4]|OT [1-9]\d*)$/.test(g.period)||!/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(g.clock))throw Error("Invalid clock");
   body+=txt(g.awayScore,248,426,64,"#f5f5f5",900,"middle")+txt(g.homeScore,952,426,64,"#f5f5f5",900,"middle")+txt(g.period+" · "+g.clock,600,542,29,"#f5f5f5",800,"middle");
  }else{
   if(!/^\d{4}-\d{2}-\d{2}$/.test(g.date))throw Error("Invalid date");
   body+=txt(g.date+" · SPOILER-FREE RECOMMENDATION",600,542,24,"#a9adba",800,"middle");
  }
  body+=meter(g.rating,120,477,960);
 }else throw Error("Unsupported graphic kind");
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="'+esc(title)+'">'+rect(0,0,1200,675,"#101116")+rect(0,0,1200,8,"#ff682d")+'<g transform="translate(60 28) scale(.8)">'+logo+'</g>'+txt(title,64,200,56,"#f5f5f5",900,"start",true)+body+rect(64,611,1072,2,"#30333f")+txt("NEVER MISS A GREAT GAME.",64,649,20,"#a9adba")+txt("HOOPTENSITY.COM",1136,649,22,"#ff682d",900,"end")+'</svg>';
}
