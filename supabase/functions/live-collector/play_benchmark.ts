// Offline, identical chronological prefixes; no feed writes and no provider calls.
import {analyzeStrictPlays} from "./play_strict_baseline.ts";
import {analyzePlays} from "./play_intelligence.ts";
import {reconstructPlays} from "./play_reconstruction.ts";
import {reconstructHybrid} from "./play_hybrid.ts";
import {crossValidate} from "./play_anchor_validation.ts";
import {readFileSync} from "node:fs";
import type {Row} from "./momentum.ts";
type Event={game_id:number;period:number;clock:string;home_score:number;away_score:number;order:number};
export function benchmark(data:Event[],anchors:Row[]=[]){
 const stats=()=>({accepted:0,alerts:0,rejected:0,reasons:{} as Record<string,number>});
 const engines={strict:stats(),reconciliation:stats(),reconstruction:stats(),hybrid:stats()};
 let windows=0,normalized=0,events=0,wallclock=0,flags=0,ambiguous=0,discarded=0;
 // Provider-only replay uses the terminal event as a proxy anchor; it is NOT independent accuracy proof.
 for(let i=0;i<data.length;i++){
  const p=data[i];if(!p||!Number.isInteger(p.period)||p.period<1||typeof p.clock!=="string"||!Number.isInteger(p.home_score)||!Number.isInteger(p.away_score))continue;
  const row:Row={game_id:p.game_id,period:p.period,clock:p.clock,home_score:p.home_score,away_score:p.away_score,matchup:"AWAY @ HOME",score:60,reasons:[],critical:false};
  const raw={data:data.slice(0,i+1)};
  const a=analyzeStrictPlays(raw,row,100,100),b=analyzePlays(raw,row,100,100),c=reconstructPlays(raw,row,100,100),d=reconstructHybrid(raw,row,100,100);
  windows++;
  for(const [name,r] of [["strict",a],["reconciliation",b],["reconstruction",c],["hybrid",d]] as const){
   const s=engines[name];if(r.valid){s.accepted++;if(r.bonus>0)s.alerts++;}else{s.rejected++;const reason=("rejection" in r?r.rejection:r.reason)??"unknown";s.reasons[reason]=(s.reasons[reason]??0)+1;}
  }
  if(i===data.length-1){events=c.counts.events;normalized=c.counts.normalized;wallclock=c.counts.wallclock_present;flags=c.counts.scoring_flag_present;ambiguous=c.counts.ambiguous_transitions;discarded=c.counts.discarded;}
 }
 // Independently archived score observations are tested against every plausible prefix only
 // in a later timestamp-aligned validation; never select a favorable match using future events.
 return {windows,engines,events,normalized,wallclock,flags,ambiguous,discarded,anchor_mode:"provider_prefix_proxy",independent_accuracy_verified:false,independent_anchors_available:anchors.length};
}
if(import.meta.main){const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk);const raw=JSON.parse(Buffer.concat(chunks).toString());if(!Array.isArray(raw.data)||!raw.data.length||raw.data.length>5000||raw.meta?.next_cursor!=null)throw Error("incomplete plays");const gid=raw.data[0].game_id;const fixture=JSON.parse(readFileSync("scripts/fixtures/scoreboard_anchors_20261213.json","utf8"));const anchors=fixture.find((x:{gid:string})=>Number(x.gid)===gid)?.anchors??[];console.log(JSON.stringify({game_id:gid,...benchmark(raw.data),cross_validation:crossValidate(raw.data,gid,anchors)}));}
