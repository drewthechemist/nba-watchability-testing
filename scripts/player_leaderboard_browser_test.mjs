import {chromium} from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 let stale=false,moved=false,empty=false,failed=false,finished=false;
 await page.route("**/feed-config.json",r=>r.fulfill({json:{url:"https://fixture.invalid",key:"test"}}));
 await page.route("https://fixture.invalid/**",r=>{
  if(failed&&r.request().url().includes("eq.live"))return r.fulfill({status:503,body:"Unavailable",headers:{"access-control-allow-origin":"*"}});
  const now=Date.now(),stamp=new Date(now).toISOString();
  const g={game_id:1,matchup:"BOS @ NYK",period:1,clock:"Q1 0:42",score:70,home_score:30,away_score:28,paused:false,critical:false,reasons:["Game in progress"]};
  const p={game_id:1,player_id:1,name:"Early Scorer",matchup:g.matchup,period:1,clock:g.clock,score:75.5,pts:20,reb:2,ast:2,stl:0,blk:0,fg3m:2,reason:"Explosive first-quarter scoring",observed_at:now/1000-(stale?60:0)};
  const payload=r.request().url().includes("eq.live")?{schema:1,model:"live-v0.6-player-floor",rankings:finished?[]:[g],live_games:finished?0:1,next_poll_seconds:5,player_leaderboard:empty||finished?[]:[{...p,player_id:2,name:"Late Scorer",score:moved?85:50,pts:46,period:4,clock:"Q4 1:32",pursuits:[{label:"50 points",current:46,target:50,unit:"points",needed:4,remaining_minutes:1.5},{label:"Invalid",current:99,target:100,unit:"points",needed:1,remaining_minutes:1.5}]},p]}:{schema:1,date:new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),captured_at:stamp,predictions:[],complete_remaining_slate:false};
  return r.fulfill({json:[{observed_at:stamp,payload}],headers:{"access-control-allow-origin":"*"}});
 });
 await page.goto("http://127.0.0.1:8765/");
 await page.locator("#tab-live").click();
 await page.locator(".player-row").first().waitFor();
 assert.equal(await page.locator(".player-row").count(),2);
 const first=await page.locator(".player-row").first().innerText();
 assert.match(first,/Early Scorer/);assert.match(first,/20 PTS/);assert.match(first,/Q1/);assert.match(first,/75.5/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 moved=true;
 await page.waitForFunction(()=>document.querySelector(".player-row")?.textContent.includes("Late Scorer"),{},{timeout:20000});
 const changed=await page.locator(".player-row").first().innerText();
 assert.match(changed,/50 points pursuit/);assert.match(changed,/4 points away/);assert.equal(await page.locator(".player-pursuit").count(),1);assert.equal(await page.locator(".player-pursuit progress").getAttribute("aria-label"),"50 points: 46 of 50 points");assert.match(changed,/85.0/);assert.match(changed,/Up 1 position/);assert.match(changed,/\+35.0/);
 assert.match(await page.locator(".player-row").nth(1).innerText(),/Down 1 position/);
 empty=true;
 await page.waitForFunction(()=>document.querySelector("#player-board-status")?.textContent.includes("updating player data"),{},{timeout:20000});
 assert.equal(await page.locator(".player-row").count(),2);
 assert.equal(await page.locator(".player-pursuit").count(),0);
 failed=true;
 await page.waitForTimeout(6000);
 assert.equal(await page.locator(".player-row").count(),2);
 failed=false;empty=false;
 await page.waitForFunction(()=>document.querySelectorAll(".player-pursuit").length===1,{},{timeout:20000});
 // Explicitly ended games remove cached rows immediately.
 finished=true;
 await page.waitForFunction(()=>document.querySelectorAll(".player-row").length===0,{},{timeout:20000});
 finished=false;
 await page.waitForFunction(()=>document.querySelectorAll(".player-row").length===2,{},{timeout:20000});
 stale=true;
 // Advance browser time so retained last-good samples expire as well.
 await page.evaluate(()=>{const real=Date.now;Date.now=()=>real()+46000});
 await page.waitForFunction(()=>document.querySelectorAll(".player-row").length===0,{},{timeout:20000});
 assert.match(await page.locator("#player-board-status").innerText(),/Waiting for fresh/);
 assert.deepEqual(errors,[]);
 console.log("PASS: mobile ranking, rating changes, rank movements, stat lines, game clock, stale removal, no runtime errors");
}finally{await browser.close()}
