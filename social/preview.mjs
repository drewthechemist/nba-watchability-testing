import {mkdir,writeFile} from "node:fs/promises";
import {candidates} from "./candidates.mjs";
import {renderPng} from "./png.mjs";
const now=Date.parse("2026-12-14T19:00:00Z"),stamp=new Date(now).toISOString();
const rows=[{game_id:1,matchup:"OKC @ DEN",score:94.2,tipoff:"2026-12-15T01:00:00Z"},{game_id:2,matchup:"BOS @ CLE",score:86.7,tipoff:"2026-12-15T00:30:00Z"},{game_id:3,matchup:"LAL @ GSW",score:78.5,tipoff:"2026-12-15T03:00:00Z"}];
const output=candidates({now,pregame:{payload:{date:"2026-12-14",captured_at:stamp,complete_remaining_slate:true,predictions:rows}},live:{observed_at:stamp,payload:{rankings:[{game_id:4,matchup:"BOS @ CLE",score:96.4,period:4,clock:"1:42",away_score:108,home_score:107}]}},replay:{payload:{captured_at:stamp,predictions:[{game_id:5,matchup:"NOP @ BKN",score:87,date:"2026-12-13",coverage_weight:95}]}}});
if(output.length!==3)throw Error("Expected three fixture candidates");
await mkdir("social-preview",{recursive:true});
for(const c of output){await writeFile("social-preview/"+c.kind+".png",await renderPng(c));}
await writeFile("social-preview/manifest.json",JSON.stringify({fixture:true,notForPublication:true,candidates:output},null,2));
