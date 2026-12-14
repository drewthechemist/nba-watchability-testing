// Cross-endpoint historical validation. Wallclock is event time, not delivery time.
// Never choose a prefix based on the anchor score, or use events timestamped after the cutoff.
import {analyzeStrictPlays} from "./play_strict_baseline.ts";
import {analyzePlays} from "./play_intelligence.ts";
import {reconstructPlays} from "./play_reconstruction.ts";
import {reconstructHybrid} from "./play_hybrid.ts";
import {synchronizePlays} from "./play_synchronization.ts";
import type {Row} from "./momentum.ts";
type Anchor=[number,string,string,string,string];
type Event={game_id:number;period:number;clock:string;home_score:number;away_score:number;order:number;wallclock?:string};
const epoch=(v:unknown)=>typeof v==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v)/1000:null;
const integer=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
export function align(data:Event[],cutoff:number){
 // Stop at first future or missing timestamp. Later backdated events must not leak into earlier windows.
 let end=0;
 for(const p of data){const t=epoch(p.wallclock);if(t===null||t>cutoff)break;end++;}
 return data.slice(0,end);
}
export function crossValidate(data:Event[],gid:number,anchors:Anchor[]){
 const stats=()=>({accepted:0,alerts:0,rejected:0,reasons:{} as Record<string,number>});
 const engines={strict:stats(),reconciliation:stats(),reconstruction:stats(),hybrid:stats(),synchronization:stats()};
 const calibration=Object.fromEntries([30,45,60,90].map(limit=>[String(limit),{accepted:0,alerts:0,rejected:0,reasons:{} as Record<string,number>} ]));
 let buffered=0,trimmed_events=0,eligible=0,empty=0,invalid=0,terminal_score_agreement=0,terminal_period_agreement=0;
 const mismatches:{at:number;period:number;clock:string;expected:number[];actual:number[];last_order:number}[]=[];
 for(const a of anchors){
  const [at,period,clock,h,aScore]=a;const p=Number(period),home=Number(h),away=Number(aScore);
  if(!integer(at)||!integer(p)||p<1||!integer(home)||!integer(away)||typeof clock!=="string"){invalid++;continue;}
  const prefix=align(data,at);if(!prefix.length){empty++;continue;}
  eligible++;
  const last=prefix.at(-1)!;
  if(last.home_score===home&&last.away_score===away)terminal_score_agreement++;
  else if(mismatches.length<8)mismatches.push({at,period:p,clock,expected:[home,away],actual:[last.home_score,last.away_score],last_order:last.order});
  if(last.period===p)terminal_period_agreement++;
  const row:Row={game_id:gid,period:p,clock,home_score:home,away_score:away,matchup:"AWAY @ HOME",score:60,reasons:[],critical:false};
  const raw={data:prefix};
  const sync=synchronizePlays(raw,row,at,at);if(sync.buffered){buffered++;trimmed_events+=sync.trimmed;}
  for(const limit of [30,45,60,90]){const result=synchronizePlays(raw,row,at,at,limit),s=calibration[String(limit)];if(result.valid){s.accepted++;if(result.bonus>0)s.alerts++;}else{s.rejected++;const reason=result.reason??'unknown';s.reasons[reason]=(s.reasons[reason]??0)+1;}}
  const results=[["strict",analyzeStrictPlays(raw,row,at,at)],["reconciliation",analyzePlays(raw,row,at,at)],["reconstruction",reconstructPlays(raw,row,at,at)],["hybrid",reconstructHybrid(raw,row,at,at)],["synchronization",sync]] as const;
  for(const [name,r] of results){const s=engines[name];if(r.valid){s.accepted++;if(r.bonus>0)s.alerts++;}else{s.rejected++;const reason=("rejection" in r?r.rejection:r.reason)??"unknown";s.reasons[reason]=(s.reasons[reason]??0)+1;}}
 }
 return {anchor_mode:"archived_score_endpoint_event_time_prefix",anchors:anchors.length,eligible,empty,invalid,terminal_score_agreement,terminal_period_agreement,buffered,trimmed_events,engines,calibration,mismatches,delivery_time_verified:false,independent_provider_verified:false};
}
