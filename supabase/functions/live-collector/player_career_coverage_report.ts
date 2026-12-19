import {certifyCareer,type CareerEvidence} from "./player_career_certification.ts";
import {type Appearance,type Profile} from "./player_season_context.ts";
export function coverageReport(asOf:string,seasons:Record<string,Profile>,rows:Appearance[],evidence:CareerEvidence[]){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf)throw Error("Invalid cutoff");
 const groups=new Map<number,Appearance[]>(),ledgers=new Map<number,CareerEvidence[]>();
 for(const row of rows){const a=groups.get(row.player_id)||[];a.push(row);groups.set(row.player_id,a);}
 for(const e of evidence){const a=ledgers.get(e.player_id)||[];a.push(e);ledgers.set(e.player_id,a);}
 const players:Record<string,{career:Profile;career_complete:true}>={};
 const outcomes=Object.entries(seasons).map(([id,season])=>{
 const player=Number(id),ledger=ledgers.get(player)||[],history=groups.get(player)||[];
 const status=ledger.length===0?"missing_independent_evidence":ledger.length!==1?"ambiguous_evidence":history.length===0?"missing_history":"reconciliation_failed";
 const certified=ledger.length===1?certifyCareer(history,ledger[0],asOf,season):null;
 if(certified)players[id]=certified;
 return {player_id:player,status:certified?"certified":status,observed_games:history.length,expected_games:ledger.length===1&&Array.isArray(ledger[0].game_ids)?ledger[0].game_ids.length:null};
 });
 const total=outcomes.length,certified=Object.keys(players).length;
 return {as_of:asOf,scope:"regular-season-career",total,certified,coverage:total?certified/total:null,outcomes,players};
}
if(import.meta.main){
 const [seasonPath,historyPath,evidencePath,outputPath]=Deno.args;
 if(!seasonPath||!historyPath||!evidencePath||!outputPath)throw Error("Expected season snapshot, career rows, independent evidence, output path");
 const snapshot=JSON.parse(await Deno.readTextFile(seasonPath));
 if(snapshot.scope!=="regular-season-to-date")throw Error("Unexpected season scope");
 const report=coverageReport(snapshot.as_of,snapshot.players,JSON.parse(await Deno.readTextFile(historyPath)),JSON.parse(await Deno.readTextFile(evidencePath)));
 await Deno.writeTextFile(outputPath,JSON.stringify(report,null,2));
 console.log(JSON.stringify({total:report.total,certified:report.certified,coverage:report.coverage}));
}
