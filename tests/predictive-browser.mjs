import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
for(const [engine,width] of [[chromium,320],[chromium,375],[chromium,390],[chromium,430],[chromium,1280],[webkit,390]]){
 const browser=await engine.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width,height:900}});
 await page.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:8765/")?route.continue():route.abort());
 await page.goto("http://127.0.0.1:8765/index.html");
 await page.waitForFunction(()=>typeof liveCard==="function");
 const result=await page.evaluate(()=>{
  const rows=[["Milestone Watch","50-point game watch",76],["Milestone Pursuit","50-point game high-confidence pursuit",84],["Milestone Imminent","50-point game imminent",90],["Player Spotlight","50 points",92]];
  for(const [id,t] of ["tonight","live","replay"].entries())document.getElementById(t).classList.toggle("hidden",id!==1);
  const root=document.getElementById("live-list");root.replaceChildren();
  for(const [i,[title,label,score]] of rows.entries()){
   const g={game_id:i+1,matchup:"LAL @ BOS",score,period:4,clock:"05:00",home_score:100,away_score:98,reasons:["One-possession game","Example Long Player Name: "+label],critical:false};
   root.append(liveCard(g,false,i+1));
  }
  const panels=[...root.querySelectorAll(".achievement-context")];
  const titles=panels.map(p=>p.querySelector(".achievement-title").textContent);
  const overflow=panels.some(p=>p.scrollWidth>p.clientWidth+1)||document.documentElement.scrollWidth>innerWidth+1;
  return {titles,overflow,visible:panels.every(p=>p.getBoundingClientRect().height>0),invalid:achievementReason("Example: unsupported prediction")};
 });
 assert.deepEqual(result.titles,["Milestone Watch","Milestone Pursuit","Milestone Imminent","Player Spotlight"]);
 assert.equal(result.overflow,false);assert.equal(result.visible,true);assert.equal(result.invalid,false);
 console.log("PASS",engine.name(),width);
 }finally{await browser.close()}
}
