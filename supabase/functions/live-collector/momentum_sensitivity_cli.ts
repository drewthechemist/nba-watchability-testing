import {readFileSync} from "node:fs";
import {replay,type Snapshot} from "./momentum_replay.ts";
import {DEFAULT_MOMENTUM_POLICY as d} from "./momentum.ts";
const samples:Snapshot[]=JSON.parse(readFileSync(0,"utf8"));
const candidates=[["incumbent",d],["surge-6",{...d,surgePoints:6}],["surge-10",{...d,surgePoints:10}],["margin-10",{...d,surgeMargin:10}],["expiry-60",{...d,maxSignalWallSeconds:60}],["window-120",{...d,maxWindowWallSeconds:120}],["context-sensitive",{...d,contextSensitive:true}]] as const;
console.log(JSON.stringify(candidates.map(([name,policy])=>{const {events,...metrics}=replay(samples,policy);return {name,policy,...metrics};}),null,2));
