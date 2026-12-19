import {coverageReport} from "./player_career_coverage_report.ts";
import {seasonProfiles,type Appearance} from "./player_season_context.ts";
import {type CareerEvidence} from "./player_career_certification.ts";
Deno.test("coverage audit distinguishes every status and exports only certified profiles",()=>{
 const asOf="2026-12-19";
 const rows:Appearance[]=Array.from({length:5},(_,i)=>Array.from({length:20},(_,j)=>({player_id:i+1,game_id:j+1,date:"2026-11-"+String(j+1).padStart(2,"0"),minutes:30,pts:10+j,reb:4,ast:3,stl:1,blk:0}))).flat();
 const seasons=seasonProfiles(rows,asOf);
 const ledger=(id:number):CareerEvidence=>({player_id:id,as_of:asOf,source:"synthetic independent ledger",game_ids:Array.from({length:20},(_,i)=>i+1),complete_regular_season_history:true});
 const report=coverageReport(asOf,seasons,rows.filter(r=>r.player_id!==4&&!(r.player_id===5&&r.game_id===1)),[ledger(1),ledger(3),ledger(3),ledger(4),ledger(5)]);
 const expected=["certified","missing_independent_evidence","ambiguous_evidence","missing_history","reconciliation_failed"];
 if(JSON.stringify(report.outcomes.map(x=>x.status))!==JSON.stringify(expected)||report.total!==5||report.certified!==1||report.coverage!==0.2||Object.keys(report.players).join()!=="1")throw Error(JSON.stringify(report));
});
Deno.test("empty scope has no misleading coverage rate",()=>{const r=coverageReport("2026-12-19",{},[],[]);if(r.coverage!==null||r.certified!==0||r.total!==0)throw Error("empty coverage");});
Deno.test("invalid cutoff fails closed",()=>{let rejected=false;try{coverageReport("2026-11-31",{},[],[]);}catch{rejected=true;}if(!rejected)throw Error("invalid cutoff accepted");});
