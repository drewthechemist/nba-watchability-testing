import {compareTrajectories} from "./excitement_compare.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
if(import.meta.main){
 if(Deno.args.length!==1)throw Error("Usage: deno run --allow-read excitement_compare_cli.ts archive.json");
 const raw=JSON.parse(await Deno.readTextFile(Deno.args[0]));
 if(!Array.isArray(raw)||raw.length>1000000||raw.some(x=>!x||typeof x!=="object"||Array.isArray(x)))throw Error("Invalid archive");
 const rows:ExcitementSample[]=raw.map(x=>({game_id:Number(x.game_id),at:typeof x.at==="number"?x.at:Date.parse(x.observed_at)/1000,elapsed:Number(x.elapsed),rating:Number(x.rating),home:Number(x.home),away:Number(x.away),period:Number(x.period),paused:x.paused}));
 const report=compareTrajectories(rows);
 if(report.invalid)throw Error("Archive contains invalid rows");
 console.log(JSON.stringify({version:"trajectory-comparison-v1",...report},null,2));
}
