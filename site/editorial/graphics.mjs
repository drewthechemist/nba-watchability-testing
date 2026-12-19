// Local 1080px social graphics. Same-origin brand mark, no external artwork.
export async function renderGraphic(g,doc=document){
 if(!g||!["rankings","featured","milestone","heating","player"].includes(g.type))throw Error("Unsupported graphic");
 const canvas=doc.createElement("canvas");canvas.width=1080;canvas.height=1080;
 const c=canvas.getContext("2d");if(!c)throw Error("Canvas unavailable");
 const W=1080,H=1080,orange="#ff682d",white="#f5f5f5",muted="#b9bdca";
 const bg=c.createLinearGradient(0,0,W,H);bg.addColorStop(0,"#262936");bg.addColorStop(1,"#101116");c.fillStyle=bg;c.fillRect(0,0,W,H);
 c.fillStyle=orange;c.fillRect(0,0,W,16);
 const text=(v,x,y,size,color=white,weight=800,max=928,align="left")=>{
  v=String(v??"");c.textAlign=align;c.textBaseline="alphabetic";c.fillStyle=color;
  c.font=weight+" "+size+"px system-ui, sans-serif";
  while(c.measureText(v).width>max&&size>22){size--;c.font=weight+" "+size+"px system-ui, sans-serif";}
  c.fillText(v,x,y,max);c.textAlign="left";
 };
 const line=(y)=>{c.fillStyle="#3c3f4b";c.fillRect(76,y,928,2)};
 const scoreColor=s=>s>=90?orange:s>=80?"#ffad42":s>=70?"#e5c27b":"#c4cad5";
 try{const logo=new Image();logo.src="/brand-header.svg";await logo.decode();c.drawImage(logo,76,45,575,100)}catch{text("HOOPTENSITY",76,116,52,orange,900)}
 text(g.title,76,222,58,orange,900);
 text(g.date||g.subtitle||(g.type==="heating"?"LIVE GAME SNAPSHOT":g.matchup)||"",76,278,40,muted,750);
 line(315);
 if(g.type==="rankings"){
  if(!Array.isArray(g.rows)||g.rows.length<1||g.rows.length>5)throw Error("Invalid rankings");
  text("MATCHUP",155,365,25,muted,700);text("INTENSITY",1004,365,25,muted,700,230,"right");
  g.rows.forEach((r,i)=>{
   if(!Number.isFinite(r.score)||r.score<0||r.score>100)throw Error("Invalid rating");
   const y=438+i*101;
   if(i===0){c.fillStyle="#352b29";c.fillRect(76,y-57,928,90);c.fillStyle=orange;c.fillRect(76,y-57,6,90)}
   text(String(i+1).padStart(2,"0"),100,y,34,orange,900,60);
   text(r.matchup,180,y,46,white,850,590);
   text(r.time,180,y+32,27,muted,600,590);
   text(r.score.toFixed(1),975,y,50,scoreColor(r.score),900,200,"right");
  });
 }else if(g.type==="player"){
  if(!Number.isFinite(g.score)||g.score<0||g.score>100||typeof g.subtitle!=="string"||!g.subtitle.trim())throw Error("Invalid player spotlight");
  text(g.matchup+" · "+g.clock,76,377,32,muted,650);
  text(g.headline,76,540,130,white,900);
  text(g.statline,76,617,35,white,750);
  c.fillStyle="#352b29";c.fillRect(76,655,928,105);c.fillStyle=orange;c.fillRect(76,655,6,105);
  text(g.detail,100,719,38,white,800,875);
  text("PLAYER INTENSITY",76,825,30,muted,800);
  text(g.score.toFixed(1)+"/100",1004,825,58,scoreColor(g.score),900,360,"right");
  c.fillStyle="#383c49";c.fillRect(76,875,928,12);c.fillStyle=scoreColor(g.score);c.fillRect(76,875,928*g.score/100,12);
 }else{
  if(!Number.isFinite(g.score)||g.score<0||g.score>100)throw Error("Invalid rating");
  const isMilestone=g.type==="milestone",isFeatured=g.type==="featured";
  text(g.matchup,76,388,52,white,850);
  text(g.clock||"",76,440,29,muted,600);
  text(isFeatured?g.score.toFixed(1):g.headline,76,620,isFeatured?180:130,isFeatured?scoreColor(g.score):white,900);
  if(isFeatured){c.font="900 180px system-ui, sans-serif";const width=c.measureText(g.score.toFixed(1)).width;text("/100",Math.min(800,76+width+28),620,48,muted,700,200);}
  text(isFeatured?"PREGAME INTENSITY":g.statline||"",76,691,36,muted,750);
  text(isFeatured?g.headline:g.detail,76,764,36,white,700);
  if(isFeatured&&g.detail!==g.headline)text(g.detail,76,820,30,muted,650);
  if(!isFeatured)text("INTENSITY "+g.score.toFixed(1)+"/100",76,842,40,scoreColor(g.score),850);
  c.fillStyle="#383c49";c.fillRect(76,875,928,12);c.fillStyle=scoreColor(g.score);c.fillRect(76,875,928*g.score/100,12);
 }
 line(957);text("Never miss a great game.",76,1013,32,white,800,540);text("hooptensity.com",1004,1013,30,orange,800,370,"right");
 return canvas;
}
