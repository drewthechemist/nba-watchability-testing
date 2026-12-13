// Read-only browser smoke test against the configured hosted backend.
const {chromium,webkit}=require("playwright");
const assert=require("node:assert/strict");
const config=require("../site/feed-config.json");
async function run(engine){
 const browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  const reads=[];
  page.on("response",r=>{if(r.url().startsWith(config.url+"/rest/v1/hoop_feed"))reads.push({url:r.url(),status:r.status()})});
  await page.goto("http://127.0.0.1:8765");
  await page.locator("#featured article").waitFor({timeout:15000});
  const preCount=await page.locator("#featured article, #list article").count();
  assert.ok(preCount>0);
  assert.equal(await page.locator("#featured .team-id").count(),2);
  assert.match(await page.locator("#notice").innerText(),/Updated/);
  await page.locator("#tab-replay").click();
  await page.locator("#replay-list article").first().waitFor({timeout:15000});
  const replayCount=await page.locator("#replay-list article").count();
  assert.ok(replayCount>0);
  assert.equal(await page.locator("#replay-list .live-score").count(),0);
  await page.locator("#tab-live").click();
  await page.waitForFunction(()=>document.querySelector("#live-status").textContent!=="Live feed not connected.");
  for(const kind of ["pregame","replay","live"])assert.ok(reads.some(r=>new URL(r.url).searchParams.get("kind")==="eq."+kind&&r.status===200),"Hosted read failed: "+kind);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log("PASS: "+engine.name()+" hosted pregame="+preCount+" replay="+replayCount+" live read verified");
 }finally{await browser.close()}
}
(async()=>{assert.match(config.key,/^sb_publishable_/);await run(chromium);await run(webkit)})().catch(e=>{console.error(e);process.exitCode=1});
