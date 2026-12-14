// Deterministic synthetic evening; no network or publication.
import {dryRun} from "./pipeline.mjs";
import {initialState} from "./queue.mjs";
import {candidates} from "./candidates.mjs";
import {mkdir,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const start=Date.parse("2026-12-14T22:00:00Z");
export function fixture(minute){
 const now=start+minute*60000,stamp=new Date(now).toISOString();
 const games=Array.from({length:8},(_,i)=>({game_id:100+i,matchup:["BOS @ CLE","OKC @ DEN","LAL @ GSW","NYK @ MIA","ORL @ ATL","DAL @ HOU","MIN @ PHX","CHI @ MIL"][i],score:92-i*2,tipoff:new Date(start+(60+i*15)*60000).toISOString()}));
 const rankings=games.flatMap((g,i)=>{
  const elapsed=minute-60-i*15;if(elapsed<0||elapsed>=150)return [];
  const close=elapsed>=100&&elapsed<140&&i!==6;
  const score=close?94+i%5:55+i;
  const period=elapsed>=135?5:Math.min(4,Math.floor(elapsed/33)+1);
  const clock=(11-elapsed%12)+":30";
  const reasons=i===2&&elapsed>=110?["Example Player: "+(elapsed>=125?60:50)+" points"]:i===3&&elapsed>=115?["Other Player: triple-double"]:[];
  return [{...g,score,period,clock,away_score:Math.floor(elapsed*.8),home_score:Math.floor(elapsed*.8)+(close?2:20),reasons}];
 });
 const outage=minute>=205&&minute<210;
 return {now,outage,feeds:outage?{}:{
 pregame:{payload:{date:"2026-12-14",captured_at:new Date(start).toISOString(),complete_remaining_slate:true,predictions:games}},
 live:{observed_at:minute>=180&&minute<184?new Date(now-90000).toISOString():stamp,payload:{rankings}},
 replay:{payload:{captured_at:new Date(start).toISOString(),predictions:[{game_id:99,matchup:"NOP @ BKN",date:"2026-12-13",score:87,coverage_weight:95}]}}
 }};
}
export async function simulate({renderer}={}){
 let state=initialState();const posts=[],counts={},offered=new Set(),suppressed=new Set(),duplicates=new Set();let outageCycles=0,staleCycles=0;
 for(let minute=0;minute<=330;minute++){
  const {now,feeds,outage}=fixture(minute);
  if(outage)outageCycles++;
  if(minute>=180&&minute<184)staleCycles++;
  const raw=candidates({...feeds,now});
  const sent=new Set(state.items.filter(x=>x.status==="simulated").map(x=>x.id));
  for(const c of raw){offered.add(c.id);if(sent.has(c.id))duplicates.add(c.id)}
  const r=await dryRun(state,{feeds,now,enabled:!outage,renderer});
  state=r.state;
  const reason=outage?"fixture-outage":r.reason;
  counts[reason]=(counts[reason]||0)+1;
  for(const id of r.audit.proposed){offered.add(id);if(id!==r.audit.selected?.id)suppressed.add(id)}
  if(r.audit.selected)posts.push({...r.audit.selected,at:r.audit.at});
 }
 const ids=new Set(posts.map(p=>p.id));
 const byKind={};for(const p of posts)byKind[p.kind]=(byKind[p.kind]||0)+1;
 return {fixture:true,notForPublication:true,cycles:331,outageCycles,staleCycles,totalPosts:posts.length,byKind,cycleReasons:counts,uniqueCandidates:offered.size,duplicateCandidateIdsObserved:duplicates.size,deferredCandidateIds:suppressed.size,unpublishedCandidateIds:[...offered].filter(id=>!ids.has(id)),illustrativeMonthlyPosts30IdenticalNights:posts.length*30,posts};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const report=await simulate();await mkdir("social-preview",{recursive:true});await writeFile("social-preview/simulation.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
