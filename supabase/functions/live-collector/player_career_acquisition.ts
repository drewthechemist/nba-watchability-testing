// Research only. No scheduling or automatic provider requests.
import {categories,type Appearance} from "./player_season_context.ts";
export type CursorState={player_id:number;season:number;as_of:string;cursor:number|null;complete:boolean;rows:Appearance[]};
const id=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
const date=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export async function acquireCareerPage(s:CursorState,budget:{remaining:number},request:(url:string)=>Promise<unknown>):Promise<CursorState>{
 if(!id(s.player_id)||!Number.isInteger(s.season)||s.season<1946||!date(s.as_of)||s.season>Number(s.as_of.slice(0,4))||!Number.isSafeInteger(budget.remaining)||budget.remaining<0||!Array.isArray(s.rows)||!(s.cursor===null||id(s.cursor)))throw Error("Invalid acquisition state");
 if(s.complete||budget.remaining===0)return s;
 const q=new URLSearchParams({"player_ids[]":String(s.player_id),"seasons[]":String(s.season),postseason:"false",per_page:"100",end_date:new Date(Date.parse(s.as_of)-86400000).toISOString().slice(0,10)});
 if(s.cursor!==null)q.set("cursor",String(s.cursor));
 budget.remaining--;
 const page=await request("https://api.balldontlie.io/nba/v1/stats?"+q) as any;
 if(!Array.isArray(page?.data)||page.data.length>100||!page.meta||!("next_cursor" in page.meta))throw Error("Invalid provider page");
 const next=page.meta.next_cursor;
 if(next!==null&&(!id(next)||(s.cursor!==null&&next<=s.cursor)))throw Error("Invalid cursor progress");
 const rows=s.rows.slice(),seen=new Set(rows.map(r=>r.game_id));
 for(const r of page.data){
 if(r.player?.id!==s.player_id||!id(r.game?.id)||r.game?.season!==s.season||r.game?.postseason!==false||!date(r.game.date)||r.game.date>=s.as_of||seen.has(r.game.id))throw Error("Invalid historical identity or scope");
 const min=typeof r.min==="number"?r.min:typeof r.min==="string"&&/^\d+:\d{2}$/.test(r.min)?Number(r.min.split(":")[0])+Number(r.min.split(":")[1])/60:NaN;
 if(!Number.isFinite(min)||min<0||min>70)throw Error("Invalid minutes");
 if(min===0)continue;
 if(!categories.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0))throw Error("Invalid historical stats");
 seen.add(r.game.id);rows.push({player_id:s.player_id,game_id:r.game.id,date:r.game.date,minutes:min,pts:r.pts,reb:r.reb,ast:r.ast,stl:r.stl,blk:r.blk});
 }
 return {...s,rows,cursor:next,complete:next===null};
}
