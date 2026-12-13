// Browser integration tests use synthetic data only. No external API or deployment.
const { chromium, webkit } = require("playwright");
const assert = require("node:assert/strict");
const origin="http://127.0.0.1:8765";
const now=Date.parse("2026-12-13T15:00:00Z");
const iso=(delta=0)=>new Date(now+delta).toISOString();
const pre={date:"2026-12-13",captured_at:iso(),complete_remaining_slate:true,predictions:[
 {game_id:1,matchup:"ATL @ POR",score:90,coverage_weight:100,tipoff:iso(3600000),components:{competitive:90}},
 {game_id:2,matchup:"CLE @ BOS",score:80,coverage_weight:100,tipoff:iso(14400000),components:{competitive:85}}
]};
const replay={captured_at:iso(),predictions:[{game_id:3,matchup:"DET @ IND",score:88,date:"2026-12-12",coverage_weight:100},{game_id:4,matchup:"NYK @ MIA",score:99,date:"2026-12-12",coverage_weight:100,home_score:111}]};
const moreReplays=Array.from({length:24},(_,i)=>({game_id:100+i,matchup:"CLE @ BOS",score:70-i/10,date:"2026-12-10",coverage_weight:100}));
const active={game_id:1,matchup:"ATL @ POR",score:90,period:4,clock:"2:30",home_score:100,away_score:98,critical:true,reasons:["Close game"]};
async function run(engine,width){
 const browser=await engine.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width,height:844}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.clock.install({time:new Date(now)});
  let replayFeed={...replay,predictions:[...replay.predictions,...moreReplays]};
 let preFeed=pre;
 let live={observed_at:iso(-60000),payload:{rankings:[],live_games:1,next_poll_seconds:60}};
  await page.route("**/feed-config.json",r=>r.fulfill({json:{url:"https://example.test",key:"test-only"}}));
  await page.route("https://example.test/**",r=>{
   const kind=new URL(r.request().url()).searchParams.get("kind");
   const row=kind==="eq.live"?live:{observed_at:iso(),payload:kind==="eq.pregame"?preFeed:replayFeed};
   return r.fulfill({json:[row],headers:{"access-control-allow-origin":"*"}});
  });
  await page.goto(origin);
  await page.locator("#featured article").waitFor();
  assert.match(await page.locator("#featured").innerText(),/Atlanta/);
  assert.deepEqual(await page.locator("#featured .team-id").allTextContents(),["ATL","POR"]);
  assert.equal(await page.locator("#featured img").count(),0);
  assert.match(await page.locator("#featured .score").getAttribute("aria-label"),/out of 100/);
  await page.locator("#tab-tonight").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#tab-live").getAttribute("aria-selected"),"true");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator("#tab-tonight").getAttribute("aria-selected"),"true");
  await page.waitForFunction(()=>!pregameBusy);
  await page.locator("#plan-2").click();
  assert.equal(await page.locator("#plan-games .plan-step").count(),2);
  await page.locator("#tab-replay").click();
  await page.locator("#replay-list article").first().waitFor();
  assert.equal(await page.locator("#replay-list article").count(),20);
  await page.locator("#replay-more").click();
  assert.equal(await page.locator("#replay-list article").count(),25);
  assert.equal(await page.locator("#replay-more").isVisible(),false);
  await page.locator("#replay-last").click();
  assert.equal(await page.locator("#replay-list article").count(),1);
  assert.match(await page.locator("#replay-list").innerText(),/Detroit/);
  assert.deepEqual(await page.locator("#replay-list .team-id").allTextContents(),["DET","IND"]);
  await page.locator("#tab-live").click();
  await page.waitForFunction(()=>document.querySelector("#live-status").textContent.includes("halftime"));
  live={observed_at:iso(-120000),payload:{rankings:[],live_games:0,next_poll_seconds:300}};
  await page.evaluate(()=>refreshLive());
  assert.match(await page.locator("#live-status").innerText(),/No live games/);
  live={observed_at:iso(-60000),payload:{rankings:[active],live_games:1,next_poll_seconds:300}};
  await page.evaluate(()=>refreshLive());
  assert.match(await page.locator("#live-status").innerText(),/not fresh enough/);
  assert.equal(await page.locator("#live-list article").count(),0);
  live={observed_at:iso(),payload:{rankings:[active],live_games:1,next_poll_seconds:15}};
  await page.evaluate(()=>refreshLive());
  await page.locator("#live-list article").waitFor();
  assert.deepEqual(await page.locator("#live-list .team-id").allTextContents(),["ATL","POR"]);
  await page.locator("#live-list button").click();
  assert.match(await page.locator("#switch-advice").innerText(),/Stay tuned/);
  // Switch only after two distinct qualifying samples for a noncritical upgrade.
  const current={...active,critical:false,score:62,period:3,clock:"4:00"};
  const target={...active,game_id:2,matchup:"CLE @ BOS",critical:false,score:86,clock:"4:00"};
  live={observed_at:iso(1000),payload:{rankings:[current,target],live_games:2,next_poll_seconds:15}};
  await page.evaluate(()=>refreshLive());
  assert.equal(await page.locator('[data-decision="switch"]').count(),0);
  live={...live,observed_at:iso(2000)};
  await page.evaluate(()=>refreshLive());
  await page.locator('[data-decision="switch"]').waitFor();
  assert.match(await page.locator("#switch-advice").innerText(),/24\.0 intensity points/);
  await page.locator('[data-decision="switch"]').click();
  assert.equal(await page.locator('#live-list button[data-game="2"]').getAttribute("aria-pressed"),"true");
  // Unified v0.5 publishes reasons rather than legacy momentum fields.
  live={observed_at:iso(3000),payload:{model:"live-v0.5",rankings:[{...target,reasons:["BOS: 8 unanswered points in recent plays"]}],live_games:1,next_poll_seconds:5}};
  await page.evaluate(()=>refreshLive());
  assert.match(await page.locator("#live-list").innerText(),/Game heating up/i);
  assert.match(await page.locator("#live-list").innerText(),/8 unanswered points/);
  assert.equal(await page.evaluate(()=>liveRefreshInterval(liveSnapshot.payload)),5000);
  assert.equal(await page.evaluate(()=>liveRefreshInterval({next_poll_seconds:5})),15000);
  live={observed_at:iso(-60000),payload:{...live.payload}};
  await page.evaluate(()=>refreshLive());
  assert.equal(await page.locator("#live-list article").count(),0);
  await page.locator("#tab-tonight").click();
  await page.waitForFunction(()=>!pregameBusy);
  preFeed={...pre,captured_at:iso(3000),predictions:pre.predictions.map(g=>g.game_id===1?{...g,tipoff:iso(-60000)}:g)};
  await page.evaluate(()=>refreshPregame());
  assert.deepEqual(await page.locator("#featured .team-id").allTextContents(),["CLE","BOS"]);
  assert.equal(await page.locator("#list article").count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log("PASS: "+engine.name()+" "+width+"px pregame expiry, plan, replay filters and pagination, spoiler guard, live switching, stale data and selection");
 }finally{await browser.close();}
}
(async()=>{await run(chromium,320);await run(chromium,390);await run(chromium,1280);await run(webkit,320);await run(webkit,390);})().catch(e=>{console.error(e);process.exitCode=1;});
